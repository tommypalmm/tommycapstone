# 03 · Architecture

**Milestone.** CP-M3 · Oct 11
**Status.** Submitted
**Input.** [`02-prd.md`](02-prd.md), [`decisions/0002-cp-m2-founder-decisions.md`](decisions/0002-cp-m2-founder-decisions.md), [`decisions/0003-cp-m2-founder-decisions-round-2.md`](decisions/0003-cp-m2-founder-decisions-round-2.md), [`decisions/0004-mvp-build-choices.md`](decisions/0004-mvp-build-choices.md), [`decisions/0005-founder-decisions-round-3.md`](decisions/0005-founder-decisions-round-3.md)
**Map.** [`design/architecture-map.md`](design/architecture-map.md)
**Stack decision.** [`decisions/0006-stack-nextjs-supabase-vercel.md`](decisions/0006-stack-nextjs-supabase-vercel.md)

## Overview

PetProOS is one Next.js app on Vercel, talking to one shared Supabase Postgres database. Every
business is a row in `accounts`, and every other table hangs off it. The app server does all the
work: it renders pages, checks logins, works out open times, saves bookings, and sends texts.
There is no separate backend, no queue service, and no worker machine.

Three outside services do the things I can't build: Twilio sends and receives texts, Google
Calendar holds each staff member's busy times, and cron-job.org pings the app every minute so
scheduled texts go out on time.

It's live at https://tommycapstone-livid.vercel.app.

## Users and surfaces

| Who | What they use | Login |
|---|---|---|
| Pet owner (the client) | Booking page `/book?b=<slug>`, or the same page inside the owner's website through `/embed.js` | None |
| Pet owner, after booking | Manage/cancel link `/c/<token>` and session notes link `/n/<token>`, both sent by text | None, the token is the key |
| Pet owner, by text | Replies `C` (confirm), `X` (cancel), `STOP`, `START` | Their phone number |
| Business owner | `/app`: Today, bookings, clients and dogs, texts, settings, CSV export | Email and password |
| Staff | `/app`: their calendar and bookings only | Their own email and password |

## System diagram

See [`design/architecture-map.md`](design/architecture-map.md) for the full map and the hop-by-hop
trace of a booking. In short:

```
browser -> Vercel (Next.js) -> Supabase Postgres
                           -> Google Calendar (busy times in, bookings out)
                           -> Twilio (texts out)
Twilio -> /api/sms/inbound (replies in)
cron-job.org -> /api/cron/tick (every minute)
```

## Data model

All tables are in `src/lib/migrations.ts` and are created on startup.

| Table | What it holds | Key rule |
|---|---|---|
| `accounts` | One business: slug, hours, interval, policies, booking window | `slug` is unique. Minimum notice is 24h or more (CHECK) |
| `users` | One login (owner or staff) | `email` is unique |
| `sessions` | Logged-in sessions | Deleted with the user |
| `staff` | People who take bookings, linked to a login | Belongs to one account |
| `calendar_connections` | Google tokens and calendar ID per staff member | One per staff |
| `services` | What can be booked: grooming or training, length, price, deposit, rebook cycle | Belongs to one account |
| `clients` | Pet owners, with SMS consent and when they gave it | Unique on account + phone (E.164) |
| `dogs` | Each client's dogs | Belongs to one client |
| `bookings` | An appointment: staff, service, time, status, source | Unique on staff + start time unless cancelled |
| `session_notes` | Notes after a visit, shared by token | One per booking |
| `jobs` | Scheduled texts: confirmation, reminder, rebook, review, notes | Unique on booking + kind, so nothing sends twice |
| `sms_log` | Every text in and out | For the Texts page and debugging |
| `slot_attempts` | Recent booking attempts, kept 10 minutes | Used to reject simultaneous confirms |

**Tenancy (decided).** One shared database, separated by `account_id`, not a database per business.
Today that separation is enforced in the app: every query filters by the logged-in member's
`account_id`. That's the main weakness of this design, see Auth below.

## Auth

**Decided: the app's own logins, not Supabase Auth** (0005 §30). Passwords are hashed with scrypt.
Sessions are stored in the `sessions` table and kept in a cookie. Every owner-only page and action
calls `requireOwner()` on the server, so staff can't reach settings by guessing a URL (Decision #22).

What this costs: I have to build password reset and Sign in with Google myself, and there's no one
else's security team behind it.

**Row-level security plan.** Today the app connects as the database's main user, so Postgres doesn't
stop a query that forgets its `account_id` filter. The plan:

1. Create a database role for the app that is not the owner of the tables.
2. Turn on RLS on every table with an `account_id`, with one policy:
   `account_id = current_setting('app.account_id')::uuid`.
3. At the start of each request, set `app.account_id` from the logged-in session.
4. Public pages (booking, token links, Twilio, cron) use a narrow set of functions instead.

