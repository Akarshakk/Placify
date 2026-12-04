import Image from "next/image";
import Link from "next/link";
import { CampusSyncMark, Logo } from "@/components/brand";
import { BadgeCheck, Building, CalendarCheck, Code, Lock, Play, Scale, Target, UserCheck } from "@/components/icons";
import LandingMotion from "@/components/landing-motion";
import { PHOTOS, sized } from "@/components/photos";
import s from "./landing.module.css";

const NAV = [
  { href: "#platform", label: "Platform" },
  { href: "#students", label: "For students" },
  { href: "#officers", label: "For officers" },
  { href: "#voices", label: "Recruiters" },
];

const PILLARS = [
  { icon: BadgeCheck, title: "Verified, not claimed", text: "A skill shows as Verified only when linked evidence backs it." },
  { icon: Scale, title: "Rules with reasons", text: "Every eligibility decision names the rule version and the failed check." },
  { icon: UserCheck, title: "People decide", text: "Agents propose. A T&P officer approves anything that affects a student." },
  { icon: Building, title: "One college, one vault", text: "Each college's data stays separate, enforced in the database." },
];

const PROGRAMS = [
  { icon: Code, title: "Skill profile", text: "Fills itself from GitHub, LeetCode, Codeforces and certificates. Resumes are generated from it." },
  { icon: Target, title: "Gaps and learning paths", text: "Compares verified skills with a target role, then suggests tasks that create new proof." },
  { icon: CalendarCheck, title: "Drives and eligibility", text: "Versioned rules replace spreadsheets. Students see why they qualify, or which rule failed." },
  { icon: Lock, title: "Trust and privacy", text: "Consent you can withdraw, fairness checks and a tamper-evident audit log." },
];

const STATS = [
  { count: "56.35", suffix: "%", label: "Graduate employability, India Skills Report 2026" },
  { count: "3", suffix: "", label: "Practice rounds in every mock drive" },
  { count: "0.8", suffix: "", label: "Four-fifths ratio that triggers a fairness review" },
  { count: "100", suffix: "%", label: "Agent actions written to the audit log" },
];

// Collage: each photo drifts at its own speed (ScrollSmoother data-speed) for depth.
const GALLERY = [
  { photo: PHOTOS.coding, speed: "0.9" },
  { photo: PHOTOS.interview, speed: "1.08" },
  { photo: PHOTOS.friends, speed: "0.94" },
  { photo: PHOTOS.exam, speed: "1.12" },
];

const VOICES = [
  {
    quote: "SQL showed as Claimed. Two practice sets and a mini project later, it turned Verified, with the repo linked as proof.",
    who: "Student, CSE 2027",
  },
  {
    quote: "The agent drafted the shortlist. The fairness check flagged one group before I approved it, and my decision went into the log.",
    who: "T&P officer",
  },
  {
    quote: "I searched for Python and SQL, verified only. Every result told me why the student matched. No hidden score.",
    who: "Campus recruiter",
  },
];

const FOOT = [
  { title: "Platform", items: ["Skill profile", "Mock drive", "Learning paths", "Eligibility rules", "Drives and offers"] },
  { title: "Who it's for", items: ["Students", "T&P officers", "Recruiters", "University admins"] },
  { title: "Built to comply with", items: ["India DPDP Act 2023", "NAAC and NIRF reporting", "Four-fifths fairness test", "Human review of AI"] },
];

