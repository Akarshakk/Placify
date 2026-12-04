"use client";
// Landing-page motion. ScrollSmoother gives the page its weight; ScrollTrigger drives each moment:
// hero lines rise, the photo window opens to full bleed, statement words fill in as you read
// (with a highlighter on key phrases), the platform cards slide sideways, the collage drifts at
// different depths, and the quotes stack. Under prefers-reduced-motion none of it runs and the page
// is plain and fully visible. Wide-only effects (sideways track, quote stack) fall back to lists on phones.
import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { CampusSyncMark } from "@/components/brand";
import s from "./landing-intro.module.css";

gsap.registerPlugin(useGSAP, ScrollTrigger, ScrollSmoother, SplitText);

// Module scope: the intro plays once per full page load, not again when you come back to "/" inside the app.
let introPlayed = false;

// The intro: a wobbling navy blob grows, loops draw through it while a counter runs to 100, the
// counter gives way to the mark, the blob swells to fill the screen, and the sheet lifts off the page.
function runIntro(intro: HTMLElement, smoother: ScrollSmoother, hero: gsap.core.Timeline, q: (sel: string) => Element[]) {
  const blob = q("[data-intro-blob]")[0] as HTMLElement;
  const countEl = q("[data-intro-count]")[0] as HTMLElement;
  const mark = q("[data-intro-mark]")[0];
  const ringsSvg = q("[data-intro-rings]")[0];
  const rings = q("[data-intro-rings] path");

  smoother.paused(true);
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  smoother.scrollTop(0);

  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();

  // Corner by corner (horizontal + vertical radius each) so the blob stays organic while it wobbles.
  gsap.set(blob, {
    borderTopLeftRadius: "38% 41%",
    borderTopRightRadius: "62% 44%",
    borderBottomRightRadius: "63% 56%",
    borderBottomLeftRadius: "37% 59%",
  });
  const wobble = gsap.to(blob, {
    borderTopLeftRadius: "64% 58%",
    borderTopRightRadius: "36% 34%",
    borderBottomRightRadius: "32% 66%",
    borderBottomLeftRadius: "68% 42%",
    duration: 1.1,
    ease: "sine.inOut",
    repeat: -1,
    yoyo: true,
  });
  // Big enough that even the wobbling shape covers every corner.
  const coverScale = () => (Math.hypot(window.innerWidth, window.innerHeight) / blob.offsetWidth) * 1.35;
  const counter = { v: 0 };

  // Phase 2 (built paused): counter out, mark in, swell, lift. Starts once phase 1 is done and fonts are in.
  const reveal = gsap.timeline({ paused: true });
  const spin = gsap.fromTo(ringsSvg, { rotate: -20 }, { rotate: 40, duration: 4, ease: "none" });
  const grow = gsap.timeline({ onComplete: () => void fontsReady.then(() => reveal.play()) });
  grow.fromTo(blob, { scale: 0, rotate: -30, autoAlpha: 1 }, { scale: 1, rotate: 0, duration: 1.1, ease: "expo.out" }, 0)
    .to(rings, { strokeDashoffset: 0, duration: 1.3, stagger: 0.14, ease: "power2.inOut" }, 0.3)
    .to(
      counter,
      {
        v: 100,
        duration: 1.5,
        ease: "power2.inOut",
        onUpdate: () => {
          countEl.textContent = String(Math.round(counter.v));
        },
      },
      0.2,
    );

  reveal
    .to(countEl, { yPercent: -115, duration: 0.45, ease: "power3.in" }, 0.1)
    .fromTo(mark, { yPercent: 60, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.55, ease: "power3.out" })
    .to(rings, { strokeDashoffset: -105, duration: 0.6, stagger: 0.06, ease: "power2.in" }, "<")
    .to(blob, { scale: coverScale, rotate: 12, duration: 0.95, ease: "expo.inOut" }, "+=0.1")
    .to(mark, { scale: 0.7, autoAlpha: 0, duration: 0.35, ease: "power2.in" }, "<")
    // The sheet lifts away with a curved trailing edge; the page rises a little to meet it.
    .fromTo(
      intro,
      { borderBottomLeftRadius: "50% 0vh", borderBottomRightRadius: "50% 0vh" },
      { yPercent: -100, borderBottomLeftRadius: "50% 22vh", borderBottomRightRadius: "50% 22vh", duration: 1.05, ease: "expo.inOut" },
      "-=0.1",
    )
    .from(q("[data-hero]"), { y: 120, duration: 1.2, ease: "expo.out" }, "-=0.55")
    .from(q("[data-header] > div"), { y: -24, autoAlpha: 0, duration: 0.8, ease: "power3.out" }, "<0.2")
    .add(() => void hero.play(), "<-0.1")
    .add(() => {
      introPlayed = true; // set on completion, so a dev Strict Mode double-mount still plays it
      wobble.kill();
      spin.kill();
      gsap.set(intro, { display: "none" });
      smoother.paused(false);
    });
}

