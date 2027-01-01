"use client";

/**
 * BriefReady — keyboard shortcut sheet.
 * A brutalist modal listing every shortcut. Esc or the backdrop closes it.
 */
import { useEffect } from "react";
import { Keyboard, X } from "lucide-react";
import { Btn, Kbd } from "./ui";

export interface ShortcutRow {
  keys: string[];
  action: string;
}

export const SHORTCUTS: ShortcutRow[] = [
  { keys: ["⌘/Ctrl", "K"], action: "Go anywhere (command palette)" },
  { keys: ["A"], action: "Analyze the request" },
  { keys: ["R"], action: "Run the reply loop" },
  { keys: ["C"], action: "Copy the 5 top questions" },
  { keys: ["B"], action: "Copy the whole brief as Markdown" },
  { keys: ["1", "2", "3", "4"], action: "Brief · Conflicts · Checklist · Questions" },
  { keys: ["L"], action: "Toggle the change log" },
  { keys: ["T"], action: "Run the engine self-test" },
  { keys: ["M"], action: "Toggle animations" },
  { keys: ["?"], action: "Open this sheet" },
  { keys: ["Esc"], action: "Close overlays" },
];

export function ShortcutsOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="glass-scrim fixed inset-0 z-[95] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-dialog brut animate-pop-rot w-full max-w-lg overflow-hidden rounded-2xl">
        <header className="flex items-center gap-3 border-b border-line bg-yellow px-4 py-2.5">
          <Keyboard size={18} strokeWidth={3} aria-hidden />
          <h2 className="font-display text-[15px] uppercase">Keyboard shortcuts</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcut sheet"
            className="brut-xs press lift ml-auto flex size-9 items-center justify-center rounded-lg bg-white"
          >
            <X size={16} strokeWidth={3.5} />
          </button>
        </header>

        <ul className="divide-y-[3px] divide-dotted divide-ink/40">
          {SHORTCUTS.map((s) => (
            <li key={s.action} className="flex items-center gap-3 px-4 py-2.5">
              <span className="flex shrink-0 gap-1.5">
                {s.keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </span>
              <span className="text-[15px] font-bold">{s.action}</span>
            </li>
          ))}
        </ul>

        <footer className="flex items-center gap-3 border-t border-line bg-cream px-4 py-3">
          <p className="text-[13.5px] font-semibold text-mute">
            Shortcuts pause while you&apos;re typing in a box.
          </p>
          <Btn tone="blue" className="ml-auto" onClick={onClose}>
            Got it
          </Btn>
        </footer>
      </div>
    </div>
  );
}
