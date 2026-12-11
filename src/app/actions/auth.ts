"use server";

import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { endSession, hashPassword, startSession, verifyPassword } from "@/lib/auth";
import { one, query, tx } from "@/lib/db";

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const LOCKED_MSG = `Too many wrong passwords. For your security, this login is locked for ${LOCK_MINUTES} minutes. Try again later.`;
import { str, token, withMsg } from "@/lib/format";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { SIGNUP_COOKIE, pendingSignup } from "@/lib/signup";
import { sendPlatformSms } from "@/lib/sms";
import { isValidTimeZone } from "@/lib/time";

function slugify(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "business";
  return `${base}-${token(3).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
}

const CODE_MINUTES = 10;
const MAX_CODE_TRIES = 5;
const MAX_SENDS = 3;
const RESEND_AFTER_SEC = 30;
const MAX_SIGNUPS_PER_PHONE_PER_HOUR = 5;

function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

function hashCode(signupToken: string, code: string): string {
  return createHash("sha256").update(`${signupToken}:${code}`).digest("hex");
}

/** Texts a fresh code for this pending signup. Returns an error message, or null when it went out. */
async function textCode(signupToken: string, phone: string): Promise<string | null> {
  const code = newCode();
  const res = await sendPlatformSms(
    phone,
    `${code} is your PetProOS verification code. It expires in ${CODE_MINUTES} minutes. Don't share it with anyone.`,
    "PetProOS verification code ******",
  );
  if (!res.ok) return `We couldn't text ${formatPhone(phone)}. Check the number and try again.`;
  // The page shows the code only off Vercel (local dev and checks). Live, texting must work.
  if (res.status === "simulated" && process.env.VERCEL) return "We can't send texts right now, so signup is paused. Please try again later.";
  await query(
    `UPDATE pending_signups SET code_hash = $2, simulated_code = $3, code_sent_at = now(), attempts = 0,
       expires_at = now() + $4 * interval '1 minute' WHERE token = $1`,
    [signupToken, hashCode(signupToken, code), res.status === "simulated" ? code : null, CODE_MINUTES],
  );
  return null;
}

/** Step 1: check the form, text a code to the owner's mobile, and hold the signup until it's entered. */
export async function signup(form: FormData) {
  const businessName = str(form.get("business_name"));
  const ownerName = str(form.get("owner_name"));
  const email = str(form.get("email")).toLowerCase();
  const password = str(form.get("password"));
  const phoneRaw = str(form.get("phone"));
  const timezone = str(form.get("timezone")) || "America/New_York";

  const fail = (m: string) => redirect(withMsg("/signup", "error", m));
  if (!businessName || !ownerName) fail("Please enter your business name and your name.");
  if (!/^\S+@\S+\.\S+$/.test(email)) fail("Please enter a valid email.");
  if (password.length < 8) fail("Password must be at least 8 characters.");
  if (!isValidTimeZone(timezone)) fail("Please pick a valid time zone.");
  const phone = normalizePhone(phoneRaw);
  if (!phone) fail("Please enter your mobile number. We text you a code to confirm it.");
  if (await one("SELECT 1 FROM users WHERE email = $1", [email])) fail("An account with that email already exists. Log in instead.");

  await query("DELETE FROM pending_signups WHERE expires_at < now() - interval '1 day' OR email = $1", [email]);
  const recent = await one<{ n: number }>(
    "SELECT count(*)::int AS n FROM pending_signups WHERE phone = $1 AND created_at > now() - interval '1 hour'",
    [phone],
  );
  if ((recent?.n ?? 0) >= MAX_SIGNUPS_PER_PHONE_PER_HOUR) fail("Too many codes sent to that number. Please try again in an hour.");

  const signupToken = token(24);
  await query(
    `INSERT INTO pending_signups (token, email, password_hash, business_name, owner_name, phone, timezone, code_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, '', now())`,
    [signupToken, email, await hashPassword(password), businessName, ownerName, phone, timezone],
  );
  const err = await textCode(signupToken, phone!);
  if (err) {
    await query("DELETE FROM pending_signups WHERE token = $1", [signupToken]);
    fail(err);
  }
  (await cookies()).set(SIGNUP_COOKIE, signupToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/signup",
    maxAge: 60 * 60,
  });
  redirect("/signup/verify");
}

