import { t, type Static } from 'elysia';
import { ImageViewSchema } from './image.ts';

/** Longest text a schedule day can carry. */
export const DAY_DESCRIPTION_MAX = 1000;

export const DayEntrySchema = t.Object({
  eventId: t.String(),
  date: t.String({ format: 'date' }), // e.g., '2023-10-01'
  startTime: t.Optional(t.String()), // e.g., '14:00'
  endTime: t.Optional(t.String()), // e.g., '16:00'
  /** What happens on this day, as the organizer wrote it. */
  description: t.Optional(t.String({ minLength: 1, maxLength: DAY_DESCRIPTION_MAX }))
});
export type DayEntry = Static<typeof DayEntrySchema>;

export const EventTagSchema = t.Object({
  eventId: t.String(),
  tagId: t.String(),
  isFreeForm: t.Boolean()
});
export type EventTag = Static<typeof EventTagSchema>;

export const EventLinkSchema = t.Object({
  eventId: t.String(),
  labelId: t.String(),
  url: t.String({ format: 'uri' })
});
export type EventLink = Static<typeof EventLinkSchema>;

/**
 * Where an Event stands in Event Review. `approved` Events are public; `in_review` ones wait
 * for a Moderator, Admin or Superadmin (the AI review flagged them, or could not conclude);
 * `rejected` ones were refused by a person and are never shown publicly. Their creator and the
 * Organization's moderation always see them.
 */
export const EventReviewStateSchema = t.Union([
  t.Literal('approved'),
  t.Literal('in_review'),
  t.Literal('rejected')
]);
export type EventReviewState = Static<typeof EventReviewStateSchema>;

/** What the AI review said about one part of an Event (its text or its banner). */
export const AiFindingSchema = t.Object({
  /** The AI asked for a human to look (suspicious or harmful content). */
  flagged: t.Boolean(),
  /** The AI could not give an answer (service down, no credit, unreadable answer): treated as flagged. */
  notScreened: t.Boolean(),
  /** The AI's explanation, or why it could not conclude. */
  reason: t.Optional(t.String()),
  /** Short names of what the AI found (e.g. "golpe", "discurso de ódio"). */
  categories: t.Array(t.String()),
  checkedAt: t.String({ format: 'date-time' })
});
export type AiFinding = Static<typeof AiFindingSchema>;

/**
 * The Event Review details kept with an Event. Only the review queue sends them; public
 * answers carry just `reviewState`.
 */
export interface EventReview {
  state: EventReviewState;
  /** The AI's finding on the text (title, description, place, days, links and tags); null before the first check. */
  text: AiFinding | null;
  /** The AI's finding on the latest banner; null when the Event has no banner (or before it was checked). */
  banner: AiFinding | null;
  /** Who decided the Event in Event Review, and when. Absent while only the AI looked at it. */
  decidedBy?: string;
  decidedAt?: string;
}

export const EventSchema = t.Object({
  id: t.String(),
  title: t.String(),
  description: t.String(),
  location: t.String(),
  latitude: t.Optional(t.Number()),
  longitude: t.Optional(t.Number()),
  creatorId: t.String(),
  organizationId: t.String(),
  isHidden: t.Boolean(),
  isDeleted: t.Boolean(),
  /** When the Event was published. */
  createdAt: t.String({ format: 'date-time' }),
  /** When its creator last edited it; absent when never edited. */
  updatedAt: t.Optional(t.String({ format: 'date-time' })),
  reviewState: EventReviewStateSchema,
  schedule: t.Array(DayEntrySchema),
  tags: t.Array(EventTagSchema),
  links: t.Array(EventLinkSchema)
});
export type Event = Static<typeof EventSchema>;

export const CreateEventBody = t.Object({
  title: t.String(),
  description: t.String(),
  location: t.String(),
  latitude: t.Optional(t.Number()),
  longitude: t.Optional(t.Number()),
  isHidden: t.Boolean(),
  schedule: t.Array(t.Object({
    date: t.String({ format: 'date' }),
    startTime: t.Optional(t.String()),
    endTime: t.Optional(t.String()),
    description: t.Optional(t.String({ minLength: 1, maxLength: DAY_DESCRIPTION_MAX }))
  }), { minItems: 1 }), // at least one day entry required
  tags: t.Array(t.Object({
    tagId: t.String(),
    isFreeForm: t.Boolean()
  })),
  links: t.Array(t.Object({
    labelId: t.String(),
    url: t.String({ format: 'uri' })
  }))
});
export type CreateEventInput = Static<typeof CreateEventBody>;

/**
 * Body of an Event edit: everything its creator wrote, replaced as a whole.
 * Leaving out the coordinates removes them. Whether it is hidden belongs to
 * moderation, so it is not part of an edit.
 */
export const UpdateEventBody = t.Omit(CreateEventBody, ['isHidden']);
export type UpdateEventInput = Static<typeof UpdateEventBody>;

/**
 * Body of an Event edit as sent: the new content, and in `expected` the content the
 * editor was opened with, so an edit never undoes one it has not seen.
 */
export const EditEventBody = t.Object({ ...UpdateEventBody.properties, expected: UpdateEventBody });
export type EditEventInput = Static<typeof EditEventBody>;

/** What an edit replaces in a stored Event; `coordinates: null` removes them. */
export type EventContent = Pick<Event, 'title' | 'description' | 'location' | 'schedule' | 'tags' | 'links'> & {
  coordinates: { latitude: number; longitude: number } | null;
};

/** Who published an Event, as every viewer of the Event sees it. */
export const EventAuthorSchema = t.Object({
  firstName: t.String(),
  lastName: t.String(),
  email: t.String()
});
export type EventAuthor = Static<typeof EventAuthorSchema>;

/**
 * An Event as one viewer sees it: with its banner Image resolved for that viewer
 * (absent when the Event never had a banner) and its author (absent only when the
 * author's account no longer exists).
 */
export const EventViewSchema = t.Object({
  ...EventSchema.properties,
  banner: t.Optional(ImageViewSchema),
  author: t.Optional(EventAuthorSchema)
});
export type EventView = Static<typeof EventViewSchema>;

/** An Event opened by id, with its Vote count. */
export const EventWithVotesSchema = t.Object({
  ...EventViewSchema.properties,
  voteCount: t.Number()
});
export type EventWithVotes = Static<typeof EventWithVotesSchema>;

/**
 * An Event as shown in the kiosk feed, with its Vote count and computed weight.
 * A single flat object: response validation of a `t.Intersect` rejects the extra
 * `voteCount`/`weight` properties as unexpected.
 */
export const FeedEventSchema = t.Object({
  ...EventViewSchema.properties,
  voteCount: t.Number(),
  weight: t.Number()
});
export type FeedEvent = Static<typeof FeedEventSchema>;

/** An Event waiting in Event Review, with what a reviewer needs to judge it. */
export const EventReviewItemSchema = t.Object({
  event: EventViewSchema,
  /** The AI's finding on the text; absent before the first check. */
  text: t.Optional(AiFindingSchema),
  /** The AI's finding on the banner; absent when there is none. */
  banner: t.Optional(AiFindingSchema),
  /** A short-lived URL of the latest banner, whatever its Screening state, for the reviewer to reveal. */
  bannerPreviewUrl: t.Optional(t.String()),
  /** Where the latest banner stands in Image Screening / Image Review (it has its own queue). */
  bannerImageState: t.Optional(t.Union([t.Literal('approved'), t.Literal('in_review'), t.Literal('rejected')]))
});
export type EventReviewItem = Static<typeof EventReviewItemSchema>;
