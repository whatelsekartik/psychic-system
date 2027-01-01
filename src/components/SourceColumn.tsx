"use client";

import {
  ArrowRight,
  ChevronDown, Pencil,
  FileText,
  LoaderCircle,
  MessageSquareText,
  WandSparkles,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useMemo, useState } from "react";
import { IconSwap } from "./GlassControls";
import { suggestReplies } from "@/lib/suggest";
import type { SourceRecord } from "@/lib/scope";
import type { Brief, BriefPoint } from "@/lib/types";

import {
  Btn,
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
  stale: boolean;
  activePointId: string | null;
  onHoverPoint: (id: string | null) => void;
  onSelectPoint: (id: string | null) => void;
  onAnalyze: () => void;
  onRunReply: () => void;
  onSuggestReply: (text: string) => void;
  busy: "extract" | "reply" | null;
  sourceMeta: SourceMeta | null;
  replyMeta: ReplyMeta | null;
  lastReply?: SourceRecord;
}

function ProviderStatus({meta}:{meta:SourceMeta|ReplyMeta|null}) {
  if(!meta)return null;
  const local=meta.mode==="mock";
  const missing=!!meta.note?.includes("No model key configured");
  const label=local?(missing?"Local mode · no AI key":"Local fallback · AI unavailable"):meta.mode==="groq"?`Groq · ${meta.model.replace(/^openai\//,"")}`:`${meta.mode} · ${meta.model}`;
  const badge=<span className="provider-status"><span aria-hidden className={local?"provider-dot provider-local":"provider-dot provider-live"}/>{label}</span>;
  return meta.note?<details className="provider-details"><summary title={meta.model}>{badge}<ChevronDown size={12}/></summary><p role="note">{meta.note}</p></details>:<span title={meta.model}>{badge}</span>;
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
            className={cn("animate-hop size-3 border border-line", c)}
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
        "flex items-center justify-between border-b border-line px-3.5 py-1.5",
        tone === "yellow" ? "bg-brand text-ink" : "bg-ink text-white",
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
  const [sourceEditor,setSourceEditor]=useState<boolean|null>(null);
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
  } = props;

  const openCount = brief.points.filter((p) => p.label !== "Confirmed").length;
  const clientMarks = brief.points.filter(
    (p) => p.quoteSpan && p.quoteSource === "client",
  ).length;
  const negations = brief.points.filter((p) => p.negationRisk).length;
  const latestReply=props.lastReply;
  const latestReplyPoints=latestReply?brief.points.filter(p=>p.quoteSource==="reply"&&(p.sourceId===latestReply.id||!p.sourceId)):brief.points.filter(p=>p.quoteSource==="reply");
  const evidenceReply=latestReply?.text??replyText;
  const latestReplyMarks=latestReplyPoints.filter(p=>p.quote&&p.quoteSpan&&evidenceReply.slice(p.quoteSpan.start,p.quoteSpan.end)===p.quote).length;
  const suggestions = useMemo(
    () => (leftTab === "reply" ? suggestReplies(brief.points) : []),
    [leftTab, brief.points],
  );
  const showSuggestions = suggestions.length > 0 && !replyText.trim();
  const editorOpen = props.stale || busy==="extract" || (sourceEditor ?? brief.points.length===0) || !brief.points.length;

  return (
    <section className="brief-source-pane min-w-0 flex flex-col bg-white">
      <header className="case-pane-heading"><p className="font-mono text-[10px] uppercase tracking-[.16em] text-mute">01 / Material</p><h2 className="workspace-heading text-[22px]">Source document<span className="text-brand">.</span></h2></header>
      {/* tabs */}
      <div
        role="tablist"
        aria-label="Source panels"
        className="case-tabs flex shrink-0 gap-1 border-b border-line px-4 sm:px-6"
      >
        <TabPill
          active={leftTab === "request"}
          onClick={() => setLeftTab("request")}
          icon={<FileText size={16} strokeWidth={2.6} />}
          controls="panel-source"
        >
          Request
        </TabPill>
        <TabPill
          active={leftTab === "reply"}
          onClick={() => setLeftTab("reply")}
          icon={<MessageSquareText size={16} strokeWidth={2.6} />}
          controls="panel-source"
        >
          Reply
        </TabPill>
      </div>

      <div
        id="panel-source"
        role="tabpanel"
        aria-label={leftTab === "request" ? "Client request" : "Client reply"}
        className="flex-1 min-w-0 space-y-5 p-4 sm:p-6"
      >
        {leftTab === "request" ? (
          <>
            {/* ---------------- editor ---------------- */}
            {editorOpen && <div className="glass-paper rounded-xl border border-line bg-white overflow-hidden">
                <div className="flex items-center justify-between gap-2 bg-cream px-4 py-3 border-b border-line"><label htmlFor="raw" className="font-semibold text-sm">Paste the raw request</label><span className="text-[11px] text-mute">{wordCount(rawText)} words</span></div>
                <textarea id="raw" value={rawText} onChange={e=>setRawText(e.target.value)} rows={brief.points.length>0?6:8} spellCheck={false} placeholder="Paste the original email, message or call notes here. Keep the client's wording intact." className="block w-full resize-y bg-white px-4 py-4 text-[15px] leading-relaxed outline-none"/>
                <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3"><Btn tone="blue" onClick={onAnalyze} disabled={!rawText.trim()||busy!==null} title="Extract and verify the brief"><IconSwap active={busy==="extract"} from={<WandSparkles size={16}/>} to={<LoaderCircle size={16} className="animate-spin"/>}/> {busy==="extract"?"Analyzing…":"Analyze request"}</Btn>{busy==="extract"&&<BusyBar label="Reading between the lines"/>}{brief.points.length>0&&!props.stale&&busy===null&&<button className="ml-auto text-xs text-mute underline underline-offset-4" onClick={()=>setSourceEditor(false)}>Hide source editor</button>}</div>
              </div>}
            {brief.points.length>0&&rawText.trim()&&!props.stale&&(
              <article className="source-sheet">
                <div className="flex flex-wrap items-start justify-between gap-2 source-sheet-header">
                  <div className="min-w-0"><p className="font-mono text-[10px] uppercase tracking-[.14em] text-mute">Document 01 · verbatim</p><h3 className="editorial-title mt-1 font-medium text-[30px] leading-tight">Original request.</h3><p className="mt-1 text-xs text-mute">{wordCount(rawText)} words <span aria-hidden> · </span> {clientMarks} linked quotes</p></div>
                  {!editorOpen&&<button type="button" className="flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-xs font-semibold hover:bg-cream" onClick={()=>setSourceEditor(true)}><Pencil size={13}/> Edit source</button>}
                </div>
                <div className="source-sheet-text whitespace-pre-wrap break-words"><MarkedText text={rawText} points={brief.points} source="client" activePointId={activePointId} onHoverPoint={onHoverPoint} onSelectPoint={onSelectPoint}/></div>
                <div className="source-sheet-footer">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-mute"><span className="flex items-center gap-1"><i className="size-2 rounded-full bg-[#729477]"/>Confirmed</span><span className="flex items-center gap-1"><i className="size-2 rounded-full bg-[#cf974b]"/>Needs decision</span>{negations>0&&<span>{negations} negation {negations===1?"flag":"flags"}</span>}</div>
                  <ProviderStatus meta={sourceMeta}/>
                </div>
              </article>
            )}
            {!rawText.trim() && !brief.points.length && (
              <div className="animate-pop-rot rounded-lg border border-line bg-cream p-5">
                <div className="flex items-center justify-between"><p className="font-mono text-[10px] uppercase tracking-widest text-mute">01 / Capture</p><span className="animate-pop-rot grid size-10 place-items-center rounded-md bg-brand text-ink"><FileText size={22} strokeWidth={1.7}/></span></div>
                <p className="workspace-heading mt-3 text-3xl">Start with what was said<span className="text-brand">.</span></p>
                <p className="mt-2 text-sm leading-relaxed text-mute">Paste an email, a message or call notes. We separate evidence from decisions still needed. Use the Bakery sample in Actions for a quick tour.</p>
              </div>
            )}
          </>
        ) : (
          <>
            {/* ---------------- reply loop ---------------- */}
            <div><p className="font-mono text-[10px] uppercase tracking-widest text-mute">Client clarification</p><h3 className="editorial-title mt-1 text-3xl">Close the gaps.</h3><p className="mt-1 text-xs text-mute">{openCount} open requirements · paste the client’s words verbatim.</p></div>

            {/* result banner sits at the top so it is never pushed out of view */}
            {replyMeta ? (
              (replyMeta.upgraded+replyMeta.added+replyMeta.resolved)>0 ? (
                <div className="animate-pop-rot rounded-lg border border-line bg-green-tint p-4">
                  <p className="font-mono text-[11.5px] font-bold uppercase tracking-wider">
                    Patch applied
                  </p>
                  <p className="mt-2 text-[17px] font-semibold leading-snug">
                    {replyMeta.upgraded} upgraded · {replyMeta.added} added · {replyMeta.resolved}{" "}
                    resolved
                  </p>
                  <div className="mt-2"><ProviderStatus meta={replyMeta}/></div>
                </div>
              ) : (
                <div className="brut-sm animate-pop-rot rounded-xl border-dashed bg-yellow-tint px-4 py-3">
                  <p className="font-mono text-[12px] font-bold uppercase">🫥 No changes</p>
                  <p className="mt-1 text-[14.5px] font-semibold leading-snug">
                    The reply didn&apos;t answer any open question. Upgrades must be grounded in the
                    client&apos;s own words, so nothing was changed.
                  </p>
                </div>
              )
            ) : null}

            {replyMeta&&(replyMeta.upgraded+replyMeta.added+replyMeta.resolved)===0&&<ProviderStatus meta={replyMeta}/>}

            <div
              className={cn(
                "glass-paper brut-sm relative overflow-hidden rounded-xl bg-cream transition-shadow",
                busy === "reply" && "animate-shake-soft",
              )}
            >
              {busy === "reply" ? (
                <span
                  className="animate-scan pointer-events-none absolute inset-x-0 top-0 z-10 h-2 border-y-[2.5px] border-line bg-blue"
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
                className="block w-full resize-none bg-white px-4 py-3 text-[15px] font-normal leading-[1.65] outline-none"
              />
              <div className="flex flex-wrap items-center gap-2 border-t border-line bg-cream p-3">
                <Btn
                  tone="blue"
                  onClick={onRunReply}
                  disabled={!replyText.trim() || busy !== null || brief.points.length === 0}
                  title={brief.points.length === 0 ? "Analyze a request first" : undefined}
                  wiggle={!!replyText.trim() && brief.points.length > 0}
                >
                  <IconSwap active={busy==="reply"} from={<ArrowRight size={16} strokeWidth={2.5}/>} to={<LoaderCircle size={16} className="animate-spin"/>}/>
                  {busy === "reply" ? "Reading reply…" : "Run reply loop"}
                </Btn>
                {busy === "reply" ? <BusyBar label="Matching answers" /> : null}
              </div>
            </div>

            {brief.points.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-cream px-3.5 py-2.5 text-[14px] font-semibold text-mute">
                👈 Analyze a request first — the reply loop needs open questions to answer.
              </p>
            ) : showSuggestions ? (
              <div className="animate-pop-rot rounded-xl border border-line bg-lilac-tint p-3">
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

            {evidenceReply.trim()&&latestReplyMarks>0&&<article className="source-sheet">
              <div className="source-sheet-header"><p className="font-mono text-[10px] uppercase tracking-widest text-mute">Last processed client reply</p><h3 className="editorial-title mt-1 text-[27px]">The answer.</h3><p className="mt-1 text-xs text-mute">{latestReplyMarks} linked quotes{latestReply?" · "+new Date(latestReply.createdAt).toLocaleDateString():""}</p></div>
              <p className="source-sheet-text whitespace-pre-wrap break-words"><MarkedText text={evidenceReply} points={latestReplyPoints} source="reply" activePointId={activePointId} onHoverPoint={onHoverPoint} onSelectPoint={onSelectPoint}/></p>
              <div className="source-sheet-footer text-xs text-mute">These highlights refer to the processed reply, never the current unsent draft.</div>
            </article>}
            <details className="text-xs text-mute"><summary className="cursor-pointer font-medium">How reply matching works</summary><p className="mt-2 leading-relaxed">Verbatim answers are checked against open questions. Matches update the source evidence; edited points are preserved. Ambiguous replies remain unresolved.</p></details>
          </>
        )}
      </div>

    </section>
  );
}
