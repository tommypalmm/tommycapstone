import { one, query } from "./db";
import { appUrl } from "./format";
import { countsAsBusy, toCalendarEvent, type CalendarEvent, type GoogleEvent, type Interval } from "./schedule-rules";
import { zonedToUtc } from "./time";

// Google Calendar, full read/write (Decisions #3, #16, #18). Busy events hide
// slots on the booking page (padded by the buffer) and show on the owner's
// calendar; confirmed bookings are written to the staff
// member's calendar. Staff without a connection are scheduled from their
// hours and existing bookings only.

const SCOPE = "https://www.googleapis.com/auth/calendar";

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function redirectUri() {
  return `${appUrl()}/api/google/callback`;
}

export function googleAuthUrl(state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  error?: string;
  error_description?: string;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      ...params,
    }),
  });
  // Google sends an HTML page instead of JSON for outages and bad URLs.
  const data = (await res.json().catch(() => null)) as TokenResponse | null;
  if (!res.ok || !data) {
    throw new Error(data?.error_description ?? data?.error ?? `Google didn't respond properly (HTTP ${res.status}). Try again in a few minutes.`);
  }
  return data;
}

export interface SyncResult {
  email: string | null;
  /** Upcoming appointments written to the newly connected calendar. */
  added: number;
  /** Appointments that couldn't be written to it. */
  addFailed: number;
  /** PetPro copies that couldn't be removed from the previous calendar. */
  removeFailed: number;
}

/**
 * Connects (or reconnects) a staff member's calendar. PetPro's bookings are
 * the source of truth and Google mirrors them: PetPro's copies come off the
 * previous calendar while we still hold its tokens, then every upcoming
 * appointment is written to the new one.
 */
export async function connectGoogle(staffId: string, code: string): Promise<SyncResult> {
  const t = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  const previous = await one<Connection>("SELECT * FROM calendar_connections WHERE staff_id = $1", [staffId]);
  const removeFailed = previous ? await removeUpcomingEvents(previous) : 0;
  const email = await calendarEmail(t.access_token);
  await query(
    `INSERT INTO calendar_connections (staff_id, access_token, refresh_token, expires_at, sync_state, last_error, account_email)
     VALUES ($1, $2, $3, $4, 'ok', NULL, $5)
     ON CONFLICT (staff_id) DO UPDATE SET access_token = EXCLUDED.access_token,
       refresh_token = COALESCE(EXCLUDED.refresh_token, calendar_connections.refresh_token),
       expires_at = EXCLUDED.expires_at, sync_state = 'ok', last_error = NULL, account_email = EXCLUDED.account_email`,
    [staffId, t.access_token, t.refresh_token ?? null, new Date(Date.now() + t.expires_in * 1000), email],
  );
  const { added, failed } = await copyUpcomingEvents(staffId);
  return { email, added, addFailed: failed, removeFailed };
}

/** Disconnects a staff member's calendar, taking PetPro's upcoming copies off it first. Returns how many couldn't be removed. */
export async function disconnectGoogle(staffId: string): Promise<{ removed: number; removeFailed: number }> {
  const conn = await one<Connection>("SELECT * FROM calendar_connections WHERE staff_id = $1", [staffId]);
  if (!conn) return { removed: 0, removeFailed: 0 };
  const before = await upcomingBookings(staffId);
  const removeFailed = await removeUpcomingEvents(conn);
  await query("DELETE FROM calendar_connections WHERE id = $1", [conn.id]);
  return { removed: before.filter((b) => b.external_event_id).length - removeFailed, removeFailed };
}

/** The Google account's address: the primary calendar's id is the account email. */
async function calendarEmail(token: string): Promise<string | null> {
  try {
    const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    return ((await res.json()) as { id?: string }).id ?? null;
  } catch {
    return null;
  }
}

