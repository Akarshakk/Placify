# Quasar 5.0 — Info & Research
**PS:** EdTech — *Agentic Placement Intelligence Platform*
**Compiled:** 3 Dec 2026

---

## 1. The PS at a glance

College T&P (Training & Placement) cells run placements on **static PDF resumes, Excel eligibility filters, and reactive training**. Results: unverified skill claims, clashing/uncoordinated drives, training that starts *after* hiring season begins, and lower placement rates. The PS frames it as a **matching problem, not a volume problem**.

**What to build:** one **multi-tenant** platform (tenant = college, data isolated) that:
1. Turns student **evidence** (GitHub repos, LeetCode, projects, certificates, assessments) into a **Verified Skill Profile**
2. Runs a **Gap-Bridging Engine** — compares verified skills vs live industry demand and target role, generates learning paths that create *new proof*
3. Runs a **Placement Orchestrator** — eligibility, drives, shortlists, interviews, offers — replacing spreadsheets
4. Wraps it all in a **Trust Layer** — consent, explainability, human approval of AI decisions, fairness monitoring, tamper-evident audit trail

**Golden rules from the PS**
- A skill is **never shown as Verified without evidence**
- **AI assists, humans decide** — any action affecting a student's candidacy needs T&P officer approval; no student labelled "at-risk"/"failing" without human check; every AI action logged
- **Every score/decision is explainable** in plain language (students, officers, recruiters) — no ranking by unexplained/secret score
- **Never penalise based on AI-generated-code detection** — verify integrity via repo walkthroughs, live modification tasks, commit-history coherence, mentor attestation
- **Each college's data is isolated** (DB-level, e.g. row-level security)
- Scale path: **single-college pilot → university → multi-college**

**Tagline from PS:** *One college. Verified skill profiles. Explainable decisions. Human-controlled automation. Fair and auditable placement outcomes.*

---

## 2. Why it matters (numbers to quote)

| Stat | Value | Source |
|---|---|---|
| Graduate employability (India Skills Report 2026) | **56.35%** | PS / Wheebox ISR 2026 |
| CS / IT employability | ~80% / ~78% | ISR 2026 |
| B.Tech employability | 70.15% | ISR 2026 |
| Polytechnic employability | 32.92% | PS |
| Candidates showing cheating signals in interviews | **38.5%** (48% in technical roles) | SHRM India analysis of ~20k interviews |
| Corporates worried AI screening filters out unconventional talent | **56%** | HirePro 2026 survey |
| Placement-data integrity | AMU law faculty inflated NIRF placement data 2022–25 (RTI); ASCI flagged ~55+ institutes' placement ads (incl. LPU, SRM, Chandigarh Univ.); CAG found 32 Odisha colleges kept no placement data; NIRF salary figures don't reconcile with PLFS (Avanti Fellows, Aug 2026) | The Leaflet, Avanti Fellows |

Note: ISR's gender figures (women 54%, men 51.5%) are both below the 56.35% headline — don't quote them side by side without a caveat.

---

## 3. Core concepts

### 3.1 Skill states
Full PS lifecycle: **Claimed → Observed → Evidence-linked → Verified → Expired**
Essential-requirements simplification (what we show): **Claimed / Verified / Expired**
- **Claimed** — student said it (self-entry, resume, LinkedIn) — no proof
- **Verified** — proof exists: code on GitHub, test score, verified badge, or mentor sign-off
- **Expired** — proof is old (e.g. >12 months); student must refresh

Each skill shows: **state, linked evidence (commits, files, test results, assessments, attestations), confidence, verified date, expiry/re-verify date.**

### 3.2 Evidence sources
Repos (with explicit, revocable, read-only consent), coding profiles, assessments, certificates, lab work, competitions, mentor attestations. Non-repo evidence must be supported so **no student is disadvantaged**.

### 3.3 Standards (mention, not build)
Taxonomies: **ESCO, O\*NET, NSQF**. Portable credentials: **Open Badges 3.0, W3C Verifiable Credentials**.

### 3.4 Human-in-the-loop
AI agents for: ingestion, profiling, gap analysis, eligibility, scheduling, interview question generation, predictions. **Officer approves/overrides** anything touching candidacy. All agent actions logged.

