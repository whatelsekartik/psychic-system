"use client";

import {
  Check,
  ChevronDown,
  CircleHelp,
  ClipboardCheck,
  Copy,
  ListChecks,
  MessageCircle,
  Pencil,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  Brief,
  BriefPoint,
  ConflictItem,
  GapLabel,
  PointType,
  RankedQuestion,
} from "@/lib/types";
import { useCountUp } from "./fx";
import { Btn, Chip, NumBubble, SOLID, SectionHead, TabPill, cn, type Tone } from "./ui";

type Tab = "brief" | "conflicts" | "checklist" | "questions";

interface BriefColumnProps {
  brief: Brief;
  tab: Tab;
  setTab: (t: Tab) => void;
  activePointId: string | null;
  onHoverPoint: (id: string | null) => void;
  onSelectPoint: (id: string | null) => void;
  onUpdatePoint: (id: string, patch: Partial<BriefPoint>) => void;
  onResolveConflict: (id: string) => void;
  checked: string[];
  onToggleChecked: (id: string) => void;
  ranked: RankedQuestion[];
  onCopyQuestions: () => void;
  copied: boolean;
}

const LABELS: GapLabel[] = ["Confirmed", "Unclear", "Missing"];

const TYPE_EMOJI: Record<PointType, string> = {
  deliverable: "📦",
  feature: "✨",
  constraint: "🚧",
  date: "📅",
  budget: "💰",
  responsibility: "🙋",
  content: "🖼️",
};

/** Flat tints for the card body; border style repeats the meaning. */
const CARD_TONE: Record<GapLabel, string> = {
  Confirmed: "bg-white",
  Unclear: "bg-white border-l-[#b18d50]",
  Missing: "bg-white border-l-[#bd7769]",
};

const LABEL_SOLID: Record<GapLabel, string> = {
  Confirmed: SOLID.green,
  Unclear: SOLID.yellow,
  Missing: SOLID.pink,
};

/* ------------------------------------------------------------------ *
 * Auto-growing inline editor
 * ------------------------------------------------------------------ */

