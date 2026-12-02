/**
 * Editing an event against the real API: its creator finds "Editar evento" at
 * the top of the event's page, changes what it says (title, coordinates removed,
 * a day's program, one more day) and is taken back to the page with the
 * changes; a Superadmin edits someone else's event; anyone else sees no button
 * and is refused at the edit address. Desktop and phone.
 *
 * @module
 */

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { Api, CloseBrowser, CreateEvent, DaysFromToday, LoginAs, OpenPage, State, WEB, type ViewportName } from "../support.ts";
import { AssertNoSideScroll } from "./dashboard-shell-support.ts";

after(CloseBrowser);

/** Shape of an event as the API returns it, as far as these specs look at it. */
type ApiEvent = {
  title: string;
  description: string;
  latitude?: number;
  longitude?: number;
  schedule: Array<{ date: string; startTime?: string; endTime?: string; description?: string }>;
  links: Array<{ labelId: string; url: string }>;
};

/** A title no other test uses. */
function UniqueTitle(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}`;
}

/** An event of orgA created by the member, with coordinates, a day's program and a link. */
async function MembersEvent(title: string): Promise<{ id: string; orgId: string }> {
  const { orgA } = await State();
  const labels = await Api(null, "GET", "/link-labels");
  assert.ok(Array.isArray(labels) && labels.length > 0, "the e2e stack has link labels");
  const id = await CreateEvent("member", orgA.id, title, {
    latitude: -12.2,
    longitude: -38.97,
    schedule: [{ date: DaysFromToday(3), startTime: "09:00", description: "Abertura" }],
    links: [{ labelId: (labels[0] as { id: string }).id, url: "https://example.org/original" }],
  });
  return { id, orgId: orgA.id };
}

/** The event straight from the API, as the member sees it. */
async function Read(orgId: string, id: string): Promise<ApiEvent> {
  return await Api("member", "GET", `/organizations/${orgId}/events/${id}`) as ApiEvent;
}

/** Opens the event's page and follows "Editar evento", which must be on screen without scrolling. */
async function OpenEditor(page: Page, id: string): Promise<void> {
  await page.goto(`${WEB}/eventos/${id}`);
  const edit = page.getByRole("link", { name: "Editar evento" });
  await edit.waitFor();
  assert.ok(await edit.evaluate((element) => element.getBoundingClientRect().bottom <= window.innerHeight), "Editar evento shows without scrolling");
  await edit.click();
  await page.waitForURL((url) => url.pathname === `/eventos/${id}/editar`);
  await page.getByRole("heading", { name: /Etapa 1 de 3/ }).waitFor();
}

for (const viewport of ["desktop", "mobile"] as const satisfies readonly ViewportName[]) {
  describe(`Edição de evento (${viewport})`, () => {
    test("quem criou edita pelo botão da página e volta para o evento com as mudanças", async () => {
      const title = UniqueTitle("Mostra para editar");
      const { id, orgId } = await MembersEvent(title);
      const { page, context, errors } = await OpenPage(viewport);
      await LoginAs(page, "member");
      await OpenEditor(page, id);

      assert.equal(await page.getByLabel("Nome do evento").inputValue(), title);
      assert.equal(await page.getByLabel("Latitude").inputValue(), "-12.2");
      const newTitle = `${title} (editado)`;
      await page.getByLabel("Nome do evento").fill(newTitle);
      await page.getByLabel("Latitude").fill("");
      await page.getByLabel("Longitude").fill("");
      await page.getByRole("button", { name: "Avançar" }).click();
      await page.getByRole("heading", { name: /Etapa 2 de 3/ }).waitFor();

      assert.equal(await page.getByLabel("Atividades do dia (opcional)").inputValue(), "Abertura");
      await page.getByLabel("Atividades do dia (opcional)").fill("Abertura e palestra de boas-vindas");
      await page.getByRole("button", { name: "Adicionar dia" }).click();
      await page.getByLabel("Data", { exact: true }).nth(1).fill(DaysFromToday(4));
      await page.getByRole("button", { name: "Avançar" }).click();
      await page.getByRole("heading", { name: /Etapa 3 de 3/ }).waitFor();
      await page.getByText(/O banner é trocado na página do evento/).waitFor();
      await AssertNoSideScroll(page, viewport);
      await page.getByRole("button", { name: "Salvar alterações" }).click();

      await page.waitForURL((url) => url.pathname === `/eventos/${id}`);
      await page.getByRole("heading", { name: newTitle, level: 1 }).waitFor();
      await page.getByText("Abertura e palestra de boas-vindas").waitFor();

      const saved = await Read(orgId, id);
      assert.equal(saved.title, newTitle);
      assert.equal(saved.latitude, undefined);
      assert.equal(saved.longitude, undefined);
      assert.deepEqual(saved.schedule.map(({ date, startTime, description }) => ({ date, startTime, description })), [
        { date: DaysFromToday(3), startTime: "09:00", description: "Abertura e palestra de boas-vindas" },
        { date: DaysFromToday(4), startTime: undefined, description: undefined },
      ]);
      assert.deepEqual(saved.links.map((link) => link.url), ["https://example.org/original"]);
      assert.deepEqual(errors, []);
      await context.close();
    });

    test("o Superadmin edita o evento de outra pessoa", async () => {
      const title = UniqueTitle("Evento de outra pessoa");
      const { id, orgId } = await MembersEvent(title);
      const { page, context, errors } = await OpenPage(viewport);
      await LoginAs(page, "superadmin");
      await OpenEditor(page, id);
      await page.getByLabel("Descrição").fill("Descrição corrigida pela administração do sistema.");
      await page.getByRole("button", { name: "Avançar" }).click();
      await page.getByRole("button", { name: "Avançar" }).click();
      await page.getByRole("button", { name: "Salvar alterações" }).click();

      await page.waitForURL((url) => url.pathname === `/eventos/${id}`);
      await page.getByText("Descrição corrigida pela administração do sistema.").waitFor();
      assert.equal((await Read(orgId, id)).description, "Descrição corrigida pela administração do sistema.");
      assert.deepEqual(errors, []);
      await context.close();
    });

    test("quem não criou nem é Superadmin não vê o botão e não edita pelo endereço", async () => {
      const { id } = await MembersEvent(UniqueTitle("Evento alheio"));
      const { page, context, errors } = await OpenPage(viewport);
      await LoginAs(page, "admin");
      await page.goto(`${WEB}/eventos/${id}`);
      await page.getByRole("heading", { level: 1 }).waitFor();
      assert.equal(await page.getByRole("link", { name: "Editar evento" }).count(), 0);

      await page.goto(`${WEB}/eventos/${id}/editar`);
      await page.getByText("Só quem criou o evento e os Superadmins podem editá-lo.").waitFor();
      assert.equal(await page.getByRole("button", { name: "Salvar alterações" }).count(), 0);
      assert.deepEqual(errors, []);
      await context.close();
    });
  });
}
