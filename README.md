# PetPro OS

**What it is.** A web app that runs the business side of an independent dog trainer's or
groomer's day. Clients book online through an embeddable page or share link, availability comes
from the owner's Google Calendar, automated texts cut no-shows, and past clients get nudged to
rebook. Sold on a flat monthly subscription, acquired through Meta ads.

**Who it's for.** Solo or 2–4 person owner-operator dog trainers and groomers who run the
business from their phone on texts, phone tag, and a paper book. The customer is the pet pro,
not the pet owner.

**Live URL.** https://tommycapstone-livid.vercel.app

## Running this project

It's a Next.js app (TypeScript). The live version runs on Vercel with a Supabase database.
On your own laptop it uses a small built-in database instead, so you don't need any accounts
or keys to try it.

### 1. Install first

- **Node.js 22 or newer** (built and tested on Node 24). Check with `node -v`.
- **git**. Check with `git --version`.
- **Google Chrome**, only for one of the tests. Without it, that test is skipped.

Everything else installs into the project folder in step 2.

### 2. Get the code

```bash
git clone https://github.com/tommypalmm/tommycapstone.git
cd tommycapstone
npm install
```

### 3. Secrets

You don't need any to run it on your laptop. To use real services, copy the example file and
fill in your own values:

```bash
cp .env.example .env.local
```

[`.env.example`](.env.example) lists every variable name with `YOUR_KEY_HERE` as the value.
`.env.local` is ignored by git, so your keys never get committed.

| Name | What it's for | Needed locally? |
|---|---|---|
| `APP_URL` | The site's address, used in text links. No space or slash at the end. | No (defaults to localhost) |
| `DATABASE_URL` | Supabase connection string (Transaction pooler, port 6543) | No, the built-in database is used |
| `CRON_SECRET` | Protects `/api/cron/tick`, which sends reminders | No |
| `JOB_TICKER` | Set `off` on Vercel, where cron-job.org calls `/api/cron/tick` every minute | No |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Real text messages | No, texts are simulated |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Calendar sync | No, calendar sync is off |

For the live site, put the same names in Vercel's environment variables instead.

**Only if you deploy your own copy to Supabase** (skip this on a laptop):

- All businesses share one database. Each row belongs to one account, so one business never sees
  another's data. You don't set anything up for this.
- Our Supabase project is in **us-east-2**, so the pooler address in `DATABASE_URL` must use
  `us-east-2`, not `us-east-1`. Copy it from Supabase → Connect → Transaction pooler.

### 4. Start it

```bash
npm run dev
```

Then open **http://localhost:3000**. You should see the PetPro OS home page.

**Careful:** if your `.env.local` has a `DATABASE_URL`, `npm run dev` uses the real live
database. To use the local one instead, start it like this:

```bash
DATABASE_URL= APP_URL=http://localhost:3000 npm run dev
```

The local data is saved in `.data/`. Delete that folder if you want to start over.

To try a booking:

1. Sign up at http://localhost:3000/signup.
2. In **Settings → Hours & scheduling**, **tick the box for each day you're open** (the times
   start at 9–5 but the days start unticked), then click **Save hours**.
3. In **Settings → Services**, add a service.
4. The booking link appears once both are done. Open it in a private window and book.

Texts don't actually send locally. They show up on the **Texts** page.

### 5. Run the tests

```bash
npm test
```

This builds the app and runs everything in `tests/` against throwaway copies with their own empty
database, never production. It takes about two minutes. Which acceptance criterion each test covers
is in [docs/test-plan.md](docs/test-plan.md).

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
