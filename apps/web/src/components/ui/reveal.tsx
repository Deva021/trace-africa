"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

export interface RevealProps extends React.HTMLAttributes<HTMLDivElement> {
  delayMs?: number;
  distance?: number;
}

/**
 * Scroll-triggered subtle reveal inspired by editorial SaaS transitions.
 * Uses direct DOM transition on below-the-fold elements without React state
 * updates in effects, ensuring zero hydration mismatch and full accessibility
 * when prefers-reduced-motion is enabled.
 */
export function Reveal({
  children,
  className,
  delayMs = 0,
  distance = 14,
  ...props
}: RevealProps) {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced || typeof IntersectionObserver === "undefined") {
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.94) {
      return;
    }

    el.style.opacity = "0";
    el.style.transform = `translate3d(0, ${distance}px, 0)`;

    const reveal = () => {
      el.style.transition = `opacity 520ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, transform 520ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms`;
      el.style.opacity = "1";
      el.style.transform = "translate3d(0, 0, 0)";
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            requestAnimationFrame(reveal);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.05, rootMargin: "0px 0px -24px 0px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [delayMs, distance]);

  return (
    <div ref={ref} className={cn(className)} {...props}>
      {children}
    </div>
  );
}
