# PetPro OS

Web app for independent dog groomers and trainers (solo or 2-4 person shops); the customer is the pet pro, not the pet owner.

## Requirements
- `docs/02-prd.md` is the source of truth. Founder decisions are in `docs/decisions/`; tasks are in `docs/backlog.md`.
- If the code and the PRD disagree, say so and ask me. Don't pick silently.

## Run it
- Local: `DATABASE_URL= npm run dev`. `.env.local` points at the production database.
- Checks: `npm run build` and `npm run typecheck`. There's no lint script or test suite yet.

## Rules
- Every feature needs an empty state and an error state.
- Don't add dependencies without telling me why.
- One shared database for all customers: never query without scoping by `account_id`.
- Connect through the Supabase transaction pooler (port 6543).
- Logins are our own email/password, not Supabase Auth, even though the PRD says otherwise.
- Online bookings need at least 24 hours' notice, and owners can't set it lower (Decision #7).

## Styling
- Owner dashboard is laptop-first; the public booking page must work well on phones.
- Dog theme with subtle, transparent paw prints in the background. Never hurt readability.

## Before saying something works
1. Run the checks above and fix errors.
2. Load the affected page and check it renders.
3. For booking changes, confirm slots appear and a test booking succeeds.
4. Tell me what you checked and what you couldn't.
