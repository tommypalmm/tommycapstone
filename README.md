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

You need Node 20 or newer and git. Everything else installs into the project folder with
`npm install`.

```bash
git clone https://github.com/tommypalmm/tommycapstone.git
cd tommycapstone
npm install
npm run dev
```

Then open http://localhost:3000. You should see the PetPro OS home page.

**Careful:** if you have a `.env.local` file with `DATABASE_URL` in it, `npm run dev` uses the
real live database. To use the local one instead, start it like this:

```bash
DATABASE_URL= APP_URL=http://localhost:3000 npm run dev
```

The local data is saved in `.data/`. Delete that folder if you want to start over.

To try a booking: sign up at /signup, set your hours and add a service in Settings, then open
your booking link in a private window. Texts don't actually send locally, they show up on the
Texts page.

**Supabase**

- one shared database for every business (groomers and trainers); each business's data is kept separate by account whic i thought was confusing but then understood
- the supabase region has to use us east-2 instead of us-east 1

**Going live** (in Vercel's environment variables, see [`.env.example`](.env.example)):

- `DATABASE_URL`: the Supabase connection string (use the Transaction pooler, port 6543)
- `APP_URL`: the site's address, with no space or slash at the end
- `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`: for real texts
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: for Google Calendar
- `JOB_TICKER=off` and `CRON_SECRET`: reminders are triggered by cron-job.org hitting
  `/api/cron/tick` every minute

More detail is in the [PRD](docs/02-prd.md) and [build decisions](docs/decisions/0004-mvp-build-choices.md).

## Repo layout

```
src/app/       pages: the owner portal (app/), the public booking page (book/), and API routes (api/)
src/lib/       database, availability, bookings, texts, calendar, login
src/components/  shared pieces of the UI
tests/         acceptance-criteria tests for the MVP slice (S1–S4)
docs/          concept brief, PRD, architecture, research, design, decisions, and the test plan
```

## Tests

```
npm test
```

Builds the app, then runs `tests/` against throwaway copies of it with their own empty database
(never production). Takes about two minutes. Which acceptance criterion each test covers, and what
isn't covered, is in [docs/test-plan.md](docs/test-plan.md).

Still to come: automatic CI checks.
