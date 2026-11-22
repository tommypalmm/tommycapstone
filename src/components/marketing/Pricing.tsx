import Link from "next/link";
import { PLANS } from "@/lib/plans";

// Prices come from PLANS so the sales pages and the app can't disagree.
// Only features PetPro has today are listed.
const PLAN_COPY: Record<string, { who: string; features: string[] }> = {
  starter: {
    who: "For a solo groomer or trainer.",
    features: [
      "Your own online booking page",
      "Google Calendar sync",
      "Text confirmations and reminders",
      "Review requests after each visit",
      "Down payments through your Stripe or Square link",
      "Texts included, within fair use",
      "1 calendar",
    ],
  },
  pro: {
    who: "For a busy shop that wants regulars back on schedule.",
    features: ["Everything in Starter", "Rebooking texts on each dog's cycle", "Session notes clients can read", "Up to 4 team calendars"],
  },
  team: {
    who: "For a growing shop with more hands.",
    features: ["Everything in Pro", "Up to 15 team calendars", "No per-seat or per-van fees"],
  },
};

export function PricingPlans() {
  return (
    <div className="plans">
      {Object.entries(PLANS).map(([key, p]) => (
        <div key={key} className={`plan${key === "pro" ? " featured" : ""}`}>
          {key === "pro" && <span className="plan-flag">Recommended</span>}
          <h3>{p.label}</h3>
          <p className="plan-who">{PLAN_COPY[key]?.who}</p>
          <p className="plan-price">
            <strong>${p.priceMonthly}</strong> a month
          </p>
          <ul>
            {PLAN_COPY[key]?.features.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <Link className={`btn block${key === "pro" ? "" : " secondary"}`} href="/signup">
            Try {p.label} free
          </Link>
        </div>
      ))}
    </div>
  );
}
