/**
 * The event editor's draft against the real API: what is typed on
 * `/eventos/novo`, and the step being filled in, survive a reload (an
 * accidental close); the draft is removed only once the event is created, so
 * the editor opens empty afterwards. Desktop and phone.
 *
 * @module
 */

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { Api, CloseBrowser, DaysFromToday, LoginAs, OpenPage, State, WEB, type ViewportName } from "../support.ts";
import { AssertNoSideScroll } from "./dashboard-shell-support.ts";

after(CloseBrowser);

/** Prefix of the `localStorage` keys that hold event drafts. */
const DRAFT_KEY_PREFIX = "puppet-show:event-draft:";

/** The `localStorage` keys of every event draft the page holds. */
async function DraftKeys(page: Page): Promise<string[]> {
  return page.evaluate((prefix) => Object.keys(window.localStorage).filter((key) => key.startsWith(prefix)), DRAFT_KEY_PREFIX);
}

/** Titles of the member's own events in orgA, straight from the API. */
async function MyTitles(): Promise<string[]> {
  const { orgA } = await State();
  const events = await Api("member", "GET", `/organizations/${orgA.id}/events/mine`);
  assert.ok(Array.isArray(events));
  return (events as Array<{ title: string }>).map((event) => event.title);
}

for (const viewport of ["desktop", "mobile"] as const satisfies readonly ViewportName[]) {
  describe(`Painel: rascunho do editor de eventos (${viewport})`, () => {
    test("guarda campos e etapa ao recarregar e apaga o rascunho só ao publicar", async () => {
      const { page, context, errors } = await OpenPage(viewport);
      const title = `Rascunho ${viewport} ${Date.now().toString(36)}`;
      const date = DaysFromToday(3);
      await LoginAs(page, "member");
      await page.goto(`${WEB}/eventos/novo`);
      await page.getByRole("heading", { name: /Etapa 1 de 3/ }).waitFor();
      assert.deepEqual(await DraftKeys(page), [], "opening the editor saves nothing");

      await page.getByLabel("Nome do evento").fill(title);
      await page.getByLabel("Descrição").fill("Mostra de projetos com robôs, drones e oficinas abertas.");
      await page.getByLabel("Local", { exact: true }).fill("Pavilhão de Aulas 3");
      await page.getByRole("button", { name: "Avançar" }).click();
      await page.getByRole("heading", { name: /Etapa 2 de 3/ }).waitFor();
      await page.getByLabel("Data", { exact: true }).fill(date);
      await page.getByLabel("Início (opcional)").fill("14:00");

      const keys = await DraftKeys(page);
      assert.equal(keys.length, 1);
      assert.ok(keys[0].endsWith(`:${(await State()).orgA.id}`));

      await page.reload();
      await page.getByRole("heading", { name: /Etapa 2 de 3/ }).waitFor();
      assert.equal(await page.getByLabel("Data", { exact: true }).inputValue(), date);
      assert.equal(await page.getByLabel("Início (opcional)").inputValue(), "14:00");
      await page.getByRole("button", { name: "Voltar" }).click();
      await page.getByRole("heading", { name: /Etapa 1 de 3/ }).waitFor();
      assert.equal(await page.getByLabel("Nome do evento").inputValue(), title);

      await page.getByRole("button", { name: "Avançar" }).click();
      await page.getByRole("heading", { name: /Etapa 2 de 3/ }).waitFor();
      await page.getByRole("button", { name: "Avançar" }).click();
      await page.getByRole("heading", { name: /Etapa 3 de 3/ }).waitFor();
      await page.reload();
      await page.getByRole("heading", { name: /Etapa 3 de 3/ }).waitFor();
      await AssertNoSideScroll(page, viewport);

      await page.getByRole("button", { name: "Publicar evento" }).click();
      await page.waitForURL((url) => url.pathname.startsWith("/eventos/") && url.pathname !== "/eventos/novo");
      await page.getByRole("heading", { name: title }).waitFor();
      assert.ok((await MyTitles()).includes(title));
      assert.deepEqual(await DraftKeys(page), []);

      await page.goto(`${WEB}/eventos/novo`);
      await page.getByRole("heading", { name: /Etapa 1 de 3/ }).waitFor();
      assert.equal(await page.getByLabel("Nome do evento").inputValue(), "");

      assert.deepEqual(errors, []);
      await context.close();
    });

    test("mantém o aviso de rascunho ilegível enquanto a pessoa preenche", async () => {
      const { page, context, errors } = await OpenPage(viewport);
      await LoginAs(page, "member");
      await page.goto(`${WEB}/eventos/novo`);
      await page.getByLabel("Nome do evento").fill("Rascunho a corromper");
      const keys = await DraftKeys(page);
      assert.equal(keys.length, 1);
      await page.evaluate((key) => window.localStorage.setItem(key, "{"), keys[0]);
      await page.reload();
      await page.getByText(/estava ilegível e foi ignorado/).waitFor();
      assert.equal(await page.evaluate((key) => window.localStorage.getItem(key), keys[0]), "{", "opening the editor keeps what was stored");
      await page.getByLabel("Nome do evento").fill("Outro título");
      assert.ok(await page.getByText(/estava ilegível e foi ignorado/).isVisible());
      assert.deepEqual(errors, []);
      await context.close();
    });
  });
}
