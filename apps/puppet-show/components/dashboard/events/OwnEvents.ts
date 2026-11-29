/**
 * How the dashboard's "Meus Eventos" list describes each of the person's events.
 *
 * @module
 */

import type { Event } from "@/lib/api/schemas";
import { HasEnded } from "@/domain/schedule";

/** Where an own event stands. */
export type OwnEventStatus =
  /** Visible on the public pages and not over yet. */
  | "active"
  /** Hidden by moderation (manually or by reports). */
  | "hidden"
  /** Waiting for the moderation: the AI review flagged it or could not check it. */
  | "review"
  /** Refused by the moderation in Event Review: never shown publicly. */
  | "rejected"
  /** Every day of the schedule is over (past its end time). */
  | "past";

/** One row of "Meus Eventos". */
export type OwnEvent = {
  id: string;
  title: string;
  location: string;
  /** Days in date order. */
  days: Array<{ date: string; startTime?: string; endTime?: string }>;
  status: OwnEventStatus;
};

/**
 * Describes an event for the list. What the moderation decided comes first (rejected,
 * hidden, waiting for review), even when the event is over: that is what the person needs
 * to know first.
 *
 * @param today - Today as `YYYY-MM-DD` (in Brazil).
 * @param nowMs - The current instant; when given, an event is "past" from its end time on
 *   (as on the public pages), otherwise once all its days are before `today`.
 */
export function ToOwnEvent(event: Event, today: string, nowMs?: number): OwnEvent {
  const days = [...event.schedule]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date, startTime, endTime }) => ({ date, startTime, endTime }));

  const over = nowMs === undefined ? days.every((day) => day.date < today) : HasEnded(event.schedule, nowMs);
  const status: OwnEventStatus = event.reviewState === "rejected"
    ? "rejected"
    : event.isHidden
      ? "hidden"
      : event.reviewState === "in_review" ? "review" : over ? "past" : "active";

  return { id: event.id, title: event.title, location: event.location, days, status };
}
