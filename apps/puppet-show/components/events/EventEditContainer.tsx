/**
 * The `/eventos/<id>/editar` screen: loads the event and, for its creator or a
 * Superadmin, the event editor filled with it. Saving replaces what the event
 * says and goes back to its page; the banner stays on that page.
 *
 * Anonymous visitors go to the login page and come back here. No draft is
 * kept while editing: the event itself is the saved state. The event is read
 * from the API when the editor opens (never from the cache), and saving is
 * refused when someone else changed it meanwhile.
 *
 * @module
 */

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { EventForm } from "@/components/forms/EventForm";
import { CatalogGate, ReadPosition, useEventEditorCatalog } from "@/components/forms/containers/EventEditorCatalog";
import { ErrorAlert, LoadingMessage } from "@/components/ui/Feedback";
import { useAuth } from "@/hooks/useAuth";
import { FeedOrgId } from "@/hooks/useEvents";
import { api, type ApiError, ApiErrorMessage } from "@/lib/api/client";
import type { EventWithVotes, UpdateEventInput } from "@/lib/api/schemas";
import { MISSING_ORG_MESSAGE } from "@/lib/api/session";
import { eventQuery, feedQuery, ownEventsKey } from "@/lib/query/queries";
import { EventEditPath, EventPath } from "@/lib/eventPath";
import type { Result } from "@/lib/result";
import { TodayInBrazil } from "@/utils/date";
import { ContentOf, EventToFormData } from "@/utils/validation/EventValidation";
import { CanChangeEvent, UNAVAILABLE_MESSAGE } from "./EventDetailsContainer";

/** Said to someone who is neither the event's creator nor a Superadmin. */
export const CANNOT_EDIT_MESSAGE = "Só quem criou o evento e os Superadmins podem editá-lo.";

/** Said when the event changed after the editor was opened. */
export const EVENT_CHANGED_MESSAGE =
  "Este evento foi alterado depois que você abriu o editor, e suas mudanças não foram salvas. Copie o que precisar e recarregue a página para editar a versão atual.";

/** Props of {@link EventEditContainer}. */
export type EventEditContainerProps = {
  eventId: string;
  /** Organization named in the address; `null` for the viewer's feed organization. */
  orgId: string | null;
};

/** Session check, loading and permission check. */
export function EventEditContainer({ eventId, orgId }: EventEditContainerProps) {
  const router = useRouter();
  const { state: auth, user } = useAuth();
  const scope = orgId !== null ? orgId : FeedOrgId(user);
  const eventPath = EventPath({ id: eventId, orgId });
  const editPath = EventEditPath({ id: eventId, orgId });
  const [opened, setOpened] = useState<Result<EventWithVotes, ApiError> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (auth.status === "anonymous") router.replace(`/entrar?redirect=${encodeURIComponent(editPath)}`);
  }, [auth.status, router, editPath]);

  const authenticated = auth.status === "authenticated";
  useEffect(() => {
    if (!authenticated || scope === null) return;
    let current = true;
    void api.events.get(scope, eventId).then((answer) => { if (current) setOpened(answer); });
    return () => { current = false; };
  }, [authenticated, scope, eventId, attempt]);

  if (auth.status === "loading") return <LoadingMessage>Verificando sua sessão...</LoadingMessage>;
  if (auth.status === "error") return <ErrorAlert>{auth.message}</ErrorAlert>;
  if (auth.status === "anonymous") return <LoadingMessage>Redirecionando para o login...</LoadingMessage>;
  if (scope === null) return <ErrorAlert>{MISSING_ORG_MESSAGE}</ErrorAlert>;
  if (opened === null) return <LoadingMessage>Carregando o evento...</LoadingMessage>;

  if (!opened.ok) {
    const notFound = opened.error.kind === "http" && opened.error.status === 404;
    return (
      <div className="column gap-3">
        <ErrorAlert>{notFound ? UNAVAILABLE_MESSAGE : `Não foi possível carregar o evento. ${ApiErrorMessage(opened.error)}`}</ErrorAlert>
        <button type="button" onClick={() => { setOpened(null); setAttempt((count) => count + 1); }} className="button self-start">Tentar de novo</button>
      </div>
    );
  }
  if (!CanChangeEvent(user, opened.value.creatorId)) {
    return (
      <div className="column gap-3">
        <ErrorAlert>{CANNOT_EDIT_MESSAGE}</ErrorAlert>
        <Link href={eventPath} className="button self-start focus-ring">Voltar ao evento</Link>
      </div>
    );
  }
  return <EventEditor event={opened.value} eventPath={eventPath} />;
}

/** The editor, filled with `event` as it was when the screen opened. */
function EventEditor({ event, eventPath }: { event: EventWithVotes; eventPath: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const [today] = useState(TodayInBrazil);
  const catalog = useEventEditorCatalog();
  const [busy, setBusy] = useState(false);
  const [generalError, setGeneralError] = useState("");

  if (catalog.tags.value === null || catalog.linkLabels.value === null) return <CatalogGate catalog={catalog} />;

  const initial = EventToFormData(event, catalog.tags.value);
  if (!initial.ok) return <ErrorAlert>Não foi possível abrir o evento no editor. {initial.error}</ErrorAlert>;

  async function save(content: UpdateEventInput) {
    const org = event.organizationId;
    setBusy(true);
    setGeneralError("");
    const saved = await api.events.update(org, event.id, { ...content, expected: ContentOf(event) });
    if (!saved.ok) {
      setBusy(false);
      const changed = saved.error.kind === "http" && saved.error.status === 409;
      setGeneralError(changed ? EVENT_CHANGED_MESSAGE : `Não foi possível salvar as alterações. ${ApiErrorMessage(saved.error)}`);
      return;
    }
    await client.invalidateQueries({ queryKey: eventQuery(org, event.id).queryKey });
    void client.invalidateQueries({ queryKey: feedQuery(org).queryKey });
    void client.invalidateQueries({ queryKey: ownEventsKey(org) });
    router.push(eventPath);
  }

  return (
    <EventForm
      mode="edit"
      keptDates={event.schedule.map((day) => day.date)}
      initialData={initial.value}
      initialStep={0}
      tags={catalog.tags.value}
      linkLabels={catalog.linkLabels.value}
      today={today}
      busy={busy}
      generalError={generalError}
      onSubmit={save}
      onCancel={() => router.push(eventPath)}
      onCreateTag={catalog.createTag}
      onLocate={ReadPosition}
    />
  );
}
