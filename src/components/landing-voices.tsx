"use client";
// "How it feels to use": one role at a time. Each quote sits beside a small scene from the product
// that acts out what the quote describes. Tabs advance on their own (paused on hover, off under
// reduced motion), and can be picked by click or arrow keys.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import s from "./landing-voices.module.css";

type Voice = { quote: string; who: string };

const TAB_LABELS = ["Student", "T&P officer", "Recruiter"];

export default function VoicesShowcase({ voices }: { voices: Voice[] }) {
  const [active, setActive] = useState(0);
  const [inView, setInView] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  // The tabs only start advancing (and the scene only plays) once the panel is on screen.
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const [started, setStarted] = useState(false);
  if (inView && !started) setStarted(true);
  const next = () => setActive((i) => (i + 1) % voices.length);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const dir = e.key === "ArrowRight" ? 1 : -1;
    const i = (active + dir + voices.length) % voices.length;
    setActive(i);
    document.getElementById(`voice-tab-${i}`)?.focus();
  };

  const v = voices[active];

  return (
    <div ref={panel} className={s.panel} data-voices data-running={inView}>
      <div className={s.tabs} role="tablist" aria-label="Who is speaking" onKeyDown={onKey}>
        {voices.map((voice, i) => (
          <button
            key={voice.who}
            id={`voice-tab-${i}`}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-controls="voice-panel"
            tabIndex={i === active ? 0 : -1}
            className={s.tab}
            onClick={() => setActive(i)}
          >
            {TAB_LABELS[i] ?? voice.who}
            <span className={s.progress} aria-hidden="true">
              {i === active && started && <span key={active} className={s.progressFill} onAnimationEnd={next} />}
            </span>
          </button>
        ))}
      </div>

      <div id="voice-panel" role="tabpanel" aria-labelledby={`voice-tab-${active}`} className={s.body} key={`${active}-${started}`}>
        <figure className={s.quote}>
          <blockquote>{v.quote}</blockquote>
          <figcaption>{v.who}</figcaption>
        </figure>
        <div className={s.scene} aria-hidden="true">
          {active === 0 && <StudentScene />}
          {active === 1 && <OfficerScene />}
          {active === 2 && <RecruiterScene />}
        </div>
      </div>
    </div>
  );
}

/* ---- Scenes: small, illustrative slices of the product (not live data) ---- */

function Chip({ tone, children, className = "" }: { tone: "verified" | "claimed" | "plain"; children: string; className?: string }) {
  return <span className={`${s.chip} ${s[tone]} ${className}`}>{children}</span>;
}

function StudentScene() {
  return (
    <div className={s.card}>
      <p className={s.cardTitle}>Skill profile</p>
      <ul className={s.rows}>
        <li className={s.row}>
          <span>Python</span>
          <Chip tone="verified">Verified</Chip>
        </li>
        <li className={`${s.row} ${s.focus}`}>
          <span>SQL</span>
          <span className={s.flip}>
            <Chip tone="claimed" className={s.flipFrom}>
              Claimed
            </Chip>
            <Chip tone="verified" className={s.flipTo}>
              Verified
            </Chip>
          </span>
        </li>
        <li className={`${s.sub} ${s.step1}`}>
          <Tick /> Practice set 1
        </li>
        <li className={`${s.sub} ${s.step2}`}>
          <Tick /> Practice set 2
        </li>
        <li className={`${s.sub} ${s.step3}`}>
          <Tick /> Mini project
        </li>
        <li className={`${s.row} ${s.step4}`}>
          <span className={s.muted}>Proof</span>
          <Chip tone="plain">Repo linked</Chip>
        </li>
      </ul>
    </div>
  );
}

function OfficerScene() {
  const groups = [
    { name: "Group A", ratio: 1, w: "86%" },
    { name: "Group B", ratio: 0.92, w: "79%" },
    { name: "Group C", ratio: 0.71, w: "61%", flag: true },
  ];
  return (
    <div className={s.card}>
      <p className={s.cardTitle}>Shortlist draft · fairness check</p>
      <ul className={s.rows}>
        {groups.map((g, i) => (
          <li key={g.name} className={s.bar} style={{ ["--w" as string]: g.w, ["--d" as string]: `${0.2 + i * 0.18}s` }}>
            <span className={s.barName}>{g.name}</span>
            <span className={s.barTrack}>
              <span className={`${s.barFill} ${g.flag ? s.barFlag : ""}`} />
              <span className={s.threshold} />
            </span>
            <span className={s.barRatio}>{g.ratio.toFixed(2)}</span>
          </li>
        ))}
      </ul>
      <p className={`${s.alert} ${s.step2}`}>
        <Chip tone="claimed">Flagged</Chip> Group C is below the 0.8 ratio
      </p>
      <p className={`${s.approve} ${s.step4}`}>
        <Tick /> Approved by T&amp;P officer · written to the audit log
      </p>
    </div>
  );
}

function RecruiterScene() {
  const results = [
    { name: "Candidate A", step: s.step2 },
    { name: "Candidate B", step: s.step3 },
  ];
  return (
    <div className={s.card}>
      <div className={s.search}>
        <SearchIcon />
        <Chip tone="plain">Python</Chip>
        <Chip tone="plain">SQL</Chip>
        <span className={s.toggle}>
          Verified only <span className={s.switch} />
        </span>
      </div>
      <ul className={s.results}>
        {results.map((r) => (
          <li key={r.name} className={`${s.result} ${r.step}`}>
            <span className={s.avatar} />
            <span className={s.resultMain}>
              <span className={s.resultName}>{r.name}</span>
              <span className={s.reasons}>
                <Chip tone="verified">Python · verified</Chip>
                <Chip tone="verified">SQL · verified</Chip>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tick() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" className={s.tick}>
      <circle cx="8" cy="8" r="8" />
      <path d="M4.6 8.2l2.2 2.2 4.6-4.8" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={s.searchIcon}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
    </svg>
  );
}
