import { PricingPlans } from "@/components/marketing/Pricing";
import { FinalCta, MarketingShell } from "@/components/marketing/Shell";
import { PLANS } from "@/lib/plans";

export const metadata = { title: "Pricing · PetPro OS", description: "Flat monthly pricing per shop, texts included. Every plan starts with a 14-day free trial." };

const ROWS: { label: string; has: (plan: string) => boolean | string }[] = [
  { label: "Online booking page and website embed", has: () => true },
  { label: "Google Calendar sync", has: () => true },
  { label: "Text confirmations and reminders", has: () => true },
  { label: "Down payments through your own link", has: () => true },
  { label: "Review requests", has: () => true },
  { label: "Rebooking texts on each dog's cycle", has: (p) => p !== "starter" },
  { label: "Session notes for clients", has: (p) => p !== "starter" },
  { label: "Team calendars", has: (p) => String(PLANS[p].maxStaff) },
];

const QA = [
  { q: "What happens after the 14 days?", a: "You pick the plan that fits and keep everything you've set up: your hours, services, clients and bookings." },
  { q: "Are texts really included?", a: "Yes. Confirmations, reminders and rebooking texts are included in every plan, within fair use." },
  { q: "Do you take a cut of down payments?", a: "No. Clients pay on your own Stripe, Square, PayPal or Venmo page, and the money goes straight to you." },
];

export default function PricingPage() {
  const keys = Object.keys(PLANS);
  return (
    <MarketingShell>
      <section className="feat-hero">
        <div className="mkt-wrap">
          <h1>One flat price per shop. Texts included.</h1>
          <p className="lede">No per-seat fees and no per-text charges within fair use. Every plan starts with 14 days free.</p>
        </div>
      </section>

      <section className="mkt-section" style={{ paddingTop: 16 }}>
        <div className="mkt-wrap">
          <PricingPlans />
        </div>
      </section>

      <section className="mkt-section tinted">
        <div className="mkt-wrap">
          <h2>Compare plans</h2>
          <div className="compare-scroll">
            <table className="compare">
              <thead>
                <tr>
                  <th scope="col">Feature</th>
                  {keys.map((k) => (
                    <th key={k} scope="col">
                      {PLANS[k].label}
                      <span>${PLANS[k].priceMonthly}/mo</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    {keys.map((k) => {
                      const v = r.has(k);
                      return (
                        <td key={k}>
                          {typeof v === "string" ? v : v ? <span className="yes">Included</span> : <span className="no">Not included</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="mkt-section">
        <div className="mkt-wrap narrow-col">
          <h2>Pricing questions</h2>
          {QA.map((f) => (
            <details key={f.q} className="faq">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <FinalCta title="Try it on your real week." />
    </MarketingShell>
  );
}
