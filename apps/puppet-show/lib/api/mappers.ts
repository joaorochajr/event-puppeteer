/**
 * Turns API records into the shapes the public screens draw: feed cards, the
 * event details page and the TV display.
 *
 * Events only carry tag and link-label ids; the public catalogs
 * (`GET /tags`, `GET /link-labels`) give their names. Only system-defined tags
 * are public, so free-form ones never reach a public screen.
 *
 * @module
 */

import type { Event, EventAuthor, EventReviewState, FeedEvent, ImageView, LinkLabel, Tag } from "./schemas";
import type { CardTag, FeedCard } from "@/domain/feed";
import { ShownVoteFor, type PendingVote } from "@/domain/likes";
import { SortedDays, type ScheduleDay } from "@/domain/schedule";
import type { Coordinates } from "@/domain/links";

/** The event's public tags, by name, in the order the event lists them. */
export function PublicTags(event: Pick<Event, "tags">, catalog: readonly Tag[]): CardTag[] {
  const publicById = new Map(catalog.filter((tag) => tag.isSystemDefined).map((tag) => [tag.id, tag.name]));
  const tags: CardTag[] = [];
  for (const { tagId } of event.tags) {
    const name = publicById.get(tagId);
    if (name !== undefined) tags.push({ id: tagId, name });
  }
  return tags;
}

/** The date, times and description of each day, in calendar order. */
function Schedule(event: Pick<Event, "schedule">): ScheduleDay[] {
  return SortedDays(event.schedule).map(({ date, startTime, endTime, description }) => ({
    date,
    ...(startTime !== undefined ? { startTime } : {}),
    ...(endTime !== undefined ? { endTime } : {}),
    ...(description !== undefined ? { description } : {}),
  }));
}

/** What the viewer knows about their own relation to the feed. */
export type ViewerContext = {
  /** Logged-in user's id, `null` for anonymous visitors. */
  viewerId: string | null;
  /** Whether the viewer is a Superadmin, who may delete any event. */
  viewerIsSuperadmin: boolean;
  /** The viewer's confirmed vote for this event. */
  viewerVoted: boolean;
  /** The viewer's click not counted by the server yet, if any. */
  pending: PendingVote | undefined;
};

/** A feed event as a card, with the viewer's vote merged into the count. */
export function ToFeedCard(event: FeedEvent, catalog: readonly Tag[], viewer: ViewerContext): FeedCard {
  const vote = ShownVoteFor(event.voteCount, viewer.viewerVoted, viewer.pending);
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    location: event.location,
    schedule: Schedule(event),
    tags: PublicTags(event, catalog),
    voteCount: vote.count,
    voted: vote.voted,
    canDelete: viewer.viewerIsSuperadmin || (viewer.viewerId !== null && event.creatorId === viewer.viewerId),
    banner: event.banner ?? null,
  };
}

/** One external link of an event. */
export type DetailLink = {
  /** The label's name, e.g. "Inscrição"; `null` when the label isn't in the public catalog. */
  label: string | null;
  url: string;
};

/** An event as the details page draws it. */
export type EventDetail = {
  id: string;
  organizationId: string;
  creatorId: string;
  title: string;
  description: string;
  location: string;
  /** Present only when the event has both latitude and longitude. */
  coordinates: Coordinates | null;
  /** The banner as this viewer may see it; `null` when the event never had one. */
  banner: ImageView | null;
  isHidden: boolean;
  /** Where it stands in Event Review (only its creator and the moderation see one not approved). */
  reviewState: EventReviewState;
  /** Who published it; `null` when the account no longer exists. */
  author: EventAuthor | null;
  /** When it was published (ISO). */
  createdAt: string;
  /** When it was last edited (ISO); `null` when never. */
  updatedAt: string | null;
  schedule: ScheduleDay[];
  tags: CardTag[];
  links: DetailLink[];
};

/** An event with its tag and link-label names resolved. */
export function ToEventDetail(event: Event, tags: readonly Tag[], labels: readonly LinkLabel[]): EventDetail {
  const labelNames = new Map(labels.map((label) => [label.id, label.name]));
  const coordinates = event.latitude !== undefined && event.longitude !== undefined
    ? { latitude: event.latitude, longitude: event.longitude }
    : null;

  return {
    id: event.id,
    organizationId: event.organizationId,
    creatorId: event.creatorId,
    title: event.title,
    description: event.description,
    location: event.location,
    coordinates,
    banner: event.banner === undefined ? null : event.banner,
    isHidden: event.isHidden,
    reviewState: event.reviewState,
    author: event.author ?? null,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt ?? null,
    schedule: Schedule(event),
    tags: PublicTags(event, tags),
    links: event.links.map((link) => {
      const label = labelNames.get(link.labelId);
      return { label: label === undefined ? null : label, url: link.url };
    }),
  };
}

/** An event on the TV display. */
export type TvEvent = {
  id: string;
  title: string;
  location: string;
  schedule: ScheduleDay[];
  voteCount: number;
  /** Optional so older callers and stories keep working; empty when unknown. */
  description?: string;
  /** The banner as the public sees it (`url` absent while under review); `null` without one. */
  banner?: ImageView | null;
  /** Public tags only. */
  tags?: CardTag[];
  /** Who published it; absent when unknown. */
  author?: EventAuthor | null;
  /** When it was published (ISO); absent when unknown. */
  createdAt?: string;
};

/** A feed event as the TV display draws it; `catalog` names its public tags. */
export function ToTvEvent(event: FeedEvent, catalog: readonly Tag[] = []): TvEvent {
  return {
    id: event.id,
    title: event.title,
    location: event.location,
    schedule: Schedule(event),
    voteCount: event.voteCount,
    description: event.description,
    banner: event.banner ?? null,
    tags: PublicTags(event, catalog),
    author: event.author ?? null,
    createdAt: event.createdAt,
  };
}