function AutoTextarea({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <div className="group/edit relative mt-3">
      <textarea
        ref={ref}
        value={value}
        aria-label={label}
        title="Click to edit"
        rows={1}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        className="-ml-2 block w-[calc(100%+0.5rem)] resize-none overflow-hidden rounded-lg border border-transparent bg-transparent px-2 py-1 pr-9 text-[16px] font-semibold leading-snug tracking-tight outline-none transition-colors hover:border-line hover:bg-white focus:border-line focus:bg-white shadow-none"
      />
      <Pencil
        size={14}
        strokeWidth={2.8}
        className="pointer-events-none absolute right-3 top-3 opacity-0 transition-opacity group-hover/edit:opacity-100"
        aria-hidden
      />
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Point card
 * ------------------------------------------------------------------ */

function PointCard({
  point,
  index,
  active,
  onHover,
  onSelect,
  onUpdate,
}: {
  point: BriefPoint;
  index: number;
  active: boolean;
  onHover: (id: string | null) => void;
  onSelect: (id: string | null) => void;
  onUpdate: (id: string, patch: Partial<BriefPoint>) => void;
}) {
  const downgraded = point.verification === "downgraded";

  return (
    <article id={"brief-point-"+point.id} data-active={active?"true":"false"}
      onMouseEnter={() => onHover(point.id)}
      onMouseLeave={() => onHover(null)}
      onClick={() => onSelect(point.id)}
      style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
      className={cn(
        "point-record card-focus animate-pop-rot relative cursor-pointer py-4 pr-2 pl-4",
        CARD_TONE[point.label],
        active && "point-active",
      )}
    >
      {/* meta row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone="white">
          {point.type}
        </Chip>

        {point.verification === "verified" ? (
          <Chip tone="white">
            <ShieldCheck size={12} strokeWidth={2} /> Linked
          </Chip>
        ) : point.verification === "reviewed" ? (
          <Chip tone="blue">Operator reviewed</Chip>
        ) : point.verification === "downgraded" ? (
          <Chip tone="red" title={point.verificationNote ?? undefined}>
            ↓ downgraded
          </Chip>
        ) : (
          <Chip tone="cream" className="text-mute">
            no quote needed
          </Chip>
        )}

        {point.negationRisk ? (
          <Chip
            tone="orange"
            title="This quote contains negating language — the requirement may be the opposite of what it appears to say."
          >
            ⚠ negation risk
          </Chip>
        ) : null}

        {point.userEdited ? (
          <Chip tone="blue">
            <Pencil size={10} strokeWidth={3.5} /> edited
          </Chip>
        ) : null}

        {/* label dropdown — a sticker you can change */}
        <span className="relative ml-auto inline-flex items-center">
          <select
            value={point.label}
            aria-label="Gap label"
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onUpdate(point.id, { label: e.target.value as GapLabel })}
            className={cn(
              "cursor-pointer appearance-none rounded-lg border border-line py-1.5 pl-3 pr-8 font-mono text-[11.5px] font-bold uppercase shadow-none outline-none transition-transform  ",
              LABEL_SOLID[point.label],
            )}
          >
            {LABELS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            strokeWidth={3.5}
            className="pointer-events-none absolute right-2"
            aria-hidden
          />
        </span>
      </div>

      {/* statement */}
      <AutoTextarea
        value={point.text}
        label="Point statement"
        onChange={(v) => onUpdate(point.id, { text: v, userEdited: true })}
      />

      {/* Show the source wording only once when the statement is verbatim. */}
      {point.quote ? (
        <div className={cn("point-evidence mt-2",downgraded&&"text-blue")}>
          {point.text.trim()!==point.quote.trim()&&<blockquote className={cn("border-l-2 border-line pl-3 text-sm leading-relaxed text-mute",downgraded&&"line-through")}>“{point.quote}”</blockquote>}
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-mute"><ShieldCheck size={13} strokeWidth={1.8}/>{point.verification==="verified"?`Linked to ${point.quoteSource==="reply"?"client reply":"original request"} · chars ${point.quoteSpan?.start}–${point.quoteSpan?.end}`:point.verificationNote??"Not independently verified"}</p>
          {point.verification==="verified"&&point.verificationNote&&point.verificationNote!==point.question?.reason&&<p className="mt-2 text-xs font-medium text-[#85532b]">{point.verificationNote}</p>}
        </div>
      ) : point.verificationNote ? <p className="mt-2 text-xs font-medium text-blue">{point.verificationNote}</p> : null}

      {/* the question to ask (speech bubble) */}
      {point.question && point.label !== "Confirmed" ? (
        <div className="point-question mt-3 flex gap-3 rounded-md bg-[#fff5eb] p-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand text-ink">
            <MessageCircle size={15} strokeWidth={2.8} />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-blue">
              Ask · priority {point.question.priority}
            </p>
            <p className="mt-0.5 text-[15.5px] font-semibold leading-[1.45]">{point.question.text}</p>
            {point.question.reason ? (
              <p className="mt-1 text-[12.5px] font-semibold leading-snug text-mute">
                {point.question.reason}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

/* ------------------------------------------------------------------ *
 * Group
 * ------------------------------------------------------------------ */

function Group({
  label,
  hint,
  style,
  points,
  activePointId,
  onHoverPoint,
  onSelectPoint,
  onUpdatePoint,
}: {
  label: string;
  hint: string;
  style: "solid" | "dash" | "dot";
  points: BriefPoint[];
  activePointId: string | null;
  onHoverPoint: (id: string | null) => void;
  onSelectPoint: (id: string | null) => void;
  onUpdatePoint: (id: string, patch: Partial<BriefPoint>) => void;
}) {
  const tone: Tone = style === "solid" ? "green" : style === "dash" ? "yellow" : "pink";
  return (
    <div className="mt-5 first:mt-2">
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "brut-xs rounded-lg px-3 py-1 font-display text-[13px] uppercase tracking-wide",
            SOLID[tone],
            style === "dash" && "border-dashed",
            style === "dot" && "border-dotted",
          )}
        >
          {label}
        </span>
        <span
          className={cn(
            "h-0 flex-1 border-t border-line",
            style === "dash" && "border-dashed",
            style === "dot" && "border-dotted",
          )}
          aria-hidden
        />
        <span className="hidden font-mono text-[11px] font-bold uppercase text-mute sm:inline">
          {hint}
        </span>
        <span className="grid size-8 place-items-center rounded-full border border-line bg-white font-mono text-[13px] font-bold">
          {points.length}
        </span>
      </div>

      {points.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-line bg-cream px-4 py-3 text-[14px] font-semibold text-mute">
          {label === "Confirmed"
            ? "Nothing confirmed yet — a point only confirms when its quote is found verbatim in the client's own words."
            : label === "Unclear"
              ? "Nothing ambiguous flagged. 🙌"
              : "No gaps recorded. 🎯"}
        </p>
      ) : (
        <div className="mt-2 divide-y divide-line">
          {points.map((p, i) => (
            <PointCard
              key={p.id}
              point={p}
              index={i}
              active={activePointId === p.id}
              onHover={onHoverPoint}
              onSelect={onSelectPoint}
              onUpdate={onUpdatePoint}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Conflicts
 * ------------------------------------------------------------------ */

function ConflictCard({
  conflict,
  index,
  points,
  onResolve,
  onHoverPoint,
}: {
  conflict: ConflictItem;
  index: number;
  points: BriefPoint[];
  onResolve: (id: string) => void;
  onHoverPoint: (id: string | null) => void;
}) {
  const [copied, setCopied] = useState(false);

  /** Ties a side's verbatim quote back to the point it came from. */
  const findPoint = (quote: string): string | null =>
    points.find((p) => p.quote === quote)?.id ?? null;

  const side = (
    which: "A" | "B",
    quote: string,
    span: { start: number; end: number } | null,
  ) => (
    <div
      className={cn(
        "brut-xs lift rounded-xl p-3.5",
        which === "A" ? "animate-slam-left bg-blue-tint" : "animate-slam-right bg-orange-tint",
      )}
      style={{ animationDelay: `${index * 80 + 120}ms` }}
      onMouseEnter={() => onHoverPoint(findPoint(quote))}
      onMouseLeave={() => onHoverPoint(null)}
    >
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "flex size-7 items-center justify-center rounded-md border border-line font-display text-[13px]",
            which === "A" ? "bg-blue text-white" : "bg-orange text-ink",
          )}
        >
          {which}
        </span>
        <span className="font-mono text-[11px] font-bold uppercase text-mute">
          {span ? `chars ${span.start}–${span.end}` : "from the brief"}
        </span>
      </div>
      <p className="mt-2.5 font-mono text-[13px] leading-[1.6]">“{quote}”</p>
    </div>
  );

  return (
    <article id={"conflict-"+conflict.id}
      style={{ animationDelay: `${Math.min(index, 6) * 80}ms` }}
      className="brut animate-pop-rot relative overflow-hidden rounded-xl bg-white"
    >
      <header
        className={cn(
          "flex items-center gap-2 border-b border-line px-4 py-2.5",
          conflict.resolved ? SOLID.green : SOLID.pink,
        )}
      >
        <Zap size={16} strokeWidth={3} aria-hidden />
        <span className="font-display text-[13px] uppercase">Conflict {index + 1}</span>
        <Chip tone="white" className="ml-auto">
          {conflict.resolved ? "✓ resolved" : "needs decision"}
        </Chip>
      </header>

      <div className="p-4">
        <p className="text-[15px] font-extrabold">{conflict.summary}</p>

        <div className="relative mt-4 grid gap-y-12 sm:grid-cols-2 sm:gap-x-12 sm:gap-y-0">
          {side("A", conflict.sideA.quote, conflict.sideA.span)}
          {side("B", conflict.sideB.quote, conflict.sideB.span)}
          <span className="pointer-events-none absolute left-1/2 top-1/2 z-10 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-line bg-yellow font-display text-[13px] uppercase shadow-none">
            vs
          </span>
        </div>

        <div className="relative mt-5 flex gap-2.5 rounded-xl border border-line bg-cream p-3">
          <span className="absolute -top-[8px] left-7 size-3.5  border-l border-t border-line bg-cream" />
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand text-ink">
            <MessageCircle size={15} strokeWidth={2.8} />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-blue">
              Ask the client
            </p>
            <p className="mt-0.5 text-[15.5px] font-semibold leading-[1.45]">
              {conflict.resolutionQuestion}
            </p>
          </div>
        </div>

        {conflict.resolved&&<div className="mt-4 rounded-md border border-line bg-green-tint p-3 text-sm"><strong>{conflict.resolution?"Client reply evidence":"Operator marked resolved"}</strong>{conflict.resolution&&<blockquote className="mt-1">“{conflict.resolution.quote}”</blockquote>}<p className="mt-1 text-xs text-mute">Review the decision before locking scope.</p></div>}
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Btn tone={conflict.resolved ? "white" : "green"} onClick={() => onResolve(conflict.id)}>
            <Check size={15} strokeWidth={3.5} />
            {conflict.resolved ? "Reopen" : "Mark resolved"}
          </Btn>
          <Btn
            onClick={() => {
              const ok = (): void => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1600);
              };
              if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(conflict.resolutionQuestion).then(ok).catch(ok);
              } else {
                ok();
              }
            }}
          >
            {copied ? <Check size={15} strokeWidth={3.5} /> : <Copy size={15} strokeWidth={2.8} />}
            {copied ? "Copied!" : "Copy question"}
          </Btn>
        </div>
      </div>

      {conflict.resolved ? (
        <span className="animate-pop-rot pointer-events-none hidden rounded-lg border border-line bg-green px-3 py-1 font-display text-[20px] uppercase shadow-none">
          Resolved
        </span>
      ) : null}
    </article>
  );
}

function EmptyState({ emoji, title, body }: { emoji: string; title: string; body: string }) {
  return (
    <div className="animate-pop-rot mt-5 rounded-xl border border-dashed border-line bg-cream px-5 py-9 text-center">
      <div className="animate-float-slow text-[28px] leading-none" aria-hidden>
        {emoji}
      </div>
      <p className="mt-3 font-display text-[19px] leading-tight">{title}</p>
      <p className="mx-auto mt-2 max-w-sm text-[14.5px] font-semibold text-mute">{body}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Panel
 * ------------------------------------------------------------------ */

export default function BriefColumn({
  brief,
  tab,
  setTab,
  activePointId,
  onHoverPoint,
  onSelectPoint,
  onUpdatePoint,
  onResolveConflict,
  checked,
  onToggleChecked,
  ranked,
  onCopyQuestions,
  copied,
}: BriefColumnProps) {
  const [showAll, setShowAll] = useState(false);

  const confirmed = brief.points.filter((p) => p.label === "Confirmed");
  const unclear = brief.points.filter((p) => p.label === "Unclear");
  const missing = brief.points.filter((p) => p.label === "Missing");
  const openConflicts = brief.conflicts.filter((c) => !c.resolved).length;

  const checklist = brief.points.filter(
    (p) => p.type === "deliverable" || p.type === "feature",
  );
  const doneCount = checklist.filter((p) => checked.includes(p.id)).length;
  const pct = checklist.length ? Math.round((doneCount / checklist.length) * 100) : 0;
  const shownPct = useCountUp(pct, 600);

  const visible = showAll ? ranked : ranked.slice(0, 5);

  return (
    <section className="brief-review-pane min-w-0 flex flex-col bg-white">
      <header className="case-pane-heading"><p className="font-mono text-[10px] uppercase tracking-[.16em] text-mute">02 / Decisions</p><h2 className="workspace-heading text-[22px]">Scope record<span className="text-brand">.</span></h2></header>
      <div
        role="tablist"
        aria-label="Brief panels"
        className="case-tabs flex min-w-0 shrink-0 gap-1 overflow-x-auto border-b border-line px-3 sm:px-5"
      >
        <TabPill
          active={tab === "brief"}
          onClick={() => setTab("brief")}
          icon={<ClipboardCheck size={16} strokeWidth={2.6} />}
          count={brief.points.length}
          tone="blue"
          controls="panel-brief"
        >
          Requirements
        </TabPill>
        <TabPill
          active={tab === "conflicts"}
          onClick={() => setTab("conflicts")}
          icon={<Zap size={16} strokeWidth={2.6} />}
          count={openConflicts}
          tone="pink"
          controls="panel-brief"
        >
          Conflicts
        </TabPill>
        <TabPill
          active={tab === "checklist"}
          onClick={() => setTab("checklist")}
          icon={<ListChecks size={16} strokeWidth={2.6} />}
          count={checklist.length}
          tone="green"
          controls="panel-brief"
        >
          Checklist
        </TabPill>
        <TabPill
          active={tab === "questions"}
          onClick={() => setTab("questions")}
          icon={<CircleHelp size={16} strokeWidth={2.6} />}
          count={ranked.length}
          tone="yellow"
          controls="panel-brief"
        >
          Questions
        </TabPill>
      </div>

      <div
        id="panel-brief"
        role="tabpanel"
        aria-label={`${tab} panel`}
        className="flex-1 px-4 py-5 sm:px-6"
      >
        {/* ---------------- A. Brief review ---------------- */}
        {tab === "brief" ? (
          <>
            <div className="flex flex-wrap justify-between gap-2 pb-3"><p className="text-[13px] font-medium text-mute">Unresolved decisions first. Select a requirement to find its evidence.</p><p className="font-mono text-[11px] text-mute">{brief.points.length} items</p></div>
            {brief.points.length === 0 ? (
              <EmptyState
                emoji="🫧"
                title="Your brief will pop up here"
                body="Analyze a request on the left and every claim lands here — grounded in a verbatim quote, or flagged as a gap."
              />
            ) : (
              <>
                {unclear.length>0&&<Group
                  label="Unclear"
                  hint="needs a decision"
                  style="dash"
                  points={unclear}
                  activePointId={activePointId}
                  onHoverPoint={onHoverPoint}
                  onSelectPoint={onSelectPoint}
                  onUpdatePoint={onUpdatePoint}
                />}
                {missing.length>0&&<Group
                  label="Missing"
                  hint="not in the brief"
                  style="dot"
                  points={missing}
                  activePointId={activePointId}
                  onHoverPoint={onHoverPoint}
                  onSelectPoint={onSelectPoint}
                  onUpdatePoint={onUpdatePoint}
                />}
                {confirmed.length>0&&<Group
                  label="Confirmed"
                  hint="grounded in the source"
                  style="solid"
                  points={confirmed}
                  activePointId={activePointId}
                  onHoverPoint={onHoverPoint}
                  onSelectPoint={onSelectPoint}
                  onUpdatePoint={onUpdatePoint}
                />}
              </>
            )}
          </>
        ) : null}

        {/* ---------------- B. Conflicts ---------------- */}
        {tab === "conflicts" ? (
          <>
            <SectionHead
              icon={<Zap size={18} strokeWidth={2.6} />}
              title="Clashing requirements"
              right={`${openConflicts} open`}
              tone="pink"
            />
            {brief.conflicts.length === 0 ? (
              <EmptyState
                emoji="🕊️"
                title="No clashes on file"
                body="No evidence-backed trade-offs were detected. Visual minimalism alone does not conflict with advanced functionality. Review scope and commercial terms before quoting."
              />
            ) : (
              <div className="mt-5 space-y-6">
                {brief.conflicts.map((c, i) => (
                  <ConflictCard
                    key={c.id}
                    conflict={c}
                    index={i}
                    points={brief.points}
                    onResolve={onResolveConflict}
                    onHoverPoint={onHoverPoint}
                  />
                ))}
              </div>
            )}
          </>
        ) : null}

        {/* ---------------- C. Checklist ---------------- */}
        {tab === "checklist" ? (
          <>
            <SectionHead
              icon={<ListChecks size={18} strokeWidth={2.6} />}
              title="Deliverables checklist"
              right={`${doneCount}/${checklist.length} ticked`}
              tone="green"
            />

            <div className="brut-sm mt-5 rounded-xl bg-lilac-tint p-4">
              <div className="flex items-end justify-between gap-3">
                <p className="font-display text-[52px] leading-[0.9]">{shownPct}%</p>
                <p className="pb-1 text-right text-[14px] font-extrabold">
                  {checklist.length === 0
                    ? "waiting for a brief"
                    : pct === 100
                      ? "All set — ship it! 🎉"
                      : pct >= 50
                        ? "More than halfway 🚀"
                        : pct > 0
                          ? "Off to a good start 🌱"
                          : "Tick things off as you scope them"}
                </p>
              </div>
              <div className="relative mt-5 h-9 rounded-full border border-line bg-white">
                <div
                  className={cn(
                    "h-full rounded-full border-r border-line bg-blue transition-[width] duration-700 ease-[cubic-bezier(0.34,1.56,0.64,1)]",
                    pct > 0 && pct < 100 && "stripes",
                    pct === 0 && "border-r-0",
                  )}
                  style={{ width: `${pct}%` }}
                />
                <span
                  className="animate-hop absolute top-1/2 text-[26px] leading-none transition-[left] duration-700 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
                  style={{
                    left: `${Math.max(5, Math.min(95, pct))}%`,
                    translate: "-50% -58%",
                  }}
                  aria-hidden
                >
                  {pct === 100 ? "🎉" : "🚀"}
                </span>
              </div>
            </div>

            {checklist.length === 0 ? (
              <EmptyState
                emoji="📋"
                title="Checklist is empty"
                body="Deliverables and features are pulled from the brief automatically once the request is analyzed."
              />
            ) : (
              <ul className="mt-5 space-y-3">
                {checklist.map((p, i) => {
                  const isDone = checked.includes(p.id);
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => onToggleChecked(p.id)}
                        onMouseEnter={() => onHoverPoint(p.id)}
                        onMouseLeave={() => onHoverPoint(null)}
                        aria-pressed={isDone}
                        style={{ animationDelay: `${Math.min(i, 8) * 70}ms` }}
                        className={cn(
                          "brut-xs lift press relative flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left",
                          i % 2 === 0 ? "animate-slam-left" : "animate-slam-right",
                          isDone ? "bg-green" : "bg-white",
                          activePointId === p.id && "shadow-none",
                        )}
                      >
                        <span className="relative flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-white">
                          {isDone ? (
                            <>
                              <span className="ripple pointer-events-none absolute inset-0 rounded-lg border border-line" />
                              <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
                                <path
                                  className="draw"
                                  d="M4 12.5 L9.5 18 L20 6"
                                  fill="none"
                                  stroke="#111"
                                  strokeWidth="4.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            </>
                          ) : null}
                        </span>
                        <span
                          className={cn(
                            "flex-1 text-[16.5px] font-extrabold leading-snug",
                            isDone && "line-through decoration-[3px]",
                          )}
                        >
                          {p.text}
                        </span>
                        <Chip tone="white" className="shrink-0">
                          <span aria-hidden>{TYPE_EMOJI[p.type]}</span>
                          {p.type}
                        </Chip>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : null}

        {/* ---------------- D. Questions ---------------- */}
        {tab === "questions" ? (
          <>
            <SectionHead
              icon={<CircleHelp size={18} strokeWidth={2.6} />}
              title="Top questions"
              right={`${Math.min(visible.length, ranked.length)} of ${ranked.length}`}
              tone="yellow"
            />

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <Btn
                tone="blue"
                onClick={onCopyQuestions}
                disabled={ranked.length === 0}
                wiggle={ranked.length > 0 && !copied}
              >
                {copied ? <Check size={15} strokeWidth={3.5} /> : <Copy size={15} strokeWidth={2.8} />}
                {copied ? "Copied!" : "Copy 5 Questions"}
              </Btn>
              {ranked.length > 5 ? (
                <Btn onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show top 5" : `Show all ${ranked.length}`}
                </Btn>
              ) : null}
              <span className="ml-auto hidden font-mono text-[11px] font-bold uppercase text-mute sm:inline">
                P1 conflicts · P2 core · P3 detail
              </span>
            </div>

            {ranked.length === 0 ? (
              <EmptyState
                emoji="🎉"
                title="Nothing left to ask"
                body="No open questions here. Check the quote-readiness verdict before locking scope."
              />
            ) : (
              <ol className="mt-5 space-y-4">
                {visible.map((q, i) => {
                  const tone: Tone =
                    q.priority === 1 ? "pink" : q.priority === 2 ? "blue" : q.priority === 3 ? "yellow" : "white";
                  return (
                    <li key={q.key}>
                      <article
                        style={{ animationDelay: `${Math.min(i, 8) * 80}ms` }}
                        className={cn(
                          "brut-sm lift flex gap-3.5 rounded-xl p-3.5",
                          i % 2 === 0 ? "animate-slam-left" : "animate-slam-right",
                          q.priority === 1
                            ? "bg-pink-tint"
                            : q.priority === 2
                              ? "bg-blue-tint"
                              : q.priority === 3
                                ? "bg-yellow-tint"
                                : "bg-white",
                        )}
                        onMouseEnter={() =>
                          q.kind === "point" ? onHoverPoint(q.refId) : onHoverPoint(null)
                        }
                        onMouseLeave={() => onHoverPoint(null)}
                      >
                        <NumBubble n={i + 1} tone={tone} />
                        <div className="min-w-0 flex-1">
                          <Chip tone={tone}>
                            P{q.priority} · {q.kind === "conflict" ? "conflict" : "open point"}
                          </Chip>
                          <p className="mt-2 text-[16.5px] font-bold leading-[1.4]">{q.text}</p>
                          <p className="mt-1.5 font-mono text-[11.5px] font-bold leading-snug text-mute">
                            {q.reason}
                          </p>
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        ) : null}
      </div>
    </section>
  );
}
