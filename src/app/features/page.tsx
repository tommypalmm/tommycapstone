import Link from "next/link";
import { FinalCta, MarketingShell } from "@/components/marketing/Shell";

export const metadata = { title: "Features · PetPro OS", description: "Online booking, business settings, down payments and Google Calendar sync for independent groomers and trainers." };

const DEEP = [
  {
    href: "/features/business-settings",
    title: "Business settings",
    body: "Your hours, buffers between dogs, how much notice you need, and your policies. You set the rules once; the booking page follows them.",
  },
  {
    href: "/features/down-payments",
    title: "Down payments",
    body: "Ask for money up front on the services that need it, through your own Stripe or Square link. Unpaid holds release themselves.",
  },
  {
    href: "/features/google-calendar",
    title: "Google Calendar",
    body: "Connect your calendar in one click. Your busy times stay hidden from clients, and every booking shows up where you already look.",
  },
];

const MORE = [
  { title: "Text confirmations and reminders", body: "Every booking gets a confirmation and a reminder a day ahead. Clients reply C to confirm or X to cancel." },
  { title: "Rebooking on each dog's cycle", body: "Set a cycle per service, like six weeks for a full groom, and PetPro texts the owner a link when it's time. (Pro and Team.)" },
  { title: "A booking link for anywhere", body: "Put it in your Instagram bio or Google profile, or paste one line of code on your website to show the booking form there." },
  { title: "Review requests", body: "After a completed visit, clients get a text with your review link. Leave the link blank to turn it off." },
  { title: "Session notes", body: "Trainers can write notes and homework that clients read from a private link, no app needed. (Pro and Team.)" },
  { title: "Your team's calendars", body: "Each staff member can have their own hours, buffer and Google Calendar. Online bookings go to whoever is free at that time." },
];

export default function FeaturesPage() {
  return (
    <MarketingShell>
      <section className="feat-hero">
        <div className="mkt-wrap">
          <h1>Everything a small grooming or training shop needs to stop answering the phone.</h1>
          <p className="lede">
            PetPro runs your booking page, your reminders and your calendar, so the day you planned is the day you get.
          </p>
        </div>
      </section>

      <section className="mkt-section" style={{ paddingTop: 24 }}>
        <div className="mkt-wrap">
          <h2>Take a closer look</h2>
          <div className="feat-cards">
            {DEEP.map((f) => (
              <Link key={f.href} href={f.href} className="feat-card">
                <h3>{f.title}</h3>
                <p>{f.body}</p>
                <span className="more">See how it works</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mkt-section tinted">
        <div className="mkt-wrap">
          <h2>Also included</h2>
          <div className="how">
            {MORE.map((f) => (
              <div key={f.title}>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <FinalCta />
    </MarketingShell>
  );
}
