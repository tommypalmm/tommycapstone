import { cookies } from "next/headers";
import { one } from "./db";

// Kept out of the "use server" actions file: every export there is callable from the browser,
// and this row holds the password hash.

export const SIGNUP_COOKIE = "pp_signup";

export interface PendingSignup {
  token: string;
  email: string;
  password_hash: string;
  business_name: string;
  owner_name: string;
  phone: string;
  timezone: string;
  code_hash: string;
  simulated_code: string | null;
  code_sent_at: Date;
  sends: number;
  attempts: number;
  expires_at: Date;
}

/** The signup waiting for a text code in this browser, if any. */
export async function pendingSignup(): Promise<PendingSignup | null> {
  const t = (await cookies()).get(SIGNUP_COOKIE)?.value;
  if (!t) return null;
  return one<PendingSignup>("SELECT * FROM pending_signups WHERE token = $1", [t]);
}
