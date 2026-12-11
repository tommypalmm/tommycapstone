# PetPro OS · User stories

Booking and reminders for independent dog groomers and trainers.
✅ = checked by an automated test (34 of 34 pass).

## Must

### S1 · Self-serve booking
**As a** pet pro, **I want** clients to book themselves online, **so that** I stop taking bookings by phone.
- ✅ Client picks a service and a time, books it, and both sides get a confirmation.
- ✅ A time that was just taken can't be booked twice.
- ✅ Times blocked on the owner's Google Calendar aren't offered.
- ✅ Nothing less than 24 hours away can be booked.
- ✅ The booking page stays closed until the owner sets hours and services.
- ✅ The same phone number typed differently is still the same client.
- Booking takes under 2 minutes (shown live).

### S2 · Automatic reminders
**As a** pet pro, **I want** clients reminded before their visit, **so that** fewer no-show.
- ✅ 24 hours before, the client gets a text with the time, the service and a cancel link.
- ✅ The owner gets a reminder too.
- ✅ If the client cancels, the time opens back up and the owner is told.
- ✅ Every text is logged.

### S3 · Owner dashboard
**As a** pet pro, **I want** one screen with my upcoming appointments, **so that** I stop checking three places.
- ✅ Shows client, dog, service and time, soonest first.
- ✅ With no bookings, it says what will show up here (empty state).
- ✅ If data can't load, it shows an error, not a blank page (error state).

### S4 · Text consent
**As a** client, **I want** to choose whether I get texts, **so that** I'm only texted if I agreed.
- ✅ The box starts unticked, and the "yes" is saved with the time and the wording.
- ✅ A client who didn't tick it gets no texts.

### S11 · Account security *(added Dec 11, after the D12 partner test)*
**As a** pet pro, **I want** my account protected and tied to my real mobile, **so that** nobody guesses their way in and booking alerts reach me.
- ✅ Signup needs a mobile number and a 6-digit text code; a wrong code creates no account.
- ✅ An expired signup explains itself instead of showing a blank form.
- ✅ 5 wrong passwords in a row lock the login for 15 minutes.
- ✅ The owner is texted right away when a client books online, but not for bookings they add themselves.

## Should
- **S5 · Rebooking nudge:** one text when a dog is due for its next groom.
- **S6 · Review request:** one text after a visit asking for a review.
- **S7 · Session notes:** trainers share notes and homework through a private link.

## Could
- **S9 · Ad tracking:** see which bookings came from Meta ads.
- **S10 · Deposits:** down payment through the owner's payment link (Stripe later).

## Won't (this semester)
Waitlist, Apple Calendar, boarding/daycare features, a marketplace, a native app.
