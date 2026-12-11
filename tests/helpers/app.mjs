// Starts a throwaway copy of the built app and drives it like a browser without JavaScript:
// GET pages, fill in and submit forms, keep the login cookie. Decision 0008: own empty
// database, no Google, no real texts, deleted afterwards. Needs `npm run build` first.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("../../", import.meta.url).pathname;
export const CRON_SECRET = "petpro-check-cron";
export const built = existsSync(join(ROOT, ".next", "BUILD_ID"));

/** Starts `next start` on `port`. `databaseUrl` empty means a fresh embedded database. */
export async function startApp({ port, databaseUrl = "" }) {
  const dataDir = mkdtempSync(join(tmpdir(), "petpro-check-"));
  const env = {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: databaseUrl,
    PGLITE_DIR: join(dataDir, "db"),
    APP_URL: `http://localhost:${port}`,
    // Outside services off, whatever .env.local says.
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    TWILIO_ACCOUNT_SID: "",
    TWILIO_AUTH_TOKEN: "",
    WEATHER_PETPRO: "",
    CRON_SECRET,
  };
  const proc = spawn(process.execPath, [join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(`${base}/login`, { redirect: "manual" });
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
    if (i === 119) throw new Error(`app didn't start on ${port}:\n${log}`);
  }
  return {
    base,
    log: () => log,
    async stop() {
      proc.kill();
      await new Promise((r) => proc.once("exit", r));
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

const decode = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** What a person would read on the page: no scripts, no tags. */
export function visibleText(html) {
  return decode(
    html
      .replace(/<script[\s\S]*?<\/script>/g, " ")
      .replace(/<style[\s\S]*?<\/style>/g, " ")
      .replace(/<!-- -->/g, "")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** A browser tab with its own cookies. */
export class Browser {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
  }

  async request(path, init = {}) {
    let url = new URL(path, this.base).href;
    let opts = init;
    for (let hop = 0; hop < 10; hop++) {
      const headers = { ...(opts.headers ?? {}) };
      if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await fetch(url, { ...opts, headers, redirect: "manual" });
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(";");
        const eq = pair.indexOf("=");
        const name = pair.slice(0, eq).trim();
        const value = pair.slice(eq + 1);
        if (value === "" || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) this.cookies.delete(name);
        else this.cookies.set(name, value);
      }
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = new URL(res.headers.get("location"), url).href;
        opts = {};
        continue;
      }
      return { status: res.status, url, html: await res.text() };
    }
    throw new Error(`too many redirects from ${path}`);
  }

  get(path) {
    return this.request(path);
  }

  /**
   * Opens `path`, finds the form whose submit button says `button`, fills in `fields`
   * (by field name; for a select, the option's visible label also works; null leaves a field out,
   * which unticks a box) and submits it.
   */
  async submit(path, button, fields = {}) {
    const ready = await this.prepare(path, button, fields);
    return ready();
  }

  /** Like submit, but returns a function that sends the filled-in form, so two can be sent at once. */
  async prepare(path, button, fields = {}) {
    const page = await this.get(path);
    const form = (page.html.match(/<form[\s\S]*?<\/form>/g) ?? []).find((f) =>
      [...f.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].some((b) => visibleText(b[1]) === button),
    );
    if (!form) throw new Error(`no form with a "${button}" button on ${path}`);
    const data = new FormData();
    const values = new Map();
    for (const m of form.matchAll(/<input[^>]*>/g)) {
      const tag = m[0];
      const name = tag.match(/name="([^"]+)"/)?.[1];
      if (!name) continue;
      if (/type="checkbox"/.test(tag) && !/checked/.test(tag)) continue;
      values.set(decode(name), decode(tag.match(/value="([^"]*)"/)?.[1] ?? ""));
    }
    const options = new Map();
    for (const m of form.matchAll(/<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
      const opts = [...m[2].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/g)].map((o) => ({
        value: decode(o[1]),
        label: visibleText(o[2]),
        selected: /selected/.test(o[0]),
      }));
      options.set(m[1], opts);
      values.set(m[1], (opts.find((o) => o.selected) ?? opts[0])?.value ?? "");
    }
    for (const m of form.matchAll(/<textarea[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g)) values.set(m[1], decode(m[2]));
    for (const [k, v] of Object.entries(fields)) {
      if (v === null) {
        values.delete(k); // untick a box / leave a field out
        continue;
      }
      const opts = options.get(k);
      const byLabel = opts?.find((o) => o.label.includes(v));
      values.set(k, byLabel ? byLabel.value : v);
    }
    for (const [k, v] of values) data.append(k, v);
    return () => this.request(page.url, { method: "POST", body: data });
  }
}

/**
 * Signs up a new fake owner in this browser (signing up also logs in). Texting is off in checks, so
 * the verify page shows the code instead of texting it.
 */
export async function signUpOwner(browser, { business, email, phone = "(315) 555-0199" }) {
  await browser.submit("/signup", "Text me a code", {
    business_name: business,
    owner_name: "Test Owner",
    email,
    phone,
    password: "check-pass-123",
    timezone: "America/New_York",
  });
  const verify = await browser.get("/signup/verify");
  const code = verify.html.match(/Your code is <strong>(\d{6})<\/strong>/)?.[1];
  if (!code) throw new Error(`no simulated code on /signup/verify:\n${verify.html.slice(0, 2000)}`);
  return browser.submit("/signup/verify", "Verify and create account", { code });
}

/** Opens the shop every day 9 AM to 5 PM, hourly start times, no buffer, 24h notice, 60 days out. */
export async function setHours(owner) {
  const open = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [`open_${d}`, "on"]));
  return owner.submit("/app/settings", "Save hours", {
    ...open,
    booking_interval_min: "60",
    buffer_minutes: "0",
    min_notice_hours: "24",
    max_advance_days: "60",
  });
}

export function addService(owner, { name, type = "grooming", size = "", minutes = "60", price = "60" }) {
  return owner.submit("/app/settings/services", "Add service", { name, type, size_tier: size, duration_min: minutes, price });
}

/** The shop's public booking-page slug, from the owner's dashboard. */
export async function bookingSlug(owner) {
  return (await owner.get("/app")).html.match(/book\?b=([\w-]+)/)[1];
}

const unescape = (href) => href.replace(/&amp;/g, "&");

/** The client's path from the services list to the time picker for the service labelled `service`. */
export async function servicePath(client, slug, service) {
  const page = await client.get(`/book?b=${slug}`);
  const link = [...page.html.matchAll(/<a [^>]*href="(\/book\?b=[^"]*service=[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].find((m) => visibleText(m[2]).includes(service));
  if (!link) throw new Error(`service "${service}" isn't on the booking page`);
  return unescape(link[1]);
}

/**
 * Start-time links the booking page offers for a service, on `date` (default: two days from now).
 * Not "the first day with openings": in the afternoon that's tomorrow with only one or two times left
 * past the 24-hour rule, which made tests fail between about 3 and 5 PM. Two days out is always a full day.
 */
export async function offeredSlots(client, path, date = shopDate(2)) {
  const page = await client.get(`${path}&date=${date}`);
  const box = page.html.match(/class="slots">([\s\S]*?)<\/div>/);
  return box ? [...box[1].matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ path: unescape(m[1]), label: visibleText(m[2]) })) : [];
}

/** Fills in the client details on a time's booking form and confirms. */
export function confirmBooking(client, slotPath, { name, phone, dog, consent = true, button = "Confirm booking" }) {
  return client.submit(slotPath, button, { name, phone, dog_name: dog, ...(consent ? { consent: "on" } : {}) });
}

/** Runs any texts that are due, the way the scheduled timer does in production. */
export async function runDueTexts(app) {
  const res = await fetch(`${app.base}/api/cron/tick?secret=${CRON_SECRET}`);
  if (!res.ok) throw new Error(`timer returned ${res.status}`);
}

/** The owner's Texts page, as text. */
export async function textsLog(owner) {
  return visibleText((await owner.get("/app/messages")).html);
}

/** The shop's date `days` from now, as YYYY-MM-DD. */
export function shopDate(days, tz = "America/New_York") {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(Date.now() + days * 86400_000));
}

