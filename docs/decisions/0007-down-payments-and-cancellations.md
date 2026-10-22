# Founder Decisions: Down Payments and Cancellations

**Date.** October 22, 2026
**Decided by.** Tommy Brown (founder)
**Applies to.** [`02-prd.md`](../02-prd.md) S2 and S10, [`backlog.md`](../backlog.md)

These came out of checking the S2 reminder acceptance criteria. A client couldn't cancel from the 24h reminder, because online cancellation also closed 24h before the appointment.

## 34. Cancelling inside 24 hours

**Decision.** Clients and owners can cancel right up to the appointment. Owners can still set a cutoff in Settings ("Clients can cancel online up to (hours before)"); it now defaults to 0. Accounts still on the old 24h default moved to 0.

**Built.**
- A client cancels from the reminder link or by replying `X` → the slot reopens and the owner gets a text.
- The owner or staff cancel → the client gets a text, if they opted in and haven't replied STOP.

## 35. The owner gets the 24h reminder too

**Decision.** Both the client and the owner are reminded 24h before each appointment.

**Built.** An `owner_reminder` job texts the owner's mobile from Settings → Business details. It's skipped if no mobile is set.

## 36. Down payments through the owner's own payment link

**Decision.**
- Down payments are optional and set per service: a "Require a down payment" toggle and an amount.
- The owner adds one payment link for the business (Square, Stripe, PayPal or Venmo), and decides whether to use down payments at all.
- When a service has it on, the client must go through the link before the booking is final, then returns to a page that says they're good.
- The idea of showing a no-show rate is dropped in favor of this.

**Built.**
- Confirming such a booking holds the slot as `pending` for 30 minutes.
- The client taps **Pay**: the owner's link opens in a new tab.
- The client comes back either through `/pay/return`, which the owner sets as the link's "after payment" address, or by tapping **I've paid**. Either way the booking is confirmed, and the confirmation and reminders are scheduled.
- An unpaid hold is released after 30 minutes, with no texts.
- Bookings that owners or staff enter never require a down payment.

**Limit.** PetProOS can't see the payment, so the booking records **client reported paid**, not "paid". A client could tap "I've paid" without paying. The owner checks their payment account before the visit; the booking page says so.

**Departs from the PRD.** S10 and Decision #9 call for collecting deposits through the owner's Stripe or Square integration, with a failed payment releasing the slot. This link-based flow replaces that for now. The processor integration stays deferred with Stripe (0005 §33). When it's built, a verified payment should replace "reported paid".
