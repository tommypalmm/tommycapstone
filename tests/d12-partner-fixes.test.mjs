// D12 · Bugs a partner found by using the app from a fresh clone (Dec 1). One test per bug,
// written from what the partner saw, so each one fails if that bug comes back.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import {
  addService,
  bookingSlug,
  Browser,
  built,
  confirmBooking,
  offeredSlots,
  runDueTexts,
  servicePath,
  setHours,
  shopDate,
  shopTime,
  signUpOwner,
  startApp,
  textsList,
  visibleText,
} from "./helpers/app.mjs";

const skip = built ? false : "build the app first (npm test does it for you)";
const run = Date.now().toString(36);
let n = 0;
const OWNER_PHONE = "(315) 555-0100";

describe("D12 · Partner-test bug fixes", { skip }, () => {
  let app;
  before(async () => {
    app = await startApp({ port: 3216 });
  });
  after(async () => {
    await app?.stop();
  });

  async function shop({ service = "Full groom", price = "65" } = {}) {
    const owner = new Browser(app.base);
    const email = `d12-${run}-${++n}@check.test`;
    await signUpOwner(owner, { business: `D12 Grooming ${n}`, email, phone: OWNER_PHONE });
    await setHours(owner);
    await addService(owner, { name: service, price });
    const slug = await bookingSlug(owner);
    return { owner, email, slug };
  }

  /** Books a client online and returns the booking's manage path (/c/…). */
  async function bookOnline(slug, slot, who) {
    const client = new Browser(app.base);
    const done = await confirmBooking(client, slot.path, who);
    assert.match(visibleText(done.html), /You're booked!/, `${who.name} is booked`);
    return { client, manage: done.html.match(/href="(\/c\/[^"]+)"/)[1] };
  }

  /** Owner-entered booking at `at`; returns its id. */
  async function ownerBooks(owner, at, who) {
    const { date, time } = shopTime(at);
    const res = await owner.submit("/app/bookings/new", "Add booking", {
      service: "Full groom",
      date,
      time,
      name: who.name,
      phone: who.phone,
      dog_name: who.dog,
      consent: "on",
    });
    const id = res.url.match(/\/app\/bookings\/([0-9a-f-]{36})/)?.[1];
    assert.ok(id, `booking added: ${visibleText(res.html).slice(0, 160)}`);
    return id;
  }

  test("1 · A returning client who leaves the text box unticked gets no texts for that booking", async () => {
    const { owner, slug } = await shop();
    const slots = await offeredSlots(new Browser(app.base), await servicePath(new Browser(app.base), slug, "Full groom"));
    await bookOnline(slug, slots[0], { name: "Robin Example", phone: "(315) 555-0161", dog: "Biscuit", consent: true });
    await runDueTexts(app);
    await bookOnline(slug, slots[1], { name: "Robin Example", phone: "(315) 555-0161", dog: "Biscuit", consent: false });
    await runDueTexts(app);

    const confirmations = (await textsList(owner)).filter((t) => t.who === "Robin Example" && /You're booked!/.test(t.body) && t.status !== "skipped");
    assert.equal(confirmations.length, 1, "only the opted-in booking was confirmed by text");
    const csv = (await owner.get("/app/export?table=clients")).html;
    const row = csv.split(/\r?\n/).find((r) => r.startsWith("Robin Example"));
    assert.match(row, /,false,/, "the client is now recorded as not consenting");
  });

  test("2 · Reschedule keeps the old time until the new one is confirmed, needs no retyping, and tells the owner it moved", async () => {
    const { owner, slug } = await shop();
    const path = await servicePath(new Browser(app.base), slug, "Full groom");
    const [first, second] = await offeredSlots(new Browser(app.base), path);
    const { client, manage } = await bookOnline(slug, first, { name: "Jamie Example", phone: "(315) 555-0162", dog: "Pepper" });

    // Tapping Reschedule and walking away leaves the appointment as it was.
    const page = await client.get(manage);
    const link = page.html.match(/href="([^"]*reschedule=[^"]+)"[^>]*>\s*Reschedule/)?.[1]?.replace(/&amp;/g, "&");
    assert.ok(link, "the manage page links to a reschedule flow");
    const picker = await client.get(link);
    assert.match(visibleText(picker.html), /stays booked until you confirm/, "the client is told their time is kept");
    assert.match(visibleText((await client.get(manage)).html), /Status: confirmed/, "still booked after opening the reschedule flow");

    // Picking a new time shows their details instead of an empty form.
    const newSlot = (await offeredSlots(client, link)).find((s) => s.label === second.label);
    assert.ok(newSlot, "the next opening is offered");
    const form = visibleText((await client.get(newSlot.path)).html);
    assert.match(form, /Jamie Example/, "their name is already filled in");
    assert.doesNotMatch(form, /Your name/, "no blank form to retype");
    const done = await client.submit(newSlot.path, "Confirm new time");
    assert.match(visibleText(done.html), /You're booked!/, "the new time is booked");

    assert.match(visibleText((await client.get(manage)).html), /Status: cancelled/, "the old time is released after the new one is booked");
    const toOwner = (await textsList(owner)).filter((t) => t.who === OWNER_PHONE);
    assert.ok(toOwner.some((t) => /Jamie Example moved Full groom/.test(t.body)), "the owner is told it moved");
    assert.ok(!toOwner.some((t) => /Jamie Example cancelled/.test(t.body)), "not told it was cancelled");
    assert.match(visibleText((await owner.get("/app")).html), /moved Jamie Example moved Full groom to/, "Alerts shows a move, not a cancellation");
  });

  test("3 · A down-payment service with no payment link warns the owner", async () => {
    const { owner } = await shop();
    await owner.submit("/app/settings/services", "Add service", { name: "Bath", duration_min: "60", price: "40", requires_deposit: "on", deposit: "25" });
    assert.match(visibleText((await owner.get("/app/settings/services")).html), /Down payments aren.t being collected/, "warned on Services");
    assert.match(visibleText((await owner.get("/app")).html), /require[s]? a down payment, but you haven.t added a payment link/, "warned on the dashboard");
  });

  test("4 · Repeated wrong passwords lock the login, even for the right password", async () => {
    const { email } = await shop();
    const stranger = new Browser(app.base);
    let last;
    for (let i = 0; i < 5; i++) last = await stranger.submit("/login", "Log in", { email, password: `wrong-${i}` });
    assert.match(visibleText(last.html), /locked for 15 minutes/, "the fifth wrong password locks it");
    const right = await stranger.submit("/login", "Log in", { email, password: "check-pass-123" });
    assert.match(visibleText(right.html), /locked/, "the right password is refused while locked");
    assert.doesNotMatch(right.url, /\/app$/, "not logged in");
  });

  test("5 · When the owner cancels, Alerts says the owner did, not the client", async () => {
    const { owner } = await shop();
    const id = await ownerBooks(owner, new Date(Date.now() + 3 * 86400_000), { name: "Sky Example", phone: "(315) 555-0165", dog: "Ziggy" });
    await owner.submit(`/app/bookings/${id}?cancel=1`, "Cancel and notify client");
    const alerts = visibleText((await owner.get("/app")).html);
    assert.match(alerts, /You cancelled Sky Example's Full groom/);
    assert.doesNotMatch(alerts, /Sky Example cancelled/);
  });

  test("6 · A future booking can't be marked completed", async () => {
    const { owner } = await shop();
    const past = await ownerBooks(owner, new Date(Math.floor((Date.now() - 30 * 60_000) / 60_000) * 60_000), { name: "Lee Example", phone: "(315) 555-0166", dog: "Max" });
    const future = await ownerBooks(owner, new Date(Date.now() + 3 * 86400_000 + 3600_000), { name: "Lee Example", phone: "(315) 555-0166", dog: "Max" });
    assert.doesNotMatch(visibleText((await owner.get(`/app/bookings/${future}`)).html), /Mark completed/, "no button on a future booking");
    // Even sent directly (the same form, pointed at the future booking), it's refused.
    const sent = await (await owner.prepare(`/app/bookings/${past}`, "Mark completed", { id: future }))();
    assert.match(visibleText(sent.html), /hasn't started yet/, "refused with a reason");
    assert.match(visibleText((await owner.get(`/app/bookings/${future}`)).html), /Cancel booking/, "still open, not completed");
    const ok = await owner.submit(`/app/bookings/${past}`, "Mark completed");
    assert.match(visibleText(ok.html), /Booking updated/, "a started booking can still be completed");
  });

  test("7 · A returning client's name isn't overwritten by how they typed it this time", async () => {
    const { owner, slug } = await shop();
    const slots = await offeredSlots(new Browser(app.base), await servicePath(new Browser(app.base), slug, "Full groom"));
    await bookOnline(slug, slots[0], { name: "Casey Client", phone: "(315) 555-0167", dog: "Luna" });
    await bookOnline(slug, slots[1], { name: "casey client", phone: "(315) 555-0167", dog: "Luna" });
    const clients = visibleText((await owner.get("/app/clients")).html);
    assert.match(clients, /Casey Client/);
    assert.doesNotMatch(clients, /casey client/);
  });

  test("8 · The CSV export shows prices with two decimals", async () => {
    const { owner, slug } = await shop({ price: "65" });
    const [slot] = await offeredSlots(new Browser(app.base), await servicePath(new Browser(app.base), slug, "Full groom"));
    await bookOnline(slug, slot, { name: "Drew Example", phone: "(315) 555-0168", dog: "Rex" });
    for (const table of ["services", "bookings"]) {
      const csv = (await owner.get(`/app/export?table=${table}`)).html;
      assert.match(csv, /,65\.00,/, `${table} export shows 65.00`);
      assert.doesNotMatch(csv, /,\d+\.\d{3,},/, `${table} export has no long decimals`);
    }
  });

  test("9 · A hand-edited time outside opening hours gets the right message", async () => {
    const { slug } = await shop();
    const path = await servicePath(new Browser(app.base), slug, "Full groom");
    const [nineAm] = await offeredSlots(new Browser(app.base), path, shopDate(3));
    const at = new URL(nineAm.path, app.base);
    at.searchParams.set("time", new Date(Date.parse(at.searchParams.get("time")) - 6 * 3600_000).toISOString()); // 3 AM
    const tried = await confirmBooking(new Browser(app.base), at.pathname + at.search, { name: "Night Example", phone: "(315) 555-0169", dog: "Owl" });
    const text = visibleText(tried.html);
    assert.doesNotMatch(text, /You're booked!/, "still refused");
    assert.match(text, /isn't one of the open times/, "says it isn't an open time");
    assert.doesNotMatch(text, /taken by someone else/, "doesn't blame another client");
  });
});
