import { query } from "./db";
import { money } from "./format";
import { formatDateTime } from "./time";

export interface BookingListRow {
  id: string;
  start_time: Date;
  end_time: Date;
  status: string;
  source: string;
  price_cents: number;
  client_id: string;
  staff_id: string;
  client_name: string;
  phone_e164: string;
  dog_name: string | null;
  service_name: string;
  staff_name: string;
}

export function listBookings(accountId: string, from: Date, to: Date, opts: { includeCancelled?: boolean } = {}) {
  return query<BookingListRow>(
    `SELECT b.id, b.start_time, b.end_time, b.status, b.source, b.price_cents, b.client_id, b.staff_id,
            c.name AS client_name, c.phone_e164, d.name AS dog_name, s.name AS service_name, st.name AS staff_name
     FROM bookings b
     JOIN clients c ON c.id = b.client_id
     LEFT JOIN dogs d ON d.id = b.dog_id
     JOIN services s ON s.id = b.service_id
     JOIN staff st ON st.id = b.staff_id
     WHERE b.account_id = $1 AND b.start_time >= $2 AND b.start_time < $3
       ${opts.includeCancelled ? "" : "AND b.status <> 'cancelled'"}
     ORDER BY b.start_time`,
    [accountId, from, to],
  );
}

/**
 * Revenue Recovered: money from visits the platform plausibly saved.
 *  - reminded:  completed visits where the client replied C to the reminder
 *  - rebooked:  completed visits booked from a rebooking nudge
 */
export async function revenueRecovered(accountId: string) {
  const [r] = await query<{ reminded_cents: string; reminded_n: string; rebooked_cents: string; rebooked_n: string }>(
    `SELECT
       COALESCE(SUM(b.price_cents) FILTER (WHERE j.outcome = 'confirmed'), 0) AS reminded_cents,
       COUNT(*) FILTER (WHERE j.outcome = 'confirmed') AS reminded_n,
       COALESCE(SUM(b.price_cents) FILTER (WHERE b.source = 'rebook'), 0) AS rebooked_cents,
       COUNT(*) FILTER (WHERE b.source = 'rebook') AS rebooked_n
     FROM bookings b
     LEFT JOIN jobs j ON j.booking_id = b.id AND j.kind = 'reminder'
     WHERE b.account_id = $1 AND b.status = 'completed'`,
    [accountId],
  );
  return {
    remindedCents: Number(r.reminded_cents),
    remindedCount: Number(r.reminded_n),
    rebookedCents: Number(r.rebooked_cents),
    rebookedCount: Number(r.rebooked_n),
  };
}

export interface DashboardAlert {
  kind: string;
  text: string;
  at: Date;
  booking_id: string | null;
}

/** Who closed the booking, in words: a client cancel, a team cancel, an expired hold, or a move. */
function cancellationText(b: { cancelled_by: string | null; client: string; service: string; moved_to: Date | null; timezone: string }): string {
  switch (b.cancelled_by) {
    case "client":
      return `${b.client} cancelled ${b.service}`;
    case "team":
      return `You cancelled ${b.client}'s ${b.service}`;
    case "system":
      return `${b.client}'s ${b.service} was released: the down payment wasn't reported in time`;
    case "reschedule":
      return b.moved_to
        ? `${b.client} moved ${b.service} to ${formatDateTime(new Date(b.moved_to), b.timezone)}`
        : `${b.client} moved ${b.service}`;
    default:
      return `${b.client}'s ${b.service} was cancelled`;
  }
}

/** The dashboard's Alerts card: recent cancellations and failed texts, refunds owed, calendar problems. */
export async function dashboardAlerts(accountId: string): Promise<DashboardAlert[]> {
  const [cancellations, failedTexts, refundsOwed, calendarProblems, unpaidDeposits] = await Promise.all([
    query<{ id: string; cancelled_at: Date; cancelled_by: string | null; client: string; service: string; moved_to: Date | null; timezone: string }>(
      `SELECT b.id, b.cancelled_at, b.cancelled_by, c.name AS client, s.name AS service, nb.start_time AS moved_to, a.timezone
       FROM bookings b JOIN clients c ON c.id = b.client_id JOIN services s ON s.id = b.service_id
       JOIN accounts a ON a.id = b.account_id
       LEFT JOIN bookings nb ON nb.rescheduled_from = b.id AND nb.account_id = b.account_id
       WHERE b.account_id = $1 AND b.cancelled_at > now() - interval '7 days'`,
      [accountId],
    ),
    query<{ kind: string; last_error: string | null; done_at: Date; booking_id: string | null }>(
      `SELECT kind, last_error, done_at, booking_id FROM jobs
       WHERE account_id = $1 AND status = 'failed' AND done_at > now() - interval '7 days'`,
      [accountId],
    ),
    query<{ id: string; cancelled_at: Date; deposit_cents: number; client: string; service: string }>(
      `SELECT b.id, b.cancelled_at, b.deposit_cents, c.name AS client, s.name AS service
       FROM bookings b JOIN clients c ON c.id = b.client_id JOIN services s ON s.id = b.service_id
       WHERE b.account_id = $1 AND b.refund_status = 'owed'`,
      [accountId],
    ),
    query<{ staff: string; last_error: string | null }>(
      `SELECT st.name AS staff, cc.last_error
       FROM calendar_connections cc JOIN staff st ON st.id = cc.staff_id
       WHERE st.account_id = $1 AND cc.sync_state = 'error'`,
      [accountId],
    ),
    query<{ n: number }>(
      `SELECT count(*)::int AS n FROM services s JOIN accounts a ON a.id = s.account_id
       WHERE s.account_id = $1 AND s.active AND s.requires_deposit AND s.deposit_cents > 0
         AND coalesce(a.deposit_link, '') = ''`,
      [accountId],
    ),
  ]);
  const now = new Date();
  const alerts: DashboardAlert[] = [
    ...cancellations.map((b) => ({
      kind: b.cancelled_by === "reschedule" ? "moved" : "cancel",
      text: cancellationText(b),
      at: b.cancelled_at,
      booking_id: b.id,
    })),
    ...failedTexts.map((j) => ({
      kind: "failed",
      text: `A ${j.kind} text failed to send: ${j.last_error ?? "unknown error"}`,
      at: j.done_at,
      booking_id: j.booking_id,
    })),
    ...refundsOwed.map((b) => ({
      kind: "refund",
      text: `Refund owed: ${b.client} paid a ${money(b.deposit_cents)} down payment on a cancelled ${b.service}. Mark it refunded once sent.`,
      at: b.cancelled_at,
      booking_id: b.id,
    })),
    ...calendarProblems.map((c) => ({
      kind: "calendar",
      text: `${c.staff}'s Google Calendar has a problem: ${c.last_error ?? "unknown"}`,
      at: now,
      booking_id: null,
    })),
    ...(unpaidDeposits[0]?.n
      ? [{
          kind: "payment",
          text: `${unpaidDeposits[0].n} service${unpaidDeposits[0].n === 1 ? " requires" : "s require"} a down payment, but you haven't added a payment link, so clients book without paying. Add it in Settings → Down payments.`,
          at: now,
          booking_id: null,
        }]
      : []),
  ];
  return alerts.sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime()).slice(0, 10);
}
