import Link from "next/link";
import { Paw } from "@/components/ui";
import { APP_NAME } from "@/lib/format";

// Top menu and footer shared by the public sales pages.
export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mkt">
      <header className="mkt-nav">
        <div className="mkt-wrap">
          <Link className="brand" href="/">
            <Paw />
            {APP_NAME}
          </Link>
          <nav aria-label="Site">
            <Link href="/features">Features</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/#demo">Demo</Link>
            <Link href="/#faq">Questions</Link>
          </nav>
          <div className="mkt-nav-cta">
            <Link href="/login">Log in</Link>
            <Link className="btn" href="/signup">
              Try it free
            </Link>
          </div>
        </div>
      </header>
      <main>{children}</main>
      <footer className="mkt-footer">
        <div className="mkt-wrap">
          <span>
            <Paw className="paw small-paw" />
            {APP_NAME}
          </span>
          <span className="mkt-footer-links">
            <Link href="/features">Features</Link>
            <Link href="/features/business-settings">Business settings</Link>
            <Link href="/features/down-payments">Down payments</Link>
            <Link href="/features/google-calendar">Google Calendar</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/login">Log in</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}

/** Closing call to action used at the bottom of each sales page. */
export function FinalCta({ title = "Give the phone a break.", body = "Add your hours and services, share your link, and let clients book themselves." }: { title?: string; body?: string }) {
  return (
    <section className="mkt-final">
      <div className="mkt-wrap">
        <Paw />
        <h2>{title}</h2>
        <p>{body}</p>
        <Link className="btn big-btn" href="/signup">
          Start your 14-day free trial
        </Link>
      </div>
    </section>
  );
}
