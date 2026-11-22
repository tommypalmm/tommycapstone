import Link from "next/link";
import { BookingFlowDemo } from "@/components/marketing/BookingFlowDemo";
import { LiveDemo } from "@/components/marketing/LiveDemo";
import { PricingPlans } from "@/components/marketing/Pricing";
import { FinalCta, MarketingShell } from "@/components/marketing/Shell";
import { APP_NAME } from "@/lib/format";

// Public home page. Pricing and the menu are shared with the other sales pages.

const TRIAL = "Start your 14-day free trial";

// Illustrations only. Shown with an "Example" label until real customers' quotes replace them.
const EXAMPLE_QUOTES = [
  { quote: "I used to answer booking texts between dogs with wet hands. Now the calendar just fills up and I find out after.", who: "Example: solo mobile groomer" },
  { quote: "The reminder texts mean I'm not standing at an empty table at 10 AM wondering if Bella's coming.", who: "Example: two-person salon" },
  { quote: "Clients rebook before I even think about it. The six-week text does the chasing for me.", who: "Example: dog trainer with weekly classes" },
];

const FAQ = [
  { q: "Do my clients need an app?", a: "No. They book from a link on your website, Instagram or Google profile, and everything after that happens by text." },
  { q: "Does it work with my Google Calendar?", a: "Yes. Busy times on your Google Calendar are hidden from clients, and every PetPro booking is added to it." },
  { q: "Can clients book at the last minute?", a: "Online bookings need at least 24 hours' notice, so nobody surprises you tomorrow morning. You can still add a booking yourself any time." },
  { q: "How do down payments work?", a: "You use your own Stripe or Square payment link. The money goes straight to you, and PetPro holds the slot while the client pays." },
  { q: "Are texts extra?", a: "No. Texts are included in every plan, within fair use." },
];

export default function Home() {
  return (
    <MarketingShell>
      <section className="mkt-hero">
        <div className="mkt-wrap hero-grid">
          <div className="hero-copy">
            <h1>Your book fills itself while your hands are on the dog.</h1>
            <p className="lede">
              Clients book online any hour, get reminders by text, and come back on schedule. You groom. {APP_NAME} handles
              the phone.
            </p>
            <div className="row">
              <Link className="btn big-btn" href="/signup">
                {TRIAL}
              </Link>
              <a className="btn secondary big-btn" href="#demo">
                See a day in PetPro
              </a>
            </div>
            <p className="fine">For independent groomers and trainers, solo or up to a small team.</p>
          </div>
          <div className="hero-visual">
            <BookingFlowDemo />
          </div>
        </div>
      </section>

      <section id="how" className="mkt-section">
        <div className="mkt-wrap">
          <h2>Three things off your plate</h2>
          <div className="how">
            <div>
              <h3>Booking that doesn&apos;t need you</h3>
              <p>
                Share one link. Clients see your real openings, pick a service and book, even at 9 PM. Your hours, buffers
                and Google Calendar decide what&apos;s open.
              </p>
            </div>
            <div>
              <h3>Fewer no-shows</h3>
              <p>
                Every booking gets a confirmation text and a reminder the day before. Clients reply C to confirm or X to
                cancel, and a cancelled slot opens up again for someone else.
              </p>
            </div>
            <div>
              <h3>Regulars on schedule</h3>
              <p>
                When a dog is due, PetPro texts the owner a link to book the next visit. Six-week grooms stop slipping to
                ten.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="demo" className="mkt-section tinted">
        <div className="mkt-wrap">
          <h2>A day in PetPro</h2>
          <p className="section-lede">
            A replay of how your calendar and client texts work, using a made-up shop. Press play, or tap any step.
          </p>
          <LiveDemo />
        </div>
      </section>

      <section id="pricing" className="mkt-section">
        <div className="mkt-wrap">
          <h2>Simple monthly pricing</h2>
          <p className="section-lede">Flat price per shop, texts included. Every plan starts with 14 days free.</p>
          <PricingPlans />
          <p className="fine">
            <Link href="/pricing">Compare plans in detail</Link>
          </p>
        </div>
      </section>

      <section className="mkt-section tinted">
        <div className="mkt-wrap">
          <h2>What groomers tell us</h2>
          <p className="section-lede example-note">
            These are examples written to show the kind of results PetPro is built for. They are not quotes from real customers.
          </p>
          <div className="quotes">
            {EXAMPLE_QUOTES.map((t) => (
              <figure key={t.who} className="quote">
                <span className="example-badge">Example</span>
                <blockquote>{t.quote}</blockquote>
                <figcaption>{t.who}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="mkt-section">
        <div className="mkt-wrap narrow-col">
          <h2>Questions</h2>
          {FAQ.map((f) => (
            <details key={f.q} className="faq">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <FinalCta />
    </MarketingShell>
  );
}
