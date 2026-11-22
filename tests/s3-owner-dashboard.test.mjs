// S3 · Owner dashboard (docs/backlog.md), one test per acceptance criterion.
// Written from the criteria, not the code: each test acts like an owner in a browser
// against a throwaway copy of the built app. Run with `npm test`.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Browser, built, chromePath, screenText, signUpOwner, startApp, visibleText } from "./helpers/app.mjs";

const skip = built ? false : "build the app first with `npm run build`";
const run = Date.now().toString(36);

/** Tomorrow's date in the shop's time zone, as YYYY-MM-DD. */
function tomorrow(tz = "America/New_York") {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(Date.now() + 86400_000));
}

describe("S3 · Owner dashboard", { skip }, () => {
  let app;
  let ownerWithBookings;

  before(async () => {
    app = await startApp({ port: 3201 });
  });
  after(async () => {
    await app?.stop();
  });

  test("Given bookings exist, when the owner opens the dashboard, then upcoming appointments show client, dog, service, and time, soonest first", async () => {
    const owner = new Browser(app.base);
    ownerWithBookings = owner;
    await signUpOwner(owner, { business: "Criteria Grooming", email: `s3-bookings-${run}@check.test` });
    await owner.submit("/app/settings/services", "Add service", { name: "Full groom", duration_min: "60", price: "60" });
    await owner.submit("/app/settings/services", "Add service", { name: "Bath & brush", duration_min: "60", price: "40" });

    // Added later-first, so the dashboard has to sort them.
    const day = tomorrow();
    const later = await owner.submit("/app/bookings/new", "Add booking", {
      service: "Bath & brush",
      date: day,
      time: "14:00",
      name: "Casey Example",
      phone: "(315) 555-0161",
      dog_name: "Bella",
    });
    assert.match(visibleText(later.html), /Booking added/, "the 2:00 PM booking was created");
    const sooner = await owner.submit("/app/bookings/new", "Add booking", {
      service: "Full groom",
      date: day,
      time: "10:00",
      name: "Jordan Example",
      phone: "(315) 555-0162",
      dog_name: "Rocky",
    });
    assert.match(visibleText(sooner.html), /Booking added/, "the 10:00 AM booking was created");

    const dash = await owner.get("/app");
    assert.equal(dash.status, 200);
    const text = visibleText(dash.html);
    for (const expected of ["Jordan Example", "Rocky", "Full groom", "10:00 AM", "Casey Example", "Bella", "Bath & brush", "2:00 PM"]) {
      assert.ok(text.includes(expected), `dashboard shows "${expected}"`);
    }
    assert.ok(text.indexOf("Rocky") < text.indexOf("Bella"), "the 10:00 AM appointment is listed before the 2:00 PM one");
    assert.ok(text.indexOf("10:00 AM") < text.indexOf("2:00 PM"), "times run soonest first");
  });

  test("Given no bookings yet, when the owner opens it, then a clear empty state explains what will appear here", async () => {
    const owner = new Browser(app.base);
    await signUpOwner(owner, { business: "Empty Grooming", email: `s3-empty-${run}@check.test` });

    const dash = await owner.get("/app");
    assert.equal(dash.status, 200);
    const text = visibleText(dash.html);
    assert.doesNotMatch(text, /\b\d{1,2}:\d{2} (AM|PM)\b/, "no appointment times are listed");
    assert.match(text, /no (appointments|bookings)/i, "says there are no appointments yet");
    assert.match(text, /(appointments?|bookings?|they)[^.]*\b(show up|appear)\b[^.]*here/i, "explains what will appear here");
  });

  // The error screen is drawn by JavaScript, so this one is checked in real (headless) Chrome.
  const noChrome = chromePath ? false : "needs Google Chrome installed (or CHROME=/path/to/chrome)";
  test("Given a load/connection failure, when data can't be fetched, then an error state shows instead of a blank screen", { skip: noChrome }, async () => {
    assert.ok(ownerWithBookings, "needs the logged-in owner from the first test");
    // Same app, but its database can't be reached (nothing listens on this local port).
    const broken = await startApp({ port: 3202, databaseUrl: "postgres://petpro_check@127.0.0.1:9/petpro_check" });
    try {
      const text = await screenText(`${broken.base}/app`, ownerWithBookings.cookies);
      assert.ok(text.length > 0, "the screen isn't blank");
      assert.match(text, /(went wrong|couldn.t|can.t|try again|error|unavailable)/i, "an error message is shown");
      assert.doesNotMatch(text, /Rocky|Bella/, "no stale appointment data is shown");
    } finally {
      await broken.stop();
    }
  });
});
