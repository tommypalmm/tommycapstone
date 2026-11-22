"use client";

import { useEffect, useState } from "react";
import { Paw } from "@/components/ui";

// Hero animation: a booking link in an Instagram bio, a pet owner books on their phone,
// and the appointment lands on the groomer's week calendar. Scripted; nothing is saved.

const STEPS = [
  { screen: "profile", ms: 2800, stage: 0, say: "Your booking link sits in your Instagram bio or on your website." },
  { screen: "services", ms: 2200, stage: 1, say: "A pet owner taps it and picks a service." },
  { screen: "times", ms: 2200, stage: 1, say: "They see your real openings and choose a time." },
  { screen: "details", ms: 2600, stage: 1, say: "They add their dog's name and number, then confirm." },
  { screen: "done", ms: 1800, stage: 1, say: "Booked. They get a confirmation text right away." },
  { screen: "done", ms: 4200, stage: 2, say: "And it's already on your calendar." },
] as const;

const STAGES = ["Share your link", "Client books", "On your calendar"];

const DAYS = [
  { dow: "Mon", date: 16 },
  { dow: "Tue", date: 17 },
  { dow: "Wed", date: 18 },
  { dow: "Thu", date: 19, today: true },
  { dow: "Fri", date: 20 },
];
const HOURS = ["9 AM", "10 AM", "11 AM", "12 PM", "1 PM", "2 PM", "3 PM", "4 PM"];
// day index, start (hours after 9 AM), length in hours, color
const EVENTS = [
  { day: 0, start: 0, len: 1.5, title: "Biscuit", sub: "Full groom", color: "peacock" },
  { day: 1, start: 2, len: 1, title: "Luna", sub: "Bath & brush", color: "sage" },
  { day: 2, start: 5, len: 1, title: "Max", sub: "Nail trim", color: "banana" },
  { day: 3, start: 0, len: 1, title: "Pepper", sub: "Bath & brush", color: "sage" },
  { day: 4, start: 1, len: 1.5, title: "Daisy", sub: "Full groom", color: "lavender" },
  { day: 4, start: 5.5, len: 1, title: "Vet run", sub: "Personal", color: "graphite" },
];
const NEW_EVENT = { day: 3, start: 3.5, len: 1.5, title: "Rocky", sub: "Full groom · booked online", color: "peacock" };

export function BookingFlowDemo() {
  const [i, setI] = useState(STEPS.length - 1);
  const [moving, setMoving] = useState(false);

  // Play from the start unless the visitor's device asks for less motion.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setI(0);
    setMoving(true);
  }, []);

  useEffect(() => {
    if (!moving) return;
    const t = setTimeout(() => setI((n) => (n + 1) % STEPS.length), STEPS[i].ms);
    return () => clearTimeout(t);
  }, [moving, i]);

  const step = STEPS[i];
  const booked = step.stage === 2;

  return (
    <div className="flow">
      <div className="gcal" aria-hidden="true">
        <div className="gcal-top">
          <span className="gcal-month">November 2026</span>
          <span className="gcal-view">Week</span>
        </div>
        <div className="gcal-grid">
          <div />
          {DAYS.map((d) => (
            <div key={d.date} className={`gcal-day-head${d.today ? " today" : ""}`}>
              <span>{d.dow}</span>
              <b>{d.date}</b>
            </div>
          ))}
          <div className="gcal-hours">
            {HOURS.map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
          {DAYS.map((d, di) => (
            <div key={d.date} className="gcal-col">
              {d.today && <div className="gcal-now" style={{ top: `${(2.6 / 8) * 100}%` }} />}
              {[...EVENTS, ...(booked ? [NEW_EVENT] : [])]
                .filter((e) => e.day === di)
                .map((e) => (
                  <div
                    key={e.title}
                    className={`gcal-ev ${e.color}${e === NEW_EVENT ? " fresh" : ""}`}
                    style={{ top: `${(e.start / 8) * 100}%`, height: `calc(${(e.len / 8) * 100}% - 2px)` }}
                  >
                    <b>{e.title}</b>
                    <span>{e.sub}</span>
                  </div>
                ))}
            </div>
          ))}
        </div>
        {booked && (
          <div className="gcal-toast" key={i}>
            <Paw className="paw small-paw" />
            New booking: Rocky, Thu 12:30 PM
          </div>
        )}
      </div>

      <div className={`flow-phone screen-${step.screen}`} aria-hidden="true">
        <div className="flow-notch" />
        {step.screen === "profile" && (
          <div className="ig">
            <div className="ig-top">
              <span className="ig-avatar">
                <Paw />
              </span>
              <div className="ig-stats">
                <span>
                  <b>214</b>posts
                </span>
                <span>
                  <b>1,903</b>followers
                </span>
              </div>
            </div>
            <b className="ig-name">Happy Tails Grooming</b>
            <p className="ig-bio">Full grooms, baths and nails. Book your pup below.</p>
            <span className="ig-link tap">petpro.app/happy-tails</span>
            <div className="ig-tiles">
              {Array.from({ length: 6 }, (_, n) => (
                <i key={n} />
              ))}
            </div>
          </div>
        )}
        {step.screen === "services" && (
          <div className="bk">
            <b className="bk-biz">Happy Tails Grooming</b>
            <p className="bk-h">Choose a service</p>
            <div className="bk-row">
              <span>Bath &amp; brush</span>
              <span>$40</span>
            </div>
            <div className="bk-row tap">
              <span>Full groom</span>
              <span>$65</span>
            </div>
            <div className="bk-row">
              <span>Nail trim</span>
              <span>$15</span>
            </div>
          </div>
        )}
        {step.screen === "times" && (
          <div className="bk">
            <b className="bk-biz">Full groom</b>
            <div className="bk-days">
              <span>Wed</span>
              <span className="on">Thu</span>
              <span>Fri</span>
              <span>Sat</span>
            </div>
            <p className="bk-h">Thursday, Nov 19</p>
            <div className="bk-slots">
              <span>10:30</span>
              <span className="tap">12:30</span>
              <span>2:00</span>
              <span>3:30</span>
            </div>
          </div>
        )}
        {step.screen === "details" && (
          <div className="bk">
            <b className="bk-biz">Thu 12:30 PM · Full groom</b>
            <label>Dog&apos;s name</label>
            <span className="bk-input typing">Rocky</span>
            <label>Your mobile</label>
            <span className="bk-input">(315) 555-0142</span>
            <span className="bk-btn tap">Confirm booking</span>
          </div>
        )}
        {step.screen === "done" && (
          <div className="bk bk-done">
            <span className="bk-check">✓</span>
            <b>You&apos;re booked!</b>
            <p>Full groom for Rocky, Thursday at 12:30 PM.</p>
            <p className="bk-text">Text from Happy Tails: See you Thursday! Reply C to confirm.</p>
          </div>
        )}
      </div>

      <div className="flow-caption">
        <ol className="flow-stages">
          {STAGES.map((s, n) => (
            <li key={s} className={n === step.stage ? "on" : n < step.stage ? "done" : undefined}>
              {s}
            </li>
          ))}
        </ol>
        <p aria-live="polite">{step.say}</p>
      </div>
    </div>
  );
}
