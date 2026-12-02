/**
 * The footer's "Sobre o projeto" link opens the about page, which names the
 * extension course and the team; the TV display and the dashboard show no footer. Desktop and phone.
 *
 * @module
 */

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { CloseBrowser, LoginAs, OpenPage, WEB, type ViewportName } from "../support.ts";
import { AssertNoSideScroll } from "./dashboard-shell-support.ts";

after(CloseBrowser);

for (const viewport of ["desktop", "mobile"] as const satisfies readonly ViewportName[]) {
  describe(`Página Sobre (${viewport})`, () => {
    test("o rodapé leva à página Sobre", async () => {
      const { page, context, errors } = await OpenPage(viewport);
      await page.goto(`${WEB}/`);
      const link = page.getByRole("contentinfo").getByRole("link", { name: "Sobre o projeto" });
      await link.scrollIntoViewIfNeeded();
      await link.click();
      await page.getByRole("heading", { name: "O campus inteiro num só mural", level: 1 }).waitFor();
      assert.equal(new URL(page.url()).pathname, "/sobre");
      await page.getByText("EXA622 - Extensão I").waitFor();
      for (const name of ["João B. Rocha-Junior", "Daniel Santa Rosa", "Alexandre Caribé", "Gabriel Ribeiro", "Bruno Gabriel"]) {
        await page.getByRole("listitem").filter({ hasText: name }).waitFor();
      }
      await AssertNoSideScroll(page, viewport);
      assert.deepEqual(errors, []);
      await context.close();
    });

    test("a tela da TV não tem rodapé", async () => {
      const { page, context } = await OpenPage(viewport);
      await page.goto(`${WEB}/display`);
      await page.waitForLoadState("networkidle");
      assert.equal(await page.getByRole("contentinfo").count(), 0);
      await context.close();
    });

    test("o painel não tem rodapé", async () => {
      const { page, context } = await OpenPage(viewport);
      await LoginAs(page, "member");
      await page.goto(`${WEB}/dashboard/events`);
      await page.getByRole("heading", { name: "Meus Eventos", level: 1 }).waitFor();
      assert.equal(await page.getByRole("contentinfo").count(), 0);
      await context.close();
    });
  });
}