interface UpcomingBooking {
  id: string;
  start_time: Date;
  end_time: Date;
  external_event_id: string | null;
  summary: string;
  phone_e164: string;
}

/** Open bookings that haven't ended yet: the ones Google should mirror. */
function upcomingBookings(staffId: string) {
  return query<UpcomingBooking>(
    `SELECT b.id, b.start_time, b.end_time, b.external_event_id, c.phone_e164,
            s.name || ': ' || COALESCE(d.name, 'Dog') || ' (' || c.name || ')' AS summary
     FROM bookings b JOIN clients c ON c.id = b.client_id LEFT JOIN dogs d ON d.id = b.dog_id
     JOIN services s ON s.id = b.service_id
     WHERE b.staff_id = $1 AND b.status IN ('pending','confirmed') AND b.end_time > now()
     ORDER BY b.start_time`,
    [staffId],
  );
}

/** Deletes PetPro's upcoming copies from a calendar and forgets their ids. Returns how many failed. */
async function removeUpcomingEvents(conn: Connection): Promise<number> {
  let failed = 0;
  for (const b of await upcomingBookings(conn.staff_id)) {
    if (!b.external_event_id) continue;
    if (await deleteEvent(conn, b.external_event_id)) {
      await query("UPDATE bookings SET external_event_id = NULL WHERE id = $1", [b.id]);
    } else {
      failed++;
    }
  }
  // Ids that couldn't be deleted point at a calendar we no longer hold; drop them so
  // the booking can be copied to the new calendar.
  await query(
    "UPDATE bookings SET external_event_id = NULL WHERE staff_id = $1 AND status IN ('pending','confirmed') AND end_time > now()",
    [conn.staff_id],
  );
  return failed;
}

/** Writes every upcoming appointment that isn't on Google yet to the staff member's calendar. */
async function copyUpcomingEvents(staffId: string): Promise<{ added: number; failed: number }> {
  let added = 0;
  let failed = 0;
  for (const b of await upcomingBookings(staffId)) {
    if (b.external_event_id) continue;
    const eventId = await createCalendarEvent(staffId, {
      summary: b.summary,
      description: `Booked via PetPro OS. Client phone ${b.phone_e164}.`,
      start: new Date(b.start_time),
      end: new Date(b.end_time),
      bookingId: b.id,
    });
    if (eventId) {
      await query("UPDATE bookings SET external_event_id = $1 WHERE id = $2", [eventId, b.id]);
      added++;
    } else {
      failed++;
    }
  }
  return { added, failed };
}

interface Connection {
  id: string;
  staff_id: string;
  external_calendar_id: string;
  access_token: string | null;
  refresh_token: string | null;
  expires_at: Date | null;
  sync_state: string;
}

async function accessToken(conn: Connection): Promise<string> {
  if (conn.access_token && conn.expires_at && new Date(conn.expires_at).getTime() > Date.now() + 60_000) {
    return conn.access_token;
  }
  if (!conn.refresh_token) throw new Error("Calendar connection expired. Reconnect Google Calendar.");
  const t = await tokenRequest({ refresh_token: conn.refresh_token, grant_type: "refresh_token" });
  await query("UPDATE calendar_connections SET access_token = $1, expires_at = $2 WHERE id = $3", [
    t.access_token,
    new Date(Date.now() + t.expires_in * 1000),
    conn.id,
  ]);
  return t.access_token;
}

async function markError(conn: Connection, e: unknown) {
  await query("UPDATE calendar_connections SET sync_state = 'error', last_error = $1 WHERE id = $2", [
    e instanceof Error ? e.message : String(e),
    conn.id,
  ]);
}

export class CalendarUnavailableError extends Error {}

export type { Interval, CalendarEvent };

