"use client";

import {
  ArrowRight,
  Check,
  FileText,
  LoaderCircle,
  MessageSquareText,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useMemo } from "react";
import { SAMPLE_BAKERY_TEXT } from "@/lib/mock";
import { suggestReplies } from "@/lib/suggest";
import type { Brief, BriefPoint } from "@/lib/types";
import { Burst, WavyText } from "./fx";
import {
  Btn,
  Chip,
  SectionHead,
  TabPill,
  cn,
  type ReplyMeta,
  type SourceMeta,
} from "./ui";

type LeftTab = "request" | "reply";

interface SourceColumnProps {
  leftTab: LeftTab;
  setLeftTab: (t: LeftTab) => void;
  rawText: string;
  setRawText: (v: string) => void;
  replyText: string;
  setReplyText: (v: string) => void;
  brief: Brief;
  activePointId: string | null;
  onHoverPoint: (id: string | null) => void;
  onSelectPoint: (id: string | null) => void;
  onAnalyze: () => void;
  onRunReply: () => void;
  onSuggestReply: (text: string) => void;
  busy: "extract" | "reply" | null;
  sourceMeta: SourceMeta | null;
  replyMeta: ReplyMeta | null;
  lastChangelogCount: number;
}

/* ------------------------------------------------------------------ *
 * Verbatim highlighter
 *
 * Every verified point owns a span in the reference text. Spans may overlap
 * (e.g. "order and pay online" sits inside "customers should be able to order
 * and pay online"), so the text is cut at every span boundary and each
 * segment is covered by whichever points contain it. Hovering or clicking a
 * segment targets the innermost (shortest) covering point.
 * ------------------------------------------------------------------ */
function MarkedText({
  text,
  points,
  source,
  activePointId,
  onHoverPoint,
  onSelectPoint,
}: {
  text: string;
  points: BriefPoint[];
  source: "client" | "reply";
  activePointId: string | null;
  onHoverPoint: (id: string | null) => void;
  onSelectPoint: (id: string | null) => void;
}): ReactNode {
  const marks = points
    .filter(
      (p) =>
        p.quoteSource === source &&
        p.quoteSpan &&
        p.quote &&
        p.quoteSpan.end <= text.length &&
        p.quoteSpan.end > p.quoteSpan.start &&
        text.slice(p.quoteSpan.start, p.quoteSpan.end) === p.quote,
    )
    .map((p) => ({ point: p, start: p.quoteSpan!.start, end: p.quoteSpan!.end }));

  if (marks.length === 0) return <>{text}</>;

  const cuts = Array.from(
    new Set([0, text.length, ...marks.flatMap((m) => [m.start, m.end])]),
  ).sort((a, b) => a - b);

  const nodes: ReactNode[] = [];
  let order = 0;
  for (let i = 0; i < cuts.length - 1; i += 1) {
    const a = cuts[i];
    const b = cuts[i + 1];
    if (b <= a) continue;
    const slice = text.slice(a, b);
    const covering = marks
      .filter((m) => m.start <= a && m.end >= b)
      .sort((x, y) => x.end - x.start - (y.end - y.start));

    if (covering.length === 0) {
      nodes.push(<span key={`t-${a}`}>{slice}</span>);
      continue;
    }

    const inner = covering[0].point;
    const activeCover = covering.find((m) => m.point.id === activePointId);
    const label = (activeCover ?? covering[0]).point.label;
    order += 1;

    nodes.push(
      <mark
        key={`m-${a}`}
        className="quote-mark"
        data-active={activeCover ? "true" : "false"}
        data-label={label}
        style={{ "--d": `${order * 90}ms` } as CSSProperties}
        title={covering.map((m) => m.point.text).join("  ·  ")}
        onMouseEnter={() => onHoverPoint(inner.id)}
        onMouseLeave={() => onHoverPoint(null)}
        onClick={() => onSelectPoint(inner.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelectPoint(inner.id);
          }
        }}
        tabIndex={0}
        aria-label={`${label}: ${inner.text}`}
      >
        {slice}
      </mark>,
    );
  }

  return <>{nodes}</>;
}

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function BusyBar({ label }: { label: string }) {
  return (
    <span
      role="status"
      className="brut-xs flex h-10 min-w-28 flex-1 items-center gap-3 rounded-xl bg-white px-3 font-mono text-[11.5px] font-bold uppercase"
    >
      <span className="flex items-end gap-1" aria-hidden>
        {["bg-blue", "bg-pink", "bg-yellow", "bg-green"].map((c, i) => (
          <span
            key={c}
            className={cn("animate-hop size-3 border-2 border-ink", c)}
            style={{ animationDelay: `${i * 120}ms` }}
          />
        ))}
      </span>
      {label}
    </span>
  );
}

