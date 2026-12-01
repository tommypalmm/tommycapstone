// Safety net for the dashboard Alerts card: pins what owners see today, so the alerts code
// can be reshaped without changing behavior. Run with `npm test`.
// Covers the cancellation and refund-owed alerts and the empty state. Failed-text and
// Google Calendar alerts can't be produced on a throwaway copy (texts are simulated, no Google).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Browser, built, signUpOwner, startApp, visibleText } from "./helpers/app.mjs";

const skip = built ? false : "build the app first with `npm run build`";
const run = Date.now().toString(36);

/** The Alerts card's text and links, as the owner sees them. */
function alertsCard(html) {
  const section = html.slice(html.indexOf("<h2>Alerts</h2>"), html.indexOf("</aside>"));
  return {
    text: visibleText(section),
    items: [...section.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => visibleText(m[1])),
    links: [...section.matchAll(/href="([^"]+)"/g)].map((m) => m[1]),
  };
}

describe("Dashboard alerts", { skip }, () => {
  let app;
  before(async () => {
    app = await startApp({ port: 3205 });
  });
  after(async () => {
    await app?.stop();
  });

  test("a quiet shop sees the all-clear message", async () => {
    const owner = new Browser(app.base);
    await signUpOwner(owner, { business: "Quiet Grooming", email: `alerts-quiet-${run}@check.test` });
    const { text } = alertsCard((await owner.get("/app")).html);
    assert.match(text, /^Alerts All clear\. Client cancellations, failed texts, calendar problems, and appointments too close to calendar events show here\.$/);
  });

  test("a cancelled booking with a paid down payment shows the cancellation and the refund owed", async () => {
    const owner = new Browser(app.base);
    await signUpOwner(owner, { business: "Refund Grooming", email: `alerts-refund-${run}@check.test` });
    const open = Object.fromEntries([1, 2, 3, 4, 5, 6].map((d) => [`open_${d}`, "on"]));
    await owner.submit("/app/settings", "Save hours", { ...open, booking_interval_min: "60", buffer_minutes: "0", min_notice_hours: "24", max_advance_days: "60" });
    await owner.submit("/app/settings", "Save", { deposit_link: "https://pay.example.test/refund-grooming" });
    await owner.submit("/app/settings/services", "Add service", { name: "Bath", duration_min: "60", price: "40", requires_deposit: "on", deposit: "25" });

    // A client books the first open time and reports paying the $25 down payment.
    const slug = (await owner.get("/app")).html.match(/book\?b=([\w-]+)/)[1];
    const client = new Browser(app.base);
    const services = await client.get(`/book?b=${slug}`);
    const servicePath = services.html.match(/href="(\/book\?b=[^"]*service=[^"]+)"/)[1].replace(/&amp;/g, "&");
    const times = await client.get(servicePath);
    const slotPath = times.html.match(/class="slots"><a href="([^"]+)"/)[1].replace(/&amp;/g, "&");
    const booked = await client.submit(slotPath, "Continue to down payment", { name: "Pat Example", phone: "(315) 555-0171", dog_name: "Biscuit" });
    const donePath = new URL(booked.url).pathname + new URL(booked.url).search;
    const paid = await client.submit(donePath, "I've paid");
    assert.match(visibleText(paid.html), /down payment is noted/, "the client reported paying");

    // The owner cancels it from the pop-up without ticking "already refunded".
    const bookingId = (await owner.get("/app")).html.match(/\/app\/bookings\/([0-9a-f-]{36})/)[1];
    const cancelled = await owner.submit(`/app/bookings/${bookingId}?cancel=1`, "Cancel appointment");
    assert.match(visibleText(cancelled.html), /Appointment cancelled/);

    // Both alerts carry the same moment, so their order isn't fixed; check each one exactly.
    const { items, links } = alertsCard((await owner.get("/app")).html);
    assert.deepEqual(
      [...items].sort(),
      [
        "cancel You cancelled Pat Example's Bath",
        "refund Refund owed: Pat Example paid a $25.00 down payment on a cancelled Bath. Mark it refunded once sent. Open the booking",
      ],
    );
    assert.ok(links.includes(`/app/bookings/${bookingId}`), "the refund alert links to the booking");
  });
});
