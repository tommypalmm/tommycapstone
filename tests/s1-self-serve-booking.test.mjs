// S1 · Self-serve booking (docs/backlog.md), one test per acceptance criterion that a test can check.
// Written from the criteria: a client books through the public page of a throwaway copy of the app.
// Not covered here (see docs/test-plan.md): the Google Calendar overlap and the 2-minute usability goal.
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
  signUpOwner,
  startApp,
  textsLog,
  visibleText,
} from "./helpers/app.mjs";

const skip = built ? false : "build the app first (npm test does it for you)";
const run = Date.now().toString(36);
let n = 0;
const email = () => `s1-${run}-${++n}@check.test`;

describe("S1 · Self-serve booking", { skip }, () => {
  let app;
  before(async () => {
    app = await startApp({ port: 3211 });
  });
  after(async () => {
    await app?.stop();
  });

  /** A shop that's ready to take bookings, plus its booking-page slug. */
  async function readyShop(business) {
    const owner = new Browser(app.base);
    await signUpOwner(owner, { business, email: email() });
    await setHours(owner);
    await addService(owner, { name: "Full groom – Large", type: "grooming", size: "Large", price: "75" });
    await addService(owner, { name: "Private lesson", type: "training", price: "60" });
    return { owner, slug: await bookingSlug(owner) };
  }

  test("Given services by type/size and open slots, when a client picks one and submits details, then the slot is reserved and both sides get a confirmation", async () => {
    const { owner, slug } = await readyShop("S1 Reserve Grooming");
    const client = new Browser(app.base);
    const menu = visibleText((await client.get(`/book?b=${slug}`)).html);
    assert.match(menu, /Full groom – Large[\s\S]*Grooming/, "the large-dog grooming service is offered as grooming");
    assert.match(menu, /Private lesson[\s\S]*Training/, "the training service is offered as training");

    const path = await servicePath(client, slug, "Full groom");
    const before = await offeredSlots(client, path);
    assert.ok(before.length > 0, "open slots are offered");
    const pick = before[0];
    const done = await confirmBooking(client, pick.path, { name: "Riley Example", phone: "(315) 555-0101", dog: "Biscuit" });
    assert.match(visibleText(done.html), /You're booked!/, "the client sees a confirmation");

    const date = new URL(pick.path, app.base).searchParams.get("date");
    const after = await offeredSlots(new Browser(app.base), path, date);
    assert.ok(!after.some((s) => s.label === pick.label), `${pick.label} is no longer offered`);

    await runDueTexts(app);
    assert.match(await textsLog(owner), /You're booked! Full groom – Large for Biscuit/, "the client is sent a confirmation text");
    assert.match(visibleText((await owner.get("/app")).html), /Biscuit/, "the booking shows up for the owner");
  });

  test("Given a slot that just filled, when a client tries to book it, then it's refused with a clear 'no longer available' message and offered the next opening", async () => {
    const { slug } = await readyShop("S1 Filled Grooming");
    const late = new Browser(app.base);
    const path = await servicePath(late, slug, "Full groom");
    const [first] = await offeredSlots(late, path);
    const lateConfirm = await late.prepare(first.path, "Confirm booking", { name: "Late Example", phone: "(315) 555-0102", dog_name: "Max", consent: "on" });

    const early = new Browser(app.base);
    await confirmBooking(early, first.path, { name: "Early Example", phone: "(315) 555-0103", dog: "Luna" });

    const page = await lateConfirm();
    const refused = visibleText(page.html);
    assert.doesNotMatch(refused, /You're booked!/, "the second client is not booked");
    assert.match(refused, /(no longer available|just taken)/i, "says the time is gone");
    const offered = [...(page.html.match(/class="slots">([\s\S]*?)<\/div>/)?.[1] ?? "").matchAll(/<a [^>]*>([\s\S]*?)<\/a>/g)].map((m) => visibleText(m[1]));
    assert.ok(offered.length > 0, "other openings are offered right there");
    assert.ok(!offered.includes(first.label), `${first.label} isn't offered again`);
  });

  test("Given two clients confirming the same staff member and time slot at the same time, then the colliding write is rejected and both clients are told to try again", async () => {
    const { slug } = await readyShop("S1 Collision Grooming");
    const a = new Browser(app.base);
    const b = new Browser(app.base);
    const path = await servicePath(a, slug, "Full groom");
    const [slot] = await offeredSlots(a, path);
    const sendA = await a.prepare(slot.path, "Confirm booking", { name: "Ann Example", phone: "(315) 555-0104", dog_name: "Rocky", consent: "on" });
    const sendB = await b.prepare(slot.path, "Confirm booking", { name: "Ben Example", phone: "(315) 555-0105", dog_name: "Daisy", consent: "on" });

    const [ra, rb] = await Promise.all([sendA(), sendB()]);
    const ta = visibleText(ra.html);
    const tb = visibleText(rb.html);
    assert.ok(!(/You're booked!/.test(ta) && /You're booked!/.test(tb)), "both can't be booked into the same slot");
    for (const t of [ta, tb]) {
      assert.doesNotMatch(t, /You're booked!/, "neither client is booked");
      assert.match(t, /try again/i, "each client is told to try again");
    }
  });

  test("Given an owner who has not set hours, interval and service durations, when a client opens the booking page, then it does not accept a booking", async () => {
    // Set up fully to learn the booking address, then take the opening hours away again.
    const { owner, slug } = await readyShop("S1 Unready Grooming");
    const closedAllWeek = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [`open_${d}`, null]));
    const saved = await owner.submit("/app/settings", "Save hours", closedAllWeek);
    assert.match(visibleText(saved.html), /saved/i, "the owner cleared their hours");

    const page = await new Browser(app.base).get(`/book?b=${slug}`);
    const text = visibleText(page.html);
    assert.match(text, /(isn.t (open|accepting)|not (open|accepting))/i, "says it isn't taking bookings");
    assert.doesNotMatch(page.html, /service=/, "no service can be picked");
    assert.doesNotMatch(text, /Confirm booking/, "there is no booking form");
  });

  test("Given a phone number already stored, when it is entered again with different formatting, then the booking attaches to that client instead of creating a duplicate", async () => {
    const { owner, slug } = await readyShop("S1 Phone Grooming");
    const client = new Browser(app.base);
    const path = await servicePath(client, slug, "Full groom");
    const slots = await offeredSlots(client, path);
    await confirmBooking(client, slots[0].path, { name: "Pat Example", phone: "(315) 555-0177", dog: "Biscuit" });
    await confirmBooking(new Browser(app.base), slots[1].path, { name: "Pat Example", phone: "+1 315-555-0177", dog: "Biscuit" });

    const clients = (await owner.get("/app/clients")).html;
    const rows = new Set([...clients.matchAll(/\/app\/clients\/([0-9a-f-]{36})/g)].map((m) => m[1]));
    assert.equal(rows.size, 1, "one client, not two");
    const detail = visibleText((await owner.get(`/app/clients/${[...rows][0]}`)).html);
    assert.equal((detail.match(/Full groom/g) ?? []).length >= 2, true, "both bookings are under that client");
  });

  test("Given a requested time less than 24 hours away, when a client tries to book it, then it's blocked with a clear message", async () => {
    const { owner, slug } = await readyShop("S1 Notice Grooming");
    const client = new Browser(app.base);
    const path = await servicePath(client, slug, "Full groom");
    // Not offered: nothing on the page starts within the next 24 hours.
    for (const s of await offeredSlots(client, path, shopDate(0))) {
      const at = Date.parse(new URL(s.path, app.base).searchParams.get("time"));
      assert.ok(at - Date.now() >= 24 * 3600_000, `${s.label} today is not offered`);
    }
    // And refused if asked for directly, two hours from now.
    const soon = new Date(Math.ceil((Date.now() + 2 * 3600_000) / 3600_000) * 3600_000);
    const direct = `${path}&date=${shopDate(0)}&time=${encodeURIComponent(soon.toISOString())}`;
    const tried = await confirmBooking(client, direct, { name: "Quinn Example", phone: "(315) 555-0108", dog: "Pepper" }).catch((e) => ({ html: String(e) }));
    const text = visibleText(tried.html);
    assert.doesNotMatch(text, /You're booked!/, "the booking is refused");
    assert.match(text, /24 hours/, "the message explains the 24-hour rule");
    assert.doesNotMatch(visibleText((await owner.get("/app")).html), /Pepper/, "nothing was booked");
  });
});
