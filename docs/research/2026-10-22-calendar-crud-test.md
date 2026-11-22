# Google Calendar sync: CRUD walkthrough (Oct 22, 2026)

**Where:** a throwaway local copy (own PGlite database, texts simulated), per Decision 0008.
Nothing touched the live database or real Google.
**Google:** replaced with a fake that answers the sign-in, list, insert and delete calls, so I
could control which events were on the calendar. Real Google sign-in was not tested.
**Setup:** test business "Paw Test Grooming", open Mon–Sat 9–5, one 60-min "Full groom" service.
Test day: Tue Oct 27.

## Planned checks

| | What I did | Expected | What happened |
|---|---|---|---|
| **Create** | Settings → Staff & calendars → Connect Google Calendar | Shows "connected" | ✅ Shows **connected** with Reconnect / Disconnect. Asks Google for full calendar access, offline. |
| Create (error) | Old/expired sign-in link | Friendly error | ✅ "That link expired. Try connecting again." |
| Create (error) | Clicked Cancel on Google's screen | Friendly error | ✅ "Google Calendar wasn't connected." |
| **Read** | Put "Vet appt" 11–12 (busy) and "Lunch" 12:30–1 (marked *free*) on Google | 10:30, 11:00, 11:30 hidden; lunch doesn't block | ✅ Exactly that. 9:00–10:00 and 12:00–4:00 offered. |
| Read | Booked 2:00 PM as a client | Booking confirmed and written to Google | ✅ "You're booked!"; event "Full groom: Biscuit (Casey Client)" appeared on Google. |
| Read | Owner Calendar page, week of Oct 26 | Vet appt grey, booking green, no duplicate | ✅ As expected. PetPro's own Google event is not shown twice. |
| **Update** | Interval 30 → 15 min, buffer 0 → 30 min | Only 9:00, 9:15, 9:30, 12:30, 3:30, 3:45, 4:00 | ✅ Exactly those times. |
| Update (error) | Buffer 300 | Rejected | ✅ "Buffer must be between 0 and 240 minutes." |
| Update (error) | Minimum notice 2 hours | Rejected (Decision #7) | ✅ "Minimum notice must be between 24 and 720 hours." |
| **Delete** | Added "Pick up kids" 3:15–3:45 on Google, inside the 30-min buffer after the 2:00 groom | Booking flagged | ✅ Yellow banner "1 appointment is too close to a calendar event", red card, booking page says "Too close to: Pick up kids at 3:15 PM–3:45 PM." |
| Delete | Clicked Cancel booking | Booking cancelled, removed from Google, time freed | ✅ Status cancelled, Google event deleted, 12:45–1:45 bookable again. |

## Things a real user might do that I didn't plan for

**1. Owner clicks Disconnect, then cancels a booking.** ❌ Bug.
- The cancelled booking's event ("Full groom: Maple") **stays on the owner's Google Calendar forever**.
  PetPro only deletes Google events while connected, and Disconnect doesn't clean up first.
- Disconnect is one click, with no "are you sure?". Right away every slot opens to clients,
  including over the vet appointment, and nothing tells the owner that.

**2. Google is down, or the owner revoked access in their Google account.**
- ✅ Client booking page fails safely: "Can't load times right now… try again in a few minutes."
  No slots shown, so no double-booking.
- ✅ Owner calendar still shows PetPro bookings, with "Google Calendar didn't load."
- ⚠️ The same page also says "Google Calendar checked at 6:05 PM. Grey blocks are busy times
  from Google," which contradicts the error above it.
- ⚠️ Dashboard alert shows raw tech text: "Google Calendar has a problem: Google list events HTTP 503".

## Other things I noticed
- ❌ Dashboard **Alerts say "Jordan Client cancelled Full groom" even when the owner cancelled it**
  (`src/app/app/page.tsx:49` names the client for every cancellation).
- "Cancel booking" is also one click with no confirmation.
- On the week grid, 30-minute events and the "Too close to: …" label get cut off.
- After cancelling, the booking still says "on Google Calendar" even though the event was deleted.
- The user flow in the lab brief says "business settings". The connect button is actually under
  **Settings → Staff & calendars** (one connection per staff member, PRD Decision #18).
- I didn't see the paw-print background from CLAUDE.md on these pages.

## Not checked
- Real Google sign-in and real Google API responses (needs Google keys and a test Google account).
- Phone layout of the booking page.
- Staff (non-owner) logins.
