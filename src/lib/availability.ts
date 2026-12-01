import { query } from "./db";
import { CalendarUnavailableError, googleEvents } from "./calendar";
import { overlaps, padded, tooClose, type CalendarEvent, type Interval } from "./schedule-rules";
import { addDaysYmd, weekdayOfYmd, ymdInTz, zonedToUtc, type WeeklyHours } from "./time";
import type { Account, Service, Staff } from "./types";

const MIN_NOTICE_FLOOR_HOURS = 24; // Decision #7: no self-serve bookings < 24h out, whatever the owner sets

/** Earliest and latest start times a client may book online, from the owner's booking window. */
export function selfServeWindow(account: Account, now = Date.now()): { earliest: number; latest: number } {
  const noticeHours = Math.max(MIN_NOTICE_FLOOR_HOURS, account.min_notice_hours ?? MIN_NOTICE_FLOOR_HOURS);
  return { earliest: now + noticeHours * 3600_000, latest: now + (account.max_advance_days ?? 60) * 86400_000 };
}

/** What's still missing before the booking page may accept bookings (Decision #17). */
export function goLiveIssues(account: Account, services: Service[]): string[] {
  const issues: string[] = [];
  if (account.status !== "active") issues.push("This account is closed.");
  if (!account.operating_hours || Object.keys(account.operating_hours).length === 0) issues.push("Set your operating hours.");
  if (!account.booking_interval_min || account.booking_interval_min <= 0) issues.push("Set your booking interval.");
  const ready = services.filter((s) => s.active && s.duration_min > 0);
  if (ready.length === 0) issues.push("Add at least one service with a duration.");
  return issues;
}

function hoursFor(staff: Staff, account: Account): WeeklyHours {
  return staff.working_hours ?? account.operating_hours ?? {};
}

function bufferFor(staff: Staff, account: Account): number {
  return (staff.buffer_minutes ?? account.buffer_minutes ?? 0) * 60_000;
}

interface DayContext {
  staff: Staff[];
  bookings: Map<string, Interval[]>;
  busy: Map<string, CalendarEvent[]>;
}

async function loadDay(account: Account, ymd: string, staffFilter?: string, ignoreBookingId?: string): Promise<DayContext> {
  const staff = (
    await query<Staff>("SELECT * FROM staff WHERE account_id = $1 AND active ORDER BY role = 'owner' DESC, created_at", [
      account.id,
    ])
  ).filter((s) => !staffFilter || s.id === staffFilter);
  const from = zonedToUtc(ymd, "00:00", account.timezone);
  const to = zonedToUtc(addDaysYmd(ymd, 1), "00:00", account.timezone);
  const ids = staff.map((s) => s.id);
  const rows = await query<{ staff_id: string; start_time: Date; end_time: Date }>(
    `SELECT staff_id, start_time, end_time FROM bookings
     WHERE staff_id = ANY($1) AND status <> 'cancelled' AND start_time < $3 AND end_time > $2
       AND ($4::uuid IS NULL OR id <> $4::uuid)`,
    [ids, new Date(from.getTime() - 86400_000), new Date(to.getTime() + 86400_000), ignoreBookingId ?? null],
  );
  const bookings = new Map<string, Interval[]>();
  for (const r of rows) {
    const list = bookings.get(r.staff_id) ?? [];
    list.push({ start: new Date(r.start_time).getTime(), end: new Date(r.end_time).getTime() });
    bookings.set(r.staff_id, list);
  }
  const busy = await googleEvents(ids, from, to, account.timezone);
  return { staff, bookings, busy };
}

function staffFree(ctx: DayContext, staff: Staff, account: Account, slot: Interval): boolean {
  // The buffer keeps time clear around both bookings and Google events.
  const zone = padded(slot, bufferFor(staff, account));
  if ((ctx.bookings.get(staff.id) ?? []).some((b) => overlaps(zone, b))) return false;
  if ((ctx.busy.get(staff.id) ?? []).some((b) => overlaps(zone, b))) return false;
  return true;
}

export interface Slot {
  start: Date;
  staffIds: string[];
}

