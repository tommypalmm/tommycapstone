"use client";

import { useEffect, useRef, useState } from "react";

// A scripted, in-browser replay of a groomer's day in PetPro: no database, no texts sent.
// Each step changes the calendar and adds to the client text thread.

type Status = "confirmed" | "pending" | "new";
interface Appt {
  id: string;
  dog: string;
  service: string;
  start: number; // hours from 9 AM
  length: number; // hours
  status: Status;
}
interface Text {
  from: "shop" | "client";
  body: string;
}
interface Step {
  title: string;
  when: string;
  caption: string;
  appts: Appt[];
  texts: Text[];
  toast?: string;
}

const base: Appt[] = [
  { id: "biscuit", dog: "Biscuit", service: "Full groom", start: 0, length: 1.5, status: "confirmed" },
  { id: "luna", dog: "Luna", service: "Bath & brush", start: 2, length: 1, status: "confirmed" },
  { id: "max", dog: "Max", service: "Nail trim", start: 5, length: 0.5, status: "confirmed" },
];
const rocky: Appt = { id: "rocky", dog: "Rocky", service: "Full groom", start: 3.5, length: 1.5, status: "pending" };

const STEPS: Step[] = [
  {
    title: "Your Thursday",
    when: "Wednesday, 6:00 PM",
    caption: "Three dogs booked. You closed up an hour ago.",
    appts: base,
    texts: [],
  },
  {
    title: "A booking comes in",
    when: "Wednesday, 9:12 PM",
    caption: "A client finds you on Instagram and books the 12:30 opening. You're on the couch.",
    appts: [...base, { ...rocky, status: "new" }],
    texts: [{ from: "shop", body: "Happy Tails: You're booked! Full groom for Rocky, Thu 12:30 PM. Reply C to confirm or X to cancel." }],
    toast: "New online booking: Rocky, Full groom",
  },
  {
    title: "The client confirms by text",
    when: "Wednesday, 9:13 PM",
    caption: "They reply C. Rocky's appointment is confirmed without you lifting a finger.",
    appts: [...base, { ...rocky, status: "confirmed" }],
    texts: [
      { from: "shop", body: "Happy Tails: You're booked! Full groom for Rocky, Thu 12:30 PM. Reply C to confirm or X to cancel." },
      { from: "client", body: "C" },
      { from: "shop", body: "Thanks! See you and Rocky Thursday at 12:30." },
    ],
  },
  {
    title: "A cancellation frees a slot",
    when: "Thursday, 7:40 AM",
    caption: "Luna's owner texts X. The 11:00 slot opens on your booking page right away.",
    appts: [base[0], base[2], { ...rocky, status: "confirmed" }],
    texts: [
      { from: "shop", body: "Happy Tails: Reminder, Luna's Bath & brush is today at 11:00 AM. Reply C to confirm or X to cancel." },
      { from: "client", body: "X" },
      { from: "shop", body: "Your appointment is cancelled. Book again anytime: happytails.petpro/book" },
    ],
    toast: "Luna cancelled. 11:00 is open again",
  },
  {
    title: "The gap fills itself",
    when: "Thursday, 7:46 AM",
    caption: "Six minutes later, someone grabs the 11:00. No phone tag, no empty table.",
    appts: [base[0], base[2], { ...rocky, status: "confirmed" }, { id: "daisy", dog: "Daisy", service: "Bath & brush", start: 2, length: 1, status: "new" }],
    texts: [{ from: "shop", body: "Happy Tails: You're booked! Bath & brush for Daisy, today 11:00 AM." }],
    toast: "New online booking: Daisy, Bath & brush",
  },
  {
    title: "Regulars come back on time",
    when: "Six weeks later",
    caption: "Biscuit is due. PetPro texts a rebooking link on his usual cycle, and his owner books the next groom.",
    appts: [base[0], base[2], { ...rocky, status: "confirmed" }, { id: "daisy", dog: "Daisy", service: "Bath & brush", start: 2, length: 1, status: "confirmed" }],
    texts: [
      { from: "shop", body: "Happy Tails: It's been 6 weeks since Biscuit's last groom. Grab a time that suits you: happytails.petpro/book" },
      { from: "client", body: "Booked for Saturday, thank you!" },
    ],
  },
];

const HOURS = ["9", "10", "11", "12", "1", "2", "3", "4"];
const STEP_MS = 4200;

export function LiveDemo({ compact = false }: { compact?: boolean }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const started = useRef(false);

  // Autoplay unless the visitor asked their device for less motion.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) setPlaying(true);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % STEPS.length), STEP_MS);
    return () => clearTimeout(t);
  }, [playing, step]);

  const s = STEPS[step];
  const go = (i: number) => {
    setStep(i);
    setPlaying(false);
  };

  return (
    <div className={`demo${compact ? " compact" : ""}`}>
      <div className="demo-screen" aria-hidden={compact ? true : undefined}>
        <div className="demo-bar">
          <span className="demo-dots">
            <i />
            <i />
            <i />
          </span>
          <span>Thursday at Happy Tails Grooming</span>
        </div>
        <div className="demo-body">
          <div className="demo-cal">
            <div className="demo-hours">
              {HOURS.map((h) => (
                <span key={h}>{h}</span>
              ))}
            </div>
            <div className="demo-col">
              {s.appts.map((a) => (
                <div
                  key={a.id}
                  className={`demo-appt ${a.status}${a.length < 1 ? " short" : ""}`}
                  style={{ top: `${(a.start / 8) * 100}%`, height: `max(30px, calc(${(a.length / 8) * 100}% - 4px))` }}
                >
                  <strong>{a.dog}</strong>
                  <span>{a.service}</span>
                  {a.status === "pending" && <em>Waiting for reply</em>}
                  {a.status === "new" && <em>Just booked</em>}
                </div>
              ))}
            </div>
          </div>
          {!compact && (
            <div className="demo-phone">
              <div className="demo-phone-head">Texts with client</div>
              <div className="demo-thread" aria-live="polite">
                {s.texts.length === 0 ? (
                  <p className="demo-quiet">No texts yet.</p>
                ) : (
                  s.texts.map((t, i) => (
                    <p key={`${step}-${i}`} className={`bubble ${t.from}`} style={{ animationDelay: `${i * 0.5}s` }}>
                      {t.body}
                    </p>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
        {s.toast && (
          <div key={step} className="demo-toast" role="status">
            {s.toast}
          </div>
        )}
      </div>

      {!compact && (
        <div className="demo-story">
          <p className="demo-when">{s.when}</p>
          <h3>{s.title}</h3>
          <p className="demo-caption" aria-live="polite">
            {s.caption}
          </p>
          <ol className="demo-steps">
            {STEPS.map((x, i) => (
              <li key={x.title}>
                <button type="button" className={i === step ? "on" : undefined} aria-current={i === step ? "step" : undefined} onClick={() => go(i)}>
                  <span className="n">{i + 1}</span>
                  {x.title}
                </button>
              </li>
            ))}
          </ol>
          <div className="demo-controls">
            <button type="button" className="secondary" onClick={() => setPlaying((p) => !p)}>
              {playing ? "Pause" : "Play"}
            </button>
            <button type="button" className="secondary" onClick={() => go(0)}>
              Start over
            </button>
          </div>
          {playing && (
            <div className="demo-progress" aria-hidden="true">
              <span key={step} style={{ animationDuration: `${STEP_MS}ms` }} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
