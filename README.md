# PetPro OS

**What it is.** A web app that runs the business side of an independent dog trainer's or
groomer's day. Clients book online through an embeddable page or share link, availability comes
from the owner's Google Calendar, automated texts cut no-shows, and past clients get nudged to
rebook. Sold on a flat monthly subscription, acquired through Meta ads.

**Who it's for.** Solo or 2–4 person owner-operator dog trainers and groomers who run the
business from their phone on texts, phone tag, and a paper book. The customer is the pet pro,
not the pet owner.

**Live URL.** https://tommycapstone-livid.vercel.app

## How to run it

**What it is:** a booking and reminder app for independent dog groomers and trainers: clients book
themselves online, everyone gets texts, and the owner sees the day on one dashboard.

On your own computer it uses a small built-in database and simulated texts, so **you don't need any
accounts or keys** to run it or its tests.

### You need

- **Node.js 22 or newer** (built and tested on Node 24), which includes npm. Check with `node -v`.
- **git**. Check with `git --version`.
- **Google Chrome**, only for one test. Without it, that test is skipped and says so.

No outside services are needed locally. The live site also uses Supabase, Twilio and Google, listed
under Secrets.

### Get the code and install

```bash
git clone https://github.com/tommypalmm/tommycapstone.git
cd tommycapstone
npm install
```

### Secrets

```bash
cp .env.example .env
```

That's all you need locally: every line in `.env.example` is either a safe local value or commented
out, and a commented-out service is switched off or simulated. `.env` and `.env.local` are ignored by
git, so keys never get committed. Fill in a value only to use the real service:

| Name | What it's for | Where it comes from | Needed locally? |
|---|---|---|---|
| `APP_URL` | The site's address, used in text links. No space or slash at the end. | Already set to `http://localhost:3000` | Already set |
| `CRON_SECRET` | Protects `/api/cron/tick`, which sends reminders | Any long random string you make up | No, the placeholder works |
| `DATABASE_URL` | Postgres database | Supabase → your project → **Connect** → **Transaction pooler** (port 6543) | No, leave it commented out for the built-in database in `.data/` |
| `PGLITE_DIR` | Where the built-in database is saved | Optional; defaults to `./.data/pglite` | No |
| `JOB_TICKER` | Set `off` on Vercel, where cron-job.org calls `/api/cron/tick` every minute | Leave unset locally | No |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Real text messages | Twilio Console → **Account Info** on the home page | No, texts are simulated and shown on the **Texts** page |
| `TWILIO_FROM_NUMBER` | The number texts are sent from (signup codes, confirmations, owner alerts) | Twilio Console → **Phone Numbers → Active numbers** (must be A2P 10DLC registered) | No |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Calendar sync | Google Cloud Console → **APIs & Services → Credentials → OAuth client ID** (redirect URI `${APP_URL}/api/google/callback`) | No, calendar sync is off |

### Start it

```bash
npm run dev
```

Then open **http://localhost:3000**. You should see the PetPro OS home page.

### Try it

The app starts with an empty database, so create a test account (takes about a minute):

1. Go to **http://localhost:3000/signup**. Use any business name, email and password, for example
   `test@example.com` / `petpro-test-1`, and any US mobile number, for example `(315) 555-0100`.
2. Texting is off locally, so nothing is sent: the next page **shows your 6-digit code on screen**.
   Type it in and you're logged in to the dashboard.
3. In **Settings → Hours & scheduling**, **tick each day you're open** (times start at 9–5 but the
   days start unticked), then click **Save hours**.
4. In **Settings → Services**, add a service, for example "Full groom – Large", 90 minutes.
5. The booking link now appears on the dashboard. Open it in a private window and book a time at
   least 24 hours away.
6. Back in the dashboard you'll see the booking. Every text that would have gone out (confirmation,
   new-booking alert, reminders) is on the **Texts** page.

To log in again later, use the same email and password at http://localhost:3000/login. To start over
with an empty database, stop the app and delete the `.data/` folder.

### Run the tests

```bash
npm test
```

This builds the app and runs everything in `tests/` against throwaway copies with their own empty
database, so it never touches your data or sends a real text. It takes about two minutes. Which
acceptance criterion each test covers is in [docs/test-plan.md](docs/test-plan.md).

### Notes for the live deployment (skip locally)

- If a `.env.local` with a real `DATABASE_URL` exists, `npm run dev` uses that live database. To use
  the local one instead: `DATABASE_URL= APP_URL=http://localhost:3000 npm run dev`.
- All businesses share one database; every row belongs to one account. Our Supabase project is in
  **us-east-2**, so the pooler address must use `us-east-2`, not `us-east-1`.
- On Vercel, put the same names in the project's environment variables.

More detail is in the [PRD](docs/02-prd.md) and [build decisions](docs/decisions/0004-mvp-build-choices.md).

## Repo layout

```
src/app/       pages: the owner portal (app/), the public booking page (book/), and API routes (api/)
src/lib/       database, availability, bookings, texts, calendar, login
src/components/  shared pieces of the UI
tests/         acceptance-criteria tests for the MVP slice (S1–S4)
docs/          concept brief, PRD, architecture, research, design, decisions, and the test plan
```

Still to come: automatic CI checks.
