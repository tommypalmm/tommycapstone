// Rule checks R1–R4 from the Google Calendar CRUD plan. Run with `npm test`.
// Plain .mjs so tsc skips it; Node strips the types from the .ts files it imports.
import assert from "node:assert/strict";
import { test } from "node:test";
import { countsAsBusy, overlaps, padded, toCalendarEvent, tooClose } from "../src/lib/schedule-rules.ts";
import { zonedToUtc } from "../src/lib/time.ts";

const MIN = 60_000;
const at = (hm) => Date.parse(`2026-10-29T${hm}:00Z`);
const ev = (from, to, extra = {}) => ({ start: at(from), end: at(to), title: "Vet run", petproBookingId: null, ...extra });

test("R1: buffer pads both sides; a gap of exactly the buffer is allowed", () => {
  const slot = { start: at("10:00"), end: at("11:00") };
  const zone = padded(slot, 15 * MIN);
  assert.deepEqual(zone, { start: at("09:45"), end: at("11:15") });
  assert.equal(overlaps(zone, ev("11:15", "12:00")), false, "event starting exactly at buffer edge");
  assert.equal(overlaps(zone, ev("09:00", "09:45")), false, "event ending exactly at buffer edge");
  assert.equal(overlaps(zone, ev("11:10", "12:00")), true, "event 10 min after");
  assert.equal(overlaps(zone, ev("09:00", "09:50")), true, "event ending 10 min before");
});

test("R2: too close when gap < buffer or overlapping, either order", () => {
  const booking = { start: at("14:00"), end: at("15:00") };
  assert.equal(tooClose(booking, [ev("13:00", "13:50")], 15 * MIN)?.title, "Vet run", "event 10 min before");
  assert.equal(tooClose(booking, [ev("15:05", "16:00")], 15 * MIN)?.title, "Vet run", "event 5 min after");
  assert.equal(tooClose(booking, [ev("14:30", "14:45")], 0)?.title, "Vet run", "overlap with no buffer");
  assert.equal(tooClose(booking, [ev("13:00", "13:45")], 15 * MIN), undefined, "exactly 15 min gap");
  assert.equal(tooClose(booking, [ev("15:00", "16:00")], 0), undefined, "back-to-back, no buffer");
  assert.equal(tooClose(booking, [ev("14:00", "15:00", { petproBookingId: "b1" })], 15 * MIN), undefined, "own event");
  assert.equal(tooClose(booking, [], 15 * MIN), undefined, "no events");
});

test("R3: filter drops PetPro, cancelled, free, declined and working-location events", () => {
  const base = { summary: "Lunch", start: { dateTime: "2026-10-29T12:00:00Z" }, end: { dateTime: "2026-10-29T13:00:00Z" } };
  assert.equal(countsAsBusy(base), true);
  assert.equal(countsAsBusy({ ...base, extendedProperties: { private: { petproBookingId: "b1" } } }), false);
  assert.equal(countsAsBusy({ ...base, status: "cancelled" }), false);
  assert.equal(countsAsBusy({ ...base, transparency: "transparent" }), false);
  assert.equal(countsAsBusy({ ...base, eventType: "workingLocation" }), false);
  assert.equal(countsAsBusy({ ...base, attendees: [{ self: true, responseStatus: "declined" }] }), false);
  assert.equal(countsAsBusy({ ...base, attendees: [{ self: true, responseStatus: "accepted" }] }), true);
  assert.equal(countsAsBusy({ ...base, attendees: [{ responseStatus: "declined" }] }), true, "someone else declined");
});

test("R4: all-day event covers local midnight to midnight in the account time zone", () => {
  const tz = "America/New_York";
  const midnight = (ymd) => zonedToUtc(ymd, "00:00", tz).getTime();
  const e = toCalendarEvent({ summary: "Vacation", start: { date: "2026-10-29" }, end: { date: "2026-10-30" } }, midnight);
  assert.equal(new Date(e.start).toISOString(), "2026-10-29T04:00:00.000Z");
  assert.equal(new Date(e.end).toISOString(), "2026-10-30T04:00:00.000Z");
  // Across the Nov 1 DST change the day is 25 hours long.
  const d = toCalendarEvent({ start: { date: "2026-11-01" }, end: { date: "2026-11-02" } }, midnight);
  assert.equal((d.end - d.start) / 3600_000, 25);
  assert.equal(d.title, "Busy");
  assert.equal(toCalendarEvent({ start: {}, end: {} }, midnight), null, "malformed event");
});
