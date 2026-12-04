"use client";
// The landing page's motion, kept small on purpose: one hero entrance, a stat count-up,
// and a gentle parallax on the photo grid. Everything is skipped under prefers-reduced-motion.
import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export default function LandingMotion({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // Hero: photo settles, headline lines rise out of their masks, then copy, buttons and the strip.
        const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
        tl.set("[data-hero]", { autoAlpha: 1 })
          .from("[data-hero-photo]", { scale: 1.12, duration: 2.2, ease: "power2.out" }, 0)
          .from("[data-hero-line]", { yPercent: 110, duration: 1.05, stagger: 0.12 }, 0.15)
          .from("[data-hero-fade]", { y: 18, autoAlpha: 0, duration: 0.8, stagger: 0.1 }, 0.65)
          .from("[data-pillars]", { y: 40, autoAlpha: 0, duration: 0.9 }, 0.85);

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
            scrollTrigger: { trigger: el, start: "top 85%", once: true },
            onUpdate: () => {
              el.textContent = `${state.v.toFixed(decimals)}${suffix}`;
            },
          });
        });

        // Photo grid: each image drifts slightly inside its frame while scrolling.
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
      });

      mm.add("(prefers-reduced-motion: reduce)", () => {
        gsap.set("[data-hero]", { autoAlpha: 1 });
      });
    },
    { scope: root },
  );

  return <div ref={root}>{children}</div>;
}
