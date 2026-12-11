import { freeStaffAt, goLiveIssues, onSlotGrid, selfServeWindow, staffIsFree } from "./availability";
import { CalendarUnavailableError, createCalendarEvent, deleteCalendarEvent } from "./calendar";
import { isUniqueViolation, one, query, tx, type Querier } from "./db";
import { appUrl, money, token } from "./format";
import { normalizePhone } from "./phone";
import { hasFeature } from "./plans";
import { sendSms } from "./sms";
import { formatDateTime, ymdInTz } from "./time";
import { jobsRunHere, runDueJobs } from "./jobs";
import { after } from "next/server";
import type { Account, Booking, Service, Staff } from "./types";

export function consentText(businessName: string): string {
  return `I agree to receive appointment texts (confirmations, reminders, rebooking and review requests) from ${businessName}. Msg & data rates may apply. Reply STOP to opt out.`;
}

export const SLOT_TAKEN_MSG = "Sorry, that time was just taken by someone else. Please pick another time and try again.";
export const OFF_GRID_MSG = "That time isn't one of the open times. Please pick a time from the list.";

export type Source = "organic" | "meta" | "referral" | "rebook" | "owner";

/** How long an unpaid down-payment booking holds its slot before it's released. */
export const DEPOSIT_HOLD_MIN = 30;

/** A down payment applies when the owner turned it on for the service and set a payment link (0007). */
export function depositApplies(account: Account, service: Service): boolean {
  return service.requires_deposit && service.deposit_cents > 0 && Boolean(account.deposit_link);
}

type Q = { query: Querier["query"] };

/** Confirmation now, and the 24h reminders for the client and the owner. */
/** `onlineBooking`: the client booked it themselves, so the owner gets a "new booking" text right away. */
async function scheduleConfirmedJobs(q: Q, b: Booking, onlineBooking: boolean) {
  await q.query(
    "INSERT INTO jobs (account_id, booking_id, client_id, kind, run_at) VALUES ($1, $2, $3, 'confirmation', now()) ON CONFLICT DO NOTHING",
    [b.account_id, b.id, b.client_id],
  );
  if (onlineBooking) {
    await q.query(
      "INSERT INTO jobs (account_id, booking_id, client_id, kind, run_at) VALUES ($1, $2, $3, 'owner_new_booking', now()) ON CONFLICT DO NOTHING",
      [b.account_id, b.id, b.client_id],
    );
  }
  const reminderAt = new Date(new Date(b.start_time).getTime() - 24 * 3600_000);
  if (reminderAt.getTime() > Date.now()) {
    for (const kind of ["reminder", "owner_reminder"]) {
      await q.query(
        "INSERT INTO jobs (account_id, booking_id, client_id, kind, run_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING",
        [b.account_id, b.id, b.client_id, kind, reminderAt],
      );
    }
  }
}

export function sourceFrom(params: { src?: string; utm_source?: string; ref?: string }): Source {
  const s = (params.src ?? params.utm_source ?? "").toLowerCase();
  if (["meta", "facebook", "fb", "instagram", "ig"].includes(s)) return "meta";
  if (s === "rebook") return "rebook";
  if (s === "referral" || params.ref) return "referral";
  return "organic";
}

interface CreateArgs {
  account: Account;
  service: Service;
  start: Date;
  staffId?: string;
  selfServe: boolean;
  client: { name: string; phone: string; email?: string };
  dog: { name: string; breed?: string; size?: string };
  consent: boolean;
  source: Source;
  /** Rescheduling: the client's current booking. It stays booked until the new one is final. */
  reschedule?: Booking;
}

export type CreateResult = { ok: true; booking: Booking } | { ok: false; error: string; taken?: boolean };

const COLLISION_WINDOW_MS = 1500;
const COLLISION_MSG = "Someone else tried to book this exact time at the same moment. Please pick a time and try again.";

/**
 * Decision #19: two confirms of the same staff + slot that arrive together are both rejected, and both
 * clients are told to try again. Each confirm records an attempt, waits out the window, then looks for
 * another attempt within the window on either side. Both sides see each other, so neither books.
 * Confirms further apart than the window fall through to the unique index: first one wins.
 */
