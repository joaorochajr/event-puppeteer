/**
 * Event Review page of an organization (Moderator+): the events the AI review
 * (DeepSeek) flagged or could not check, waiting for a person. Approving
 * publishes the event at once; rejecting (after a confirmation) keeps it off
 * the feed and the kiosks for good, unless its author changes it, which sends
 * it back here. An event someone else decided meanwhile (409) leaves the
 * queue with a note. The API leaves out the person's own events.
 *
 * @module
 */

"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiErrorMessage, type ApiResult } from "@/lib/api/client";
import type { EventReviewItem } from "@/lib/api/schemas";
import { Err, Ok } from "@/lib/result";
import { Freshness } from "@/lib/query/options";
import { LoadedQuery } from "@/lib/query/loaded";
import { useLoaded } from "@/lib/query/useLoaded";
import { feedQuery } from "@/lib/query/queries";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorAlert, LoadingMessage, StatusMessage } from "@/components/ui/Feedback";
import { SectionDenialFor, SelectOrgNotice, useDashboard } from "../DashboardContext";
import { AccessNotice } from "../global/AccessNotice";
import { EventReviewList } from "./EventReviewList";

/** The organization's events waiting in Event Review, as the page lists them. */
export const eventReviewQuery = (orgId: string) =>
  LoadedQuery(["dashboard", "event-reviews", orgId], async () => {
    const result = await api.moderation.eventReviews(orgId);
    return result.ok ? Ok(result.value) : Err(`Não foi possível carregar os eventos em revisão. ${ApiErrorMessage(result.error)}`);
  }, Freshness.live);

/** Whether someone else already decided the event (409). */
function AlreadyDecided(result: ApiResult<unknown>): boolean {
  return !result.ok && result.error.kind === "http" && result.error.status === 409;
}

/** The page, guarded by the section rules. */
export function DashboardEventReviewsContainer() {
  const { user, orgId } = useDashboard();
  const denial = SectionDenialFor("event-reviews", user, orgId);
  if (denial !== null) return <AccessNotice denial={denial} />;
  if (orgId === null) return <SelectOrgNotice />;
  return <OrganizationQueue key={orgId} orgId={orgId} />;
}

/** The queue of one organization; remounted when the organization changes. */
function OrganizationQueue({ orgId }: { orgId: string }) {
  const client = useQueryClient();
  const loaded = useLoaded(eventReviewQuery(orgId));
  const items = loaded.result;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<EventReviewItem | null>(null);
  const [dialogError, setDialogError] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const drop = (item: EventReviewItem) => loaded.update((list) => list.filter((i) => i.event.id !== item.event.id));

  /** The feed and the event's page show what a decision changes. */
  const changed = (item: EventReviewItem) => {
    void client.invalidateQueries({ queryKey: feedQuery(orgId).queryKey });
    client.removeQueries({ queryKey: ["event"], predicate: (query) => query.queryKey[2] === item.event.id });
  };

  const approve = async (item: EventReviewItem) => {
    setStatus("");
    setError("");
    setBusyId(item.event.id);
    const result = await api.moderation.approveEvent(orgId, item.event.id);
    setBusyId(null);
    if (AlreadyDecided(result)) {
      drop(item);
      return setStatus(`“${item.event.title}” já tinha sido analisado por outra pessoa.`);
    }
    if (!result.ok) return setError(`Não foi possível aprovar o evento. ${ApiErrorMessage(result.error)}`);
    drop(item);
    changed(item);
    setStatus(`“${item.event.title}” aprovado: agora aparece no mural e nos totens.`);
  };

  const reject = async () => {
    if (rejecting === null) return;
    const item = rejecting;
    setDialogError("");
    setBusyId(item.event.id);
    const result = await api.moderation.rejectEvent(orgId, item.event.id);
    setBusyId(null);
    if (AlreadyDecided(result)) {
      drop(item);
      setRejecting(null);
      return setStatus(`“${item.event.title}” já tinha sido analisado por outra pessoa.`);
    }
    if (!result.ok) return setDialogError(`Não foi possível recusar o evento. ${ApiErrorMessage(result.error)}`);
    drop(item);
    changed(item);
    setRejecting(null);
    setStatus(`“${item.event.title}” recusado: não será exibido.`);
  };

  if (items === null) return <LoadingMessage>Carregando eventos em revisão...</LoadingMessage>;
  if (!items.ok) {
    return (
      <div className="column gap-3">
        <ErrorAlert>{items.error}</ErrorAlert>
        <button type="button" onClick={loaded.reload} className="button self-start">Tentar de novo</button>
      </div>
    );
  }

  return (
    <div className="column gap-4">
      <StatusMessage>{status}</StatusMessage>
      <ErrorAlert>{error}</ErrorAlert>
      <EventReviewList
        items={items.value}
        busyId={busyId}
        onApprove={(item) => void approve(item)}
        onReject={(item) => { setStatus(""); setError(""); setDialogError(""); setRejecting(item); }}
      />
      <ConfirmDialog
        isOpen={rejecting !== null}
        title="Recusar este evento?"
        confirmLabel="Sim, recusar"
        danger
        busy={busyId !== null}
        error={dialogError}
        onConfirm={() => void reject()}
        onCancel={() => setRejecting(null)}
      >
        {rejecting !== null && (
          <p>
            “{rejecting.event.title}” não vai aparecer no mural nem nos totens. Quem publicou continua vendo o evento como recusado
            e, se editá-lo, ele volta para esta fila. A decisão fica registrada na auditoria.
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