/** Open start times for a service on a given local date. A slot that conflicts with anything is simply omitted. */
export async function availableSlots(
  account: Account,
  service: Service,
  ymd: string,
  opts: { selfServe: boolean; staffId?: string; ignoreBookingId?: string },
): Promise<Slot[]> {
  const interval = account.booking_interval_min;
  if (!interval || interval <= 0) return [];
  const ctx = await loadDay(account, ymd, opts.staffId, opts.ignoreBookingId);
  const { earliest, latest } = opts.selfServe ? selfServeWindow(account) : { earliest: Date.now(), latest: Infinity };
  const weekday = String(weekdayOfYmd(ymd));
  const durationMs = service.duration_min * 60_000;
  const byStart = new Map<number, string[]>();

  for (const s of ctx.staff) {
    const window = hoursFor(s, account)[weekday];
    if (!window) continue;
    const open = zonedToUtc(ymd, window[0], account.timezone).getTime();
    const close = zonedToUtc(ymd, window[1], account.timezone).getTime();
    for (let t = open; t + durationMs <= close; t += interval * 60_000) {
      if (t < earliest || t > latest) continue;
      if (!staffFree(ctx, s, account, { start: t, end: t + durationMs })) continue;
      byStart.set(t, [...(byStart.get(t) ?? []), s.id]);
    }
  }
  return [...byStart.entries()].sort((a, b) => a[0] - b[0]).map(([t, staffIds]) => ({ start: new Date(t), staffIds }));
}

/**
 * Owner/staff-entered bookings may be at any time (outside the slot grid, or
 * inside 24h), but still must not collide with another booking or a calendar event.
 */
export async function staffIsFree(account: Account, staff: Staff, start: Date, end: Date): Promise<boolean> {
  const ctx = await loadDay(account, ymdInTz(start, account.timezone), staff.id);
  return staffFree(ctx, staff, account, { start: start.getTime(), end: end.getTime() });
}

/** Re-checks a specific start time at confirm time; returns the staff ids that can take it. */
export async function freeStaffAt(
  account: Account,
  service: Service,
  ymd: string,
  start: Date,
  opts: { selfServe: boolean; staffId?: string; ignoreBookingId?: string },
): Promise<string[]> {
  const slots = await availableSlots(account, service, ymd, opts);
  return slots.find((s) => s.start.getTime() === start.getTime())?.staffIds ?? [];
}

/**
 * Whether `start` is one of the shop's start times at all (inside someone's hours, on the
 * booking interval), ignoring what's booked. Tells "taken" apart from "never offered".
 */
export async function onSlotGrid(account: Account, service: Service, start: Date): Promise<boolean> {
  const interval = account.booking_interval_min;
  if (!interval || interval <= 0) return false;
  const ymd = ymdInTz(start, account.timezone);
  const weekday = String(weekdayOfYmd(ymd));
  const t = start.getTime();
  const durationMs = service.duration_min * 60_000;
  const staff = await query<Staff>("SELECT * FROM staff WHERE account_id = $1 AND active", [account.id]);
  return staff.some((s) => {
    const window = hoursFor(s, account)[weekday];
    if (!window) return false;
    const open = zonedToUtc(ymd, window[0], account.timezone).getTime();
    const close = zonedToUtc(ymd, window[1], account.timezone).getTime();
    return t >= open && t + durationMs <= close && (t - open) % (interval * 60_000) === 0;
  });
}

export interface CalendarView {
  /** Busy Google events per staff id. */
  events: Map<string, CalendarEvent[]>;
  /** Booking id → the Google event it's too close to. */
  conflicts: Map<string, CalendarEvent>;
  /** Set when a connected calendar couldn't be read; bookings are still usable. */
  error: string | null;
}

/**
 * Google events for [from, to) and the bookings that sit inside a staff
 * member's buffer of one (or overlap it). Unlike the booking page, a Google
 * failure doesn't throw: the owner still gets their own bookings.
 */
export async function calendarView(
  account: Account,
  bookings: { id: string; staff_id: string; start_time: Date; end_time: Date }[],
  from: Date,
  to: Date,
): Promise<CalendarView> {
  const staff = await query<Staff>("SELECT * FROM staff WHERE account_id = $1", [account.id]);
  let events = new Map<string, CalendarEvent[]>();
  let error: string | null = null;
  try {
    events = await googleEvents(
      staff.filter((s) => s.active).map((s) => s.id),
      from,
      to,
      account.timezone,
    );
  } catch (e) {
    if (!(e instanceof CalendarUnavailableError)) throw e;
    error = "We couldn't load Google Calendar, so only PetPro bookings are shown. Check Settings → Staff & calendars.";
  }
  const byId = new Map(staff.map((s) => [s.id, s]));
  const conflicts = new Map<string, CalendarEvent>();
  for (const b of bookings) {
    const s = byId.get(b.staff_id);
    if (!s) continue;
    const hit = tooClose(
      { start: new Date(b.start_time).getTime(), end: new Date(b.end_time).getTime() },
      events.get(b.staff_id) ?? [],
      bufferFor(s, account),
    );
    if (hit) conflicts.set(b.id, hit);
  }
  return { events, conflicts, error };
}
