// Founder decision 0009: signing up needs a text code to the owner's mobile, and the owner is
// texted the moment a client books online. Runs on a throwaway copy with texting simulated.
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
  textsLog,
  visibleText,
} from "./helpers/app.mjs";

const skip = built ? false : "build the app first (npm test does it for you)";
const run = Date.now().toString(36);
let n = 0;
const email = () => `signup-${run}-${++n}@check.test`;
const form = (fields) => ({
  business_name: "Code Grooming",
  owner_name: "Test Owner",
  password: "check-pass-123",
  timezone: "America/New_York",
  ...fields,
});

describe("Signup text code and owner new-booking text", { skip }, () => {
  let app;
  before(async () => {
    app = await startApp({ port: 3217 });
  });
  after(async () => {
    await app?.stop();
  });

  test("a mobile number is required to sign up", async () => {
    const b = new Browser(app.base);
    const res = await b.submit("/signup", "Text me a code", form({ email: email(), phone: "" }));
    assert.match(visibleText(res.html), /Please enter your mobile number/);
  });

  test("a wrong code doesn't create the account; the right one does and logs in", async () => {
    const b = new Browser(app.base);
    const addr = email();
    const sent = await b.submit("/signup", "Text me a code", form({ email: addr, phone: "(315) 555-0177" }));
    assert.match(visibleText(sent.html), /We sent a 6-digit code to \(315\) 555-0177/);
    const code = sent.html.match(/Your code is <strong>(\d{6})<\/strong>/)[1];
    const wrong = code === "000000" ? "111111" : "000000";

    const bad = await b.submit("/signup/verify", "Verify and create account", { code: wrong });
    assert.match(visibleText(bad.html), /That code isn't right. 4 tries left./);
    const login = await new Browser(app.base).submit("/login", "Log in", { email: addr, password: "check-pass-123" });
    assert.doesNotMatch(login.url, /\/app$/, "no account exists before the code is entered");

    const ok = await b.submit("/signup/verify", "Verify and create account", { code });
    assert.match(ok.url, /\/app$/, "the right code finishes signup and logs in");
    assert.match(visibleText((await b.get("/app/messages")).html), /Texts/);
  });

  test("the verify page explains an expired signup instead of showing a blank form", async () => {
    const res = await new Browser(app.base).get("/signup/verify");
    assert.match(visibleText(res.html), /This signup has expired/);
  });

  test("the owner is texted right away when a client books online, but not for bookings they add themselves", async () => {
    const owner = new Browser(app.base);
    await signUpOwner(owner, { business: "Alert Grooming", email: email(), phone: "(315) 555-0188" });
    await setHours(owner);
    await addService(owner, { name: "Bath", minutes: "60", price: "40" });
    const slug = await bookingSlug(owner);

    const client = new Browser(app.base);
    const path = await servicePath(client, slug, "Bath");
    const slot = (await offeredSlots(client, path)).at(-1); // late in the day, clear of the owner's booking below
    await confirmBooking(client, slot.path, { name: "Riley Online", phone: "(315) 555-0102", dog: "Biscuit" });
    await ownerBooksPast24h(owner, { service: "Bath", name: "Pat Walkin", phone: "(315) 555-0103", dog: "Max" });
    await runDueTexts(app);

    const log = await textsLog(owner);
    assert.match(log, /New booking! Riley Online booked Bath for Biscuit on .+ Their number: \(315\) 555-0102/, "owner alerted about the online booking");
    assert.match(log, /You're booked! Bath for Biscuit/, "client still gets their confirmation");
    assert.doesNotMatch(log, /New booking! Pat Walkin/, "no alert for a booking the owner added");
  });
});
