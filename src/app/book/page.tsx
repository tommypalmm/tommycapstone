import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty, ErrorBox, Flash, param, Paw, type SearchParams } from "@/components/ui";
import { availableSlots, goLiveIssues, selfServeWindow, type Slot } from "@/lib/availability";
import { consentText, DEPOSIT_HOLD_MIN, depositApplies } from "@/lib/bookings";
import { CalendarUnavailableError } from "@/lib/calendar";
import { one, query } from "@/lib/db";
import { money } from "@/lib/format";
import { addDaysYmd, formatDateTime, formatDay, formatTime, ymdInTz } from "@/lib/time";
import type { Account, Service } from "@/lib/types";
import { reportDeposit } from "./actions";
import { BookingForm } from "./BookingForm";
import { accountBySlug, bookUrl, CARRY, MetaPixel, reschedulable, type Moving } from "./shared";

export const metadata = { title: "Book an appointment" };

function Shell({ account, embed, children }: { account: Account; embed: boolean; children: React.ReactNode }) {
  return (
    <main className="wrap narrow" style={embed ? { padding: 8 } : undefined}>
      <MetaPixel pixelId={account.meta_pixel_id} />
      {!embed && (
        <div className="hero" style={{ padding: "20px 0 4px" }}>
          <Paw />
          <h1 style={{ margin: "6px 0 0" }}>{account.business_name}</h1>
        </div>
      )}
      {children}
    </main>
  );
}

/** Shown on every step while a client is moving an existing booking. */
function MovingNote({ moving, tz }: { moving: Moving; tz: string }) {
  return (
    <div className="msg" role="status">
      Rescheduling <strong>{moving.service}</strong>
      {moving.dog && ` for ${moving.dog}`}, now {formatDateTime(new Date(moving.start_time), tz)}. That time stays booked
      until you confirm a new one.{" "}
      <Link href={`/c/${moving.manage_token}`}>Keep my current time</Link>
    </div>
  );
}

async function firstDayWithSlots(account: Account, service: Service, from: string, last: string): Promise<string | null> {
  for (let i = 0; i < 21; i++) {
    const d = addDaysYmd(from, i);
    if (d > last) break;
    if ((await availableSlots(account, service, d, { selfServe: true })).length) return d;
  }
  return null;
}

