import Link from "next/link";
import { FinalCta, MarketingShell } from "@/components/marketing/Shell";

export const metadata = { title: "Business settings · PetPro OS", description: "Set your hours, buffers, booking window and policies once. PetPro's booking page follows them." };

const WEEK = [
  { d: "Mon", l: "10%", r: "20%" },
  { d: "Tue", l: "10%", r: "20%" },
  { d: "Wed", l: "10%", r: "35%" },
  { d: "Thu", l: "10%", r: "20%" },
  { d: "Fri", l: "10%", r: "20%" },
  { d: "Sat", l: "10%", r: "50%" },
  { d: "Sun", closed: true },
];

export default function BusinessSettingsPage() {
  return (
    <MarketingShell>
      <section className="feat-hero">
        <div className="mkt-wrap">
          <p className="crumbs">
            <Link href="/features">Features</Link>
          </p>
          <h1>Set your rules once. The booking page keeps them.</h1>
          <p className="lede">
            Your hours, the gap you need between dogs, how far ahead people can book and what happens when they cancel. PetPro only
            offers times that fit.
          </p>
        </div>
      </section>

      <div className="mkt-wrap">
        <section className="feat-row">
          <div>
            <h2>Hours that match your week</h2>
            <p>Pick the days you work and your opening and closing time for each one. Closed days never show up for clients.</p>
            <ul>
              <li>A different schedule for each day of the week</li>
              <li>Team members can keep their own hours instead of the shop&apos;s</li>
              <li>Your time zone, so a 9 AM start is 9 AM where you are</li>
            </ul>
          </div>
          <div className="mock" aria-hidden="true">
            <h4>Hours</h4>
            <div className="mock-hours">
              {WEEK.map((w) => (
                <div key={w.d} style={{ display: "contents" }}>
                  <i>{w.d}</i>
                  <span className={w.closed ? "closed" : undefined} style={{ ["--l" as string]: w.l, ["--r" as string]: w.r }} />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="feat-row flip">
          <div>
            <h2>Room to breathe between dogs</h2>
            <p>
              Set how often a start time is offered and how much time to keep clear around each appointment for cleanup, drying
              or driving. The buffer also applies around events on your Google Calendar.
            </p>
            <ul>
              <li>Start times every 15, 30 or 60 minutes, or whatever suits you</li>
              <li>A buffer of up to 4 hours around every booking</li>
              <li>A different buffer for a team member who needs more time</li>
            </ul>
          </div>
          <div className="mock" aria-hidden="true">
            <h4>Hours and scheduling</h4>
            <div className="mock-field">
              <span>Booking interval</span>
              <b>30 min</b>
            </div>
            <div className="mock-field">
              <span>Buffer between bookings</span>
              <b className="on">15 min</b>
            </div>
            <div className="mock-field">
              <span>Minimum notice</span>
              <b>24 hours</b>
            </div>
            <div className="mock-field">
              <span>Book up to</span>
              <b>60 days ahead</b>
            </div>
          </div>
        </section>

        <section className="feat-row">
          <div>
            <h2>No surprise bookings for tomorrow morning</h2>
            <p>
              Online bookings always need at least 24 hours&apos; notice, and you can ask for more. You also choose how far ahead
              clients can book, from a day to a year. You can still add a booking yourself at any time.
            </p>
          </div>
          <div className="mock" aria-hidden="true">
            <h4>What clients see on Tuesday evening</h4>
            <div className="mock-field">
              <span>Wednesday</span>
              <b>Too soon</b>
            </div>
            <div className="mock-field">
              <span>Thursday</span>
              <b className="on">4 openings</b>
            </div>
            <div className="mock-field">
              <span>Friday</span>
              <b className="on">6 openings</b>
            </div>
          </div>
        </section>

        <section className="feat-row flip">
          <div>
            <h2>Services, prices and policies in your words</h2>
            <p>
              List each service with its length and price, grooming or training. Write your cancellation, deposit and refund
              policies in plain language, and clients see them before they book.
            </p>
            <ul>
              <li>Let clients cancel online up to a cutoff you choose, or right up to the appointment</li>
              <li>A rebooking reminder after each visit, per service or for the whole shop</li>
              <li>Your review link, sent after completed visits</li>
              <li>A contact link for anything the texts can&apos;t answer</li>
            </ul>
          </div>
          <div className="mock" aria-hidden="true">
            <h4>Services</h4>
            <div className="mock-field">
              <span>Full groom, 90 min</span>
              <b>$65</b>
            </div>
            <div className="mock-field">
              <span>Bath &amp; brush, 60 min</span>
              <b>$40</b>
            </div>
            <div className="mock-field">
              <span>Nail trim, 15 min</span>
              <b>$15</b>
            </div>
            <div className="mock-field">
              <span>Puppy class, 45 min</span>
              <b>$30</b>
            </div>
          </div>
        </section>
      </div>

      <FinalCta title="Your shop, your rules." />
    </MarketingShell>
  );
}
