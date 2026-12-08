import test from 'node:test';
import assert from 'node:assert/strict';
import { dayEntryEndsAt, eventEndsAt, isEventOver, remainingEntries, todayInBrazil } from './schedule.ts';

test('Event schedule: when an Event is over', async (t) => {
  await t.test('an entry with an end time ends at that time, in Brasília time (UTC−3)', () => {
    assert.equal(dayEntryEndsAt({ date: '2026-11-28', startTime: '14:00', endTime: '16:00' }), Date.parse('2026-11-28T19:00:00Z'));
  });

  await t.test('an entry without an end time lasts until the end of its day', () => {
    assert.equal(dayEntryEndsAt({ date: '2026-11-28' }), Date.parse('2026-11-29T02:59:59.999Z'));
    assert.equal(dayEntryEndsAt({ date: '2026-11-28', startTime: '14:00' }), Date.parse('2026-11-29T02:59:59.999Z'));
  });

  await t.test('an end time not after the start time runs past midnight', () => {
    assert.equal(dayEntryEndsAt({ date: '2026-11-28', startTime: '22:00', endTime: '02:00' }), Date.parse('2026-11-29T05:00:00Z'));
  });

  await t.test('the Event ends with its latest entry', () => {
    const schedule = [
      { date: '2026-11-29', startTime: '09:00', endTime: '10:00' },
      { date: '2026-11-28', startTime: '14:00', endTime: '16:00' }
    ];
    assert.equal(eventEndsAt(schedule), Date.parse('2026-11-29T13:00:00Z'));
    assert.equal(eventEndsAt([]), null);
  });

  await t.test('an Event leaves right after its end time, not only when the day is over', () => {
    const schedule = [{ date: '2026-11-28', startTime: '14:00', endTime: '16:00' }];
    assert.equal(isEventOver(schedule, Date.parse('2026-11-28T18:59:59Z')), false);
    assert.equal(isEventOver(schedule, Date.parse('2026-11-28T19:00:00Z')), true);
    assert.equal(isEventOver([], Date.now()), true);
  });

  await t.test('remaining entries skip a day already over', () => {
    const schedule = [
      { date: '2026-11-28', startTime: '14:00', endTime: '16:00' },
      { date: '2026-11-30' }
    ];
    assert.deepEqual(remainingEntries(schedule, Date.parse('2026-11-28T20:00:00Z')).map(e => e.date), ['2026-11-30']);
  });

  await t.test('today is the date in Brazil, not in UTC', () => {
    assert.equal(todayInBrazil(new Date('2026-11-29T01:00:00Z')), '2026-11-28');
  });
});
