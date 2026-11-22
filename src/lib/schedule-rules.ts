// Pure scheduling rules, with no imports, so `npm run checks` can run them under
// plain Node. Times are epoch milliseconds.

export interface Interval {
  start: number;
  end: number;
}

/** A Google Calendar event as PetPro sees it. petproBookingId marks events PetPro wrote for a booking. */
export interface CalendarEvent extends Interval {
  title: string;
  petproBookingId: string | null;
}

/** The subset of a Google Calendar API event we read. */
export interface GoogleEvent {
  status?: string;
  transparency?: string;
  eventType?: string;
  summary?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
  extendedProperties?: { private?: Record<string, string> };
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

export function padded(i: Interval, bufferMs: number): Interval {
  return { start: i.start - bufferMs, end: i.end + bufferMs };
}

/**
 * Whether a Google event blocks time. Free ("transparent") events, events the
 * owner declined, cancelled instances, working-location markers, and PetPro's
 * own booking events don't: bookings are already counted from the database.
 */
export function countsAsBusy(e: GoogleEvent): boolean {
  if (e.status === "cancelled") return false;
  if (e.transparency === "transparent") return false;
  if (e.eventType === "workingLocation") return false;
  if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) return false;
  if (e.extendedProperties?.private?.petproBookingId) return false;
  return true;
}

/**
 * Converts a Google event to a CalendarEvent. All-day events run from local
 * midnight to local midnight; `midnight` maps "YYYY-MM-DD" to that instant in
 * the account's time zone.
 */
export function toCalendarEvent(e: GoogleEvent, midnight: (ymd: string) => number): CalendarEvent | null {
  const start = e.start?.dateTime ? Date.parse(e.start.dateTime) : e.start?.date ? midnight(e.start.date) : NaN;
  const end = e.end?.dateTime ? Date.parse(e.end.dateTime) : e.end?.date ? midnight(e.end.date) : NaN;
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return null;
  return {
    start,
    end,
    title: e.summary?.trim() || "Busy",
    petproBookingId: e.extendedProperties?.private?.petproBookingId ?? null,
  };
}

/**
 * The first calendar event that overlaps a booking or sits closer to it than
 * the buffer, before or after. A gap of exactly the buffer is fine.
 */
export function tooClose(booking: Interval, events: CalendarEvent[], bufferMs: number): CalendarEvent | undefined {
  const zone = padded(booking, bufferMs);
  return events.find((e) => !e.petproBookingId && overlaps(zone, e));
}