async function collidingConfirm(staffId: string, start: Date): Promise<boolean> {
  await query("DELETE FROM slot_attempts WHERE created_at < now() - interval '10 minutes'");
  const [mine] = await query<{ id: string; created_at: Date }>(
    "INSERT INTO slot_attempts (staff_id, start_time) VALUES ($1, $2) RETURNING id, created_at",
    [staffId, start],
  );
  await new Promise((r) => setTimeout(r, COLLISION_WINDOW_MS));
  const other = await one(
    `SELECT 1 FROM slot_attempts
     WHERE staff_id = $1 AND start_time = $2 AND id <> $3
       AND created_at BETWEEN $4::timestamptz - $5 * interval '1 millisecond' AND $4::timestamptz + $5 * interval '1 millisecond'
     LIMIT 1`,
    [staffId, start, mine.id, mine.created_at, COLLISION_WINDOW_MS],
  );
  return Boolean(other);
}

export async function createBooking(a: CreateArgs): Promise<CreateResult> {
  const { account, service } = a;
  const services = await query<Service>("SELECT * FROM services WHERE account_id = $1", [account.id]);
  if (a.selfServe) {
    const issues = goLiveIssues(account, services);
    if (issues.length) return { ok: false, error: "This booking page isn't accepting bookings yet." };
  } else if (account.status !== "active") {
    return { ok: false, error: "This account is closed." };
  }
  if (!service.active || service.account_id !== account.id) return { ok: false, error: "That service isn't available." };

  const name = a.client.name.trim();
  const phone = normalizePhone(a.client.phone);
  const dogName = a.dog.name.trim();
  if (!name) return { ok: false, error: "Please enter your name." };
  if (!phone) return { ok: false, error: "Please enter a valid mobile number, like (315) 555-0100." };
  if (!dogName) return { ok: false, error: "Please enter your dog's name." };
  if (Number.isNaN(a.start.getTime())) return { ok: false, error: "Please pick a time." };
  if (a.selfServe) {
    const { earliest, latest } = selfServeWindow(account);
    if (a.start.getTime() < earliest) {
      return {
        ok: false,
        error: `Online bookings need at least ${account.min_notice_hours} hours' notice. Please pick a later time.`,
      };
    }
    if (a.start.getTime() > latest) {
      return {
        ok: false,
        error: `Online bookings open up to ${account.max_advance_days} days ahead. Please pick an earlier time.`,
      };
    }
  }
  if (!a.selfServe && a.start.getTime() < Date.now() - 3600_000) {
    return { ok: false, error: "That time is in the past." };
  }

  const end = new Date(a.start.getTime() + service.duration_min * 60_000);

  // Pick a staff member who is still free at confirm time. If Google can't be
  // read we refuse rather than risk a double booking.
  let staffId: string | undefined;
  try {
    if (a.selfServe) {
      const free = await freeStaffAt(account, service, ymdInTz(a.start, account.timezone), a.start, {
        selfServe: true,
        staffId: a.staffId,
        ignoreBookingId: a.reschedule?.id,
      });
      staffId = free[0];
    } else {
      const staff = await one<Staff>("SELECT * FROM staff WHERE id = $1 AND account_id = $2 AND active", [
        a.staffId,
        account.id,
      ]);
      if (staff && (await staffIsFree(account, staff, a.start, end))) staffId = staff.id;
      else if (staff) return { ok: false, error: `${staff.name} already has something at that time.`, taken: true };
    }
  } catch (e) {
    if (e instanceof CalendarUnavailableError) return { ok: false, error: e.message };
    throw e;
  }
  if (!staffId) {
    // A hand-edited time outside the hours or off the interval was never offered, so don't say "taken".
    if (a.selfServe && !(await onSlotGrid(account, service, a.start))) return { ok: false, error: OFF_GRID_MSG, taken: true };
    return { ok: false, error: SLOT_TAKEN_MSG, taken: true };
  }
  if (a.reschedule && new Date(a.reschedule.start_time).getTime() === a.start.getTime()) {
    return { ok: false, error: "That's your current time. Pick a different one, or keep your appointment as it is.", taken: true };
  }
  if (a.selfServe && (await collidingConfirm(staffId, a.start))) {
    return { ok: false, error: COLLISION_MSG, taken: true };
  }

  const consentAt = a.consent ? new Date() : null;
  // S4: on the client's own booking form, this booking's box is their current choice, so leaving it
  // unticked turns texts off for a returning client too. Owner-entered bookings and reschedules (which
  // show no box) can only add consent, never remove it.
  const formDecides = a.selfServe && !a.reschedule;
  // A reported down payment moves with a rescheduled booking instead of being asked for twice.
  const carriedDeposit = a.reschedule?.deposit_status === "reported_paid" ? a.reschedule.deposit_cents : 0;
  try {
    const booking = await tx(async (q) => {
      const [client] = await q.query<{ id: string }>(
        `INSERT INTO clients (account_id, name, phone_e164, email, sms_consent, sms_consent_at, sms_consent_text)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (account_id, phone_e164) DO UPDATE SET
           -- Keep the name already on file; a returning client's typing shouldn't rename them.
           name = clients.name,
           email = COALESCE(EXCLUDED.email, clients.email),
           sms_consent = CASE WHEN $8 THEN EXCLUDED.sms_consent ELSE clients.sms_consent OR EXCLUDED.sms_consent END,
           sms_consent_at = COALESCE(EXCLUDED.sms_consent_at, clients.sms_consent_at),
           sms_consent_text = COALESCE(EXCLUDED.sms_consent_text, clients.sms_consent_text),
           sms_opted_out_at = CASE WHEN EXCLUDED.sms_consent THEN NULL ELSE clients.sms_opted_out_at END
         RETURNING id`,
        [
          account.id,
          name,
          phone,
          a.client.email?.trim() || null,
          a.consent,
          consentAt,
          a.consent ? consentText(account.business_name) : null,
          formDecides,
        ],
      );
      let [dog] = await q.query<{ id: string }>(
        "SELECT id FROM dogs WHERE client_id = $1 AND lower(name) = lower($2) LIMIT 1",
        [client.id, dogName],
      );
      if (!dog) {
        [dog] = await q.query<{ id: string }>(
          "INSERT INTO dogs (client_id, name, breed, size) VALUES ($1, $2, $3, $4) RETURNING id",
          [client.id, dogName, a.dog.breed?.trim() || null, a.dog.size?.trim() || null],
        );
      }
      // An online booking that needs a down payment holds the slot as "pending" until the client
      // pays through the owner's link. Owner/staff bookings are never held.
      const deposit = a.selfServe && !carriedDeposit && depositApplies(account, service);
      const [b] = await q.query<Booking>(
        `INSERT INTO bookings (account_id, client_id, dog_id, service_id, staff_id, start_time, end_time, status, source,
           price_cents, manage_token, deposit_cents, deposit_status, deposit_reported_at, rescheduled_from)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING *`,
        [
          account.id, client.id, dog.id, service.id, staffId, a.start, end, deposit ? "pending" : "confirmed", a.source,
          service.price_cents, token(),
          deposit ? service.deposit_cents : carriedDeposit,
          deposit ? "awaiting" : carriedDeposit ? "reported_paid" : null,
          carriedDeposit ? new Date() : null,
          a.reschedule?.id ?? null,
        ],
      );
      if (deposit) {
        await q.query(
          `INSERT INTO jobs (account_id, booking_id, client_id, kind, run_at)
           VALUES ($1, $2, $3, 'deposit_expire', now() + $4 * interval '1 minute') ON CONFLICT DO NOTHING`,
          [account.id, b.id, client.id, DEPOSIT_HOLD_MIN],
        );
      } else {
        await scheduleConfirmedJobs(q, b, a.selfServe && !a.reschedule); // a move texts the owner "moved" instead
      }
      return b;
    });

    const eventId = await createCalendarEvent(staffId, {
      summary: `${service.name}: ${dogName} (${name})`,
      description: `Booked via PetPro OS. Client phone ${phone}.`,
      start: a.start,
      end,
      bookingId: booking.id,
    });
    if (eventId) await query("UPDATE bookings SET external_event_id = $1 WHERE id = $2", [eventId, booking.id]);
    // The old time is released only now that the new one is booked (or, with a down payment, once it's paid).
    if (a.reschedule && booking.status === "confirmed") await cancelBooking(a.reschedule, "reschedule", { movedTo: booking });
    // Send the confirmation now instead of waiting for the next cron tick.
    if (jobsRunHere()) after(() => runDueJobs().catch((e) => console.error("[jobs] immediate run failed:", e)));
    return { ok: true, booking };
  } catch (e) {
    // Decision #19: no hold step. The unique (staff, start) index rejects a later write to a booked slot.
    if (isUniqueViolation(e)) return { ok: false, error: SLOT_TAKEN_MSG, taken: true };
    throw e;
  }
}

