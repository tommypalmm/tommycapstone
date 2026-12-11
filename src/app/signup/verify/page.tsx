import Link from "next/link";
import { resendSignupCode, verifySignup } from "@/app/actions/auth";
import { ErrorBox, Flash, Paw, type SearchParams } from "@/components/ui";
import { formatPhone } from "@/lib/phone";
import { pendingSignup } from "@/lib/signup";

export default async function VerifySignupPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const pending = await pendingSignup();
  if (!pending) {
    return (
      <main className="wrap narrow">
        <ErrorBox title="This signup has expired">
          <p>
            Codes only last a little while. <Link href="/signup">Start your signup again</Link> and we&apos;ll text you a new
            one.
          </p>
        </ErrorBox>
      </main>
    );
  }
  return (
    <main className="wrap narrow">
      <div className="hero" style={{ paddingBottom: 0 }}>
        <Paw />
        <h1>Check your texts</h1>
        <p>
          We sent a 6-digit code to <strong>{formatPhone(pending.phone)}</strong>. Enter it to finish creating your account.
        </p>
      </div>
      <Flash sp={sp} />
      {pending.simulated_code && (
        <div className="msg warn small">
          Texting is off in this environment, so nothing was sent. Your code is <strong>{pending.simulated_code}</strong>.
        </div>
      )}
      <form action={verifySignup} className="card">
        <label htmlFor="code">Verification code</label>
        <input
          id="code"
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          placeholder="123456"
          autoFocus
        />
        <button className="block" type="submit">
          Verify and create account
        </button>
      </form>
      <form action={resendSignupCode}>
        <p className="muted">
          No text after a minute?{" "}
          <button type="submit" className="secondary">
            Text me a new code
          </button>{" "}
          or <Link href="/signup">use a different number</Link>.
        </p>
      </form>
    </main>
  );
}
