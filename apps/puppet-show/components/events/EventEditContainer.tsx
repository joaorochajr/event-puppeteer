/**
 * The `/eventos/<id>/editar` screen: loads the event and, for its creator or a
 * Superadmin, the event editor filled with it. Saving replaces what the event
 * says and goes back to its page; the banner stays on that page.
 *
 * Anonymous visitors go to the login page and come back here. No draft is
 * kept while editing: the event itself is the saved state.
 *
 * @module
 */

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { EventForm } from "@/components/forms/EventForm";
import { CatalogGate, ReadPosition, useEventEditorCatalog } from "@/components/forms/containers/EventFormContainer";
import { ErrorAlert, LoadingMessage } from "@/components/ui/Feedback";
import { useAuth } from "@/hooks/useAuth";
import { FeedOrgId } from "@/hooks/useEvents";
import { api, ApiErrorMessage } from "@/lib/api/client";
import type { CreateEventInput, UpdateEventInput } from "@/lib/api/schemas";
import { MISSING_ORG_MESSAGE } from "@/lib/api/session";
import { eventQuery, feedQuery, ownEventsKey } from "@/lib/query/queries";
import { useApiQuery } from "@/lib/query/useApiQuery";
import { TodayInBrazil } from "@/utils/date";
import { EventToFormData } from "@/utils/validation/EventValidation";
import { CanChangeEvent, UNAVAILABLE_MESSAGE } from "./EventDetailsContainer";

/** Said to someone who is neither the event's creator nor a Superadmin. */
export const CANNOT_EDIT_MESSAGE = "Só quem criou o evento e os Superadmins podem editá-lo.";

/** The editor's body without `isHidden`, which an edit doesn't change. */
function WithoutVisibility({ title, description, location, latitude, longitude, schedule, tags, links }: CreateEventInput): UpdateEventInput {
  return {
    title, description, location, schedule, tags, links,
    ...(latitude !== undefined && longitude !== undefined ? { latitude, longitude } : {}),
  };
}

/** Props of {@link EventEditContainer}. */
export type EventEditContainerProps = {
  eventId: string;
};

/** Session check, permission check and the editor. */
export function EventEditContainer({ eventId }: EventEditContainerProps) {
  const router = useRouter();
  const client = useQueryClient();
  const { state: auth, user } = useAuth();
  const orgId = FeedOrgId(user);
  const scope = orgId === null ? "" : orgId;
  const eventPath = `/eventos/${encodeURIComponent(eventId)}`;
  const [today] = useState(TodayInBrazil);
  const event = useApiQuery(eventQuery(scope, eventId), { enabled: auth.status === "authenticated" && orgId !== null });
  const catalog = useEventEditorCatalog();
  const [busy, setBusy] = useState(false);
  const [generalError, setGeneralError] = useState("");

  useEffect(() => {
    if (auth.status === "anonymous") router.replace(`/entrar?redirect=${encodeURIComponent(`${eventPath}/editar`)}`);
  }, [auth.status, router, eventPath]);

  if (auth.status === "loading") return <LoadingMessage>Verificando sua sessão...</LoadingMessage>;
  if (auth.status === "error") return <ErrorAlert>{auth.message}</ErrorAlert>;
  if (auth.status === "anonymous") return <LoadingMessage>Redirecionando para o login...</LoadingMessage>;
  if (orgId === null) return <ErrorAlert>{MISSING_ORG_MESSAGE}</ErrorAlert>;

  if (event.value === null) {
    if (event.error === null) return <LoadingMessage>Carregando o evento...</LoadingMessage>;
    const notFound = event.error.kind === "http" && event.error.status === 404;
    return <ErrorAlert>{notFound ? UNAVAILABLE_MESSAGE : `Não foi possível carregar o evento. ${ApiErrorMessage(event.error)}`}</ErrorAlert>;
  }
  if (!CanChangeEvent(user, event.value.creatorId)) {
    return (
      <div className="column gap-3">
        <ErrorAlert>{CANNOT_EDIT_MESSAGE}</ErrorAlert>
        <Link href={eventPath} className="button self-start focus-ring">Voltar ao evento</Link>
      </div>
    );
  }
  if (catalog.tags.value === null || catalog.linkLabels.value === null) return <CatalogGate catalog={catalog} />;

  const initial = EventToFormData(event.value, catalog.tags.value);
  if (!initial.ok) return <ErrorAlert>Não foi possível abrir o evento no editor. {initial.error}</ErrorAlert>;
  const keptDates = event.value.schedule.map((day) => day.date);

  async function save(input: CreateEventInput) {
    setBusy(true);
    setGeneralError("");
    const saved = await api.events.update(scope, eventId, WithoutVisibility(input));
    if (!saved.ok) {
      setBusy(false);
      setGeneralError(`Não foi possível salvar as alterações. ${ApiErrorMessage(saved.error)}`);
      return;
    }
    await client.invalidateQueries({ queryKey: eventQuery(scope, eventId).queryKey });
    void client.invalidateQueries({ queryKey: feedQuery(scope).queryKey });
    void client.invalidateQueries({ queryKey: ownEventsKey(scope) });
    router.push(eventPath);
  }

  return (
    <EventForm
      mode="edit"
      keptDates={keptDates}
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
