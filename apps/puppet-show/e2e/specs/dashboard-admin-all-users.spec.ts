/**
 * "Todos os Usuários" against the real API: a Superadmin in the global context
 * sees every person of the system (Superadmins included, of every
 * organization), searches by name or e-mail, filters by role, sees who never
 * confirmed the e-mail or never came in, and pages through the list. Desktop
 * and phone.
 *
 * @module
 */

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { Api, CloseBrowser, LoginAs, OpenPage, State, WEB, type ViewportName } from "../support.ts";
import { AssertNoSideScroll } from "./dashboard-shell-support.ts";

after(CloseBrowser);

/** The table row of the person with `email`. */
function Row(page: Page, email: string) {
  return page.getByRole("table", { name: "Usuários do sistema" }).getByRole("row").filter({ hasText: email });
}

/** Signs someone up in orgA without confirming the e-mail; returns the address. */
async function RegisterUnconfirmed(tag: string): Promise<string> {
  const { orgA } = await State();
  const email = `pendente-${tag}-${Date.now().toString(36)}@e2e.test`;
  await Api(null, "POST", `/auth/register?orgId=${encodeURIComponent(orgA.id)}`, {
    firstName: "Pessoa", lastName: `Pendente ${tag}`, email, password: "password123",
  });
  return email;
}

for (const viewport of ["desktop", "mobile"] as const satisfies readonly ViewportName[]) {
  describe(`Painel global: Todos os Usuários (${viewport})`, () => {
    test("lista, busca, filtra por tipo, mostra confirmação e último acesso e pagina", async () => {
      const pending = await RegisterUnconfirmed(viewport);
      const { page, context, errors } = await OpenPage(viewport);
      await LoginAs(page, "superadmin");
      await page.goto(`${WEB}/dashboard/global/users`);
      await page.getByRole("heading", { name: "Todos os Usuários", level: 1 }).waitFor();
      await page.getByRole("table", { name: "Usuários do sistema" }).waitFor();

      const superRow = Row(page, "super@e2e.test");
      await superRow.waitFor();
      assert.match(await superRow.innerText(), /Sistema Global/);
      assert.match(await superRow.innerText(), /Confirmado/);
      assert.doesNotMatch(await superRow.innerText(), /Nunca acessou/);
      assert.match(await Row(page, "outro@e2e.test").innerText(), /Outra Organização/);
      await AssertNoSideScroll(page, viewport);

      const search = page.getByLabel("Buscar por nome ou e-mail");
      await search.fill(pending);
      await page.getByRole("status").filter({ hasText: /^1 usuário para/ }).waitFor();
      const pendingText = await Row(page, pending).innerText();
      assert.match(pendingText, /Não confirmado/);
      assert.match(pendingText, /Nunca acessou/);
      assert.match(pendingText, /Universidade Estadual/);

      await search.fill("");
      await page.getByLabel("Tipo de usuário").selectOption("Superadmin");
      await page.getByRole("status").filter({ hasText: /do tipo Superadmin\.$/ }).waitFor();
      const roles = await page.getByRole("table", { name: "Usuários do sistema" }).locator("tbody tr").allInnerTexts();
      assert.ok(roles.length > 0);
      assert.ok(roles.every((row) => row.includes("Superadmin")), "only Superadmins are listed");

      await page.getByLabel("Tipo de usuário").selectOption("");
      const pagination = page.getByRole("navigation", { name: "Paginação" });
      await pagination.getByText(/página 1 de \d+/).waitFor();
      assert.equal(await pagination.getByRole("button", { name: "Anterior" }).isDisabled(), true);

      assert.deepEqual(errors, []);
      await context.close();
    });

    test("quem não é Superadmin não vê a página", async () => {
      const { page, context, errors } = await OpenPage(viewport);
      await LoginAs(page, "admin");
      await page.goto(`${WEB}/dashboard/global/users`);
      await page.getByText("Você não tem permissão para acessar esta página.").waitFor();
      assert.equal(await page.getByRole("table", { name: "Usuários do sistema" }).count(), 0);
      assert.deepEqual(errors, []);
      await context.close();
    });
  });
}
