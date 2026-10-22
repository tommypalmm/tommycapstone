# 0008 · Test features on a throwaway copy, not the live database

**Date.** October 22, 2026
**Status.** Accepted

**Context.** Checking S2 meant creating bookings, cancelling them and firing reminders. `.env.local` points at the production Supabase database, which has real businesses and real phone numbers.

**Decision.** Run checks on a throwaway copy of the app, with its own local database (PGlite), fake test businesses and clients, and texts simulated instead of sent. Delete the copy afterwards. Check the live site with read-only queries only.

**Why not the alternative.** Testing on the real database would have texted real clients, left fake bookings in owners' calendars, and could have claimed real reminders.

**What would change my mind.** A separate staging database and Twilio test number, so checks can send real texts without touching customers.