/**
 * The client says they paid the down payment (back from the owner's payment link, or "I've paid").
 * The platform can't see the payment, so it's recorded as reported, not verified (0007).
 */
export async function confirmDeposit(manageToken: string): Promise<"confirmed" | "already" | "expired" | "missing"> {
  const b = await tx(async (q) => {
    const [row] = await q.query<Booking>(
      `UPDATE bookings SET status = 'confirmed', deposit_status = 'reported_paid', deposit_reported_at = now()
       WHERE manage_token = $1 AND status = 'pending' AND deposit_status = 'awaiting' RETURNING *`,
      [manageToken],
    );
    if (!row) return null;
    await q.query("UPDATE jobs SET status = 'cancelled', done_at = now() WHERE booking_id = $1 AND kind = 'deposit_expire' AND status = 'pending'", [
      row.id,
    ]);
    await scheduleConfirmedJobs(q, row, !row.rescheduled_from); // only online bookings take down payments
    return row;
  });
  if (b?.rescheduled_from) {
    const old = await one<Booking>("SELECT * FROM bookings WHERE id = $1", [b.rescheduled_from]);
    if (old) await cancelBooking(old, "reschedule", { movedTo: b });
  }
  if (b) {
    if (jobsRunHere()) after(() => runDueJobs().catch((e) => console.error("[jobs] immediate run failed:", e)));
    return "confirmed";
  }
  const existing = await one<Booking>("SELECT * FROM bookings WHERE manage_token = $1", [manageToken]);
  if (!existing) return "missing";
  return existing.status === "cancelled" ? "expired" : "already";
}

