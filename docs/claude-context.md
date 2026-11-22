# PetPro OS: context for Claude

Status as of October 22, 2026. Paste this into a Claude chat or add it to a Claude Project's knowledge. It contains no passwords or keys.

## What it is

PetPro OS is a SaaS web app that runs the business side of independent dog groomers and trainers: solo or 2–4 person shops that run on texts, phone tag and a paper book. It's built by Tommy Brown as his Syracuse IST 300 Capstone project and is meant to become a real product. It is sold on a flat monthly subscription ($29 / $49 / $99 tiers, provisional) and acquired through Meta ads. The customer is the pet pro, not the pet owner.

Features:

- Online booking through a share link or a website embed
- Availability taken from the owner's Google Calendar
- Automated texts: confirmations, 24h reminders, rebook nudges, review requests
- "Revenue Recovered" dashboard
- Client and dog records with session notes
- Multi-staff scheduling
- CSV export

## Where things are

- **Repo:** github.com/tommypalmm/tommycapstone
- **Stack:** Next.js 16, TypeScript, Postgres
- **Docs:**
  - Concept: `docs/01-concept-brief.md`
  - PRD (source of truth): `docs/02-prd.md`
  - Architecture (CP-M3, due Oct 11, not started): `docs/03-architecture.md`
  - Backlog: `docs/backlog.md`
  - Founder decisions: `docs/decisions/0002`, `0003`
  - Build choices: `docs/decisions/0004-mvp-build-choices.md`

## Live setup (all working as of Oct 8)

| Piece | Service | Notes |
|---|---|---|
| App | Vercel | https://tommycapstone-livid.vercel.app |
| Database | Supabase Postgres | One shared database for all customers, separated by `account_id`. Not a database per customer. Region us-east-2, transaction pooler (port 6543). |
| Reminders | cron-job.org | Calls `/api/cron/tick` every minute with a secret header |
| Calendar | Google Calendar API | OAuth app in **Testing** mode, so only listed test users can connect and connections expire every 7 days. Google verification needs a custom domain and a privacy policy. |
| Texts | Twilio | Real texts are sending. US carriers need A2P 10DLC registration, which takes 1–3 weeks. |

The first real business account is "Tommys Grooming": Mon–Fri 9–5, one service, "Full groom large dog".

Verified end to end:

- Booking from the public page
- The 24h rule
- Busy times in Google Calendar hide slots
- Bookings are written to Google Calendar
- The confirmation text is sent
- The 24h reminder is scheduled

## Added since Oct 8 (all live)

- **Booking window:** owners set a minimum notice (24–720 hours, never below 24) and how many days ahead clients can book.
- **Double bookings:** two clients confirming the same time together are both told to try again (Decision #19).
- **Confirmation speed:** confirmation texts go out about 3 seconds after booking.
- **Cancelling inside 24 hours** is allowed by default; owners can set a cutoff. Whoever cancels, the other side gets a text.
- **Owner reminder:** owners get their own 24-hour reminder text.
- **Down payments (optional, per service):** the client pays through the owner's own payment link and comes back to a "you're good" page. The time is held for 30 minutes. PetProOS can't see the payment, so it's recorded as "client reported paid" (decision 0007).

## Open issues and decisions

1. **Still to build:** Sign in with Google and forgot password for owners.
2. **No lint script** yet; CLAUDE.md asks for `npm run lint`.
3. **The architecture doc (CP-M3)** is drafted in `docs/03-architecture.md`, but it doesn't describe the owner reminder, cancellation texts or down payments yet.

## Still needed for a real self-serve SaaS

- Stripe Billing for the subscription tiers
- Email verification and password reset
- Automatic Twilio setup for each new business
- Database row-level security as a backstop
- Encrypted Google tokens
- Google OAuth verification
- Privacy policy and terms pages
- Automated tests