export default function Home() {
  const header = (
    <header className={s.header} data-header>
      <div className={`${s.container} ${s.headerInner}`}>
        <Logo />
        <nav aria-label="Main" className={s.nav}>
          {NAV.map((n) => (
            <a key={n.href} href={n.href}>
              {n.label}
            </a>
          ))}
        </nav>
        <div className={s.headerActions}>
          <Link href="/login" className={s.login}>
            Log in
          </Link>
          <Link href="/signup" className={`${s.btn} ${s.btnInk} ${s.btnSm}`}>
            Sign up
          </Link>
        </div>
      </div>
    </header>
  );

  return (
    <LandingMotion header={header}>
      <main>
        {/* ── Hero: type first ── */}
        <section className={s.hero} aria-labelledby="hero-title">
          <div className={s.container} data-hero>
            <h1 id="hero-title" className={s.heroTitle}>
              <span className={s.mask}>
                <span data-hero-line>Skills you can prove.</span>
              </span>
              <span className={`${s.mask} ${s.heroLine2}`}>
                <span data-hero-line>Placements you can explain.</span>
              </span>
            </h1>
            <div className={s.heroFoot}>
              <p data-hero-fade className={s.heroText}>
                CampusSync turns repos, contests and certificates into a verified skill profile, then runs eligibility,
                drives and shortlists. A T&amp;P officer approves every decision that affects a student.
              </p>
              <div data-hero-fade className={s.heroActions}>
                <Link href="/signup" className={`${s.btn} ${s.btnGold}`}>
                  Create student account
                </Link>
                <a href="#platform" className={s.watch}>
                  <Play size={34} />
                  See how it works
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ── The photo opens from a window to full bleed; the pillars rise over it ── */}
        <section className={s.window} aria-label="What CampusSync stands for" data-window>
          <div className={s.windowFrame} data-window-frame>
            <Image
              data-window-img
              src={sized(PHOTOS.classroom.src, 2400)}
              alt={PHOTOS.classroom.alt}
              fill
              unoptimized
              loading="eager"
              fetchPriority="high"
              className={s.windowImg}
            />
            <div className={s.windowShade} aria-hidden="true" />
          </div>
          <div className={s.container}>
            <ul className={s.pillars} data-pillars>
              {PILLARS.map(({ icon: Icon, title, text }) => (
                <li key={title} data-pillar>
                  <Icon size={28} className={s.goldIcon} />
                  <h2>{title}</h2>
                  <p>{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Statement: words fill in as you read ── */}
        <section id="platform" className={s.statement} aria-labelledby="platform-title">
          <div id="students" className={s.container}>
            <h2 id="platform-title" className={s.kicker} data-reveal>
              Real proof.
              <br />
              Ready before the drive.
            </h2>
            <p className={s.statementText} data-highlight>
              Students link what they have <mark>already built</mark> and practise with <mark>mock drives</mark>. Officers
              see which skills <mark>the batch is missing</mark> while there is still time to train.
            </p>
            <Link href="/signup" className={`${s.btn} ${s.btnInk}`} data-fade>
              Get started
            </Link>
          </div>
        </section>

        {/* ── Dark chapter: the platform slides sideways, then the numbers count up ── */}
        <section className={s.dark} aria-label="The platform">
          <div className={s.track} data-track>
            <ul className={s.programs} data-track-inner>
              {PROGRAMS.map(({ icon: Icon, title, text }) => (
                <li key={title} className={s.program}>
                  <Icon size={30} className={s.goldIcon} />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className={s.container} aria-label="Key numbers">
            <ul className={s.stats}>
              {STATS.map((st) => (
                <li key={st.label} data-stat>
                  <strong data-count={st.count} data-suffix={st.suffix}>
                    {st.count}
                    {st.suffix}
                  </strong>
                  <span>{st.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Officers: a collage with depth ── */}
        <section id="officers" className={`${s.container} ${s.community}`} aria-labelledby="community-title">
          <div className={s.collage}>
            {GALLERY.map(({ photo, speed }) => (
              <figure key={photo.src} className={s.frame} data-speed={speed} data-clip>
                <Image src={sized(photo.src, 900)} alt={photo.alt} fill unoptimized className={s.frameImg} />
              </figure>
            ))}
          </div>
          <div className={s.communityCopy}>
            <h2 id="community-title" className={s.h2} data-reveal>
              One placement season.
              <br />
              One shared calendar.
            </h2>
            <p className={s.communityText} data-highlight>
              From the first commit to the final offer, students, officers and recruiters work from the same record.
              Drives don&apos;t clash, shortlists carry their reasons, and every approval is logged.
            </p>
            <Link href="/login" className={`${s.btn} ${s.btnGold}`} data-fade>
              Log in to your workspace
            </Link>
          </div>
        </section>

        {/* ── Voices: the quotes stack as you scroll ── */}
        <section id="voices" className={s.voices} aria-labelledby="voices-title">
          <div className={s.container}>
            <h2 id="voices-title" className={`${s.h2} ${s.center}`} data-reveal>
              How it feels to use
            </h2>
          </div>
          <div className={s.stackWrap} data-stack>
            <ul className={s.stack}>
              {VOICES.map((v) => (
                <li key={v.who} className={s.quoteCard} data-card>
                  <span className={s.quoteMark} aria-hidden="true">
                    &ldquo;
                  </span>
                  <blockquote>{v.quote}</blockquote>
                  <p>{v.who}</p>
                </li>
              ))}
            </ul>
          </div>
          <p className={`${s.container} ${s.note}`}>Walkthroughs of the prototype&apos;s demo journeys, not customer testimonials.</p>
        </section>

        {/* ── Closing call ── */}
        <section className={s.container} aria-labelledby="cta-title">
          <div className={s.cta} data-cta>
            <CampusSyncMark size={54} tone="light" />
            <h2 id="cta-title">Placement season starts early. So should the proof.</h2>
            <p>Students can sign up today. Officers and recruiters get access from their placement cell.</p>
            <Link href="/signup" className={`${s.btn} ${s.btnGold}`}>
              Create student account
            </Link>
          </div>
        </section>
      </main>

      <footer className={s.footer}>
        <div className={`${s.container} ${s.footerGrid}`}>
          <div className={s.footBrand}>
            <Logo tone="light" />
            <p>
              Placement intelligence for college Training &amp; Placement cells. Verified skills, explainable rules
              and human-approved automation.
            </p>
          </div>
          {FOOT.map((col) => (
            <div key={col.title} className={s.footCol}>
              <h3>{col.title}</h3>
              <ul>
                {col.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
          ))}
          <figure className={s.footPhoto}>
            <Image src={sized(PHOTOS.campus.src, 600)} alt={PHOTOS.campus.alt} fill unoptimized className={s.frameImg} />
          </figure>
        </div>
        <div className={`${s.container} ${s.footerBase}`}>
          <p>© 2026 CampusSync. Built for Quasar 5.0, EdTech track.</p>
          <p className={s.footLinks}>
            <Link href="/login">Log in</Link>
            <Link href="/signup">Sign up</Link>
          </p>
        </div>
      </footer>
    </LandingMotion>
  );
}
