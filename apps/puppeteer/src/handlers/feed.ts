import type { AppIO } from '../io/index.ts';
import type { Event } from '../types/event.ts';
import { isEventOver, remainingEntries, todayInBrazil } from '../utils/schedule.ts';
import { eventViewFor } from './events.ts';

/** Whole days from today (in Brazil) to the Event's next Day Entry that has not ended; 9999 when none. */
function getNextDateDaysAway(event: Event, todayStr: string, now: number): number {
  const next = remainingEntries(event.schedule, now)[0];
  if (!next) return 9999;

  const targetDate = new Date(next.date);
  const todayDate = new Date(todayStr);
  const diffTime = Math.abs(targetDate.getTime() - todayDate.getTime());
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

/**
 * The weighted feed kiosks show. Kiosks have no viewer, so each banner is the latest
 * Approved Image, or only the Placeholder while none is Approved.
 *
 * An Event leaves the feed as soon as its last Day Entry ends (at its end time, or at the end
 * of the day when it has none), and only Events approved in Event Review are in it.
 */
export async function eventFeedHandler(orgId: string, io: AppIO) {
  const allEvents = await io.eventRepo.listByOrganization(orgId);
  const now = Date.now();
  const todayStr = todayInBrazil(new Date(now));

  const feedItems = [];

  for (const event of allEvents) {
    if (event.isDeleted || event.isHidden || event.reviewState !== 'approved' || isEventOver(event.schedule, now)) {
      continue;
    }

    const creator = await io.userRepo.getById(event.creatorId);
    if (!creator || creator.isShadowBanned) {
      continue;
    }

    const voteCount = await io.voteRepo.countByEvent(event.id);
    const daysAway = getNextDateDaysAway(event, todayStr, now);

    // Weighting algorithm: high votes + upcoming dates first
    // E.g., 100 points per vote. Max 300 points for being today, minus 10 per day away.
    const temporalScore = Math.max(0, 300 - daysAway * 10);
    const weight = voteCount * 100 + temporalScore;

    const view = await eventViewFor({ ...event, tags: event.tags.filter(t => !t.isFreeForm) }, null, io, creator);
    feedItems.push({ ...view, voteCount, weight });
  }

  // Sort descending by weight
  feedItems.sort((a, b) => b.weight - a.weight);

  return feedItems;
}