export default async function BookPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const carry: Record<string, string | undefined> = Object.fromEntries(CARRY.map((k) => [k, param(sp, k)]));
  const account = await accountBySlug(carry.b);
  if (!account) notFound();
  const embed = carry.embed === "1";

  if (account.status !== "active") {
    return (
      <Shell account={account} embed={embed}>
        <div className="card empty">
          <strong>{account.business_name} isn&apos;t taking online bookings anymore.</strong>
          {account.phone && <p>Please contact them directly.</p>}
        </div>
      </Shell>
    );
  }

  const services = await query<Service>("SELECT * FROM services WHERE account_id = $1 ORDER BY type, name", [account.id]);
  const issues = goLiveIssues(account, services);
  if (issues.length) {
    return (
      <Shell account={account} embed={embed}>
        <div className="card empty">
          <strong>Online booking isn&apos;t open yet.</strong>
          <p>Please check back soon, or contact {account.business_name} directly.</p>
        </div>
      </Shell>
    );
  }
  const active = services.filter((s) => s.active && s.duration_min > 0);
  const tz = account.timezone;
  const moving = await reschedulable(account, carry.reschedule);
  if (!moving) delete carry.reschedule;

  // Done
  const doneToken = param(sp, "done");
  if (doneToken) {
    const b = await one<{
      start_time: Date;
      created_at: Date;
      status: string;
      service: string;
      dog: string | null;
      consent: boolean;
      deposit_cents: number;
      deposit_status: string | null;
    }>(
      `SELECT b.start_time, b.created_at, b.status, s.name AS service, d.name AS dog, c.sms_consent AS consent,
         b.deposit_cents, b.deposit_status
       FROM bookings b JOIN services s ON s.id = b.service_id JOIN clients c ON c.id = b.client_id LEFT JOIN dogs d ON d.id = b.dog_id
       WHERE b.manage_token = $1 AND b.account_id = $2`,
      [doneToken, account.id],
    );
    if (!b) notFound();

    // The hold ran out before the client said they paid.
    if (b.status === "cancelled" && b.deposit_status === "awaiting") {
      return (
        <Shell account={account} embed={embed}>
          <div className="card">
            <ErrorBox title="This time is no longer held.">
              We held it for {DEPOSIT_HOLD_MIN} minutes for the down payment. Please pick a time and book again.
            </ErrorBox>
            <Link className="btn block" href={bookUrl(carry)}>
              Book again
            </Link>
          </div>
        </Shell>
      );
    }

    // Step 4: down payment through the owner's own payment link (0007).
    if (b.status === "pending" && b.deposit_status === "awaiting") {
      const heldUntil = new Date(new Date(b.created_at).getTime() + DEPOSIT_HOLD_MIN * 60_000);
      return (
        <Shell account={account} embed={embed}>
          <h2>Almost done: pay your down payment</h2>
          <Flash sp={sp} />
          <div className="card">
            <p>
              <strong>{b.service}</strong>
              {b.dog && ` for ${b.dog}`}
            </p>
            <p>{formatDateTime(new Date(b.start_time), tz)}</p>
            <p>
              {account.business_name} asks for a <strong>{money(b.deposit_cents)}</strong> down payment to hold this time.
              {account.deposit_policy && ` ${account.deposit_policy}`}
            </p>
            <p className="muted small">We&apos;re holding this time until {formatTime(heldUntil, tz)}.</p>
            <a className="btn block" href={`/pay/start/${doneToken}`} target="_blank" rel="noopener">
              Pay {money(b.deposit_cents)} down payment
            </a>
            <p className="muted small">
              The payment page opens in a new tab. When you&apos;re done you&apos;ll come back here, or tap the button below.
            </p>
            <form action={reportDeposit}>
              <input type="hidden" name="token" value={doneToken} />
              {Object.entries(carry).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
              <button className="btn secondary block">I&apos;ve paid</button>
            </form>
          </div>
        </Shell>
      );
    }

    return (
      <Shell account={account} embed={embed}>
        <MetaPixel pixelId={account.meta_pixel_id} event="Schedule" />
        <div className="msg ok">
          <strong>You&apos;re booked!</strong>
        </div>
        <div className="card">
          <p>
            <strong>{b.service}</strong>
            {b.dog && ` for ${b.dog}`}
          </p>
          <p>{formatDateTime(new Date(b.start_time), tz)}</p>
          {b.deposit_status === "reported_paid" && (
            <p className="small">
              Your {money(b.deposit_cents)} down payment is noted. You&apos;re good!
            </p>
          )}
          <p className="muted small">
            {b.consent ? "We'll text you a confirmation now and a reminder before your visit." : "Save this page. You didn't opt in to texts."}
          </p>
          <Link className="btn secondary block" href={`/c/${doneToken}`}>
            Change or cancel
          </Link>
        </div>
      </Shell>
    );
  }

  // Step 1: service
  const serviceId = param(sp, "service");
  const service = active.find((s) => s.id === serviceId);
  if (!service) {
    return (
      <Shell account={account} embed={embed}>
        <Flash sp={sp} />
        {moving && <MovingNote moving={moving} tz={tz} />}
        <h2>Choose a service</h2>
        {active.length === 0 ? (
          <div className="card">
            <Empty title="No services are available right now." />
          </div>
        ) : (
          <ul className="list card">
            {active.map((s) => (
              <li key={s.id}>
                <Link href={bookUrl(carry, { service: s.id })} style={{ textDecoration: "none", color: "inherit" }}>
                  <div className="spread">
                    <strong>{s.name}</strong>
                    <span>{money(s.price_cents)}</span>
                  </div>
                  <div className="muted small">
                    {s.type === "training" ? "Training" : "Grooming"} · {s.duration_min} min
                    {depositApplies(account, s) && ` · ${money(s.deposit_cents)} down payment`}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Shell>
    );
  }

  // Step 3: details (time chosen)
  const time = param(sp, "time");
  const date = param(sp, "date");
  if (time && date) {
    const start = new Date(time);
    // A down payment already reported on the booking being moved carries over to the new time.
    const needsDeposit = depositApplies(account, service) && moving?.deposit_status !== "reported_paid";
    return (
      <Shell account={account} embed={embed}>
        <p>
          <Link href={bookUrl(carry, { service: service.id, date })}>← Pick a different time</Link>
        </p>
        {moving && <MovingNote moving={moving} tz={tz} />}
        <h2>
          {service.name}
          <br />
          <span className="muted">{formatDateTime(start, tz)}</span>
        </h2>
        {(account.cancellation_policy || account.refund_policy || needsDeposit) && (
          <div className="card small">
            {needsDeposit && (
              <p>
                Down payment: {money(service.deposit_cents)}, paid on the next step. {account.deposit_policy}
              </p>
            )}
            {account.cancellation_policy && <p>Cancellation: {account.cancellation_policy}</p>}
            {account.refund_policy && <p>Refunds: {account.refund_policy}</p>}
          </div>
        )}
        <BookingForm
          hidden={{
            ...(Object.fromEntries(Object.entries(carry).filter(([, v]) => v)) as Record<string, string>),
            service: service.id,
            time,
            date,
          }}
          consentText={consentText(account.business_name)}
          submitLabel={
            needsDeposit ? "Continue to down payment" : moving ? "Confirm new time" : "Confirm booking"
          }
          moving={moving ? { name: moving.client, phone: moving.phone_e164, dog: moving.dog } : undefined}
        />
      </Shell>
    );
  }

  // Step 2: time
  // Only offer days inside the owner's booking window (min notice to max days ahead).
  const window = selfServeWindow(account);
  const firstDay = ymdInTz(new Date(window.earliest), tz);
  const lastDay = ymdInTz(new Date(window.latest), tz);
  let slots: Slot[] = [];
  let calendarError: string | null = null;
  let day = date && date >= firstDay && date <= lastDay ? date : null;
  try {
    day ??= (await firstDayWithSlots(account, service, firstDay, lastDay)) ?? firstDay;
    slots = await availableSlots(account, service, day, { selfServe: true });
  } catch (e) {
    if (!(e instanceof CalendarUnavailableError)) throw e;
    calendarError = e.message;
    day ??= firstDay;
  }
  const days = Array.from({ length: 14 }, (_, i) => addDaysYmd(firstDay, i)).filter((d) => d <= lastDay);
  if (!days.includes(day)) days.unshift(day);

  return (
    <Shell account={account} embed={embed}>
      <p>
        <Link href={bookUrl(carry)}>← Services</Link>
      </p>
      <h2>{service.name}</h2>
      <Flash sp={sp} />
      {moving && <MovingNote moving={moving} tz={tz} />}
      <div className="days" role="list">
        {days.map((d) => (
          <Link key={d} role="listitem" className={d === day ? "on" : ""} href={bookUrl(carry, { service: service.id, date: d })}>
            {formatDay(d).split(",")[0].slice(0, 3)}
            <br />
            <strong>{Number(d.slice(8))}</strong>
          </Link>
        ))}
      </div>
      <h3>{formatDay(day)}</h3>
      {calendarError ? (
        <ErrorBox title="Can't load times right now.">{calendarError}</ErrorBox>
      ) : slots.length === 0 ? (
        <div className="card">
          <Empty title="No open times this day.">
            <p>
              Try another day. Online bookings need at least {account.min_notice_hours} hours&apos; notice and open up to{" "}
              {account.max_advance_days} days ahead.
            </p>
          </Empty>
        </div>
      ) : (
        <div className="slots">
          {slots.map((s) => (
            <Link key={s.start.toISOString()} href={bookUrl(carry, { service: service.id, date: day, time: s.start.toISOString() })}>
              {formatTime(s.start, tz)}
            </Link>
          ))}
        </div>
      )}
      <p className="muted small" style={{ marginTop: 16 }}>
        Times shown in {tz.replace("_", " ")}.
      </p>
    </Shell>
  );
}
