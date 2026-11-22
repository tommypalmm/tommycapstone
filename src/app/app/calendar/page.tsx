import Link from "next/link";
import { Empty, ErrorBox, Flash, param, type SearchParams } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { calendarView } from "@/lib/availability";
import { googleConfigured } from "@/lib/calendar";
import { query } from "@/lib/db";
import { listBookings, type BookingListRow } from "@/lib/queries";
import type { CalendarEvent } from "@/lib/schedule-rules";
import { addDaysYmd, formatTime, weekdayOfYmd, ymdInTz, zonedToUtc } from "@/lib/time";
import type { Staff } from "@/lib/types";

// Week grid for the owner portal: PetPro bookings plus busy Google events,
// with bookings flagged when they sit inside the buffer of an event.

const HOUR_PX = 56;

type Block =
  | { kind: "booking"; start: number; end: number; booking: BookingListRow; conflict?: CalendarEvent }
  | { kind: "event"; start: number; end: number; title: string; staffName: string };

/** Monday of the week containing ymd. */
function mondayOf(ymd: string): string {
  return addDaysYmd(ymd, -((weekdayOfYmd(ymd) + 6) % 7));
}

function localHour(t: number, tz: string): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" })
    .formatToParts(new Date(t))
    .reduce<Record<string, string>>((o, x) => ({ ...o, [x.type]: x.value }), {});
  return Number(p.hour) + Number(p.minute) / 60;
}