// Real Chrome, for checks that depend on what JavaScript draws on screen.
const CHROME_PATHS = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Google Chrome 2.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].filter(Boolean);
export const chromePath = CHROME_PATHS.find((p) => existsSync(p));

/** Opens `url` in headless Chrome with `cookies` and returns the text on screen after it settles. */
export async function screenText(url, cookies = new Map(), { port = 9335, settleMs = 3000 } = {}) {
  const profile = mkdtempSync(join(tmpdir(), "petpro-chrome-"));
  const chrome = spawn(chromePath, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], {
    stdio: "ignore",
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let targets = [];
    for (let i = 0; i < 60 && !targets.length; i++) {
      try {
        targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === "page");
      } catch {
        await sleep(250);
      }
    }
    const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener("open", r, { once: true }));
    let id = 0;
    const waiting = new Map();
    ws.addEventListener("message", (m) => {
      const msg = JSON.parse(m.data);
      if (waiting.has(msg.id)) {
        waiting.get(msg.id)(msg);
        waiting.delete(msg.id);
      }
    });
    const send = (method, params = {}) =>
      new Promise((r) => {
        const i = ++id;
        waiting.set(i, r);
        ws.send(JSON.stringify({ id: i, method, params }));
      });
    for (const [name, value] of cookies) await send("Network.setCookie", { name, value, url });
    await send("Page.navigate", { url });
    await sleep(settleMs);
    const res = await send("Runtime.evaluate", { expression: "document.body ? document.body.innerText : ''", returnByValue: true });
    ws.close();
    return String(res.result.result.value ?? "").replace(/\s+/g, " ").trim();
  } finally {
    const exited = new Promise((r) => chrome.once("exit", r));
    chrome.kill();
    await exited;
    // Chrome's helper processes can still be writing to the profile for a moment after it exits
    // (ENOTEMPTY on Linux). The folder is throwaway temp space, so a failed tidy-up mustn't fail the test.
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      setTimeout(() => {
        try {
          rmSync(profile, { recursive: true, force: true });
        } catch {}
      }, 2000).unref();
    }
  }
}