/** Step 2: the owner types the code. A match creates the account and logs them in. */
export async function verifySignup(form: FormData) {
  const p = await pendingSignup();
  if (!p) redirect(withMsg("/signup", "error", "That signup expired. Please fill in the form again."));
  const pending = p!;
  const fail = (m: string) => redirect(withMsg("/signup/verify", "error", m));
  const code = str(form.get("code")).replace(/\D/g, "");

  if (pending.attempts >= MAX_CODE_TRIES) fail("Too many wrong codes. Tap \"Text me a new code\".");
  if (new Date(pending.expires_at).getTime() < Date.now()) fail("That code expired. Tap \"Text me a new code\".");
  const expected = Buffer.from(pending.code_hash, "hex");
  const given = Buffer.from(hashCode(pending.token, code), "hex");
  if (code.length !== 6 || expected.length !== given.length || !timingSafeEqual(expected, given)) {
    await query("UPDATE pending_signups SET attempts = attempts + 1 WHERE token = $1", [pending.token]);
    const left = MAX_CODE_TRIES - pending.attempts - 1;
    fail(left > 0 ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Tap \"Text me a new code\".");
  }
  if (await one("SELECT 1 FROM users WHERE email = $1", [pending.email])) {
    await query("DELETE FROM pending_signups WHERE token = $1", [pending.token]);
    redirect(withMsg("/login", "error", "An account with that email already exists. Log in instead."));
  }

  const userId = await tx(async (q) => {
    const [user] = await q.query<{ id: string }>("INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id", [
      pending.email,
      pending.password_hash,
    ]);
    const [account] = await q.query<{ id: string }>(
      `INSERT INTO accounts (slug, business_name, owner_name, email, phone, phone_verified_at, timezone)
       VALUES ($1, $2, $3, $4, $5, now(), $6) RETURNING id`,
      [slugify(pending.business_name), pending.business_name, pending.owner_name, pending.email, pending.phone, pending.timezone],
    );
    await q.query("INSERT INTO staff (account_id, user_id, name, role) VALUES ($1, $2, $3, 'owner')", [
      account.id,
      user.id,
      pending.owner_name,
    ]);
    await q.query("DELETE FROM pending_signups WHERE token = $1", [pending.token]);
    return user.id;
  });
  (await cookies()).delete({ name: SIGNUP_COOKIE, path: "/signup" });
  await startSession(userId);
  redirect("/app");
}

/** Texts a new code, at most MAX_SENDS times per signup and not more than once every RESEND_AFTER_SEC. */
export async function resendSignupCode() {
  const p = await pendingSignup();
  if (!p) redirect(withMsg("/signup", "error", "That signup expired. Please fill in the form again."));
  const pending = p!;
  const fail = (m: string) => redirect(withMsg("/signup/verify", "error", m));
  if (pending.sends >= MAX_SENDS) fail("We've sent the most codes we can for this signup. Please start again in an hour.");
  if (Date.now() - new Date(pending.code_sent_at).getTime() < RESEND_AFTER_SEC * 1000) fail("Please wait a few seconds before asking for another code.");
  await query("UPDATE pending_signups SET sends = sends + 1 WHERE token = $1", [pending.token]);
  const err = await textCode(pending.token, pending.phone);
  if (err) fail(err);
  redirect(withMsg("/signup/verify", "ok", `New code sent to ${formatPhone(pending.phone)}.`));
}

export async function login(form: FormData) {
  const email = str(form.get("email")).toLowerCase();
  const password = str(form.get("password"));
  const user = await one<{ id: string; password_hash: string; locked: boolean }>(
    "SELECT id, password_hash, coalesce(locked_until > now(), false) AS locked FROM users WHERE email = $1",
    [email],
  );
  if (user?.locked) redirect(withMsg("/login", "error", LOCKED_MSG));
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    if (user) {
      // Too many wrong passwords in a row locks the login for a while (counts reset after a lock).
      const [row] = await query<{ locked: boolean }>(
        `UPDATE users SET
           failed_logins = CASE WHEN failed_logins + 1 >= $2 THEN 0 ELSE failed_logins + 1 END,
           locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + $3 * interval '1 minute' ELSE locked_until END
         WHERE id = $1 RETURNING coalesce(locked_until > now(), false) AS locked`,
        [user.id, MAX_FAILED_LOGINS, LOCK_MINUTES],
      );
      if (row?.locked) redirect(withMsg("/login", "error", LOCKED_MSG));
    }
    redirect(withMsg("/login", "error", "That email and password don't match."));
  }
  await query("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1", [user.id]);
  const staff = await one("SELECT 1 FROM staff WHERE user_id = $1 AND active", [user.id]);
  if (!staff) redirect(withMsg("/login", "error", "This login has been deactivated. Ask the business owner."));
  await startSession(user.id);
  redirect("/app");
}

export async function logout() {
  await endSession();
  redirect("/login");
}
