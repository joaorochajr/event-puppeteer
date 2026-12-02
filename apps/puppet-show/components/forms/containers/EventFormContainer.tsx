/**
 * Connects the {@link EventForm} to the API: loads the tag and link-label
 * catalogs, creates free-form tags, reads the device position, publishes the
 * event in the given organization and then uploads its banner.
 *
 * The banner can only be uploaded once the event exists. When that upload
 * fails the event is already published: the person is told so (and that the
 * banner can be sent again from the event's page) before moving on.
 *
 * What is typed is kept as a draft in `localStorage` (see
 * {@link ReadEventDraft}) and loaded when the editor opens again; the draft is
 * removed only once the API has created the event.
 *
 * Used by the dashboard (inside the organization being managed) and by
 * `/eventos/novo` (the person's own organization).
 *
 * @module
 */

"use client";

import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { EMPTY_EVENT_DRAFT, EventForm } from "../EventForm";
import { ClearEventDraft, DraftErrorMessage, EncodeBanner, type EncodedBanner, type EventDraft, ReadEventDraft, SaveEventDraft } from "../EventDraftStorage";
import type { Coordinates } from "../EventFormBasics";
import { ErrorAlert, LoadingMessage } from "@/components/ui/Feedback";
import { api, ApiErrorMessage } from "@/lib/api/client";
import type { CreateEventInput, Event, Tag } from "@/lib/api/schemas";
import { feedQuery, linkLabelsQuery, ownEventsKey, tagsQuery } from "@/lib/query/queries";
import { useApiQuery } from "@/lib/query/useApiQuery";
import { Err, Ok, type Result } from "@/lib/result";
import { TodayInBrazil } from "@/utils/date";

/** Props of {@link EventFormContainer}. */
export type EventFormContainerProps = {
  /** The person writing, who owns the draft. */
  userId: string;
  /** Organization the event is published in. */
  orgId: string;
  /** Called with the event the API created. */
  onCreated: (event: Event) => void;
  /** Shows a "Cancelar" button when given. */
  onCancel?: () => void;
};

/** Message for each way the browser can fail to give a position. */
function GeolocationMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED)
    return "Permissão de localização negada. Autorize o acesso à localização nas configurações do navegador (ele só é oferecido em endereços https) ou digite as coordenadas.";
  if (error.code === error.POSITION_UNAVAILABLE)
    return "O dispositivo não conseguiu determinar sua localização. Tente de novo ou digite as coordenadas.";
  if (error.code === error.TIMEOUT)
    return "A localização demorou demais para chegar. Tente de novo ou digite as coordenadas.";
  return `Não foi possível obter a localização: ${error.message}`;
}

/** Asks the browser for the device position. */
export function ReadPosition(): Promise<Result<Coordinates, string>> {
  if (!("geolocation" in navigator))
    return Promise.resolve(Err("Este navegador não informa a localização. Digite as coordenadas."));

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(Ok({ latitude: position.coords.latitude, longitude: position.coords.longitude })),
      (error) => resolve(Err(GeolocationMessage(error))),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  });
}

/**
 * What both the creation and the edit editors need from the API: the tag and
 * link-label catalogs, a way to load them again, and the creation of free-form
 * tags (kept in the shared catalog cache).
 */
export function useEventEditorCatalog() {
  const client = useQueryClient();
  const tags = useApiQuery(tagsQuery());
  const linkLabels = useApiQuery(linkLabelsQuery());

  function reloadCatalog() {
    tags.refetch();
    linkLabels.refetch();
  }

  /** Adds `tag` to the catalog the form offers (and every other screen), unless it's already there. */
  function remember(tag: Tag) {
    client.setQueryData(tagsQuery().queryKey, (current) => {
      if (current === undefined || !current.ok || current.value.some((known) => known.id === tag.id)) return current;
      return Ok([...current.value, tag]);
    });
  }

  async function createTag(name: string): Promise<Result<Tag, string>> {
    const created = await api.tags.create(name, false);
    if (created.ok) {
      remember(created.value);
      return Ok(created.value);
    }
    if (created.error.kind !== "http" || created.error.status !== 409)
      return Err(`Não foi possível criar a tag. ${ApiErrorMessage(created.error)}`);

    const all = await api.tags.list();
    if (!all.ok) return Err(`A tag já existe, mas não foi possível carregá-la. ${ApiErrorMessage(all.error)}`);
    client.setQueryData(tagsQuery().queryKey, Ok(all.value));

    const wanted = name.trim().toLocaleLowerCase("pt-BR");
    const existing = all.value.find((tag) => tag.name.trim().toLocaleLowerCase("pt-BR") === wanted);
    if (existing === undefined)
      return Err("O servidor diz que essa tag já existe, mas ela não aparece na lista de tags. Tente outro nome.");
    return Ok(existing);
  }

  return { tags, linkLabels, reloadCatalog, createTag };
}

/** The message while the catalogs load or why they failed, with a retry; `null` once both are there. */
export function CatalogGate({ catalog }: { catalog: ReturnType<typeof useEventEditorCatalog> }) {
  const { tags, linkLabels, reloadCatalog } = catalog;
  if (tags.value !== null && linkLabels.value !== null) return null;
  const message = tags.error !== null
    ? `Não foi possível carregar as tags. ${ApiErrorMessage(tags.error)}`
    : linkLabels.error !== null
      ? `Não foi possível carregar os tipos de link. ${ApiErrorMessage(linkLabels.error)}`
      : null;
  if (message === null) return <LoadingMessage>Carregando tags e tipos de link...</LoadingMessage>;
  return (
    <div className="column gap-3">
      <ErrorAlert>{message}</ErrorAlert>
      <button type="button" onClick={reloadCatalog} className="button self-start">Tentar de novo</button>
    </div>
  );
}