### 3.5 Multi-tenancy
Each college = tenant. DB-level isolation (RLS); optional siloed storage for strict universities; automated cross-tenant leak tests. Hierarchical roles: **University → College → Department → Officer**. Per-tenant config, rate limits, encryption keys.

---

## 4. Requirements

### 4.1 Student Dashboard (essential)
| Requirement | What it means |
|---|---|
| **Student Skill Profile** | One profile page that fills itself from GitHub, LeetCode, projects, certificates. **Resume generated in one click. Student never uploads a PDF** (to prove skills). *Ex: Rahul links GitHub + LeetCode → 200 problems, 5 projects, Python cert pulled → one click resume.* |
| **Safe Code Import** | Read-only GitHub permission, withdrawable anytime. Labs/certs/contests also accepted. |
| **Skill Proof Check** | No proof = Claimed. Proof = Verified (GitHub code, test score, mentor sign-off). Old proof = Expired. *Ex: "Python" claimed → Python code found → Verified → 1 yr old → Expired.* |
| **Target Companies + Skill Gap** | Best-fit target companies + gap between own skills and each company's needs. |
| **Mock Drive + Personal Report** | Pick target role → 3 rounds: (1) **Aptitude** 30 Qs, different set per student; (2) **Machine test** 2 coding Qs × 10 marks; (3) **Interview** questions for chosen role. Report: score per round, weak topics, where marks were lost. *Ex: Backend Dev → 21/30, 12/20, weak on DB → "Weak in SQL + problem solving".* |
| **Personal Learning Path** | Roadmap from Mock Drive report + skill gap. Tasks & projects that **create new proof**. *Ex: weak SQL → 2 SQL practice sets + 1 mini project → new proof → retake mock.* |
| **My Drives + Eligibility** | Upcoming drives, eligible or not **and why**; if not, which rule failed; **can appeal**. |
| **My Privacy + Consent** | Control data sharing, withdraw GitHub access, see why every score was given in simple words. |

### 4.2 Admin (T&P Officer) Dashboard (essential)
| Requirement | What it means |
|---|---|
| **Cohort Skill Dashboard + Reports** | Heatmap of weak skills across batch/branch/college. Placement rate, skill coverage, gap closure, offers, time-to-shortlist. Mock Drive scores per round, top weak topics, students needing help, before-vs-after. PDF/Excel. *Ex: 60% weak in SQL → workshop → 25%.* |
| **Industry Skill-Gap Profiler Agent** | Scans JDs across tech, finds rising skills, compares with batch. *Ex: 40% of jobs ask Docker, 10% of batch has it → alert → training.* |
| **Predictive Placement Analytics Agent** | Forecast batch placement rate; flag at-risk students **6 months before season** using skills, mock scores, learning progress. Officer reviews. *Ex: "Likely 68%, 45 at risk" → assign mentors.* |
| **Mock Drive Setup** | Manage aptitude & machine-test question bank; review AI interview questions per role; see all reports. |
| **Bulk Mailing** | Template once → send to all companies in DB in one click → replies tracked. |
| **Drive Management + Auto Allocation** | One calendar (visits, shortlists, tests, interviews, offers). No clashes. System reads company response, auto-picks slot, officer confirms. |
| **Eligibility Rules** | Set once (marks, backlogs, skills); check every student; **save rule version** for audit/appeal. |
| **Recruiter Candidate Search** | Officer-approved access; search by verified skills; each result shows why matched; no secret scores. |
| **AI Helps, Human Decides** | AI does profiling, checking, scheduling, interview Qs, predictions; officer approves anything affecting candidacy; all AI actions logged. |
| **Fairness Check** | Bias check across gender, category, branch; flag for review. |
| **Accreditation Reporting Suite** | One-click NAAC/NIRF-ready reports: placement numbers, salary, higher studies, branch-wise outcomes. |
| **Roles + College-Separate Data** | Roles: university, college, department, officer. Full separation. DPDP-compliant. |

