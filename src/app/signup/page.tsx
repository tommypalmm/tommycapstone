import Link from "next/link";
import { signup } from "@/app/actions/auth";
import { Flash, Paw, type SearchParams } from "@/components/ui";
import { TimeZoneSelect } from "@/components/TimeZoneSelect";

export default async function SignupPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  return (
    <main className="wrap narrow">
      <div className="hero" style={{ paddingBottom: 0 }}>
        <Paw />
        <h1>Create your account</h1>
        <p>Your 14-day free trial starts today. You&apos;ll set your hours and services next.</p>
      </div>
      <Flash sp={sp} />
      <form action={signup} className="card">
        <label htmlFor="business_name">Business name</label>
        <input id="business_name" name="business_name" required placeholder="Sandy's Grooming" />
        <label htmlFor="owner_name">Your name</label>
        <input id="owner_name" name="owner_name" required autoComplete="name" />
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" />
        <label htmlFor="phone">Your mobile number</label>
        <input id="phone" name="phone" type="tel" required autoComplete="tel" placeholder="(315) 555-0100" />
        <div className="hint">
          We text a code here to confirm it&apos;s you, then text you when a client books or cancels. Message and data rates may
          apply.
        </div>
        <label htmlFor="timezone">Time zone</label>
        <TimeZoneSelect name="timezone" value="America/New_York" />
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" />
        <button className="block" type="submit">
          Text me a code
        </button>
      </form>
      <p className="muted">
        Already have an account? <Link href="/login">Log in</Link>
      </p>
    </main>
  );
}
