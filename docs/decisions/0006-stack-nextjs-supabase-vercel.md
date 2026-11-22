# 0006 · Stack: Next.js on Vercel with Supabase Postgres

**Date.** October 11, 2026
**Status.** Decided. Built and live.

**Context.** PetProOS needs a public booking page that's fast on a phone, a logged-in app for owners and staff, webhooks for Twilio replies, and texts that go out on a schedule. I'm one person, new to backend and deploy work, with about five weeks of build time.

**Decision.** One Next.js (TypeScript) app on Vercel for every page and API route, Supabase Postgres as the one shared database, a Postgres `jobs` table pinged by cron-job.org every minute for scheduled texts, and the app's own logins.

**Why not the alternative.** A separate frontend and backend (React plus FastAPI, for example) means two codebases and two deploys for one person. Firebase isn't a relational database, and bookings, clients, dogs, and jobs are all relations with rules like "no two bookings for one staff at one time", which Postgres enforces for me. Part of the reason is also honest familiarity: Next.js, Vercel, and Supabase are the setup I and my coding agent can get help with fastest. What I give up is any background process (hence cron-job.org), and I'm not using most of Supabase.

**What would change my mind.** If reminders need to be more exact than once a minute, or cron-job.org fails, I'd move to Vercel Cron or Vercel Queues. If keeping my own logins secure becomes more work than the features (password reset, Google sign-in, RLS), I'd switch to Supabase Auth. If Vercel's costs or limits bite once there are many businesses, the app can move to any Node host because the database is plain Postgres.
