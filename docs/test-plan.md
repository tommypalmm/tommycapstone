# Test plan · CP-M4

The MVP slice is **book, confirm, remind, owner sees it**: S1 + S2 + the view half of S3, gated by S4
consent (see `docs/backlog.md`, "MVP slice"). Every test below was written from an acceptance
criterion, not from the code, and each test is named after the criterion it checks.

## How to run

```
npm test
```

This builds the app (with `DATABASE_URL` blanked so the build can't reach the production database),
then runs everything in `tests/`. It takes about two minutes, most of it waiting for a real
24-hour reminder to come due.

How the tests work (Decision 0008):

- Each test file starts its own throwaway copy of the app with a fresh, empty database. The copy is
  deleted afterwards.
- Google Calendar, Twilio and the weather service are switched off. Texts are simulated and show up
  on the owner's Texts page.
- The tests act like users: they sign up fake owners, fill in the real forms and read the pages. One
  test uses headless Google Chrome.

## Acceptance criteria and the tests that cover them

"Proven red" means the feature was broken on purpose, the test failed, and the break was undone with
`git restore`.

### S1 · Self-serve booking: `tests/s1-self-serve-booking.test.mjs`

| Acceptance criterion | Test checks | Proven red |
|---|---|---|
| Services by type/size and open slots; client picks one and submits, slot is reserved, both sides get a confirmation | Grooming and training services are offered; the client sees "You're booked!"; that time is no longer offered; the client is sent a confirmation text; the booking shows on the owner's dashboard | Yes. Stopped booked times being removed from the openings, and the test failed ("is no longer offered"). |
| A slot that just filled is refused with a clear "no longer available" message and the next opening is offered | A second client confirming a time someone just took is refused with a "just taken" message, other openings are listed on that page, and the taken time isn't among them | Yes, with the same break |
| Two clients confirming the same slot at the same time are both rejected and told to try again | Two confirmations are sent at the same moment; neither is booked and both are told to try again | No |
| An owner who hasn't set hours, interval and service durations has a booking page that doesn't accept bookings | After the owner clears their opening hours, the booking page says it isn't taking bookings and shows no services or form | No |
| A phone number entered again with different formatting attaches to the same client | "(315) 555-0177" then "+1 315-555-0177" give one client with both bookings | No |
| A time less than 24 hours away is blocked with a clear message | No offered time starts within 24 hours, and asking for a time 2 hours away directly is refused with a message about 24 hours' notice | No |

### S2 · Automated reminders: `tests/s2-reminders.test.mjs`

| Acceptance criterion | Test checks | Proven red |
|---|---|---|
| 24h out, the client gets an SMS reminder with time, service and a cancel/reschedule link | A booking made just over 24 hours ahead gets a reminder when the 24-hour mark passes; it includes the time and service, and its link opens a page with Cancel and Reschedule | No |
| A client who cancels from the reminder, even inside 24h: the slot reopens and the owner is notified. When the owner cancels, the client is notified | The client replies X inside 24 hours; the booking is cancelled, the owner gets a text, and the same time can be booked again. The owner then cancels that new booking and its client gets a text | No |
| 24h out, the owner also gets a reminder text | The owner gets a text naming the client, the dog and the time | Yes. Stopped scheduling the owner reminder, and the test failed. |
| Every reminder and outcome is logged | The client's reminder, the owner's reminder and the client's reply are on the Texts page, and the booking shows the reminder as sent and confirmed | Yes, with the same break |

### S3 · Owner dashboard (view half): `tests/s3-owner-dashboard.test.mjs`

| Acceptance criterion | Test checks | Proven red |
|---|---|---|
| Upcoming appointments show client, dog, service and time, soonest first | Two bookings added later-first appear with all four details, 10:00 AM before 2:00 PM | Yes. Reversed the sort order. |
| With no bookings, a clear empty state explains what will appear | No times listed, a "no appointments" message, and a sentence about what will show up | Yes. Hid the empty message. |
| On a load or connection failure, an error state shows instead of a blank screen | With the database unreachable, Chrome shows an error message, not a blank page or stale data | Yes. Made the error screen blank. |

### S4 · SMS consent: `tests/s4-sms-consent.test.mjs`

| Acceptance criterion | Test checks | Proven red |
|---|---|---|
| Explicit consent is recorded with a timestamp and the wording shown | The opt-in box starts unticked; after booking, the data export has consent = true, a timestamp from the moment of booking, and exactly the wording on the form | No |
| A client who didn't opt in gets no reminders or marketing | A client who left the box unticked gets no texts at all, and their reminder is recorded as skipped | Yes. Removed the consent check before sending. |

### Also covered

- `tests/dashboard-alerts.test.mjs` is a safety net added before cleaning up the dashboard alerts code
  (D11). It checks the "All clear" state and the exact cancellation and refund-owed alerts.
- `tests/calendar-rules.test.mjs` (R1–R4) checks the calendar rules on their own: buffers, "too close",
  which Google events count as busy, and all-day events across a time-zone change.
- `tests/d12-partner-fixes.test.mjs` has one test per bug a partner found by using the app from a fresh
  clone (D12, Dec 1). All 9 were run against the code before the fixes and failed, then passed after.
  1. A returning client who leaves the text box unticked gets no texts. Their latest choice on the
     booking form counts, which also protects S4.
  2. Reschedule keeps the old time until the new one is confirmed, doesn't make the client retype their
     details, and tells the owner the booking moved.
  3. A down-payment service with no payment link warns the owner.
  4. Five wrong passwords lock the login for 15 minutes.
  5. An owner's cancel shows as the owner's in Alerts.
  6. A future booking can't be marked completed (or a no-show).
  7. A returning client's name isn't overwritten.
  8. The CSV export shows prices with two decimals.
  9. A hand-edited time outside opening hours gets the "not an open time" message.

  `dashboard-alerts` had pinned bug 5 ("Pat Example cancelled Bath" for an owner cancel), so its expected
  text was changed on purpose.

## What I chose not to cover, and why

- **S1, Google Calendar overlap hides a slot.** The test copy can't sign in to a real Google account.
  The rules behind it are covered by `calendar-rules` R1–R4. The full flow was checked by hand against
  a fake Google on Oct 22 (`docs/research/2026-10-22-calendar-crud-test.md`).
- **S1, a first-time client books in under 2 minutes.** This is about a real person, not code, so it
  needs a timed usability check with someone who hasn't seen the app.
- **S1, "both sides get a confirmation".** The client gets a text, but the owner gets no text when a
  booking comes in. They see it on the dashboard. The test treats the dashboard as the owner's
  confirmation. If the owner should get a text, that's a missing feature, and this test should change.
- **S1, service size.** The size you set on a service ("Large") is saved but not shown to clients, so
  the test names the service "Full groom – Large", as the criterion's example does.
- **Real text delivery.** Texts are simulated in tests, so a Twilio outage or wrong number wouldn't be
  caught.
- **S3 error screen without JavaScript.** The error message only appears once JavaScript runs, and in
  this case it's the general message, not the dashboard's own. The test uses real Chrome, so it passes;
  a browser with JavaScript off would see a blank page.
- **Stories outside the MVP slice** (S5 rebooking, S6 reviews, S7 notes, S9 attribution, S10 down
  payments) have no criterion tests yet, apart from the refund alert in the safety net.

## Known limits of the suite

- It needs `npm test`, not `node --test` alone, because the tests run against the built app. Without a
  build, the browser-style tests skip and say why.
- The S3 failure test needs Google Chrome installed. Without it, that test skips instead of failing.
- The "same moment" test in S1 depends on two requests arriving together. It has passed on every run
  so far, but timing tests can be flaky on a very slow machine.
- Breaking a criterion one way and seeing it fail doesn't prove every way of breaking it is caught.
  For example, my first S4 break only changed the consent timestamp. Texts are decided by a separate
  yes/no flag, so nothing changed and the test rightly stayed green.