/**
 * Cancels a booking and reopens the slot. Whoever didn't cancel gets a text: the owner when the
 * client cancels, the client when the owner or staff cancel (0007). "system" (an unpaid down-payment
 * hold running out) texts nobody.
 */
export interface CancelResult {
  /** False when the booking was already closed, so nothing happened. */
  cancelled: boolean;
  /** False when its Google Calendar copy couldn't be removed. */
  calendarOk: boolean;
  /** Whether the client was texted. */
  texted: boolean;
}

export async function cancelBooking(
  booking: Booking,
  by: "client" | "team" | "system" | "reschedule",
  opts: { refunded?: boolean; movedTo?: Booking } = {},
): Promise<CancelResult> {
  // A team cancel of a booking with a reported down payment owes the client a refund,
  // which the owner sends from their own payment account (0007).
  const refund = by === "team" && booking.deposit_status === "reported_paid" ? (opts.refunded ? "refunded" : "owed") : null;
  const updated = await one<Booking>(
    `UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancelled_by = $3, refund_status = $2,
       refunded_at = CASE WHEN $2 = 'refunded' THEN now() END
     WHERE id = $1 AND status IN ('pending','confirmed') RETURNING *`,
    [booking.id, refund, by],
  );
  if (!updated) return { cancelled: false, calendarOk: true, texted: false };
  let texted = false;
  await query("UPDATE jobs SET status = 'cancelled', done_at = now() WHERE booking_id = $1 AND status = 'pending'", [
    booking.id,
  ]);
  await query("UPDATE jobs SET outcome = 'cancelled' WHERE booking_id = $1 AND kind = 'reminder' AND status = 'sent'", [
    booking.id,
  ]);
  const calendarOk = await deleteCalendarEvent(updated.staff_id, updated.external_event_id);

  if (by === "client" || by === "reschedule") {
    const account = await one<Account>("SELECT * FROM accounts WHERE id = $1", [booking.account_id]);
    const info = await one<{ client: string; dog: string | null; service: string }>(
      `SELECT c.name AS client, d.name AS dog, s.name AS service FROM bookings b
       JOIN clients c ON c.id = b.client_id LEFT JOIN dogs d ON d.id = b.dog_id JOIN services s ON s.id = b.service_id
       WHERE b.id = $1`,
      [booking.id],
    );
    if (account?.phone && info) {
      const what = `${info.service}${info.dog ? ` for ${info.dog}` : ""}`;
      const was = formatDateTime(new Date(booking.start_time), account.timezone);
      await sendSms({
        account,
        to: account.phone,
        body: opts.movedTo
          ? `${info.client} moved ${what} from ${was} to ${formatDateTime(new Date(opts.movedTo.start_time), account.timezone)}.`
          : `${info.client} cancelled ${what} on ${was}. The slot is open again.`,
      });
    }
  }

  if (by === "team" && new Date(booking.start_time).getTime() > Date.now()) {
    const account = await one<Account>("SELECT * FROM accounts WHERE id = $1", [booking.account_id]);
    const info = await one<{ client_id: string; phone_e164: string; sms_consent: boolean; sms_opted_out_at: Date | null; service: string }>(
      `SELECT c.id AS client_id, c.phone_e164, c.sms_consent, c.sms_opted_out_at, s.name AS service FROM bookings b
       JOIN clients c ON c.id = b.client_id JOIN services s ON s.id = b.service_id WHERE b.id = $1`,
      [booking.id],
    );
    // S4: no consent, no texts. STOP is honored.
    if (account && info?.sms_consent && !info.sms_opted_out_at) {
      await sendSms({
        account,
        to: info.phone_e164,
        clientId: info.client_id,
        body:
          `${account.business_name}: Your ${info.service} on ${formatDateTime(new Date(booking.start_time), account.timezone)} was cancelled.` +
          (refund === "refunded" ? ` Your ${money(booking.deposit_cents)} down payment has been refunded.` : "") +
          (refund === "owed" ? ` Your ${money(booking.deposit_cents)} down payment will be refunded.` : "") +
          ` To book again: ${appUrl()}/book?b=${account.slug}`,
      });
      texted = true;
    }
  }
  return { cancelled: true, calendarOk, texted };
}

