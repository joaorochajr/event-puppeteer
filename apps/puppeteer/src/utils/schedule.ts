import type { DayEntry } from '../types/event.ts';

/**
 * Event times are typed in Brazil (Brasília time). Brazil has had no daylight saving
 * time since 2019, so the offset is a fixed UTC−03:00.
 */
const BRAZIL_OFFSET = '-03:00';

/** Today in Brazil as `YYYY-MM-DD`. Servers usually run in UTC, so the time zone is forced. */
export function todayInBrazil(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

/** The instant (ms since epoch) of `date` at `time` (`HH:MM`) in Brazil, or null when either is malformed. */
function instantInBrazil(date: string, time: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const ms = Date.parse(`${date}T${time}:00${BRAZIL_OFFSET}`);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * When one Day Entry ends, in ms since epoch:
 * - with an end time: at that time (an end time not after the start time means the
 *   entry runs past midnight, so it ends on the next day);
 * - without an end time (all day, or "from HH:MM"): at the end of that day (23:59:59).
 * @returns null for a malformed date.
 */
export function dayEntryEndsAt(entry: Pick<DayEntry, 'date' | 'startTime' | 'endTime'>): number | null {
  if (entry.endTime !== undefined) {
    const end = instantInBrazil(entry.date, entry.endTime);
    if (end === null) return null;
    const start = entry.startTime === undefined ? null : instantInBrazil(entry.date, entry.startTime);
    return start !== null && end <= start ? end + 24 * 60 * 60 * 1000 : end;
  }
  const endOfDay = instantInBrazil(entry.date, '23:59');
  return endOfDay === null ? null : endOfDay + 59_999;
}

/**
 * When the whole Event ends: the end of its latest Day Entry.
 * @returns null for an empty schedule or when no entry has a valid date.
 */
export function eventEndsAt(schedule: ReadonlyArray<Pick<DayEntry, 'date' | 'startTime' | 'endTime'>>): number | null {
  let latest: number | null = null;
  for (const entry of schedule) {
    const end = dayEntryEndsAt(entry);
    if (end !== null && (latest === null || end > latest)) latest = end;
  }
  return latest;
}

/**
 * Whether the Event is over: its last Day Entry has ended. An Event leaves the public
 * listings and the kiosk feed at its end time, not only when the day is over.
 * An Event without a valid schedule counts as over.
 */
export function isEventOver(schedule: ReadonlyArray<Pick<DayEntry, 'date' | 'startTime' | 'endTime'>>, now: number = Date.now()): boolean {
  const end = eventEndsAt(schedule);
  return end === null || end <= now;
}

/**
 * The Day Entries that have not ended yet, in date order. Used to tell how soon an
 * Event happens without counting a day that is already over.
 */
export function remainingEntries<E extends Pick<DayEntry, 'date' | 'startTime' | 'endTime'>>(schedule: readonly E[], now: number = Date.now()): E[] {
  return schedule
    .filter(entry => {
      const end = dayEntryEndsAt(entry);
      return end !== null && end > now;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
