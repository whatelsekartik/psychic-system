"use client";

/**
 * BriefReady — engine self-test panel.
 * Renders the report produced by runSelfTests() and animates the results in.
 * All green fires the page confetti; any failure is shown with its message so a
 * regression is readable, not just countable.
 */
import { useMemo } from "react";
import { Check, FlaskConical, X } from "lucide-react";
import type { SelfTestReport } from "@/lib/selftest";
import { useCountUp } from "./fx";
import { Chip, cn } from "./ui";

export function SelfTestPanel({
  report,
  onClose,
}: {
  report: SelfTestReport;
  onClose: () => void;
}) {
  const shown = useCountUp(report.passed, 700);
  const allGood = report.failed === 0;

  const rows = useMemo(
    () =>
      report.groups.map((g) => ({
        ...g,
        checks: report.checks.filter((c) => c.group === g.name),
      })),
    [report],
  );

  return (
    <div className="animate-pop thin-scroll max-h-[26vh] overflow-y-auto border-b-[3px] border-ink bg-cream px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="brut-xs flex size-9 items-center justify-center rounded-lg bg-green">
          <FlaskConical size={16} strokeWidth={2.8} />
        </span>
        <h2 className="text-[19px] font-extrabold tracking-tight">Engine self-test</h2>
        <Chip tone={allGood ? "green" : "red"} className="font-mono">
          {shown}/{report.total} passing
        </Chip>
        {allGood ? (
          <Chip tone="white" className="font-mono">
            logic verified in-browser
          </Chip>
        ) : (
          <Chip tone="red" className="font-mono">
            {report.failed} failing
          </Chip>
        )}
        <button
          type="button"
          onClick={onClose}
          className="brut-xs lift press ml-auto flex size-9 items-center justify-center rounded-lg bg-white"
          aria-label="Close self-test panel"
        >
          <X size={16} strokeWidth={3.5} />
        </button>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {rows.map((group, gi) => (
          <section
            key={group.name}
            style={{ animationDelay: `${gi * 60}ms` }}
            className={cn(
              "brut-xs animate-slam-left rounded-xl bg-white p-3",
              group.passed < group.total && "border-red",
            )}
          >
            <div className="flex items-center gap-2">
              <h3 className="font-display text-[13px] uppercase">{group.name}</h3>
              <span className="ml-auto font-mono text-[11.5px] font-bold text-mute">
                {group.passed}/{group.total}
              </span>
            </div>
            <ul className="mt-2 space-y-1.5">
              {group.checks.map((c, i) => (
                <li
                  key={c.name}
                  style={{ animationDelay: `${gi * 60 + i * 35}ms` }}
                  className={cn(
                    "animate-slam-right flex items-start gap-2 rounded-lg border-2 px-2.5 py-1.5",
                    c.passed ? "border-ink/25 bg-green-tint" : "border-ink bg-red text-cream",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full border-2 border-ink",
                      c.passed ? "bg-green" : "bg-cream",
                    )}
                    aria-hidden
                  >
                    {c.passed ? (
                      <Check size={10} strokeWidth={5} />
                    ) : (
                      <X size={10} strokeWidth={5} />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-bold leading-tight">{c.name}</span>
                    <span
                      className={cn(
                        "mt-0.5 block font-mono text-[11px] leading-snug",
                        c.passed ? "text-mute" : "text-cream",
                      )}
                    >
                      {c.detail}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