/** The event editor wired to the API. */
export function EventFormContainer({ userId, orgId, onCreated, onCancel }: EventFormContainerProps) {
  const [today] = useState(TodayInBrazil);
  const client = useQueryClient();
  const catalog = useEventEditorCatalog();
  const { tags, linkLabels, createTag } = catalog;
  const [busy, setBusy] = useState(false);
  const [generalError, setGeneralError] = useState("");
  /** The event once published with something left to tell the person (banner not sent, draft not removed). */
  const [published, setPublished] = useState<{ event: Event; problems: string[] } | null>(null);
  /**
   * The draft the form starts with, and why it couldn't be read. Read while
   * rendering: this container only renders in the browser, after the session loads.
   */
  const [loaded] = useState(() => {
    const draft = ReadEventDraft({ userId, orgId });
    if (!draft.ok) return { draft: EMPTY_EVENT_DRAFT, notice: DraftErrorMessage(draft.error) };
    return { draft: draft.value === null ? EMPTY_EVENT_DRAFT : draft.value, notice: "" };
  });
  /** Why the draft can't be kept; empty when all is well. Saving never clears `loaded.notice`. */
  const [saveNotice, setSaveNotice] = useState("");
  /** The banner as last encoded for the draft, so it isn't encoded again on every keystroke. */
  const encodedBanner = useRef<EncodedBanner | null>(null);
  /** Counts saves, so an older one that finishes encoding late writes nothing. */
  const saveCount = useRef(0);
  /** Set once the event is created, so no save in flight brings the draft back. */
  const created = useRef(false);

  const saveDraft = useCallback(async (draft: EventDraft) => {
    if (created.current) return;
    const scope = { userId, orgId };
    saveCount.current += 1;
    const count = saveCount.current;
    const { banner } = draft.data;
    const encoded = banner === null ? Ok(null) : await EncodeBanner(banner, encodedBanner.current);
    if (count !== saveCount.current || created.current) return;
    if (encoded.ok) {
      encodedBanner.current = encoded.value;
      const saved = SaveEventDraft(scope, draft, encoded.value);
      if (saved.ok) return setSaveNotice("");
      if (encoded.value === null) return setSaveNotice(DraftErrorMessage(saved.error));
    }
    const textSaved = SaveEventDraft(scope, draft, null);
    if (!textSaved.ok) return setSaveNotice(DraftErrorMessage(textSaved.error));
    setSaveNotice(DraftErrorMessage(encoded.ok ? { kind: "banner-too-large" } : encoded.error));
  }, [userId, orgId]);

  /** Marks the event as created and drops its draft; says why when it couldn't be dropped. */
  function forgetDraft(): string[] {
    created.current = true;
    const cleared = ClearEventDraft({ userId, orgId });
    return cleared.ok ? [] : [DraftErrorMessage(cleared.error)];
  }

  async function submit(input: CreateEventInput, banner: Blob | null) {
    setBusy(true);
    setGeneralError("");
    const created = await api.events.create(orgId, input);
    if (!created.ok) {
      setBusy(false);
      setGeneralError(`Não foi possível publicar o evento. ${ApiErrorMessage(created.error)}`);
      return;
    }
    const problems = forgetDraft();
    if (banner !== null) {
      const uploaded = await api.images.uploadBanner(orgId, created.value.id, banner);
      if (!uploaded.ok)
        problems.unshift(`O banner não pôde ser enviado. ${ApiErrorMessage(uploaded.error)} Você pode enviar o banner de novo na página do evento.`);
    }
    setBusy(false);
    void client.invalidateQueries({ queryKey: feedQuery(orgId).queryKey });
    void client.invalidateQueries({ queryKey: ownEventsKey(orgId) });
    if (problems.length > 0) {
      setPublished({ event: created.value, problems });
      return;
    }
    onCreated(created.value);
  }

  if (published !== null) {
    return (
      <div className="column gap-3">
        <ErrorAlert>O evento foi publicado. {published.problems.join(" ")}</ErrorAlert>
        <button type="button" onClick={() => onCreated(published.event)} className="button self-start">Continuar</button>
      </div>
    );
  }

  if (tags.value === null || linkLabels.value === null) return <CatalogGate catalog={catalog} />;

  return (
    <div className="column gap-3">
      {loaded.notice !== "" && <ErrorAlert>{loaded.notice}</ErrorAlert>}
      {saveNotice !== "" && <ErrorAlert>{saveNotice}</ErrorAlert>}
      <EventForm
        mode="create"
        keptDates={[]}
        initialData={loaded.draft.data}
        initialStep={loaded.draft.step}
        onDraftChange={saveDraft}
        tags={tags.value}
        linkLabels={linkLabels.value}
        today={today}
        busy={busy}
        generalError={generalError}
        onSubmit={submit}
        onCancel={onCancel}
        onCreateTag={createTag}
        onLocate={ReadPosition}
      />
    </div>
  );
}
