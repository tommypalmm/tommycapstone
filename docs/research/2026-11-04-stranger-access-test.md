# What can a stranger do? Logged-out request test (2026-11-04)

D10 Part 2. Every request was sent with `curl` and **no login cookie**, as someone who has never logged in. Read-only requests went to the live site (`tommycapstone-livid.vercel.app`). Requests that could add or delete data went to a local copy running the same code on a throwaway PGlite database, so no real data changed and no texts went out. No secrets are recorded here.

PetPro OS never exposes the database itself. The browser talks only to Next.js pages, server actions and four API routes, and the server connects to Postgres with a password that never leaves the server. Supabase's REST API isn't used, and the app never shares its Supabase URL or keys, so a stranger can only reach the data through the app.

## 1. Reading data

| Request (live, logged out) | Result |
|---|---|
| `GET /app` (dashboard) | 307 → `/login` |
| `GET /app/settings` | 307 → `/login` |
| `GET /app/bookings/<id>` | 307 → `/login` |
| `GET /api/cron/tick` (no secret / guessed secret) | 401 `unauthorized` |
| `GET /c/<guessed token>` (client manage page) | 404 |
| `GET /n/<guessed token>` (session notes link) | 404 |
| `GET /pay/start/<guessed token>` | 307 → `/pay/return` (nothing shown) |
| `GET /book?b=<slug>` | 200: the business name, services, prices and open times. **This page is meant to be public.** |

Client links use 18 random bytes (144 bits), so guessing one isn't realistic.

## 2. Adding a row

| Request (logged out) | Where | Result |
|---|---|---|
| Forged Twilio text to `POST /api/sms/inbound` (no signature) | live | 403 `invalid signature`; nothing saved |
| `POST /api/cron/tick` (no secret) | live | 401 |
| `addBooking` owner action, called directly | local | 303 → `/login`; nothing saved |
| Public booking form | n/a | Open to anyone **by design**. It creates a client, dog and booking in that one business, with the 24h minimum notice, slot checks and "reject both" rules. |

## 3. Deleting or changing a row that isn't yours

Setup on the local copy: two throwaway owners, "Victim" and "Attacker". Victim made one booking.

| Request | Result |
|---|---|
| Stranger (no login) cancels Victim's booking | 303 → `/login` |
| Stranger calls `setBookingStatus` (mark no-show) | 303 → `/login` |
| Stranger calls `closeAccount` | 303 → `/login` |
| Attacker (logged in) opens Victim's booking page | 404 |
| Attacker cancels Victim's booking by its ID | 303 → "Booking not found." |
| Attacker marks it no-show | 303 → "Booking not found." |
| Attacker's dashboard | doesn't show Victim's booking |
| Victim's booking afterwards | still confirmed |

Why it holds: every owner action starts with `requireMember()` / `requireOwner()` (no session means a redirect to /login), and every booking lookup is scoped `WHERE id = $1 AND account_id = $2`.

## Side findings

- **Bug:** calling `addBooking` without a `staff` value returns a 500 error (`invalid input syntax for type uuid: ""` in `SELECT * FROM staff …`) instead of a friendly message. The normal form always sends one, so only a hand-made request hits this. No data is exposed. A bad `service` ID did the same, including on the public booking form. **Fixed the same day:** both actions now check the IDs with `isUuid()` (in `src/lib/format.ts`) and show "Pick a team member." / "Pick a service." instead.
- Server action IDs change with every build. That isn't a protection on its own, since anyone can read the IDs from the public pages (`/login` and `/signup` show two). The login checks above are what actually protect the data.

## If a stranger found the app's address, what could they do?

- See each business's public booking page (name, services, prices, open times) and book an appointment. That's the product working as intended.
- Sign up for their own empty account.
- Spam the public booking form with fake bookings. Nothing rate-limits it yet, and each fake booking holds a real slot and may text the owner.
- Try to guess passwords on `/login`. There's no rate limit or lockout yet.

They could **not** read, add, change or delete another business's clients, dogs, bookings or settings. They also couldn't run the job ticker or fake an inbound text.

## Not tested

- Rate limiting and brute-force protection (not built yet, see above).
- Database-level row-level security: the app enforces separation in code only (open item in project notes).
- Owner actions against the live site directly: their IDs differ per build and couldn't be read without logging in, so they were tested on the local copy of the same code.
