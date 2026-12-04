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

const GALLERY = [PHOTOS.coding, PHOTOS.interview, PHOTOS.friends, PHOTOS.exam];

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
  return (
    <LandingMotion>
      <header className={s.header}>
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
            <Link href="/signup" className={`${s.btn} ${s.btnGold} ${s.btnSm}`}>
              Sign up
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className={s.hero} aria-labelledby="hero-title">
          <div className={s.heroMedia}>
            <Image
              data-hero-photo
              src={sized(PHOTOS.classroom.src, 2400)}
              alt={PHOTOS.classroom.alt}
              fill
              unoptimized
              loading="eager"
              fetchPriority="high"
              className={s.heroImg}
            />
          </div>
          <div className={s.heroShade} aria-hidden="true" />

          <div className={`${s.container} ${s.heroInner}`} data-hero>
            <h1 id="hero-title" className={s.heroTitle}>
              <span className={s.mask}><span data-hero-line>Skills you can prove.</span></span>
              <span className={s.mask}><span data-hero-line>Placements you can explain.</span></span>
            </h1>
            <p data-hero-fade className={s.heroText}>
              CampusSync turns repos, contests and certificates into a verified skill profile, then runs eligibility,
              drives and shortlists. A T&amp;P officer approves every decision that affects a student.
            </p>
            <div data-hero-fade className={s.heroActions}>
              <Link href="/signup" className={`${s.btn} ${s.btnGold}`}>
                Create student account
              </Link>
              <a href="#platform" className={s.watch}>
                <Play size={36} />
                See how it works
              </a>
            </div>
          </div>
        </section>

        <section className={`${s.container} ${s.pillarsWrap}`} aria-label="What CampusSync stands for" data-pillars>
          <ul className={s.pillars}>
            {PILLARS.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <Icon size={30} className={s.goldIcon} />
                <h2>{title}</h2>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="platform" className={`${s.container} ${s.platform}`} aria-labelledby="platform-title">
          <div id="students" className={s.platformCopy}>
            <span className={s.rule} aria-hidden="true" />
            <h2 id="platform-title" className={s.h2}>
              Real proof.
              <br />
              Ready before the drive.
            </h2>
            <p>
              Students link what they have already built and practise with mock drives. Officers see which skills
              the batch is missing while there is still time to train.
            </p>
            <Link href="/signup" className={`${s.btn} ${s.btnNavy}`}>
              Get started
            </Link>
          </div>
          <ul className={s.programs}>
            {PROGRAMS.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <Icon size={26} className={s.goldIcon} />
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className={s.container} aria-label="Key numbers">
          <ul className={s.stats}>
            {STATS.map((st) => (
              <li key={st.label}>
                <strong data-count={st.count} data-suffix={st.suffix}>
                  {st.count}
                  {st.suffix}
                </strong>
                <span>{st.label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section id="officers" className={`${s.container} ${s.community}`} aria-labelledby="community-title">
          <div className={s.gallery}>
            {GALLERY.map((p) => (
              <figure key={p.src} className={s.frame}>
                <Image data-parallax src={sized(p.src, 900)} alt={p.alt} fill unoptimized className={s.frameImg} />
              </figure>
            ))}
          </div>
          <div className={s.communityCopy}>
            <span className={s.rule} aria-hidden="true" />
            <h2 id="community-title" className={s.h2}>
              One placement season.
              <br />
              One shared calendar.
            </h2>
            <p>
              From the first commit to the final offer, students, officers and recruiters work from the same
              record. Drives don&apos;t clash, shortlists carry their reasons, and every approval is logged.
            </p>
            <Link href="/login" className={`${s.btn} ${s.btnGold}`}>
              Log in to your workspace
            </Link>
          </div>
        </section>

        <section id="voices" className={`${s.container} ${s.voices}`} aria-labelledby="voices-title">
          <h2 id="voices-title" className={`${s.h2} ${s.center}`}>
            How it feels to use
          </h2>
          <ul className={s.quotes}>
            {VOICES.map((v) => (
              <li key={v.who}>
                <span className={s.quoteMark} aria-hidden="true">
                  &ldquo;
                </span>
                <blockquote>{v.quote}</blockquote>
                <p>{v.who}</p>
              </li>
            ))}
          </ul>
          <p className={s.note}>Walkthroughs of the prototype&apos;s demo journeys, not customer testimonials.</p>
        </section>

        <section className={s.container} aria-labelledby="cta-title">
          <div className={s.cta}>
            <CampusSyncMark size={50} tone="ink" />
            <div>
              <h2 id="cta-title">Placement season starts early. So should the proof.</h2>
              <p>Students can sign up today. Officers and recruiters get access from their placement cell.</p>
            </div>
            <Link href="/signup" className={`${s.btn} ${s.btnWhite}`}>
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
