// S2 · Automated reminders (docs/backlog.md), one test per acceptance criterion.
// Written from the criteria. Texts are simulated on this throwaway copy and show on the owner's
// Texts page. Each test's appointment is booked just over 24 hours ahead; the suite waits the
// couple of minutes until it's "24h out", then runs the same timer production uses to send texts.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { addService, Browser, built, ownerBooksPast24h, runDueTexts, setHours, signUpOwner, startApp, textsList, visibleText, waitUntil } from "./helpers/app.mjs";

const skip = built ? false : "build the app first (npm test does it for you)";
const run = Date.now().toString(36);
let n = 0;
const OWNER_PHONE = "(315) 555-0100";

describe("S2 · Automated reminders", { skip }, () => {
  let app;
  // One shop and appointment per test, all booked up front so the suite waits only once.
  const cases = {};
  before(async () => {
    app = await startApp({ port: 3212 });
    const people = {
      clientReminder: { name: "Jordan Example", phone: "(315) 555-0121", dog: "Rocky" },
      clientCancels: { name: "Casey Example", phone: "(315) 555-0122", dog: "Bella" },
      ownerReminder: { name: "Riley Example", phone: "(315) 555-0124", dog: "Daisy" },
      logged: { name: "Avery Example", phone: "(315) 555-0125", dog: "Cooper" },
    };
    for (const [key, who] of Object.entries(people)) {
      const owner = await shop();
      cases[key] = { owner, ...(await ownerBooksPast24h(owner, { service: "Full groom", ...who })) };
    }
    await waitUntil(new Date(Math.max(...Object.values(cases).map((c) => c.dueAt.getTime()))));
    await runDueTexts(app);
  });
  after(async () => {
    await app?.stop();
  });

  async function shop() {
    const owner = new Browser(app.base);
    await signUpOwner(owner, { business: `S2 Grooming ${++n}`, email: `s2-${run}-${n}@check.test`, phone: OWNER_PHONE });
    await setHours(owner);
    await addService(owner, { name: "Full groom", price: "60" });
    return owner;
  }

  test("Given a confirmed booking, when it's 24h out, then the client gets an SMS reminder with time, service, and a cancel/reschedule link", async () => {
    const { owner, ...b } = cases.clientReminder;

    const reminder = (await textsList(owner)).find((t) => t.who === "Jordan Example" && /Reminder/.test(t.body));
    assert.ok(reminder, "the client got a reminder text");
    assert.ok(reminder.body.includes(b.label), `it says the time (${b.label})`);
    assert.match(reminder.body, /Full groom/, "it says the service");
    assert.match(reminder.body, /https?:\/\/\S+\/c\/\S+/, "it has a link to cancel or reschedule");
    const link = new URL(reminder.body.match(/https?:\/\/\S+\/c\/\S+/)[0]);
    const manage = visibleText((await new Browser(app.base).get(link.pathname)).html);
    assert.match(manage, /Cancel appointment/, "the link lets the client cancel");
    assert.match(manage, /Reschedule/, "the link lets the client reschedule");
  });

  test("Given a client who cancels from the reminder, even inside 24h, then the slot reopens and the owner is notified; when the owner cancels, the client is notified", async () => {
    const { owner, ...b } = cases.clientCancels;

    // The client replies X to the reminder, now less than 24 hours before the appointment
    // (the Texts page can play the client's side locally).
    await owner.submit("/app/messages", "Send as client", { from: "Casey Example", body: "X" });
    assert.match(visibleText((await owner.get(`/app/bookings/${b.id}`)).html), /cancelled/, "the booking is cancelled");
    const ownerTexts = (await textsList(owner)).filter((t) => t.who === OWNER_PHONE);
    assert.ok(ownerTexts.some((t) => /cancel/i.test(t.body) && /Casey Example/.test(t.body)), "the owner is told about the cancellation");

    // The slot is free again: the owner can book someone else into the same time.
    const again = await owner.submit("/app/bookings/new", "Add booking", {
      service: "Full groom",
      date: b.date,
      time: b.time,
      name: "Drew Example",
      phone: "(315) 555-0123",
      dog_name: "Max",
      consent: "on",
    });
    assert.match(visibleText(again.html), /Booking added/, "the reopened slot can be booked");

    // Now the owner cancels that one, and its client hears about it.
    const second = again.url.match(/\/app\/bookings\/([0-9a-f-]{36})/)[1];
    await owner.submit(`/app/bookings/${second}?cancel=1`, "Cancel and notify client");
    const toDrew = (await textsList(owner)).filter((t) => t.who === "Drew Example");
    assert.ok(toDrew.some((t) => /cancelled/i.test(t.body)), "the client is told the owner cancelled");
  });

  test("Given a confirmed booking, when it's 24h out, then the owner also gets a reminder text", async () => {
    const { owner, ...b } = cases.ownerReminder;

    const toOwner = (await textsList(owner)).filter((t) => t.who === OWNER_PHONE);
    const reminder = toOwner.find((t) => /Riley Example/.test(t.body) && /Daisy/.test(t.body));
    assert.ok(reminder, "the owner got a reminder about this appointment");
    assert.ok(reminder.body.includes(b.label), `it says the time (${b.label})`);
  });

  test("Every reminder + outcome is logged", async () => {
    const { owner, ...b } = cases.logged;
    await owner.submit("/app/messages", "Send as client", { from: "Avery Example", body: "C" });

    const texts = await textsList(owner);
    assert.ok(texts.some((t) => t.who === "Avery Example" && /Reminder/.test(t.body)), "the reminder sent to the client is in the log");
    assert.ok(texts.some((t) => t.who === OWNER_PHONE && /Avery Example/.test(t.body)), "the reminder sent to the owner is in the log");
    assert.ok(texts.some((t) => t.direction === "in" && t.who === "Avery Example" && t.body === "C"), "the client's reply is in the log");

    const detail = visibleText((await owner.get(`/app/bookings/${b.id}`)).html);
    assert.match(detail, /reminder\b[^.]*?\bsent\b[^.]*?\bconfirmed/i, "the booking records the reminder as sent and its outcome (confirmed)");
  });
});
