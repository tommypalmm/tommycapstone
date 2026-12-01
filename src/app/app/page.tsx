import Link from "next/link";
import { Empty, Flash, StatusTag, type SearchParams } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { calendarView, goLiveIssues } from "@/lib/availability";
import { query } from "@/lib/db";
import { appUrl, money } from "@/lib/format";
import { dashboardAlerts, listBookings, revenueRecovered, type BookingListRow } from "@/lib/queries";
import { addDaysYmd, formatDay, formatTime, ymdInTz, zonedToUtc } from "@/lib/time";
import type { Service } from "@/lib/types";

function BookingRows({ rows, tz }: { rows: BookingListRow[]; tz: string }) {
  return (
    <ul className="timeline">
      {rows.map((b) => (
        <li key={b.id}>
          <Link href={`/app/bookings/${b.id}`}>
            <time dateTime={new Date(b.start_time).toISOString()}>{formatTime(new Date(b.start_time), tz)}</time>
            <span className="who">
              <strong>{b.dog_name ?? "Dog"}</strong>
              <span>
                {b.service_name} for {b.client_name}, with {b.staff_name}
              </span>
            </span>
            <StatusTag status={b.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function Dashboard({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const { account, isOwner } = await requireMember();
  const tz = account.timezone;
  const today = ymdInTz(new Date(), tz);
  const startToday = zonedToUtc(today, "00:00", tz);
  const startTomorrow = zonedToUtc(addDaysYmd(today, 1), "00:00", tz);
  const endWeek = zonedToUtc(addDaysYmd(today, 8), "00:00", tz);

  const [services, todays, week, recovered, alerts] = await Promise.all([
    query<Service>("SELECT * FROM services WHERE account_id = $1", [account.id]),
    listBookings(account.id, startToday, startTomorrow),
    listBookings(account.id, startTomorrow, endWeek),
    revenueRecovered(account.id),
    dashboardAlerts(account.id),
  ]);
  // Upcoming appointments that are too close to a Google Calendar event (Google errors already show as alerts).
  const upcoming = [...todays, ...week].filter((b) => new Date(b.end_time).getTime() > Date.now());
  const { conflicts } = await calendarView(account, upcoming, new Date(), endWeek);
  const issues = goLiveIssues(account, services);
  const bookingLink = `${appUrl()}/book?b=${account.slug}`;
  const recoveredTotal = recovered.remindedCents + recovered.rebookedCents;

  // Group the week by local day.
  const byDay = new Map<string, BookingListRow[]>();
  for (const b of week) {
    const d = ymdInTz(new Date(b.start_time), tz);
    byDay.set(d, [...(byDay.get(d) ?? []), b]);
  }

  return (
    <>
      <Flash sp={sp} />
      {account.status !== "active" && (
        <div className="msg warn">This account is closed. Your booking page is offline. You can still export your data.</div>
      )}
      {issues.length > 0 && account.status === "active" && (
        <div className="msg warn">
          <strong>Your booking page isn&apos;t live yet.</strong>
          <ul style={{ margin: "6px 0" }}>
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
          {isOwner ? <Link href="/app/settings">Finish setup →</Link> : <span>Ask the owner to finish setup.</span>}
        </div>
      )}

      <div className="dash">
        <div className="page-head">
          <div>
            <h1>Today</h1>
            <p>{formatDay(today)}</p>
          </div>
          <div className="row">
            <Link className="btn secondary" href="/app/calendar">
              Week calendar
            </Link>
            <Link className="btn" href="/app/bookings/new">
              + Add booking
            </Link>
          </div>
        </div>

        <section className="dash-main">
          <div className="card">
            <h2>Today&apos;s appointments</h2>
            {todays.length === 0 ? (
              <Empty title="No appointments today.">
                <p>When clients book, or you add a booking, they show up here, soonest first.</p>
              </Empty>
            ) : (
              <BookingRows rows={todays} tz={tz} />
            )}
          </div>

          <div className="card">
            <h2>Next 7 days</h2>
            {week.length === 0 ? (
              <Empty title="Nothing booked this week yet.">
                {issues.length === 0 && (
                  <p>
                    Share your booking link: <a href={bookingLink}>{bookingLink}</a>
                  </p>
                )}
              </Empty>
            ) : (
              [...byDay.entries()].map(([d, rows]) => (
                <div key={d}>
                  <h3>{formatDay(d)}</h3>
                  <BookingRows rows={rows} tz={tz} />
                </div>
              ))
            )}
          </div>

        </section>

        <aside className="dash-side">
          <div className="card">
            <h2>Revenue Recovered</h2>
            <div className="big">{money(recoveredTotal)}</div>
            <p className="muted small">
              {recovered.remindedCount} visit{recovered.remindedCount === 1 ? "" : "s"} confirmed by text reminder (
              {money(recovered.remindedCents)}) · {recovered.rebookedCount} visit{recovered.rebookedCount === 1 ? "" : "s"}{" "}
              from rebooking nudges ({money(recovered.rebookedCents)}). Counts completed visits only.
            </p>
          </div>

          <div className="card">
            <h2>Alerts</h2>
            {conflicts.size > 0 && (
              <div className="msg warn">
                <strong>
                  {conflicts.size} appointment{conflicts.size === 1 ? "" : "s"} in the next 7 days{" "}
                  {conflicts.size === 1 ? "is" : "are"} too close to calendar events.
                </strong>{" "}
                <Link href="/app/calendar">Review them on the calendar</Link>
              </div>
            )}
            {alerts.length === 0 && conflicts.size === 0 ? (
              <Empty title="All clear.">
                <p>Client cancellations, failed texts, calendar problems, and appointments too close to calendar events show here.</p>
              </Empty>
            ) : (
              <ul className="list">
                {alerts.map((a, i) => (
                  <li key={i}>
                    <span className={`tag ${a.kind === "cancel" || a.kind === "moved" ? "" : "failed"}`}>{a.kind}</span> {a.text}
                    {a.kind === "payment" && (
                      <>
                        {" "}
                        <Link href="/app/settings#down-payments">Add a payment link</Link>
                      </>
                    )}
                    {a.kind === "refund" && a.booking_id && (
                      <>
                        {" "}
                        <Link href={`/app/bookings/${a.booking_id}`}>Open the booking</Link>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {issues.length === 0 && (
            <p className="muted small">
              Your booking link: <a href={bookingLink}>{bookingLink}</a>
            </p>
          )}
        </aside>
      </div>
    </>
  );
}