/** The owner confirms they sent an owed refund; the client is told it's done. */
export async function markRefunded(booking: Booking): Promise<boolean> {
  const updated = await one<Booking>(
    "UPDATE bookings SET refund_status = 'refunded', refunded_at = now() WHERE id = $1 AND refund_status = 'owed' RETURNING *",
    [booking.id],
  );
  if (!updated) return false;
  const account = await one<Account>("SELECT * FROM accounts WHERE id = $1", [booking.account_id]);
  const info = await one<{ client_id: string; phone_e164: string; sms_consent: boolean; sms_opted_out_at: Date | null; service: string }>(
    `SELECT c.id AS client_id, c.phone_e164, c.sms_consent, c.sms_opted_out_at, s.name AS service FROM bookings b
     JOIN clients c ON c.id = b.client_id JOIN services s ON s.id = b.service_id WHERE b.id = $1`,
    [booking.id],
  );
  if (account && info?.sms_consent && !info.sms_opted_out_at) {
    await sendSms({
      account,
      to: info.phone_e164,
      clientId: info.client_id,
      body: `${account.business_name}: Your ${money(booking.deposit_cents)} down payment for the cancelled ${info.service} on ${formatDateTime(new Date(booking.start_time), account.timezone)} has been refunded.`,
    });
  }
  return true;
}

/** Whether the client may still cancel or reschedule online (the owner's cutoff, 0 by default). */
export function clientCanChange(booking: Booking, account: Account): boolean {
  return (
    ["pending", "confirmed"].includes(booking.status) &&
    new Date(booking.start_time).getTime() - Date.now() >= account.cancel_cutoff_hours * 3600_000
  );
}

/** Completed and no-show only make sense once the appointment has started. */
export function hasStarted(booking: Pick<Booking, "start_time">): boolean {
  return new Date(booking.start_time).getTime() <= Date.now();
}

export async function completeBooking(booking: Booking, account: Account) {
  const updated = await one<Booking>(
    "UPDATE bookings SET status = 'completed' WHERE id = $1 AND status IN ('pending','confirmed','no_show') AND start_time <= now() RETURNING *",
    [booking.id],
  );
  if (!updated) return;
  const service = await one<Service>("SELECT * FROM services WHERE id = $1", [booking.service_id]);

  if (hasFeature(account.plan, "reviews") && account.review_link) {
    await query(
      "INSERT INTO jobs (account_id, booking_id, client_id, kind, run_at) VALUES ($1, $2, $3, 'review', now() + interval '1 hour') ON CONFLICT DO NOTHING",
      [account.id, booking.id, booking.client_id],
    );
  }
  const cycle = service?.rebook_cycle_days ?? account.default_rebook_days;
  if (hasFeature(account.plan, "rebooking") && cycle && cycle > 0) {
    // Nudge a week before the cycle is due (or at 75% of short cycles).
    const leadDays = cycle > 14 ? 7 : Math.ceil(cycle * 0.25);
    const runAt = new Date(Math.max(Date.now(), new Date(booking.start_time).getTime() + (cycle - leadDays) * 86400_000));
    await query(
      "INSERT INTO jobs (account_id, booking_id, client_id, kind, run_at) VALUES ($1, $2, $3, 'rebook', $4) ON CONFLICT DO NOTHING",
      [account.id, booking.id, booking.client_id, runAt],
    );
  }
}

export async function markNoShow(booking: Booking) {
  const updated = await one("UPDATE bookings SET status = 'no_show' WHERE id = $1 AND status IN ('pending','confirmed','completed') AND start_time <= now() RETURNING id", [
    booking.id,
  ]);
  if (!updated) return;
  await query("UPDATE jobs SET status = 'cancelled', done_at = now() WHERE booking_id = $1 AND status = 'pending'", [
    booking.id,
  ]);
}