/** The owner's Texts page as a list: who it went to (or came from), the message, and its status. */
export async function textsList(owner) {
  const html = (await owner.get("/app/messages")).html.replace(/<script[\s\S]*?<\/script>/g, "");
  return [...html.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => {
    const li = m[1];
    return {
      direction: /^\s*<div[^>]*>\s*<span>\s*From/.test(li) || visibleText(li).startsWith("From") ? "in" : "out",
      who: visibleText(li.match(/<strong>([\s\S]*?)<\/strong>/)?.[1] ?? ""),
      body: visibleText([...li.matchAll(/<div>([\s\S]*?)<\/div>/g)].map((d) => d[1]).join(" ")),
      status: visibleText(li.match(/class="tag[^"]*">([\s\S]*?)<\/span>/)?.[1] ?? ""),
    };
  });
}

/** The shop's local date and HH:MM for a moment, plus how the app shows that time (e.g. "4:35 PM"). */
export function shopTime(at, tz = "America/New_York") {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    label: new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(at),
  };
}

/**
 * The owner adds a booking just over 24 hours away, so its 24-hour reminders come due about
 * two minutes later (reminders are only scheduled for appointments more than 24 hours out).
 * Returns the booking id, its start, and `dueAt`, when the reminders come due.
 */
export async function ownerBooksPast24h(owner, { service, name, phone, dog, consent = true }) {
  const at = new Date(Math.ceil((Date.now() + 24 * 3600_000 + 90_000) / 60_000) * 60_000);
  const { date, time, label } = shopTime(at);
  const res = await owner.submit("/app/bookings/new", "Add booking", {
    service,
    date,
    time,
    name,
    phone,
    dog_name: dog,
    consent: consent ? "on" : null,
  });
  const id = res.url.match(/\/app\/bookings\/([0-9a-f-]{36})/)?.[1];
  if (!id) throw new Error(`booking wasn't added: ${visibleText(res.html).slice(0, 200)}`);
  return { id, at, date, time, label, dueAt: new Date(at.getTime() - 24 * 3600_000) };
}

/** Waits until `when` has passed (plus a few seconds' margin). */
export function waitUntil(when) {
  return new Promise((r) => setTimeout(r, Math.max(0, when.getTime() - Date.now()) + 3000));
}