Not built yet. It has to be done before a second real business signs up.

## Key flows

**1. A client books (S1).** Traced hop by hop in the [map](design/architecture-map.md). The open
times come from the business's hours, minus existing bookings, minus Google busy times, minus
anything under the minimum notice or past the max days ahead. The booking, the client, the dog, and
the first two jobs are saved in one transaction.

**2. Reminders and nudges (S2, S5).** Every text is a row in `jobs` with a time to run. Each minute,
cron-job.org calls `/api/cron/tick`, which claims due jobs with `FOR UPDATE SKIP LOCKED` (so two
runs can't grab the same job), checks the client's consent, sends through Twilio, and logs it. A
failed send retries 3 times, then shows as an alert on the dashboard. The confirmation text skips
the wait: it runs right after the booking response.

**3. A client replies (S2, S4).** Twilio posts to `/api/sms/inbound`. The app checks Twilio's
signature with the owning subaccount's token, finds the client by phone, and acts on `C`, `X`,
`STOP`, or `START`. Anything else gets one fallback text.

**4. Two people book the same slot at once (Decision #29).** Each confirm records an attempt and
waits 1.5 seconds. If another attempt for the same staff and time landed in that window, both are
rejected and told to try again. After that, the unique index lets the first booking win.

**5. A business closes its account (Decision #11).** The booking page goes offline, future bookings
are cancelled with a text to each client, pending jobs are cancelled, and CSV export stays available.

## Stack

**Decided: Next.js on Vercel, Supabase Postgres, Twilio, Google Calendar, cron-job.org.** Full
reasoning in [`0006`](decisions/0006-stack-nextjs-supabase-vercel.md).

| Piece | Choice | What it buys | What it costs |
|---|---|---|---|
| App | Next.js 16 (App Router, TypeScript) | One codebase for the booking page, owner app, and API. Pages render on the server, so the booking page is fast on a phone | Serverless: nothing runs in the background, which is why cron-job.org exists |
| Hosting | Vercel | Push to `main` and it's live. Free to start | Function limits, and I depend on one company |
| Database | Supabase Postgres | Real Postgres, hosted, backed up, free to start | I don't use most of Supabase (Auth, Realtime), so I'm paying in complexity for features I skip |
| Local database | PGlite | Runs with `npm run dev`, no Docker, no account, same SQL | A laptop with `DATABASE_URL` set talks to production (see README) |
| Job queue | A `jobs` table + cron-job.org | No extra service, jobs live next to the data they're about | Runs at most once a minute, and it's an outside free service I don't control |
| Texts | Twilio, a subaccount per business | Industry standard, A2P 10DLC registration handled under one brand | Costs per text, and setting up a subaccount per business is still manual |
| Calendar | Google Calendar API | Owners already use it | Apple Calendar is out. OAuth verification waits on a custom domain |
| Styling | Plain CSS in `globals.css` | No extra dependency | Slower to build new screens than Tailwind |

**Job queue (closes the Decision #14 question).** A Postgres `jobs` table, not n8n and not Supabase
scheduled functions. n8n is a second system to host and debug. Supabase scheduled functions would
split the texting logic across two codebases. The `jobs` table keeps it all in one place, and the
unique key on booking + kind makes every job safe to retry.

**Where this differs from the PRD.** I'm noting these so the PRD can be updated, not quietly ignored:

- The PRD's frontend section says Tailwind. The build uses plain CSS. I'm keeping plain CSS for now.
- The PRD says real-time dashboard updates through Supabase subscriptions. Not built. The dashboard
  updates when the page reloads. That's fine for one or two people looking at it.

## What we are not building

- Apple Calendar. Google Calendar only, full read and write.
- Waitlist auto-fill (S8). Cut, not deferred. No Waitlist entity.
- Per-owner booking subdomains. One shared booking domain, widget per owner.
- A pre-booking hold step in the UI.
- A single shared Twilio number. One brand/campaign, subaccount per owner.
- Supabase Auth (0005 §30) and Supabase Realtime.
- A separate backend server or a queue service.

## Open questions

- Tokenized link expiration and revocation (session-note share links and review-request links). Deferred (Decision #26).
- Stripe/Square feature parity for package billing and refunds. Believed equivalent, not verified. Do not finalize the processor abstraction until confirmed (Decision #21).
- Exact RLS rollout: when to switch the app to the non-owner role, and how the public pages get their narrow access.
- Google refresh tokens are stored as plain text in `calendar_connections`. They should be encrypted.
- Migrations run when the app starts. They should run as a deploy step instead.
- Lead conversion events for Meta (Decision #14). Revisit with the Conversions API.

Settled here or in round 3: rebook suppression scope (0005 §31), the job queue engine (above),
and simultaneous confirms (0005 §29).
