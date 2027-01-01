/**
 * BriefReady — flat pop-art primitives.
 * Solid colours, ink outlines, hard offset shadows. No gradients, no blur.
 * Label meaning is carried by colour AND border style (solid / dashed / dotted)
 * AND text, so nothing depends on hue alone.
 */
import type { ReactNode } from "react";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export interface SourceMeta {
  mode: string;
  model: string;
  note?: string;
}

export interface ReplyMeta {
  upgraded: number;
  added: number;
  resolved: number;
  mode: string;
  model: string;
  note?: string;
}

export type Tone =
  | "blue"
  | "yellow"
  | "green"
  | "pink"
  | "orange"
  | "lilac"
  | "red"
  | "white"
  | "ink"
  | "cream";

/** Solid fills paired with a text colour that passes contrast on them. */
export const SOLID: Record<Tone, string> = {
  blue: "bg-blue text-white",
  yellow: "bg-yellow text-ink",
  green: "bg-green text-ink",
  pink: "bg-pink text-ink",
  orange: "bg-orange text-ink",
  lilac: "bg-lilac text-ink",
  red: "bg-red text-ink",
  white: "bg-white text-ink",
  ink: "bg-ink text-cream",
  cream: "bg-cream text-ink",
};

/* ------------------------------------------------------------------ *
 * Section heading
 * ------------------------------------------------------------------ */
export function SectionHead({
  icon,
  title,
  right,
  tone = "yellow",
  className,
}: {
  icon?: ReactNode;
  title: string;
  right?: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      {icon ? (
        <span
          className={cn(
            "brut-xs animate-float-slow flex size-10 shrink-0 -rotate-3 items-center justify-center rounded-xl",
            SOLID[tone],
          )}
        >
          {icon}
        </span>
      ) : null}
      <h2 className="text-[22px] font-extrabold leading-none tracking-tight">{title}</h2>
      {right ? (
        <span className="ml-auto rounded-full border-[2.5px] border-ink bg-white px-3 py-1 font-mono text-[12px] font-bold">
          {right}
        </span>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Buttons
 * ------------------------------------------------------------------ */
export function Btn({
  children,
  onClick,
  tone = "white",
  disabled,
  className,
  title,
  wiggle,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: Tone;
  disabled?: boolean;
  className?: string;
  title?: string;
  /** Periodically wiggles to say "press me". */
  wiggle?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "brut-sm lift press inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-[13px] font-extrabold uppercase tracking-wide",
        SOLID[tone],
        !disabled && wiggle && "animate-wiggle-loop",
        !disabled && "hover:animate-wiggle",
        disabled && "cursor-not-allowed opacity-45",
        className,
      )}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ *
 * Chips
 * ------------------------------------------------------------------ */
export function Chip({
  children,
  tone = "white",
  className,
  title,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border-2 border-ink px-2.5 py-[3px] font-mono text-[11px] font-bold uppercase leading-none tracking-wide",
        SOLID[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ *
 * Tabs
 * ------------------------------------------------------------------ */
export function TabPill({
  active,
  onClick,
  icon,
  children,
  count,
  tone = "blue",
  controls,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
  count?: number;
  tone?: Tone;
  /** id of the tabpanel this tab controls. */
  controls?: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls={controls}
      onClick={onClick}
      className={cn(
        "brut-xs lift press relative inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[13.5px] font-extrabold",
        active ? cn(SOLID[tone], "animate-jelly -rotate-1") : "bg-white text-ink hover:animate-wiggle",
      )}
    >
      <span aria-hidden>{icon}</span>
      <span>{children}</span>
      {typeof count === "number" && count > 0 ? (
        <span className="rounded-full border-2 border-ink bg-white px-1.5 py-px font-mono text-[11px] font-bold leading-tight text-ink">
          {count}
        </span>
      ) : null}
    </button>
  );
}

/** Key cap for keyboard shortcuts. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-[1.9rem] items-center justify-center rounded-md border-2 border-ink bg-cream px-1.5 py-0.5 font-mono text-[11.5px] font-bold shadow-[2px_2px_0_0_var(--color-ink)]">
      {children}
    </kbd>
  );
}

/** Square numbered badge used on questions. */
export function NumBubble({ n, tone = "blue" }: { n: number; tone?: Tone }) {
  return (
    <span
      className={cn(
        "brut-xs flex size-10 shrink-0 items-center justify-center rounded-lg font-display text-[16px]",
        n % 2 === 0 ? "rotate-6" : "-rotate-6",
        SOLID[tone],
      )}
    >
      {n}
    </span>
  );
}
