import Link from "next/link";
import { FinalCta, MarketingShell } from "@/components/marketing/Shell";

export const metadata = { title: "Google Calendar · PetPro OS", description: "Connect Google Calendar to PetPro. Busy times stay off your booking page and every booking lands on your calendar." };

export default function GoogleCalendarPage() {
  return (
    <MarketingShell>
      <section className="feat-hero">
        <div className="mkt-wrap">
          <p className="crumbs">
            <Link href="/features">Features</Link>
          </p>
          <h1>Keep the calendar you already live in.</h1>
          <p className="lede">
            Connect Google Calendar once. Your vet runs and school pickups stay off your booking page, and every booking shows up
            on your phone where you already look.
          </p>
        </div>
      </section>

      <div className="mkt-wrap">
        <section className="feat-row">
          <div>
            <h2>Connect in a minute</h2>
            <p>From settings, choose Connect Google Calendar, sign in with Google and allow access. Settings then shows which Google account is connected.</p>
            <ul>
              <li>Connect a separate calendar for each team member</li>
              <li>Switch to a different calendar later and your upcoming appointments move with you</li>
              <li>Disconnect any time; your appointments are all still in PetPro</li>
            </ul>
          </div>
          <div className="mock" aria-hidden="true">
            <ol className="mock-steps">
              <li>
                <div>
                  <b>Settings, then Staff &amp; calendars</b>
                  <span>Pick the person whose calendar to connect.</span>
                </div>
              </li>
              <li>
                <div>
                  <b>Connect Google Calendar</b>
                  <span>Sign in with Google and allow calendar access.</span>
                </div>
              </li>
              <li>
                <div>
                  <b>Connected as you@gmail.com</b>
                  <span>Upcoming appointments are copied to it right away.</span>
                </div>
              </li>
            </ol>
          </div>
        </section>

        <section className="feat-row flip">
          <div>
            <h2>Your busy times stay private and blocked</h2>
            <p>
              When a client looks for a time, PetPro checks your Google Calendar and leaves out anything that clashes, plus your
              buffer around it. Clients never see what the event is.
            </p>
            <ul>
              <li>Events you marked as free don&apos;t block anything</li>
              <li>Meetings you declined don&apos;t block anything</li>
              <li>All-day events, like a vacation day, block the whole day</li>
            </ul>
          </div>
          <div className="gcal mini" aria-hidden="true">
            <div className="gcal-top">
              <span className="gcal-month">Thursday</span>
              <span className="gcal-view">Day</span>
            </div>
            <div className="mini-day">
              <div className="gcal-ev graphite" style={{ top: "6%", height: "22%" }}>
                <b>Vet run</b>
                <span>Busy, hidden from clients</span>
              </div>
              <div className="gcal-ev peacock" style={{ top: "40%", height: "28%" }}>
                <b>Rocky</b>
                <span>Full groom, booked online</span>
              </div>
              <div className="gcal-ev sage" style={{ top: "74%", height: "18%" }}>
                <b>Luna</b>
                <span>Bath &amp; brush</span>
              </div>
            </div>
          </div>
        </section>

        <section className="feat-row">
          <div>
            <h2>Clashes get flagged, not missed</h2>
            <p>
              If something lands on your Google Calendar too close to a booking, PetPro marks that appointment &ldquo;Too close&rdquo;
              on your week calendar and dashboard, so you can move one or cancel and let the client know.
            </p>
            <p className="small">
              If Google can&apos;t be reached, your booking page pauses new times instead of risking a double booking, and your own
              appointments stay visible in PetPro.
            </p>
          </div>
          <div className="mock" aria-hidden="true">
            <h4>Your week in PetPro</h4>
            <div className="mock-field">
              <span>Thu 12:30, Rocky</span>
              <b className="on">Confirmed</b>
            </div>
            <div className="mock-field">
              <span>Fri 11:00, Cooper</span>
              <b style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>Too close to Car service</b>
            </div>
            <div className="mock-field">
              <span>Fri 2:00, Pepper</span>
              <b className="on">Confirmed</b>
            </div>
          </div>
        </section>
      </div>

      <FinalCta title="One calendar. No double bookings." />
    </MarketingShell>
  );
}
