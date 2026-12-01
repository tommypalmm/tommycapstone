import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelAppointment, markRefund, saveNotes, setBookingStatus } from "@/app/actions/bookings";
import { Empty, Flash, param, StatusTag, type SearchParams } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { calendarView } from "@/lib/availability";
import { hasStarted } from "@/lib/bookings";
import { one, query } from "@/lib/db";
import { appUrl, money } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { hasFeature } from "@/lib/plans";
import { formatDateTime, formatTime } from "@/lib/time";

interface Detail {
  id: string;
  start_time: Date;
  end_time: Date;
  status: string;
  source: string;
  price_cents: number;
  manage_token: string;
  external_event_id: string | null;
  staff_id: string;
  deposit_cents: number;
  deposit_status: string | null;
  refund_status: string | null;
  refunded_at: Date | null;
  client_id: string;
  client_name: string;
  phone_e164: string;
  sms_consent: boolean;
  sms_opted_out_at: Date | null;
  dog_name: string | null;
  dog_breed: string | null;
  service_name: string;
  service_type: string;
  staff_name: string;
}

function StatusButton({ id, status, label, danger }: { id: string; status: string; label: string; danger?: boolean }) {
  return (
    <form action={setBookingStatus} className="inline">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={danger ? "danger" : "secondary"}>{label}</button>
    </form>
  );
}