/** One calendar's events in [from, to), following Google's pagination. */
async function listEvents(conn: Connection, from: Date, to: Date, tz: string): Promise<CalendarEvent[]> {
  const auth = `Bearer ${await accessToken(conn)}`;
  const midnight = (ymd: string) => zonedToUtc(ymd, "00:00", tz).getTime();
  const out: CalendarEvent[] = [];
  let pageToken: string | undefined;
  do {
    const p = new URLSearchParams({
      timeMin: from.toISOString(),
      timeMax: to.toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "250",
    });
    if (pageToken) p.set("pageToken", pageToken);
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(conn.external_calendar_id)}/events?${p}`,
      { headers: { Authorization: auth } },
    );
    if (!res.ok) throw new Error(`Google list events HTTP ${res.status}`);
    const data = (await res.json()) as { items?: GoogleEvent[]; nextPageToken?: string };
    for (const e of data.items ?? []) {
      if (!countsAsBusy(e)) continue;
      const ev = toCalendarEvent(e, midnight);
      if (ev) out.push(ev);
    }
    pageToken = data.nextPageToken;
  } while (pageToken);
  return out;
}

/**
 * Busy Google events per staff, excluding the ones PetPro wrote for its own
 * bookings. Throws CalendarUnavailableError if a connected calendar can't be
 * read: we refuse to show slots we can't verify rather than risk a
 * confirmed-but-taken booking.
 */
export async function googleEvents(
  staffIds: string[],
  from: Date,
  to: Date,
  tz: string,
): Promise<Map<string, CalendarEvent[]>> {
  const out = new Map<string, CalendarEvent[]>();
  if (!googleConfigured() || staffIds.length === 0) return out;
  const conns = await query<Connection>("SELECT * FROM calendar_connections WHERE staff_id = ANY($1)", [staffIds]);
  for (const conn of conns) {
    try {
      out.set(conn.staff_id, await listEvents(conn, from, to, tz));
    } catch (e) {
      await markError(conn, e);
      throw new CalendarUnavailableError("We can't load availability right now. Please try again in a few minutes.");
    }
    if (conn.sync_state !== "ok") {
      await query("UPDATE calendar_connections SET sync_state = 'ok', last_error = NULL WHERE id = $1", [conn.id]);
    }
  }
  return out;
}

/** Writes the booking to the staff member's Google Calendar. Returns the event id, or null if not connected. */
export async function createCalendarEvent(
  staffId: string,
  ev: { summary: string; description: string; start: Date; end: Date; bookingId: string },
): Promise<string | null> {
  if (!googleConfigured()) return null;
  const conn = await one<Connection>("SELECT * FROM calendar_connections WHERE staff_id = $1", [staffId]);
  if (!conn) return null;
  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(conn.external_calendar_id)}/events`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${await accessToken(conn)}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: ev.summary,
          description: ev.description,
          start: { dateTime: ev.start.toISOString() },
          end: { dateTime: ev.end.toISOString() },
          extendedProperties: { private: { petproBookingId: ev.bookingId } },
        }),
      },
    );
    if (!res.ok) throw new Error(`Google insert event HTTP ${res.status}`);
    const data = (await res.json()) as { id: string };
    return data.id;
  } catch (e) {
    await markError(conn, e);
    return null;
  }
}

/** Deletes one event. Already gone (404/410) counts as done. */
async function deleteEvent(conn: Connection, eventId: string): Promise<boolean> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(conn.external_calendar_id)}/events/${encodeURIComponent(eventId)}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${await accessToken(conn)}` } },
    );
    if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Google delete event HTTP ${res.status}`);
    return true;
  } catch (e) {
    await markError(conn, e);
    return false;
  }
}

/** Removes a booking's copy from Google. Returns false only when a copy exists and couldn't be removed. */
export async function deleteCalendarEvent(staffId: string, eventId: string | null): Promise<boolean> {
  if (!eventId || !googleConfigured()) return true;
  const conn = await one<Connection>("SELECT * FROM calendar_connections WHERE staff_id = $1", [staffId]);
  if (!conn) return true;
  return deleteEvent(conn, eventId);
}