/** Title-bar style header used on both text boxes. */
function BoxBar({
  htmlFor,
  title,
  meta,
  tone,
}: {
  htmlFor: string;
  title: string;
  meta: string;
  tone: "yellow" | "pink";
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between border-b-[3px] border-ink px-3.5 py-1.5",
        tone === "yellow" ? "bg-yellow" : "bg-pink",
      )}
    >
      <label htmlFor={htmlFor} className="font-mono text-[11.5px] font-bold uppercase tracking-wide">
        {title}
      </label>
      <span className="font-mono text-[11.5px] font-bold">{meta}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export default function SourceColumn(props: SourceColumnProps) {
  const {
    leftTab,
    setLeftTab,
    rawText,
    setRawText,
    replyText,
    setReplyText,
    brief,
    activePointId,
    onHoverPoint,
    onSelectPoint,
    onAnalyze,
    onRunReply,
    onSuggestReply,
    busy,
    sourceMeta,
    replyMeta,
    lastChangelogCount,
  } = props;

  const isSample = rawText.trim() === SAMPLE_BAKERY_TEXT;
  const openCount = brief.points.filter((p) => p.label !== "Confirmed").length;
  const replyMarks = brief.points.filter((p) => p.quoteSource === "reply").length;
  const clientMarks = brief.points.filter(
    (p) => p.quoteSpan && p.quoteSource === "client",
  ).length;
  const confirmed = brief.points.filter((p) => p.label === "Confirmed").length;
  const unclear = brief.points.filter((p) => p.label === "Unclear").length;
  const missing = brief.points.filter((p) => p.label === "Missing").length;
  const negations = brief.points.filter((p) => p.negationRisk).length;
  const suggestions = useMemo(
    () => (leftTab === "reply" ? suggestReplies(brief.points) : []),
    [leftTab, brief.points],
  );
  const showSuggestions = suggestions.length > 0 && !replyText.trim();

  return (
    <section className="brut shadow-lime animate-slam-left flex flex-col overflow-hidden rounded-[22px] bg-white lg:h-full lg:min-h-0">
      {/* tabs */}
      <div
        role="tablist"
        aria-label="Source panels"
        className="flex shrink-0 gap-2 border-b-[3px] border-ink bg-cream p-2.5"
      >
        <TabPill
          active={leftTab === "request"}
          onClick={() => setLeftTab("request")}
          icon={<FileText size={16} strokeWidth={2.6} />}
          controls="panel-source"
        >
          Client request
        </TabPill>
        <TabPill
          active={leftTab === "reply"}
          onClick={() => setLeftTab("reply")}
          icon={<MessageSquareText size={16} strokeWidth={2.6} />}
          count={openCount}
          controls="panel-source"
        >
          Client reply
        </TabPill>
      </div>

      <div
        id="panel-source"
        role="tabpanel"
        aria-label={leftTab === "request" ? "Client request" : "Client reply"}
        className="thin-scroll flex-1 space-y-5 p-4 sm:p-5 lg:min-h-0 lg:overflow-y-auto"
      >
        {leftTab === "request" ? (
          <>
            {/* ---------------- editor ---------------- */}
            <div
              className={cn(
                "brut-sm relative overflow-hidden rounded-2xl bg-cream transition-shadow focus-within:shadow-[4px_4px_0_0_var(--color-blue)]",
                busy === "extract" && "animate-shake-soft",
              )}
            >
              {busy === "extract" ? (
                <span
                  className="animate-scan pointer-events-none absolute inset-x-0 top-0 z-10 h-2 border-y-[2.5px] border-ink bg-blue"
                  aria-hidden
                />
              ) : null}
              <BoxBar
                htmlFor="raw"
                title="Paste the raw request"
                meta={`${wordCount(rawText)} words · ${rawText.length} chars`}
                tone="yellow"
              />
              <textarea
                id="raw"
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                rows={brief.points.length > 0 ? 3 : 5}
                spellCheck={false}
                placeholder="Email, Slack message, call notes — paste exactly what the client wrote, typos and all ✨"
                className="block w-full resize-none bg-white px-4 py-3 text-[16.5px] font-medium leading-[1.6] outline-none"
              />
              <div className="flex flex-wrap items-center gap-2 border-t-[3px] border-ink bg-cream p-3">
                <Btn
                  tone="blue"
                  onClick={onAnalyze}
                  disabled={!rawText.trim() || busy !== null}
                  title="Extract and verify the brief"
                  wiggle={!brief.points.length}
                >
                  {busy === "extract" ? (
                    <LoaderCircle size={16} strokeWidth={3} className="animate-spin" />
                  ) : (
                    <WandSparkles size={16} strokeWidth={3} />
                  )}
                  {busy === "extract" ? "Analyzing…" : "Analyze request"}
                </Btn>
                {busy === "extract" ? (
                  <BusyBar label="Reading between the lines" />
                ) : (
                  <span
                    className="ml-auto rounded-full border-2 border-ink bg-white px-2.5 py-1 font-mono text-[11px] font-bold uppercase"
                    title={sourceMeta?.note}
                  >
                    {sourceMeta ? `${sourceMeta.mode} · ${sourceMeta.model}` : "extractor idle"}
                  </span>
                )}
              </div>
            </div>

            {/* ---------------- rendered request ---------------- */}
            {brief.points.length > 0 && rawText.trim() ? (
              <div className="space-y-3">
                <SectionHead
                  icon={<Sparkles size={18} strokeWidth={2.6} />}
                  title="Quotes, highlighted"
                  right={`${clientMarks} grounded`}
                  tone="green"
                />
                <p className="brut-sm animate-pop-rot rounded-2xl bg-cream px-5 py-4 text-[17.5px] font-medium leading-[2.05]">
                  <MarkedText
                    text={rawText}
                    points={brief.points}
                    source="client"
                    activePointId={activePointId}
                    onHoverPoint={onHoverPoint}
                    onSelectPoint={onSelectPoint}
                  />
                </p>
                <p className="flex flex-wrap items-center gap-2 px-1 text-[13px] font-semibold text-mute">
                  Hover a card (or any highlight) to see where the client said it.
                  <Chip tone="green">confirmed</Chip>
                  <Chip tone="yellow" className="border-dashed">
                    unclear
                  </Chip>
                </p>
              </div>
            ) : null}

            {/* ---------------- specimen ---------------- */}
            {isSample ? (
              <figure className="brut-sm animate-pop-rot relative overflow-hidden rounded-2xl bg-cream">
                <img
                  src="/images/bakery-flat.jpg"
                  alt="Flat illustration of a bakery counter with a croissant, donut, loaf and cupcake"
                  className="block aspect-[16/9] w-full object-cover"
                  loading="lazy"
                />
                <figcaption className="absolute bottom-3 left-3 -rotate-2 rounded-lg border-[2.5px] border-ink bg-yellow px-3 py-1.5 font-mono text-[11.5px] font-bold uppercase shadow-[3px_3px_0_0_var(--color-ink)]">
                  The bakery sample · photos still to come…
                </figcaption>
              </figure>
            ) : null}

            {/* the extractor note goes last so it never pushes the highlights down */}
            {sourceMeta?.note ? (
              <p className="animate-pop-rot rounded-xl border-[2.5px] border-dashed border-ink bg-yellow-tint px-3.5 py-2.5 text-[13.5px] font-semibold">
                💡 {sourceMeta.note}
              </p>
            ) : null}

            {/* ---------------- empty ---------------- */}
            {!rawText.trim() && !brief.points.length ? (
              <div className="animate-pop-rot relative flex flex-col items-center gap-4 rounded-2xl border-[3px] border-dashed border-ink bg-cream p-4 text-center sm:flex-row sm:text-left">
                <Burst color="yellow" className="absolute -right-3 -top-5 size-[68px] rotate-12">
                  Start
                  <br />
                  here!
                </Burst>
                <img
                  src="/images/desk-flat.jpg"
                  alt="Flat illustration of a speech bubble, checklist and magnifying glass"
                  className="brut-sm block aspect-[16/10] w-full max-w-[190px] shrink-0 rounded-xl bg-cream object-cover"
                  loading="lazy"
                />
                <div className="min-w-0 sm:pr-12">
                  <p className="font-display text-[19px] uppercase leading-tight">
                    <WavyText text="Nothing to read yet" />
                  </p>
                  <p className="mt-1.5 text-[14px] font-semibold text-mute">
                    Paste a client message above, or smash{" "}
                    <span className="rounded-md border-2 border-ink bg-yellow px-1.5 font-mono text-[11.5px] font-bold uppercase text-ink">
                      Load Sample: Bakery
                    </span>{" "}
                    to see it work.
                  </p>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <>
            {/* ---------------- reply loop ---------------- */}
            <SectionHead
              icon={<MessageSquareText size={18} strokeWidth={2.6} />}
              title="Close the gaps"
              right={`${openCount} open`}
              tone="pink"
            />

            {/* result banner sits at the top so it is never pushed out of view */}
            {replyMeta ? (
              lastChangelogCount > 0 ? (
                <div className="brut-sm animate-pop-rot relative rounded-2xl bg-green py-3.5 pl-4 pr-28">
                  <Burst color="yellow" className="absolute right-3 top-1/2 size-[84px] -translate-y-1/2 rotate-6">
                    Patched!
                  </Burst>
                  <p className="font-mono text-[11.5px] font-bold uppercase tracking-wider">
                    Patch applied
                  </p>
                  <p className="mt-1 font-display text-[20px] uppercase leading-[1.1]">
                    {replyMeta.upgraded} upgraded · {replyMeta.added} added · {replyMeta.resolved}{" "}
                    resolved
                  </p>
                  <p className="mt-1.5 text-[12px] font-semibold" title={replyMeta.note}>
                    via {replyMeta.mode} · {replyMeta.model} — before → after is in the change log
                  </p>
                </div>
              ) : (
                <div className="brut-sm animate-pop-rot rounded-2xl border-dashed bg-yellow-tint px-4 py-3">
                  <p className="font-mono text-[12px] font-bold uppercase">🫥 No changes</p>
                  <p className="mt-1 text-[14.5px] font-semibold leading-snug">
                    The reply didn&apos;t answer any open question. Upgrades must be grounded in the
                    client&apos;s own words, so nothing was changed.
                  </p>
                </div>
              )
            ) : null}

            {replyMeta?.note ? (
              <p className="animate-pop-rot rounded-xl border-[2.5px] border-dashed border-ink bg-yellow-tint px-3.5 py-2.5 text-[13.5px] font-semibold">
                💡 {replyMeta.note}
              </p>
            ) : null}

            <div
              className={cn(
                "brut-sm relative overflow-hidden rounded-2xl bg-cream transition-shadow focus-within:shadow-[4px_4px_0_0_var(--color-blue)]",
                busy === "reply" && "animate-shake-soft",
              )}
            >
              {busy === "reply" ? (
                <span
                  className="animate-scan pointer-events-none absolute inset-x-0 top-0 z-10 h-2 border-y-[2.5px] border-ink bg-blue"
                  aria-hidden
                />
              ) : null}
              <BoxBar
                htmlFor="reply"
                title="Paste the client's answers"
                meta={`${replyText.length} chars`}
                tone="pink"
              />
              <textarea
                id="reply"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={4}
                spellCheck={false}
                placeholder="e.g. “Yes, budget is £2,000. I'll send the photos on Friday. Please write the copy.”"
                className="block w-full resize-none bg-white px-4 py-3 text-[16.5px] font-medium leading-[1.6] outline-none"
              />
              <div className="flex flex-wrap items-center gap-2 border-t-[3px] border-ink bg-cream p-3">
                <Btn
                  tone="blue"
                  onClick={onRunReply}
                  disabled={!replyText.trim() || busy !== null || brief.points.length === 0}
                  title={brief.points.length === 0 ? "Analyze a request first" : undefined}
                  wiggle={!!replyText.trim() && brief.points.length > 0}
                >
                  {busy === "reply" ? (
                    <LoaderCircle size={16} strokeWidth={3} className="animate-spin" />
                  ) : (
                    <ArrowRight size={16} strokeWidth={3} />
                  )}
                  {busy === "reply" ? "Reading reply…" : "Run reply loop"}
                </Btn>
                {busy === "reply" ? <BusyBar label="Matching answers" /> : null}
              </div>
            </div>

            {brief.points.length === 0 ? (
              <p className="rounded-xl border-[2.5px] border-dashed border-ink bg-cream px-3.5 py-2.5 text-[14px] font-semibold text-mute">
                👈 Analyze a request first — the reply loop needs open questions to answer.
              </p>
            ) : showSuggestions ? (
              <div className="animate-pop-rot rounded-xl border-[2.5px] border-ink bg-lilac-tint p-3">
                <p className="font-mono text-[11.5px] font-bold uppercase tracking-wide">
                  Try a demo reply — built from your open questions
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {suggestions.map((s, i) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => onSuggestReply(s.text)}
                      title={s.text}
                      style={{ animationDelay: `${i * 70}ms` }}
                      className="brut-xs lift press animate-pop-rot max-w-full truncate rounded-full bg-white px-3 py-1.5 text-left text-[13px] font-bold"
                    >
                      <span aria-hidden className="mr-1">
                        {s.label.split(" ")[0]}
                      </span>
                      {s.label.split(" ").slice(1).join(" ")} reply
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* ---------------- rendered reply ---------------- */}
            {replyText.trim() && replyMarks > 0 ? (
              <div className="space-y-3">
                <SectionHead
                  icon={<Sparkles size={18} strokeWidth={2.6} />}
                  title="Answers, highlighted"
                  right={`${replyMarks} grounded`}
                  tone="green"
                />
                <p className="brut-sm animate-pop-rot rounded-2xl bg-cream px-5 py-4 text-[17.5px] font-medium leading-[2.05]">
                  <MarkedText
                    text={replyText}
                    points={brief.points}
                    source="reply"
                    activePointId={activePointId}
                    onHoverPoint={onHoverPoint}
                    onSelectPoint={onSelectPoint}
                  />
                </p>
              </div>
            ) : null}

            {/* ---------------- how it works ---------------- */}
            <div className="brut-xs rounded-2xl bg-lilac-tint px-4 py-3">
              <p className="font-mono text-[12px] font-bold uppercase tracking-wide">How the loop works</p>
              <ol className="mt-2.5 space-y-2 text-[14px] font-semibold leading-snug">
                {[
                  "The reply is parsed for verbatim statements only.",
                  "Each statement is matched against the open questions.",
                  "Matches re-ground the point against the reply and close the question.",
                  "Anything you edited by hand is left untouched.",
                ].map((t, i) => (
                  <li key={t} className="flex items-start gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-yellow font-mono text-[12px] font-bold">
                      {i + 1}
                    </span>
                    <span className="pt-0.5">{t}</span>
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}
      </div>

      {/* footer tally */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t-[3px] border-ink bg-cream px-4 py-2.5 sm:px-5">
        <Chip tone="green">
          <Check size={11} strokeWidth={4} />
          {confirmed} confirmed
        </Chip>
        <Chip tone="yellow" className="border-dashed">
          {unclear} unclear
        </Chip>
        <Chip tone="pink" className="border-dotted">
          {missing} missing
        </Chip>
        {negations > 0 ? (
          <Chip tone="orange" title="Quotes containing negating language">
            ⚠ {negations} negation
          </Chip>
        ) : null}
      </div>
    </section>
  );
}