export default async function BookingDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const m = await requireMember();
  const { account } = m;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const b = await one<Detail>(
    `SELECT b.*, c.name AS client_name, c.phone_e164, c.sms_consent, c.sms_opted_out_at,
            d.name AS dog_name, d.breed AS dog_breed, s.name AS service_name, s.type AS service_type, st.name AS staff_name
     FROM bookings b JOIN clients c ON c.id = b.client_id LEFT JOIN dogs d ON d.id = b.dog_id
     JOIN services s ON s.id = b.service_id JOIN staff st ON st.id = b.staff_id
     WHERE b.id = $1 AND b.account_id = $2`,
    [id, account.id],
  );
  if (!b) notFound();
  const [notes, jobs] = await Promise.all([
    one<{ notes: string | null; homework: string | null; share_token: string }>(
      "SELECT notes, homework, share_token FROM session_notes WHERE booking_id = $1",
      [b.id],
    ),
    query<{ kind: string; status: string; outcome: string | null; run_at: Date; last_error: string | null }>(
      "SELECT kind, status, outcome, run_at, last_error FROM jobs WHERE booking_id = $1 ORDER BY run_at",
      [b.id],
    ),
  ]);
  const tz = account.timezone;
  const open = b.status === "pending" || b.status === "confirmed";
  const started = hasStarted(b);
  // Only upcoming open bookings can be "too close"; past ones are history.
  const view =
    open && new Date(b.end_time).getTime() > Date.now()
      ? await calendarView(account, [b], new Date(new Date(b.start_time).getTime() - 86400_000), new Date(new Date(b.end_time).getTime() + 86400_000))
      : null;
  const conflict = view?.conflicts.get(b.id);
  const showTitle = m.isOwner || b.staff_id === m.staff.id;
  const upcoming = new Date(b.start_time).getTime() > Date.now();
  const canText = b.sms_consent && !b.sms_opted_out_at;
  const confirmCancel = open && param(sp, "cancel") === "1";

  return (
    <>
      <p>
        <Link href="/app">← Today</Link> · <Link href="/app/calendar">Calendar</Link>
      </p>
      <Flash sp={sp} />
      {confirmCancel && (
        <div className="modal-backdrop">
          <form action={cancelAppointment} className="modal card" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
            <input type="hidden" name="id" value={b.id} />
            <h2 id="cancel-title" style={{ marginTop: 0 }}>
              Cancel this appointment?
            </h2>
            <p>
              <strong>{b.dog_name ?? "Dog"}</strong> · {b.service_name} · {formatDateTime(new Date(b.start_time), tz)} with{" "}
              {b.staff_name}
            </p>
            {!upcoming ? (
              <p>This appointment has already started, so no text is sent.</p>
            ) : canText ? (
              <p>We&apos;ll text {b.client_name} that it&apos;s cancelled, with a link to book again.</p>
            ) : (
              <p>
                {b.client_name} {b.sms_opted_out_at ? "replied STOP" : "hasn't agreed to texts"}, so we can&apos;t text them.
                Call them at <a href={`tel:${b.phone_e164}`}>{formatPhone(b.phone_e164)}</a>.
              </p>
            )}
            {b.deposit_status === "reported_paid" && (
              <div className="msg warn">
                <p style={{ marginTop: 0 }}>
                  {b.client_name} reported paying a <strong>{money(b.deposit_cents)} down payment</strong>. PetPro can&apos;t
                  send money back, so refund it from your payment account.
                </p>
                <label className="check">
                  <input type="checkbox" name="refunded" />I&apos;ve already refunded the {money(b.deposit_cents)}
                </label>
                <p className="hint">
                  Leave this unchecked and we&apos;ll tell {b.client_name} the refund is on its way, then remind you here until
                  you mark it refunded.
                </p>
              </div>
            )}
            {b.deposit_status === "awaiting" && (
              <p className="small">The {money(b.deposit_cents)} down payment was never paid, so there&apos;s nothing to refund.</p>
            )}
            {b.external_event_id && <p className="small muted">It&apos;s also removed from Google Calendar.</p>}
            <div className="row" style={{ marginTop: 12 }}>
              <button className="danger">{upcoming && canText ? "Cancel and notify client" : "Cancel appointment"}</button>
              <Link className="btn secondary" href={`/app/bookings/${b.id}`}>
                Keep appointment
              </Link>
            </div>
          </form>
        </div>
      )}
      <div className="card">
        <div className="spread">
          <h1 style={{ margin: 0 }}>{b.dog_name ?? "Booking"}</h1>
          <StatusTag status={b.status} />
        </div>
        <p>
          <strong>{b.service_name}</strong> · {money(b.price_cents)}
        </p>
        <p>{formatDateTime(new Date(b.start_time), tz)} · with {b.staff_name}</p>
        <p>
          <Link href={`/app/clients/${b.client_id}`}>{b.client_name}</Link> · <a href={`tel:${b.phone_e164}`}>{formatPhone(b.phone_e164)}</a>
        </p>
        <p className="muted small">
          Source: {b.source} · Texts: {b.sms_opted_out_at ? "opted out (STOP)" : b.sms_consent ? "opted in" : "no consent"}
          {b.external_event_id && " · on Google Calendar"}
        </p>
        {b.deposit_status && (
          <p className="small">
            Down payment {money(b.deposit_cents)}:{" "}
            {b.deposit_status === "reported_paid" ? (
              <strong>client reported paid</strong>
            ) : b.status === "cancelled" ? (
              "not paid in time, so the hold was released"
            ) : (
              <strong>waiting for the client to pay</strong>
            )}
            {b.deposit_status === "reported_paid" && !b.refund_status && (
              <span className="muted"> · check your payment account to confirm it arrived</span>
            )}
          </p>
        )}
        {b.refund_status === "owed" && (
          <div className="msg warn">
            <strong>Refund owed: {money(b.deposit_cents)} to {b.client_name}.</strong> Send it from your payment account, then
            mark it here so we can tell them.
            <form action={markRefund} style={{ marginTop: 8 }}>
              <input type="hidden" name="id" value={b.id} />
              <button className="secondary">I&apos;ve refunded {money(b.deposit_cents)}</button>
            </form>
          </div>
        )}
        {b.refund_status === "refunded" && b.refunded_at && (
          <p className="small">
            Down payment refunded {formatDateTime(new Date(b.refunded_at), tz)}.
          </p>
        )}
        {conflict && (
          <div className="msg warn" role="alert">
            <strong>
              Too close to: {showTitle ? conflict.title : "a calendar event"} at {formatTime(new Date(conflict.start), tz)}–
              {formatTime(new Date(conflict.end), tz)}.
            </strong>{" "}
            Cancel this booking to free the time, or move the other event in Google Calendar.
          </div>
        )}
        {view?.error && <p className="small muted">{view.error}</p>}
        <div className="row" style={{ marginTop: 12 }}>
          {started && b.status !== "completed" && b.status !== "cancelled" && (
            <StatusButton id={b.id} status="completed" label="Mark completed" />
          )}
          {started && open && <StatusButton id={b.id} status="no_show" label="No-show" />}
          {open && (
            <Link className="btn danger" href={`/app/bookings/${b.id}?cancel=1`}>
              Cancel booking
            </Link>
          )}
        </div>
      </div>

      {hasFeature(account.plan, "session_notes") && (
        <form action={saveNotes} className="card">
          <input type="hidden" name="id" value={b.id} />
          <h2 style={{ marginTop: 0 }}>Session notes</h2>
          <p className="muted small">The client can read these from a private link, no app needed.</p>
          <label htmlFor="notes">Notes</label>
          <textarea id="notes" name="notes" defaultValue={notes?.notes ?? ""} />
          <label htmlFor="homework">Homework</label>
          <textarea id="homework" name="homework" defaultValue={notes?.homework ?? ""} />
          <div className="row" style={{ marginTop: 12 }}>
            <button>Save notes</button>
            <button name="send" value="1" className="secondary">
              Save &amp; text link to client
            </button>
          </div>
          {notes && (
            <p className="small">
              Client link: <a href={`${appUrl()}/n/${notes.share_token}`}>{`${appUrl()}/n/${notes.share_token}`}</a>
            </p>
          )}
        </form>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Automatic texts</h2>
        {jobs.length === 0 ? (
          <Empty title="No texts scheduled for this booking." />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Text</th>
                <th>When</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.kind}>
                  <td>{j.kind.replace("_", " ")}</td>
                  <td>{formatDateTime(new Date(j.run_at), tz)}</td>
                  <td>
                    <StatusTag status={j.status} />
                    {j.outcome && ` ${j.outcome}`}
                    {j.last_error && <div className="small muted">{j.last_error}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="small muted">
          Client&apos;s manage link: <a href={`/c/${b.manage_token}`}>/c/{b.manage_token}</a>
        </p>
      </div>
    </>
  );
}