function hourLabel(h: number): string {
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 || h === 24 ? "AM" : "PM"}`;
}

/** "Nov 2 – 8" or "Oct 26 – Nov 1", with the year when it isn't this year. */
function rangeLabel(from: string, to: string, thisYear: string): string {
  const f = (ymd: string, o: Intl.DateTimeFormatOptions) => {
    const [y, m, d] = ymd.split("-").map(Number);
    return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(new Date(Date.UTC(y, m - 1, d)));
  };
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const label = `${f(from, { month: "short", day: "numeric" })} – ${f(to, sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" })}`;
  return to.slice(0, 4) === thisYear ? label : `${label}, ${to.slice(0, 4)}`;
}

function dayParts(ymd: string): { dow: string; date: number } {
  const [y, m, d] = ymd.split("-").map(Number);
  return { dow: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(new Date(Date.UTC(y, m - 1, d))), date: d };
}

/** Side-by-side lanes for blocks that overlap within a day. */
function laneOf(blocks: Block[]): { lanes: number; lane: Map<Block, number> } {
  const ends: number[] = [];
  const lane = new Map<Block, number>();
  for (const b of [...blocks].sort((x, y) => x.start - y.start)) {
    let i = ends.findIndex((e) => e <= b.start);
    if (i === -1) i = ends.push(0) - 1;
    ends[i] = b.end;
    lane.set(b, i);
  }
  return { lanes: Math.max(1, ends.length), lane };
}

export default async function CalendarPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const m = await requireMember();
  const { account } = m;
  const tz = account.timezone;
  const today = ymdInTz(new Date(), tz);
  const weekParam = param(sp, "week");
  const week = mondayOf(weekParam && /^\d{4}-\d\d-\d\d$/.test(weekParam) ? weekParam : today);
  const days = Array.from({ length: 7 }, (_, i) => addDaysYmd(week, i));
  const from = zonedToUtc(week, "00:00", tz);
  const to = zonedToUtc(addDaysYmd(week, 7), "00:00", tz);

  const [staff, connected, allBookings] = await Promise.all([
    query<Staff>("SELECT * FROM staff WHERE account_id = $1 AND active ORDER BY role = 'owner' DESC, created_at", [account.id]),
    query<{ staff_id: string }>(
      "SELECT cc.staff_id FROM calendar_connections cc JOIN staff st ON st.id = cc.staff_id WHERE st.account_id = $1",
      [account.id],
    ),
    listBookings(account.id, from, to),
  ]);
  const staffFilter = staff.find((s) => s.id === param(sp, "staff"))?.id;
  const bookings = allBookings.filter((b) => !staffFilter || b.staff_id === staffFilter);
  const view = await calendarView(account, bookings, from, to);
  const staffName = new Map(staff.map((s) => [s.id, s.name]));

  const blocks: Block[] = bookings.map((b) => ({
    kind: "booking",
    start: new Date(b.start_time).getTime(),
    end: new Date(b.end_time).getTime(),
    booking: b,
    conflict: view.conflicts.get(b.id),
  }));
  for (const [staffId, events] of view.events) {
    if (staffFilter && staffId !== staffFilter) continue;
    // Staff see their own event titles; other people's events are just "Busy".
    const canSeeTitles = m.isOwner || staffId === m.staff.id;
    for (const e of events) {
      blocks.push({
        kind: "event",
        start: e.start,
        end: e.end,
        title: canSeeTitles ? e.title : "Busy",
        staffName: staffName.get(staffId) ?? "",
      });
    }
  }

  // Visible hours: business and staff hours, stretched to fit anything booked outside them.
  let startH = 24;
  let endH = 0;
  for (const h of [account.operating_hours, ...staff.map((s) => s.working_hours)]) {
    for (const [open, close] of Object.values(h ?? {})) {
      const [oh] = open.split(":").map(Number);
      const [ch, cm] = close.split(":").map(Number);
      startH = Math.min(startH, oh);
      endH = Math.max(endH, cm > 0 ? ch + 1 : ch);
    }
  }
  if (startH >= endH) [startH, endH] = [8, 18];
  for (const b of blocks) {
    if (b.end - b.start >= 86400_000) continue; // all-day events shouldn't stretch the grid to 24h
    startH = Math.min(startH, Math.floor(localHour(b.start, tz)));
    const e = localHour(b.end, tz);
    endH = Math.max(endH, e === 0 ? 24 : Math.ceil(e));
  }
  const hours = Array.from({ length: endH - startH }, (_, i) => startH + i);
  const openWeekdays = new Set(
    [account.operating_hours, ...staff.map((s) => s.working_hours)].flatMap((h) => Object.keys(h ?? {})),
  );
  const bookingsOn = (d: string) => bookings.filter((b) => ymdInTz(new Date(b.start_time), tz) === d).length;
  const now = Date.now();
  const hm = (h: number) => `${String(h).padStart(2, "0")}:00`;

  const weekLink = (ymd: string) => `/app/calendar?week=${ymd}${staffFilter ? `&staff=${staffFilter}` : ""}`;
  const conflictCount = blocks.filter((b) => b.kind === "booking" && b.conflict).length;
  const anyConnected = googleConfigured() && connected.length > 0;

  return (
    <div className="bleed">
      <Flash sp={sp} />
      <div className="page-head cal-title">
        <div>
          <h1>{rangeLabel(week, addDaysYmd(week, 6), today.slice(0, 4))}</h1>
          <p>
            {bookings.length === 0
              ? "No appointments this week"
              : `${bookings.length} appointment${bookings.length === 1 ? "" : "s"} this week`}
          </p>
        </div>
        <nav className="seg" aria-label="Change week">
          <Link href={weekLink(addDaysYmd(week, -7))} aria-label="Previous week">
            ‹
          </Link>
          <Link href={weekLink(mondayOf(today))} className={week === mondayOf(today) ? "on" : undefined}>
            Today
          </Link>
          <Link href={weekLink(addDaysYmd(week, 7))} aria-label="Next week">
            ›
          </Link>
        </nav>
      </div>

      {staff.length > 1 && (
        <form className="row" style={{ marginTop: 8 }}>
          <input type="hidden" name="week" value={week} />
          <label htmlFor="staff" style={{ margin: 0 }}>
            Show
          </label>
          <select id="staff" name="staff" defaultValue={staffFilter ?? ""} style={{ width: "auto" }}>
            <option value="">Everyone</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button className="secondary">Apply</button>
        </form>
      )}

      {view.error && <ErrorBox title="Google Calendar didn't load.">{view.error}</ErrorBox>}
      {conflictCount > 0 && (
        <div className="msg warn">
          <strong>
            {conflictCount} appointment{conflictCount === 1 ? " is" : "s are"} too close to a calendar event.
          </strong>{" "}
          Open one to cancel it, or move the other event in Google Calendar.
        </div>
      )}
      <div className="cal-key">
        <span className="key booking">Appointment</span>
        <span className="key pending">Waiting on down payment</span>
        {anyConnected && <span className="key event">Busy in Google</span>}
        <span className="key conflict">Too close</span>
        <span className="key closed">Closed</span>
        <span className="cal-sync">
          {view.error
            ? ""
            : anyConnected
              ? `Google Calendar checked at ${formatTime(new Date(), tz)}`
              : "Google Calendar not connected."}{" "}
          {!anyConnected && m.isOwner && <Link href="/app/settings/staff">Connect it in Staff &amp; calendars</Link>}
        </span>
      </div>

      {blocks.length === 0 ? (
        <div className="card">
          <Empty title="Nothing on the calendar this week.">
            <p>Bookings and your Google Calendar events show up here.</p>
            <p>
              <Link href="/app/bookings/new">+ Add a booking</Link>
            </p>
          </Empty>
        </div>
      ) : (
        <div className="cal-scroll">
          <div className="cal" style={{ gridTemplateRows: `auto ${hours.length * HOUR_PX}px` }}>
            <div />
            {days.map((d) => {
              const { dow, date } = dayParts(d);
              const n = bookingsOn(d);
              return (
                <div key={d} className={`cal-head${d === today ? " today" : d < today ? " past" : ""}`}>
                  <span className="dow">{dow}</span>
                  <span className="date">{date}</span>
                  <span className="count">
                    {openWeekdays.has(String(weekdayOfYmd(d))) ? (n ? `${n} booked` : "Open") : "Closed"}
                  </span>
                </div>
              );
            })}
            <div className="cal-hours">
              {hours.map((h) => (
                <div key={h} style={{ height: HOUR_PX }}>
                  {hourLabel(h)}
                </div>
              ))}
            </div>
            {days.map((d) => {
              const top = zonedToUtc(d, hm(startH), tz).getTime();
              const bottom = endH === 24 ? zonedToUtc(addDaysYmd(d, 1), "00:00", tz).getTime() : zonedToUtc(d, hm(endH), tz).getTime();
              const mine = blocks.filter((b) => b.start < bottom && b.end > top);
              const { lanes, lane } = laneOf(mine);
              return (
                <div
                  key={d}
                  className={`cal-day${d === today ? " today" : ""}${openWeekdays.has(String(weekdayOfYmd(d))) ? "" : " closed"}`}
                >
                  {d === today && now > top && now < bottom && (
                    <div className="cal-now" style={{ top: ((now - top) / 3600_000) * HOUR_PX }} aria-label={`Now, ${formatTime(new Date(now), tz)}`} />
                  )}
                  {mine.map((b, i) => {
                    const s = Math.max(b.start, top);
                    const e = Math.min(b.end, bottom);
                    const style = {
                      top: ((s - top) / 3600_000) * HOUR_PX,
                      height: Math.max(20, ((e - s) / 3600_000) * HOUR_PX - 2),
                      left: `calc(${(100 / lanes) * (lane.get(b) ?? 0)}% + 2px)`,
                      width: `calc(${100 / lanes}% - 4px)`,
                    };
                    if (b.kind === "event") {
                      return (
                        <div key={`e${i}`} className="cal-block event" style={style} title={`${b.title} (Google Calendar)`}>
                          <strong>{b.title}</strong>
                          <div className="what">
                            {b.end - b.start >= 86400_000 && formatTime(new Date(b.start), tz) === formatTime(new Date(b.end), tz)
                              ? "All day"
                              : `${formatTime(new Date(b.start), tz)}–${formatTime(new Date(b.end), tz)}`}
                            {staff.length > 1 && ` · ${b.staffName}`}
                          </div>
                        </div>
                      );
                    }
                    const bk = b.booking;
                    return (
                      <Link
                        key={bk.id}
                        href={`/app/bookings/${bk.id}`}
                        className={`cal-block booking ${bk.status}${b.conflict ? " conflict" : ""}`}
                        style={style}
                      >
                        <span className="when">
                          {formatTime(new Date(b.start), tz)}–{formatTime(new Date(b.end), tz)}
                        </span>
                        <strong>{bk.dog_name ?? "Dog"}</strong>
                        <span className="what">
                          {bk.service_name}
                          {staff.length > 1 && `, ${bk.staff_name}`}
                        </span>
                        {b.conflict && (
                          <span className="cal-warn">
                            Too close to {m.isOwner || bk.staff_id === m.staff.id ? b.conflict.title : "a calendar event"}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
