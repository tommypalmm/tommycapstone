// Ordered schema migrations. Append new entries; never edit an applied one.
export const migrations: { id: string; sql: string }[] = [
  {
    id: "0001_init",
    sql: `
CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  business_name text NOT NULL,
  owner_name text NOT NULL,
  email text NOT NULL,
  phone text,
  plan text NOT NULL DEFAULT 'pro',
  status text NOT NULL DEFAULT 'active',          -- active | offboarded
  timezone text NOT NULL DEFAULT 'America/New_York',
  booking_interval_min int,                       -- required before go-live
  operating_hours jsonb,                          -- {"1":["09:00","17:00"], ...} keyed by weekday 0=Sun
  buffer_minutes int NOT NULL DEFAULT 0,
  cancel_cutoff_hours int NOT NULL DEFAULT 24,    -- clients cannot self-cancel inside this window
  deposit_policy text,
  refund_policy text,
  cancellation_policy text,
  default_rebook_days int,
  review_link text,
  contact_link text,                              -- human contact path for SMS fallback
  meta_pixel_id text,
  processor text,                                 -- stripe | square (client payments, not the SaaS bill)
  twilio_subaccount_sid text,
  twilio_from_number text,
  offboarded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id uuid UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'staff',             -- owner | staff
  working_hours jsonb,                            -- null = use account operating hours
  buffer_minutes int,                             -- null = use account buffer
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE calendar_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL UNIQUE REFERENCES staff(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google',
  external_calendar_id text NOT NULL DEFAULT 'primary',
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  sync_state text NOT NULL DEFAULT 'ok',          -- ok | error
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL,                             -- grooming | training
  size_tier text,
  duration_min int NOT NULL,
  price_cents int NOT NULL DEFAULT 0,
  requires_deposit boolean NOT NULL DEFAULT false,
  deposit_cents int NOT NULL DEFAULT 0,
  rebook_cycle_days int,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone_e164 text NOT NULL,
  email text,
  sms_consent boolean NOT NULL DEFAULT false,
  sms_consent_at timestamptz,
  sms_consent_text text,
  sms_opted_out_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, phone_e164)                 -- Decision #23: dedupe per account only
);

CREATE TABLE dogs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name text NOT NULL,
  breed text,
  size text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES clients(id),
  dog_id uuid REFERENCES dogs(id),
  service_id uuid NOT NULL REFERENCES services(id),
  staff_id uuid NOT NULL REFERENCES staff(id),
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'confirmed',       -- pending | confirmed | completed | cancelled | no_show
  source text NOT NULL DEFAULT 'organic',         -- organic | meta | referral | rebook | owner
  price_cents int NOT NULL DEFAULT 0,
  manage_token text NOT NULL UNIQUE,
  external_event_id text,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Decision #19: no hold step; a colliding confirm for the same staff + start fails at write time.
CREATE UNIQUE INDEX bookings_staff_slot_uniq ON bookings (staff_id, start_time) WHERE status <> 'cancelled';
CREATE INDEX bookings_account_start ON bookings (account_id, start_time);

CREATE TABLE session_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  dog_id uuid REFERENCES dogs(id),
  notes text,
  homework text,
  share_token text NOT NULL UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Scheduled, idempotent work: confirmations, 24h reminders, rebook nudges, review requests.
CREATE TABLE jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES bookings(id) ON DELETE CASCADE,
  client_id uuid REFERENCES clients(id) ON DELETE CASCADE,
  kind text NOT NULL,                             -- confirmation | reminder | rebook | review | notes_link
  run_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending',         -- pending | running | sent | skipped | failed | cancelled
  outcome text,                                   -- reminder: confirmed | cancelled | none | fallback
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  locked_at timestamptz,
  done_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, kind)                       -- one of each kind per booking
);
CREATE INDEX jobs_due ON jobs (status, run_at);

-- Every SMS in and out, with its outcome.
CREATE TABLE sms_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES accounts(id) ON DELETE CASCADE,
  client_id uuid REFERENCES clients(id) ON DELETE SET NULL,
  job_id uuid REFERENCES jobs(id) ON DELETE SET NULL,
  direction text NOT NULL,                        -- out | in
  to_number text,
  from_number text,
  body text NOT NULL,
  status text NOT NULL,                           -- sent | simulated | failed | received
  provider_id text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sms_log_account ON sms_log (account_id, created_at DESC);
`,
  },
  {
    id: "0002_booking_window",
    sql: `
-- Owner-set self-serve booking window. The minimum can be raised but never below 24h (Decision #7).
ALTER TABLE accounts
  ADD COLUMN min_notice_hours int NOT NULL DEFAULT 24 CHECK (min_notice_hours >= 24),
  ADD COLUMN max_advance_days int NOT NULL DEFAULT 60 CHECK (max_advance_days BETWEEN 1 AND 365);
`,
  },
  {
    id: "0003_slot_attempts",
    sql: `
-- Decision #19: confirms of the same staff + slot that arrive together are all rejected.
-- Each self-serve confirm records an attempt here first, then checks for overlapping attempts.
CREATE TABLE slot_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  start_time timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX slot_attempts_slot ON slot_attempts (staff_id, start_time);
`,
  },
  {
    id: "0004_down_payments_and_cancellations",
    sql: `
-- Founder decision (0007): clients and owners can cancel up to the appointment by default.
-- Owners can still set a cutoff. Accounts still on the old 24h default move to 0.
ALTER TABLE accounts ALTER COLUMN cancel_cutoff_hours SET DEFAULT 0;
UPDATE accounts SET cancel_cutoff_hours = 0 WHERE cancel_cutoff_hours = 24;

-- Down payments through the owner's own external payment link (0007).
ALTER TABLE accounts ADD COLUMN deposit_link text;
ALTER TABLE bookings
  ADD COLUMN deposit_cents int NOT NULL DEFAULT 0,
  ADD COLUMN deposit_status text,                 -- null (none) | awaiting | reported_paid
  ADD COLUMN deposit_reported_at timestamptz;
`,
  },
  {
    id: "0005_refunds_and_calendar_account",
    sql: `
-- When the team cancels a booking with a reported down payment, the owner refunds it from
-- their own payment account (0007) and PetPro tracks it until they confirm.
ALTER TABLE bookings
  ADD COLUMN refund_status text,                  -- null (none) | owed | refunded
  ADD COLUMN refunded_at timestamptz;

-- Which Google account a calendar connection belongs to, shown in settings.
ALTER TABLE calendar_connections ADD COLUMN account_email text;
`,
  },
  {
    id: "0006_partner_test_fixes",
    sql: `
-- Who closed a booking: client | team | system | reschedule. Older rows stay null.
ALTER TABLE bookings
  ADD COLUMN cancelled_by text,
  ADD COLUMN rescheduled_from uuid REFERENCES bookings(id) ON DELETE SET NULL;

-- Login lockout after repeated wrong passwords.
ALTER TABLE users
  ADD COLUMN failed_logins int NOT NULL DEFAULT 0,
  ADD COLUMN locked_until timestamptz;
`,
  },
  {
    id: "0007_signup_phone_verification",
    sql: `
-- Signing up texts a 6-digit code to the owner's mobile; the account is created only once it's
-- entered (founder decision 0009). Until then the signup waits here. Codes are stored hashed.
CREATE TABLE pending_signups (
  token text PRIMARY KEY,                         -- also in the pp_signup cookie
  email text NOT NULL,
  password_hash text NOT NULL,
  business_name text NOT NULL,
  owner_name text NOT NULL,
  phone text NOT NULL,                            -- E.164
  timezone text NOT NULL,
  code_hash text NOT NULL,
  simulated_code text,                            -- only when texting is off, so local dev can sign up
  code_sent_at timestamptz NOT NULL DEFAULT now(),
  sends int NOT NULL DEFAULT 1,
  attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pending_signups_phone ON pending_signups (phone, created_at);

ALTER TABLE accounts ADD COLUMN phone_verified_at timestamptz;
`,
  },
];