export default function LandingMotion({ header, children }: { header: ReactNode; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const el = root.current!;
      const q = gsap.utils.selector(el);
      const html = document.documentElement;
      const prevBehavior = html.style.scrollBehavior;
      html.style.scrollBehavior = "auto"; // CSS smooth scrolling fights ScrollSmoother

      // Header: gains a backdrop once you leave the top, hides while scrolling down, returns on the way up.
      const headerEl = q("[data-header]")[0] as HTMLElement | undefined;
      if (headerEl) {
        ScrollTrigger.create({
          start: 0,
          end: "max",
          onUpdate: (self) => {
            const y = self.scroll();
            headerEl.dataset.scrolled = String(y > 24);
            headerEl.dataset.hidden = String(self.direction === 1 && y > 480);
          },
        });
      }

      const mm = gsap.matchMedia();
      mm.add(
        { motion: "(prefers-reduced-motion: no-preference)", wide: "(min-width: 900px)" },
        (ctx) => {
          const { motion, wide } = ctx.conditions as { motion: boolean; wide: boolean };

          const intro = q("[data-intro]")[0] as HTMLElement | undefined;
          const playIntro = motion && !introPlayed && !!intro && getComputedStyle(intro).visibility !== "hidden";
          if (intro && !playIntro) gsap.set(intro, { display: "none" });

          if (!motion) {
            gsap.set(q("[data-highlight] mark"), { backgroundSize: "100% 42%" });
            return;
          }

          const smoother = ScrollSmoother.create({
            wrapper: q("[data-smooth-wrapper]")[0],
            content: q("[data-smooth-content]")[0],
            smooth: 1.15,
            smoothTouch: 0.1,
            effects: true,
          });

          // In-page links glide instead of jumping.
          const onClick = (e: MouseEvent) => {
            const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
            const target = a && document.querySelector(a.getAttribute("href")!);
            if (!target) return;
            e.preventDefault();
            smoother.scrollTo(target, true, "top 72px");
          };
          el.addEventListener("click", onClick);

          // ── Hero: lines rise out of their masks, then copy and buttons. Held until the intro lifts.
          const hero = gsap
            .timeline({ paused: true, defaults: { ease: "power4.out" } })
            .from(q("[data-hero-line]"), { yPercent: 115, duration: 1.25, stagger: 0.14 }, 0.1)
            .from(q("[data-hero-fade]"), { y: 22, autoAlpha: 0, duration: 0.9, stagger: 0.1 }, 0.7);

          if (playIntro && intro) {
            runIntro(intro, smoother, hero, q);
          } else {
            hero.play();
          }

          // ── Photo window: opens from a rounded frame to full bleed as it reaches the top.
          const inset = wide ? "0% 12% 0% 12%" : "0% 5% 0% 5%";
          const windowTrigger = { trigger: q("[data-window]")[0], start: "top 92%", end: "top 8%", scrub: true };
          gsap.fromTo(q("[data-window-frame]"), { clipPath: `inset(${inset} round 28px)` }, { clipPath: "inset(0% 0% 0% 0% round 0px)", ease: "none", scrollTrigger: windowTrigger });
          gsap.fromTo(q("[data-window-img]"), { scale: 1.2 }, { scale: 1, ease: "none", scrollTrigger: windowTrigger });
          gsap.from(q("[data-pillar]"), {
            y: 70,
            autoAlpha: 0,
            duration: 1,
            stagger: 0.09,
            ease: "power3.out",
            scrollTrigger: { trigger: q("[data-pillars]")[0], start: "top 88%" },
          });

          // ── Headings: lines rise into view once.
          q("[data-reveal]").forEach((h) => {
            SplitText.create(h, {
              type: "lines",
              mask: "lines",
              autoSplit: true,
              onSplit: (self) =>
                gsap.from(self.lines, {
                  yPercent: 110,
                  duration: 1,
                  stagger: 0.12,
                  ease: "power4.out",
                  scrollTrigger: { trigger: h, start: "top 86%" },
                }),
            });
          });

          // ── Read-along: each word fills in as the paragraph scrolls past; marks get a highlighter stroke.
          q("[data-highlight]").forEach((p) => {
            SplitText.create(p, {
              type: "words",
              autoSplit: true,
              onSplit: (self) =>
                gsap.fromTo(
                  self.words,
                  { opacity: 0.14 },
                  { opacity: 1, ease: "none", stagger: 0.1, scrollTrigger: { trigger: p, start: "top 82%", end: "bottom 48%", scrub: true } },
                ),
            });
            p.querySelectorAll("mark").forEach((m) => {
              gsap.to(m, {
                backgroundSize: "100% 42%",
                ease: "none",
                scrollTrigger: { trigger: m, start: "top 70%", end: "top 50%", scrub: true },
              });
            });
          });

          q("[data-fade]").forEach((f) => {
            gsap.from(f, { y: 24, autoAlpha: 0, duration: 0.9, ease: "power3.out", scrollTrigger: { trigger: f, start: "top 92%" } });
          });

          // ── Platform: the cards slide sideways while the section is pinned (wide screens).
          if (wide) {
            const track = q("[data-track]")[0];
            const inner = q("[data-track-inner]")[0] as HTMLElement;
            const distance = () => Math.max(0, inner.scrollWidth - window.innerWidth);
            gsap.to(inner, {
              x: () => -distance(),
              ease: "none",
              scrollTrigger: { trigger: track, start: "top top", end: () => `+=${distance()}`, pin: true, scrub: 0.8, invalidateOnRefresh: true },
            });
          } else {
            gsap.from(q("[data-track-inner] > li"), {
              y: 50,
              autoAlpha: 0,
              duration: 0.9,
              stagger: 0.1,
              ease: "power3.out",
              scrollTrigger: { trigger: q("[data-track]")[0], start: "top 80%" },
            });
          }

          // ── Numbers count up once.
          q("[data-count]").forEach((node) => {
            const target = Number(node.dataset.count);
            const decimals = (node.dataset.count?.split(".")[1] ?? "").length;
            const suffix = node.dataset.suffix ?? "";
            const state = { v: 0 };
            node.textContent = `${(0).toFixed(decimals)}${suffix}`;
            gsap.to(state, {
              v: target,
              duration: 1.8,
              ease: "power2.out",
              scrollTrigger: { trigger: node, start: "top 88%" },
              onUpdate: () => {
                node.textContent = `${state.v.toFixed(decimals)}${suffix}`;
              },
            });
          });
          gsap.from(q("[data-stat]"), {
            y: 30,
            autoAlpha: 0,
            duration: 0.9,
            stagger: 0.08,
            ease: "power3.out",
            scrollTrigger: { trigger: q("[data-stat]")[0], start: "top 90%" },
          });

          // ── Collage: each photo unveils upward (its drift comes from data-speed).
          q("[data-clip]").forEach((f, i) => {
            gsap.fromTo(
              f,
              { clipPath: "inset(100% 0% 0% 0% round 22px)" },
              {
                clipPath: "inset(0% 0% 0% 0% round 22px)",
                duration: 1.1,
                delay: (i % 2) * 0.12,
                ease: "power4.out",
                scrollTrigger: { trigger: f, start: "top 90%" },
              },
            );
          });

          // ── Voices: each quote rises over the last while the section is pinned (wide screens).
          const wrap = q("[data-stack]")[0] as HTMLElement;
          const cards = q("[data-card]");
          if (wide && cards.length > 1) {
            wrap.dataset.stacked = "true";
            gsap.set(cards.slice(1), { yPercent: 125 });
            const tl = gsap.timeline({
              defaults: { ease: "none" },
              scrollTrigger: { trigger: wrap, start: "top top", end: `+=${(cards.length - 1) * 75}%`, pin: true, scrub: 0.8 },
            });
            cards.slice(1).forEach((card, i) => {
              tl.to(card, { yPercent: 0, y: (i + 1) * 14 }).to(cards[i], { scale: 0.94, filter: "brightness(0.82)" }, "<");
            });
          } else {
            gsap.from(cards, { y: 50, autoAlpha: 0, duration: 0.9, stagger: 0.12, ease: "power3.out", scrollTrigger: { trigger: wrap, start: "top 80%" } });
          }

          // ── Closing call grows to full size as it arrives.
          gsap.fromTo(
            q("[data-cta]"),
            { scale: 0.9, borderRadius: 56 },
            { scale: 1, borderRadius: 36, ease: "none", scrollTrigger: { trigger: q("[data-cta]")[0], start: "top bottom", end: "center 60%", scrub: true } },
          );

          return () => {
            el.removeEventListener("click", onClick);
            smoother.kill();
            if (wrap) delete wrap.dataset.stacked;
          };
        },
      );

      return () => {
        html.style.scrollBehavior = prevBehavior;
      };
    },
    { scope: root },
  );

  return (
    <div ref={root}>
      <div className={s.intro} data-intro aria-hidden="true">
        <div className={s.blob} data-intro-blob>
          <span className={s.countMask}>
            <span className={s.count} data-intro-count>
              0
            </span>
          </span>
          <span className={s.mark} data-intro-mark>
            <CampusSyncMark size={128} tone="light" />
          </span>
          <svg className={s.rings} viewBox="0 0 200 200" data-intro-rings>
            <path pathLength={100} d="M30 78 C 52 30, 138 18, 172 60 S 186 148, 126 178" />
            <path pathLength={100} d="M156 148 C 124 180, 60 174, 42 130 S 54 48, 106 40 S 170 62, 162 106" />
            <path pathLength={100} d="M70 96 C 74 66, 126 58, 138 90 S 124 144, 88 136" />
          </svg>
        </div>
      </div>
      {header}
      <div data-smooth-wrapper>
        <div data-smooth-content>{children}</div>
      </div>
    </div>
  );
}
