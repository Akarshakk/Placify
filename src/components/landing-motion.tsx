"use client";
// The landing page's motion: smooth scrolling, one hero entrance, and a few scroll reveals.
// Under prefers-reduced-motion all of it is skipped, smoothing included.
import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger, ScrollSmoother);

type Props = { header: ReactNode; children: ReactNode; className?: string };

export default function LandingMotion({ header, children, className }: Props) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const html = document.documentElement;
      const prevBehavior = html.style.scrollBehavior;
      html.style.scrollBehavior = "auto"; // ScrollSmoother does the easing; native smooth scroll would fight it.

      // Header gains a soft shadow once the page has moved.
      const headerEl = root.current?.querySelector<HTMLElement>("[data-header]");
      ScrollTrigger.create({
        start: 8,
        end: "max",
        onToggle: (self) => headerEl?.setAttribute("data-scrolled", String(self.isActive)),
      });

      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const smoother = ScrollSmoother.create({
          wrapper: "[data-smooth-wrapper]",
          content: "[data-smooth-content]",
          smooth: 1.1,
          smoothTouch: 0.1,
          effects: true,
        });

        // In-page links go through the smoother, landing just below the fixed header.
        const rootEl = root.current;
        const onClick = (e: MouseEvent) => {
          const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
          const id = a?.getAttribute("href");
          const target = id && id.length > 1 ? document.querySelector(id) : null;
          if (!target) return;
          e.preventDefault();
          smoother.scrollTo(target, true, "top 96px");
        };
        rootEl?.addEventListener("click", onClick);

        // Hero: photo settles, headline lines rise out of their masks, then copy, buttons and the strip.
        const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
        tl.set("[data-hero]", { autoAlpha: 1 })
          .from("[data-hero-photo]", { scale: 1.14, duration: 2.2, ease: "power2.out" }, 0)
          .from("[data-hero-line]", { yPercent: 110, duration: 1.1, stagger: 0.12 }, 0.15)
          .from("[data-hero-fade]", { y: 18, autoAlpha: 0, duration: 0.8, stagger: 0.1 }, 0.7)
          .from("[data-pillars] li", { y: 44, autoAlpha: 0, duration: 0.9, stagger: 0.08 }, 0.85);

        // Hero on scroll: the photo drifts slower than the page and the copy eases back.
        const heroScroll = { trigger: "[data-hero-section]", start: "top top", end: "bottom top", scrub: true };
        gsap.to("[data-hero-media]", { yPercent: 16, ease: "none", scrollTrigger: heroScroll });
        gsap.to("[data-hero-copy]", { y: -70, opacity: 0.2, ease: "none", scrollTrigger: { ...heroScroll } });

        // Section copy rises in once.
        gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
          gsap.from(el.children, {
            y: 34,
            autoAlpha: 0,
            duration: 0.9,
            stagger: 0.09,
            ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 82%", once: true },
          });
        });

        // Card groups come in one after another.
        gsap.utils.toArray<HTMLElement>("[data-stagger]").forEach((el) => {
          gsap.from(el.children, {
            y: 40,
            autoAlpha: 0,
            duration: 0.85,
            stagger: 0.1,
            ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 84%", once: true },
          });
        });

        // Stats bento: tiles rise, then each picture draws itself: dots fill, rounds extend,
        // the meter runs up to the four-fifths line, and the audit chain links block by block.
        gsap
          .timeline({ scrollTrigger: { trigger: "[data-bento]", start: "top 80%", once: true } })
          .from("[data-bento] > li", { y: 40, autoAlpha: 0, duration: 0.8, stagger: 0.08, ease: "power3.out" })
          .from("[data-dots] i", { scale: 0, duration: 0.35, stagger: 0.008, ease: "back.out(2.4)" }, 0.3)
          .from("[data-rounds] i", { scaleX: 0, transformOrigin: "left", duration: 0.5, stagger: 0.22 }, 0.45)
          .from("[data-meter]", { scaleX: 0, transformOrigin: "left", duration: 1.2, ease: "power3.out" }, 0.55)
          .from("[data-chain] i", { autoAlpha: 0, x: -10, duration: 0.35, stagger: 0.12 }, 0.6);

        // Stats: count up once when the band scrolls into view.
        gsap.utils.toArray<HTMLElement>("[data-count]").forEach((el) => {
          const target = Number(el.dataset.count);
          const decimals = (el.dataset.count?.split(".")[1] ?? "").length;
          const suffix = el.dataset.suffix ?? "";
          const state = { v: 0 };
          el.textContent = `${(0).toFixed(decimals)}${suffix}`;
          gsap.to(state, {
            v: target,
            duration: 1.6,
            ease: "power2.out",
            scrollTrigger: { trigger: el, start: "top 88%", once: true },
            onUpdate: () => {
              el.textContent = `${state.v.toFixed(decimals)}${suffix}`;
            },
          });
        });

        // Photo grid: frames unveil upward, and each image drifts inside its frame while scrolling.
        gsap.from("[data-frame]", {
          clipPath: "inset(100% 0% 0% 0%)",
          duration: 1.2,
          stagger: 0.12,
          ease: "expo.out",
          scrollTrigger: { trigger: "[data-gallery]", start: "top 78%", once: true },
        });
        gsap.utils.toArray<HTMLElement>("[data-parallax]").forEach((img) => {
          gsap.fromTo(
            img,
            { yPercent: -7 },
            {
              yPercent: 7,
              ease: "none",
              scrollTrigger: { trigger: img.parentElement, start: "top bottom", end: "bottom top", scrub: true },
            },
          );
        });

        return () => {
          rootEl?.removeEventListener("click", onClick);
          smoother.kill();
        };
      });

      mm.add("(prefers-reduced-motion: reduce)", () => {
        gsap.set("[data-hero]", { autoAlpha: 1 });
      });

      return () => {
        html.style.scrollBehavior = prevBehavior;
      };
    },
    { scope: root },
  );

  return (
    <div ref={root} className={className}>
      {header}
      <div data-smooth-wrapper>
        <div data-smooth-content>{children}</div>
      </div>
    </div>
  );
}
