"use client";

/**
 * BriefReady — effects.
 * Every effect is flat colour + ink outline, driven by CSS keyframes (see
 * globals.css). All of it is decorative (aria-hidden) and is neutralised by
 * prefers-reduced-motion.
 */
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { cn } from "./ui";

/* ------------------------------------------------------------------ *
 * Count-up
 * ------------------------------------------------------------------ */
export function useCountUp(target: number, ms = 850): number {
  const [value, setValue] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number): void => {
      const p = Math.min(1, (t - start) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = Math.round(a + (target - a) * eased);
      from.current = v;
      setValue(v);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);

  return value;
}

/* ------------------------------------------------------------------ *
 * Readiness ring (SVG, flat)
 * ------------------------------------------------------------------ */
export function Ring({ pct, size = 56 }: { pct: number; size?: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const shown = useCountUp(pct);
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 56 56" className="size-full -rotate-90" aria-hidden>
        <circle cx="28" cy="28" r="22" fill="none" stroke="#fff" strokeWidth="8" />
        <circle
          cx="28"
          cy="28"
          r="22"
          fill="none"
          strokeWidth="8"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{
            stroke: "var(--color-blue)",
            transition: "stroke-dashoffset 900ms cubic-bezier(0.34,1.56,0.64,1)",
          }}
        />
        <circle cx="28" cy="28" r="26" fill="none" stroke="#111" strokeWidth="2.5" />
        <circle cx="28" cy="28" r="18" fill="none" stroke="#111" strokeWidth="2.5" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-display text-[11px] leading-none">
        {shown}%
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ *
 * Mascot — eyes follow the pointer, mouth follows the mood
 * ------------------------------------------------------------------ */
export type Mood = "idle" | "busy" | "happy";

export function Mascot({ mood }: { mood: Mood }) {
  const ref = useRef<SVGSVGElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });

  useEffect(() => {
    let raf = 0;
    const onMove = (e: PointerEvent): void => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const d = Math.hypot(dx, dy) || 1;
        const m = Math.min(1, d / 170);
        setLook({ x: (dx / d) * 3.8 * m, y: (dy / d) * 3.8 * m });
      });
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  const busy = mood === "busy";

  return (
    <svg
      ref={ref}
      viewBox="0 0 72 72"
      className={cn(
        "size-[68px] shrink-0 overflow-visible hover:animate-wiggle",
        busy ? "animate-jelly-loop" : "animate-float-slow",
      )}
      role="img"
      aria-label={busy ? "Mascot, thinking" : "Mascot"}
    >
      {/* antenna */}
      <g className="animate-wiggle-loop" style={{ transformOrigin: "36px 12px" }}>
        <line x1="36" y1="12" x2="36" y2="3" stroke="#111" strokeWidth="3" strokeLinecap="round" />
        <circle cx="36" cy="3" r="4.2" stroke="#111" strokeWidth="2.5" style={{ fill: "var(--color-pink)" }} />
      </g>
      {/* body + hard shadow */}
      <rect x="10" y="14" width="56" height="54" rx="20" fill="#111" />
      <rect
        x="6"
        y="10"
        width="56"
        height="54"
        rx="20"
        stroke="#111"
        strokeWidth="3.5"
        style={{ fill: "var(--color-yellow)" }}
      />
      {/* cheeks */}
      <circle cx="14" cy="47" r="3.6" style={{ fill: "var(--color-pink)" }} />
      <circle cx="54" cy="47" r="3.6" style={{ fill: "var(--color-pink)" }} />
      {/* eyes */}
      {[24, 44].map((cx) => (
        <g key={cx} className="eye">
          <circle cx={cx} cy="33" r="9.5" fill="#fff" stroke="#111" strokeWidth="3" />
          <g className={busy ? "orbit" : undefined}>
            <circle cx={cx + (busy ? 0 : look.x)} cy={33 + (busy ? 0 : look.y)} r="4.6" fill="#111" />
            <circle
              cx={cx + (busy ? 0 : look.x) - 1.6}
              cy={33 + (busy ? 0 : look.y) - 1.7}
              r="1.3"
              fill="#fff"
            />
          </g>
        </g>
      ))}
      {/* mouth */}
      {mood === "happy" ? (
        <g>
          <path d="M26 48 Q34 62 42 48 Z" fill="#111" stroke="#111" strokeWidth="3" strokeLinejoin="round" />
          <path d="M30 54.5 Q34 58.5 38 54.5 Q34 52.5 30 54.5 Z" style={{ fill: "var(--color-pink)" }} />
        </g>
      ) : busy ? (
        <circle cx="34" cy="53" r="4.8" fill="#111" />
      ) : (
        <path d="M27 51 Q34 56 41 51" fill="none" stroke="#111" strokeWidth="3.2" strokeLinecap="round" />
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ *
 * Wordmark with hover letter-wave
 * ------------------------------------------------------------------ */
export function Wordmark() {
  const a = "BRIEF";
  const b = "READY";
  return (
    <span
      className="wordmark inline-flex items-center gap-2 font-display uppercase leading-none tracking-tight"
      aria-label="BriefReady"
    >
      <span aria-hidden className="inline-flex">
        {Array.from(a).map((ch, i) => (
          <span key={i} className="wave-letter inline-block" style={{ "--i": i } as CSSProperties}>
            {ch}
          </span>
        ))}
      </span>
      <span
        aria-hidden
        className="inline-flex -rotate-2 rounded-lg border-[3px] border-ink bg-blue px-2 py-1 text-white shadow-[3px_3px_0_0_var(--color-ink)]"
      >
        {Array.from(b).map((ch, i) => (
          <span key={i} className="wave-letter inline-block" style={{ "--i": i + 5 } as CSSProperties}>
            {ch}
          </span>
        ))}
      </span>
    </span>
  );
}

/** Letters that ripple up and down forever. */
export function WavyText({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      {Array.from(text).map((ch, i) => (
        <span
          key={i}
          aria-hidden
          className="animate-wave inline-block whitespace-pre"
          style={{ animationDelay: `${i * 70}ms` }}
        >
          {ch}
        </span>
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ *
 * Spinning starburst sticker
 * ------------------------------------------------------------------ */
function starPoints(points: number, outer: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
}

const STAR = starPoints(14, 47, 37);

export function Burst({
  children,
  color = "yellow",
  className,
}: {
  children: ReactNode;
  color?: "yellow" | "pink" | "green" | "blue" | "orange" | "lilac";
  className?: string;
}) {
  return (
    // The caller positions it (pass `absolute` / `relative` in className).
    <span className={cn("grid place-items-center", className)} aria-hidden>
      <svg viewBox="0 0 100 100" className="animate-spin-slow absolute inset-0 size-full">
        <polygon
          points={STAR}
          stroke="#111"
          strokeWidth="3.5"
          strokeLinejoin="round"
          style={{ fill: `var(--color-${color})` }}
        />
      </svg>
      <span
        className={cn(
          "relative -rotate-6 text-center font-display text-[10px] uppercase leading-[1.05]",
          color === "blue" ? "text-white" : "text-ink",
        )}
      >
        {children}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ *
 * Marquee ticker
 * ------------------------------------------------------------------ */
export function Ticker({ items }: { items: string[] }) {
  const row = (k: number) => (
    <div key={k} className="flex shrink-0 items-center">
      {items.map((t, i) => (
        <span
          key={i}
          className="flex items-center gap-4 px-4 font-mono text-[12px] font-bold uppercase tracking-[0.16em]"
        >
          <span>{t}</span>
          <span className="text-pink" aria-hidden>
            ★
          </span>
        </span>
      ))}
    </div>
  );
  return (
    <div
      className="group relative z-20 shrink-0 overflow-hidden border-b-[3px] border-ink bg-green py-1.5 text-ink"
      aria-label="BriefReady status ticker"
    >
      <div className="animate-marquee flex w-max group-hover:[animation-play-state:paused]">
        {[0, 1, 2, 3].map(row)}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Backdrop: dark dot grid + drifting flat sticker shapes
 * ------------------------------------------------------------------ */
export function Backdrop() {
  // sticker edges are bone on the dark canvas so the shapes read as die-cuts
  const edge = { stroke: "#f1ede2", strokeWidth: 5, strokeLinejoin: "round" as const };
  return (
    <div aria-hidden className="dots-bg pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <svg className="animate-bg-a absolute -left-5 top-[34%] size-28" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="42" {...edge} style={{ fill: "var(--color-yellow)" }} />
      </svg>
      <svg className="animate-bg-b absolute -right-4 top-[22%] size-24" viewBox="0 0 100 100">
        <rect x="12" y="12" width="76" height="76" rx="10" {...edge} style={{ fill: "var(--color-blue)" }} />
      </svg>
      <svg className="animate-bg-b absolute -bottom-6 left-[18%] size-28" viewBox="0 0 100 100">
        <polygon points="50,8 94,90 6,90" {...edge} style={{ fill: "var(--color-green)" }} />
      </svg>
      <svg className="animate-bg-a absolute -bottom-5 right-[14%] size-24" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="34" {...edge} fill="none" strokeWidth={16} style={{ stroke: "var(--color-pink)" }} />
        <circle cx="50" cy="50" r="42" {...edge} fill="none" />
      </svg>
      <svg className="animate-bg-c absolute right-[38%] top-[-34px] size-24" viewBox="0 0 100 100">
        <polygon points={STAR} {...edge} style={{ fill: "var(--color-lilac)" }} />
      </svg>
      <svg className="animate-bg-b absolute left-[44%] top-[62%] size-24" viewBox="0 0 100 100">
        <path
          d="M6 50 Q20 20 34 50 T62 50 T90 50"
          fill="none"
          strokeLinecap="round"
          strokeWidth={9}
          style={{ stroke: "var(--color-orange)" }}
        />
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Full-screen confetti (flat, outlined pieces)
 * ------------------------------------------------------------------ */
const CONFETTI_COLORS = ["blue", "yellow", "green", "pink", "orange", "lilac", "ink"] as const;

const PIECES = Array.from({ length: 64 }, (_, i) => {
  const angle = (((i * 137.508) % 360) * Math.PI) / 180;
  const speed = 170 + ((i * 53) % 300);
  return {
    dx: Math.round(Math.cos(angle) * speed),
    dy: Math.round(Math.sin(angle) * speed * 0.8 - 150),
    rot: ((i * 97) % 900) - 450,
    w: 9 + ((i * 7) % 9),
    h: i % 3 === 0 ? 20 : 9 + ((i * 5) % 9),
    round: i % 4 === 0,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    delay: (i % 9) * 18,
  };
});

export function ConfettiBurst({ burst }: { burst: number }) {
  const [live, setLive] = useState(0);

  useEffect(() => {
    if (!burst) return;
    const show = window.setTimeout(() => setLive(burst), 0);
    const t = window.setTimeout(() => setLive(0), 3100);
    return () => { window.clearTimeout(show); window.clearTimeout(t); };
  }, [burst]);

  if (!live) return null;
  return (
    <div
      key={live}
      className="pointer-events-none fixed inset-0 z-[80] overflow-hidden"
      aria-hidden
    >
      {PIECES.map((p, i) => (
        <span
          key={i}
          className="confetti-piece"
          style={
            {
              "--dx": `${p.dx}px`,
              "--dy": `${p.dy}px`,
              "--rot": `${p.rot}deg`,
              width: p.w,
              height: p.h,
              borderRadius: p.round ? "999px" : "3px",
              backgroundColor: `var(--color-${p.color})`,
              animationDelay: `${p.delay}ms`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Click sparks — a tiny pop wherever a control is pressed
 * ------------------------------------------------------------------ */
const SPARKS = Array.from({ length: 9 }, (_, i) => {
  const a = (i / 9) * Math.PI * 2;
  const d = 26 + (i % 3) * 10;
  return {
    dx: Math.round(Math.cos(a) * d),
    dy: Math.round(Math.sin(a) * d),
    color: CONFETTI_COLORS[i % 6],
    round: i % 2 === 0,
  };
});

export function ClickSparks() {
  const [sparks, setSparks] = useState<{ id: number; x: number; y: number }[]>([]);

  useEffect(() => {
    let id = 0;
    const onDown = (e: PointerEvent): void => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("button, [role=tab], select, mark, a")) return;
      id += 1;
      const n = id;
      setSparks((s) => [...s.slice(-5), { id: n, x: e.clientX, y: e.clientY }]);
      window.setTimeout(() => setSparks((s) => s.filter((p) => p.id !== n)), 700);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-[85]" aria-hidden>
      {sparks.map((s) => (
        <span key={s.id} className="absolute" style={{ left: s.x, top: s.y }}>
          {SPARKS.map((p, i) => (
            <i
              key={i}
              className="spark"
              style={
                {
                  "--dx": `${p.dx}px`,
                  "--dy": `${p.dy}px`,
                  backgroundColor: `var(--color-${p.color})`,
                  borderRadius: p.round ? "999px" : "2px",
                } as CSSProperties
              }
            />
          ))}
        </span>
      ))}
    </div>
  );
}
