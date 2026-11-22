// S4 · SMS consent capture (docs/backlog.md), one test per acceptance criterion.
// Written from the criteria: clients book on the public page of a throwaway copy of the app.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import {
  addService,
  bookingSlug,
  Browser,
  built,
  confirmBooking,
  offeredSlots,
  ownerBooksPast24h,
  runDueTexts,
  servicePath,
  setHours,
  signUpOwner,
  startApp,
  textsList,
  visibleText,
  waitUntil,
} from "./helpers/app.mjs";

const skip = built ? false : "build the app first (npm test does it for you)";
const run = Date.now().toString(36);
let n = 0;

describe("S4 · SMS consent capture", { skip }, () => {
  let app;
  before(async () => {
    app = await startApp({ port: 3214 });
  });
  after(async () => {
    await app?.stop();
  });

  async function shop() {
    const owner = new Browser(app.base);
    await signUpOwner(owner, { business: `S4 Grooming ${++n}`, email: `s4-${run}-${n}@check.test`, phone: "(315) 555-0100" });
    await setHours(owner);
    await addService(owner, { name: "Full groom", price: "60" });
    return { owner, slug: await bookingSlug(owner) };
  }

  test("Given the booking form, when the client submits, then explicit SMS consent is recorded with a timestamp and the wording shown", async () => {
    const { owner, slug } = await shop();
    const client = new Browser(app.base);
    const [slot] = await offeredSlots(client, await servicePath(client, slug, "Full groom"));
    const form = (await client.get(slot.path)).html;
    const consentLabel = form.match(/<label[^>]*>(?:(?!<\/label>)[\s\S])*name="consent"[\s\S]*?<\/label>/)?.[0];
    assert.ok(consentLabel, "the form has an opt-in box");
    assert.doesNotMatch(consentLabel, /checked/, "the box starts unticked, so opting in is explicit");
    const wordingShown = visibleText(consentLabel);
    assert.match(wordingShown, /text/i, "the wording is about texts");

    const before = Date.now();
    await confirmBooking(client, slot.path, { name: "Morgan Example", phone: "(315) 555-0141", dog: "Biscuit", consent: true });

    const csv = (await owner.get("/app/export?table=clients")).html;
    const [header, ...rows] = csv.trim().split(/\r?\n/);
    const cols = header.split(",");
    const row = rows.find((r) => r.includes("Morgan Example"));
    assert.ok(row, "the client is in the export");
    // Cells may be quoted and contain commas; read the quoted wording and the timestamp by column.
    const cells = [...row.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1].replace(/^"|"$/g, "").replace(/""/g, '"')).slice(0, cols.length);
    const get = (c) => cells[cols.indexOf(c)];
    assert.equal(get("sms_consent"), "true", "consent is recorded");
    const at = Date.parse(get("sms_consent_at"));
    assert.ok(at >= before - 60_000 && at <= Date.now() + 60_000, "with the time they agreed");
    assert.equal(get("sms_consent_text").replace(/\s+/g, " ").trim(), wordingShown, "with the exact wording they were shown");
  });

  test("Given a client who did not opt in, when reminders/marketing run, then they get none", async () => {
    const { owner, slug } = await shop();
    // Books online without ticking the box (the day's last opening, clear of the next booking)...
    const client = new Browser(app.base);
    const slot = (await offeredSlots(client, await servicePath(client, slug, "Full groom"))).at(-1);
    await confirmBooking(client, slot.path, { name: "Sam Example", phone: "(315) 555-0142", dog: "Luna", consent: false });
    // ...and has an appointment just over 24 hours away; wait until its reminder comes due.
    const soon = await ownerBooksPast24h(owner, { service: "Full groom", name: "Sam Example", phone: "(315) 555-0142", dog: "Luna", consent: false });
    await waitUntil(soon.dueAt);
    await runDueTexts(app);

    const toSam = (await textsList(owner)).filter((t) => t.who === "Sam Example" && t.status !== "skipped");
    assert.deepEqual(toSam, [], "no texts were sent to the client");
    const detail = visibleText((await owner.get(`/app/bookings/${soon.id}`)).html);
    assert.match(detail, /reminder[^.]*?skipped/i, "the reminder was skipped, not sent");
  });
});
