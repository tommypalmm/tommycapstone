import Link from "next/link";
import { FinalCta, MarketingShell } from "@/components/marketing/Shell";

export const metadata = { title: "Down payments · PetPro OS", description: "Take down payments on the services that need them, through your own Stripe or Square link." };

export default function DownPaymentsPage() {
  return (
    <MarketingShell>
      <section className="feat-hero">
        <div className="mkt-wrap">
          <p className="crumbs">
            <Link href="/features">Features</Link>
          </p>
          <h1>A little money up front, so the big appointments show up.</h1>
          <p className="lede">
            Ask for a down payment on the services that need one. Clients pay through your own payment link, and the money goes
            straight to you.
          </p>
        </div>
      </section>

      <div className="mkt-wrap">
        <section className="feat-row">
          <div>
            <h2>How a booking with a down payment works</h2>
            <p>The slot is held while the client pays, so nobody else can grab it, and it lets go on its own if they don&apos;t.</p>
          </div>
          <div className="mock" aria-hidden="true">
            <ol className="mock-steps">
              <li>
                <div>
                  <b>The client picks a time</b>
                  <span>They see the down payment amount before they confirm.</span>
                </div>
              </li>
              <li>
                <div>
                  <b>PetPro holds the slot for 30 minutes</b>
                  <span>The booking waits for payment and the time stays off your booking page.</span>
                </div>
              </li>
              <li>
                <div>
                  <b>They pay on your Stripe or Square page</b>
                  <span>When they come back, or tap &ldquo;I&apos;ve paid&rdquo;, the booking shows the down payment as paid by the client.</span>
                </div>
              </li>
              <li>
                <div>
                  <b>No payment? The hold lets go</b>
                  <span>After 30 minutes the time opens up again for someone else.</span>
                </div>
              </li>
            </ol>
          </div>
        </section>

        <section className="feat-row flip">
          <div>
            <h2>Your link, your account, your money</h2>
            <p>
              Paste a payment link from Stripe, Square, PayPal or Venmo into your settings. PetPro never holds the money, so
              there&apos;s no payout to wait for and no extra processing fee from us.
            </p>
            <ul>
              <li>Turn a down payment on or off for each service</li>
              <li>Set the amount per service, like $25 on a full groom</li>
              <li>Write your deposit policy once; clients see it before they book</li>
            </ul>
          </div>
          <div className="mock" aria-hidden="true">
            <h4>Full groom</h4>
            <div className="mock-field">
              <span>Require a down payment</span>
              <b className="on">On</b>
            </div>
            <div className="mock-field">
              <span>Down payment</span>
              <b>$25</b>
            </div>
            <div className="mock-field">
              <span>Your payment link</span>
              <b>buy.stripe.com/…</b>
            </div>
          </div>
        </section>

        <section className="feat-row">
          <div>
            <h2>Refunds handled honestly when you cancel</h2>
            <p>
              Cancel a booking that has a down payment and PetPro reminds you to refund it from your payment account. Tick that
              you&apos;ve sent it and the client&apos;s text says so; if you haven&apos;t yet, they&apos;re told it&apos;s on its way
              and PetPro keeps a &ldquo;refund owed&rdquo; reminder on your dashboard until you mark it done.
            </p>
            <p className="small">
              Because payments happen on your own page, check your Stripe or Square account to see the money arrive.
            </p>
          </div>
          <div className="mock" aria-hidden="true">
            <h4>Cancel this appointment?</h4>
            <p style={{ margin: "0 0 10px" }}>Rocky&apos;s owner paid a $25.00 down payment. Refund it from your payment account.</p>
            <div className="mock-field">
              <span>I&apos;ve already refunded the $25.00</span>
              <b className="on">✓</b>
            </div>
            <div className="mock-field">
              <span>Text to client</span>
              <b>&ldquo;…has been refunded.&rdquo;</b>
            </div>
          </div>
        </section>
      </div>

      <FinalCta title="Fewer empty tables on your biggest jobs." />
    </MarketingShell>
  );
}