### 4.3 Recruiter (from Core Features)
Requirements submission, searchable evidence-backed candidate views with **reason codes for every match**, shortlists, feedback, shared drive calendar.

### 4.4 Unified KPIs (Business Requirements)
**Placement Rate · Verified Skill Coverage · Skill-Gap Closure Rate · Shortlist-to-Offer Ratio · Time-to-Shortlist · Recruiter Engagement Score**

### 4.5 Audit trail must cover
Profile changes · verification events · eligibility decisions · agent actions · data access. Append-only, tamper-evident.

---

## 5. Regulatory hooks (use in demo + pitch)

### 5.1 DPDP Act 2023 + DPDP Rules 2025
- Rules notified **13 Nov 2025**, phased: Data Protection Board live immediately; **Consent Managers from 13 Nov 2026**; **core duties from 13 May 2027** (notice & consent, security, breach reporting, retention/erasure, children's data). MeitY proposed pulling this forward 6 months — not confirmed notified; cite **May 2027**.
- Breach: inform affected users without delay; Board gets intimation + detailed report within **72 hours**.
- Logs retained **≥ 1 year** (Rule 8(3)).
- **Child = under 18** → verifiable parental consent (DigiLocker/token-based); educational-institution exemption is limited to educational/safety purposes. **No behavioural monitoring of under-18s.**
- Positioning: platform as the college's **Data Processor**; college is the Data Fiduciary (parental-consent duty sits with it). Most users are 18+; impacts 17-yr-old first-years.
- Must show: notice + consent, purpose limitation, retention limits, data-principal rights (access, correction, erasure, withdraw).

### 5.2 NAAC / NIRF
- **NIRF Graduation Outcomes (Engineering)**, weight 0.20: GPH (placement + higher studies) 40, university exams 15, **median salary 25**, PhDs graduated 20. Reported **per programme, last 3 years**.
- **NAAC 5.2.1** year-wise placement % (5 yrs), **5.2.2** progression to higher education, **5.2.3** qualifying NET/GATE/GRE etc. DVV (Data Validation & Verification) revises inflated numbers (e.g., one institute's 629 placements cut to 582).
- Reforms: NAAC moving to binary accreditation + maturity levels L1–L5; **"One Nation One Data"** cross-checks NAAC/NIRF/AISHE → evidence-backed numbers are a real selling point.

### 5.3 Fairness in AI hiring
- **Four-fifths rule** (29 CFR §1607.4(D)): a group's selection rate < **80%** of the highest group's rate = evidence of adverse impact (rule of thumb, not a legal definition; criticised as an ML fairness metric).
- **NYC Local Law 144**: annual independent bias audit of automated hiring tools — selection/scoring rates & impact ratios by sex, race/ethnicity, intersectional; groups < 2% may be excluded; publish summary.
- **EU AI Act**: employment & education AI = **high-risk**; via Digital Omnibus obligations now apply from **2 Dec 2027**.
- India has no equivalent law → present as **voluntary best practice**. Indian categories: gender, caste category (GEN/OBC/SC/ST/EWS), branch, region, college tier. Protected attributes collected with consent, used only in aggregate, **never fed to models**.

---

## 6. Competitor landscape (India)

### 6.1 Five camps — none spans evidence → audit
| Camp | Players | Owns |
|---|---|---|
| Placement-cell SaaS | **Superset** (600+ colleges incl. BITS, IIM-A; Great Learning-owned since 2022), GetWork ("PlacementOS", 1,500+ colleges claimed), CNEAR Falcon (Mar 2026, unverified claims) | Drive workflow, eligibility, CRM, offers |
| Assessment / training | **iamneo NeoPAT** (70% NIIT, ₹61.3 Cr), **byteXL + HackerRank** ($9M Oct 2026), **SHL AMCAT**, **Mercer Mettl**, FACE Prep (2,000+ colleges), PrepInsta Optimus (100+ colleges) | Aptitude, coding tests, AI mock interviews, reports |
| Recruiter-paid platforms | **Unstop** (7 AI hiring agents, Jul 2026; 28–32M users), **Naukri Campus/AINCAT** + Coding Ninjas (Info Edge) | Reach, recruiter-side AI, skill badges |
| College ERPs | edumerge, Camu, OpenEduCat, Ken42, Creatrix, Samarth | Placement modules, NAAC stats |
| Evidence-profile startups | Skillsync (YC), Proovn, Peerlist, Proof of Skill | GitHub → recruiter profiles |
| Govt credential infra | APAAR / ABC / DigiLocker (26.35 Cr APAAR IDs) | Verified credits & certificates — not demonstrated skill |

### 6.2 Feature comparison
Y = documented · P = partial / claim · — = not found in public material

| Competitor | Verified skill states | Gap vs demand | Mock drive + report | Path → new proof | Eligibility (versioned, reasons, appeals) | TPO ops | Predictive at-risk | Recruiter search w/ reasons | Fairness (4/5) | NAAC/NIRF | Audit + human approval | Multi-tenant + DPDP |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Superset | — | P | P | — | P | Y | — | P | — | — | P | P |
| iamneo NeoPAT | — | P | Y | P | — | — | — | — | — | — | — | — |
| byteXL + HackerRank | — | — | Y | P | — | — | — | — | — | — | — | — |
| SHL AMCAT | P | — | P | — | — | — | — | — | — | — | — | — |
| Mercer Mettl | — | P | Y | — | — | P | — | — | — | — | — | — |
| Unstop | — | — | P | — | — | P | — | P | P | — | — | — |
| Naukri Campus / AINCAT | P | P | P | P | — | — | — | P | — | — | — | — |
| FACE Prep | — | — | P | P | — | P | P | — | — | Y | P | — |
| PrepInsta Optimus | — | — | P | P | — | P | — | — | — | — | P | — |
| GetWork | — | — | — | — | — | Y | — | P | — | — | — | — |
| CNEAR Falcon | — | — | — | — | P | Y | — | P | — | Y | — | — |
| edumerge / Camu | — | P | — | P | P | Y | P | P | — | Y | P | — |
| Skillsync / Proovn / Peerlist | P | — | — | — | — | — | — | Y | — | — | — | — |
| APAAR / DigiLocker | P | — | — | — | — | — | — | — | — | — | — | P |
| **Quasar (us)** | **Y** | **Y** | **Y** | **Y** | **Y** | **Y** | **Y** | **Y** | **Y** | **Y** | **Y** | **Y** |

Caveats: most competitor capabilities are vendor self-claims; several 2026 launches (Falcon, PLACECOM × Google) are sponsored press releases; no vendor publishes pricing.

### 6.3 White space = our differentiators
**Table stakes** (others have it, don't claim as innovation): drive ops, mock tests, NAAC export, eligibility filters.
**Empty columns** (our edge):
1. **Evidence-backed skill states with expiry** — no campus tool does Claimed/Verified/Expired per skill with evidence links
2. **Versioned eligibility with reasons + appeals** — rule builders exist; explanations/appeals don't
3. **Fairness monitoring on the T&P side** — none found in India (Unstop's DE&I metrics are employer-side)
4. **Agentic TPO workflows with human approval** — closest is 12twenty Agents (US, launched 17 Nov 2026)
5. **Predictive at-risk flagging** — closest: FACE Prep "slipping", Camu remedial recs (not predictive)
6. **Tamper-evident audit trail feeding accreditation export** — addresses the NIRF inflation problem
7. **University → multi-college tenancy** — not verified for any vendor

**Pitch line:** *"Superset runs drives, NeoPAT and HackerRank run tests, Unstop runs recruiter agents. None can tell you why a student is eligible, whether a skill is real today, or whether the shortlist is fair."*

Market signal: byteXL's $9M and NIIT's iamneo buy show investors fund **college-embedded B2B** models — our buyer (T&P cell / IQAC) is a funded one. Indian edtech equity funding was only $214M in Jan–Aug 2026; capital favours B2B institutional models.

---

## 7. Feasibility findings

### 7.1 Not feasible as originally planned → workaround
| Original idea | Problem | Workaround |
|---|---|---|
| LinkedIn data fetch | No public profile API; scraping violates ToS | **Sign in with LinkedIn (OIDC)** for ownership + **LinkedIn data-export ZIP** (Skills/Positions/Education/Certifications CSVs) or **"Save to PDF"** upload; all skills Claimed until cross-verified |
| Auto-fill external company forms | Every portal different; web app can't touch other sites | **In-platform one-click Apply** (primary) + optional **Chrome extension** (label-matching + LLM fallback, student reviews before submit) + copy-panel fallback |
| Parsing company reply emails for dates | Free text, unreliable | **Tokenized smart invite link** → company picks from free (clash-free) slots → auto-allocate → officer approves; **"Parse reply" box** (LLM → structured JSON → editable draft) for email replies |
| ML prediction on past placement data | No real labelled history | **Logistic regression trained on seeded synthetic history**; per-feature contributions = explanation; batch forecast = sum of probabilities; officer approval before any notification |
| Live scraping of Naukri/LinkedIn jobs | ToS violations, blocking | **Kaggle Indian job-postings dataset** (trend) + **Adzuna API** (live, verify India support) + **uploaded company JDs** (highest weight); fixed skill taxonomy for normalisation |

### 7.2 Feasible with caveats
| Item | Caveat / approach |
|---|---|
| LeetCode | No official API; unofficial GraphQL (`leetcode.com/graphql`) works; cache; keep seeded fallback |
| Codeforces | Official public API (`user.info`, `user.status`) ✅ |
| Credly | Public badge data from profile ✅ (test endpoint first) |
| Coursera | No API; verify cert URL `coursera.org/verify/...` + name match |
| GitHub | OAuth read-only; **exclude forks**; analyse language bytes, dependency files, sample files, commit history — not whole repos |
| Ownership of LeetCode/Codeforces/Credly | Anyone can enter any username → **bio-code check** (put `QSR-XXXX` in bio, we verify) |
| "Continuous" sync | Production: daily scheduler. Demo: **"Sync now"** + "last synced" |
| Study-material links | LLMs hallucinate URLs → **curated link library per skill** (roadmap.sh, docs, playlists) or YouTube Data API |
| Quiz verification | Weak alone (cheatable) → ranks below repo/test evidence; add live modification task for coding skills |
| Bulk mail | Resend/SendGrid/Gmail SMTP; Gmail ~500/day cap; open-tracking unreliable → track link clicks / form responses |
| Machine test | **Never run code on own server** → Judge0 sandbox |
| AI interview | Text-first; voice via Web Speech API is Chrome-only |
| Fairness check | Needs consented gender/category data + adequate group sizes → demo on ~300 seeded students |
| NAAC/NIRF export | Build to current criteria; call it "NAAC-ready format" |
| Parental consent (<18) | DigiLocker integration needs govt onboarding → parent email/OTP consent for demo |
| Historical data for dashboards | **Must seed**: 3 yrs placements, ~30 companies, ~300 current students |

---

## 8. Key sources
- Superset — joinsuperset.com/university.html
- iamneo/NIIT — devdiscourse.com (NIIT acquires iamneo)
- byteXL — inc42.com (byteXL raises $9M); deccanchronicle.com (byteXL × HackerRank)
- Unstop AI agents — tribuneindia.com
- Naukri AINCAT — naukri.com/campus/career-guidance/all-india-ncat
- Info Edge × Coding Ninjas — inc42.com
- CNEAR Falcon — theprint.in (ANI press release)
- FACE Prep — faceprep.in/for-institutions/pulse
- edumerge — edumerge.com/products/college-erp/placement-management
- 12twenty Agents — highereddive.com (17 Nov 2026)
- APAAR — pib.gov.in factsheet
- DPDP Rules — barandbench.com, mondaq.com, khaitanco.com, bakerbotts.com, livelaw.in
- NIRF framework — nirfindia.org (Engineering framework PDF)
- NAAC DVV example — ivri.nic.in/DVV
- Four-fifths rule — law.cornell.edu/cfr/text/29/1607.4
- NYC LL144 — nyc.gov (DCWP AEDT)
- EU AI Act Digital Omnibus — lewissilkin.com
- Placement data integrity — theleaflet.in, docs.avantifellows.org
- Interview cheating — shrm.org/in; HirePro — hirepro.in
