"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, FileText, X } from "lucide-react";
import type { Brief, RankedQuestion } from "@/lib/types";
import { Btn, cn } from "./ui";
import { MorphGlyph } from "./GlassControls";

type Props = {
  brief: Brief;
  ranked: RankedQuestion[];
  initialIndex: number;
  onClose: () => void;
  onInspect: (q: RankedQuestion) => void;
  onPrepareReply: (text: string) => void;
  onCopyAll: () => void;
};

/** Focused, one-question-at-a-time review. No decisions are automatically
 * approved: only actual entered reply text is forwarded to the existing loop. */
export default function DecisionDesk({brief,ranked,initialIndex,onClose,onInspect,onPrepareReply,onCopyAll}:Props) {
  const [index,setIndex]=useState(Math.min(Math.max(initialIndex,0),Math.max(0,ranked.length-1)));
  const [drafts,setDrafts]=useState<Record<string,string>>({});
  const [copied,setCopied]=useState(false);
  const panel=useRef<HTMLDivElement>(null);
  const closeButton=useRef<HTMLButtonElement>(null);
  const hasDrafts=useRef(false);
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null;
    closeButton.current?.focus();
    const original=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const key=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();event.stopPropagation();if(!hasDrafts.current||window.confirm("Close the desk and discard the unprepared answer drafts?"))onClose();return}
      if(event.key!=="Tab")return;
      const nodes=Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled), [href], [tabindex="0"]')??[]);
      if(!nodes.length)return;
      if(event.shiftKey&&document.activeElement===nodes[0]){event.preventDefault();nodes.at(-1)?.focus()}
      else if(!event.shiftKey&&document.activeElement===nodes.at(-1)){event.preventDefault();nodes[0].focus()}
    };
    document.addEventListener("keydown",key,true);
    return()=>{document.removeEventListener("keydown",key,true);document.body.style.overflow=original;previous?.focus()};
  },[onClose]);
  const q=ranked[index];
  const point=q?.kind==="point"?brief.points.find(p=>p.id===q.refId):undefined;
  const conflict=q?.kind==="conflict"?brief.conflicts.find(c=>c.id===q.refId):undefined;
  const fragments=point?.quote?[{label:point.quoteSource==="reply"?"Client reply":"Original request",text:point.quote,span:point.quoteSpan}]:conflict?[{label:"Source A",text:conflict.sideA.quote,span:conflict.sideA.span},{label:"Source B",text:conflict.sideB.quote,span:conflict.sideB.span}]:[];
  const draftCount=ranked.filter(q=>drafts[q.key]?.trim()).length;
  const prepared=ranked.map(q=>drafts[q.key]?.trim()).filter(Boolean).join("\n\n");
  useEffect(()=>{hasDrafts.current=draftCount>0},[draftCount]);
  function advance(next:number){setIndex(next);setCopied(false)}
  async function copyQuestion(){if(!q)return;try{await navigator.clipboard.writeText(q.text);setCopied(true)}catch{setCopied(false)}}
  const close=()=>{if(!draftCount||window.confirm("Close the desk and discard the unprepared answer drafts?"))onClose()};
  return <div className="glass-scrim fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-6" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}>
    <div ref={panel} className="glass-dialog decision-desk animate-drop-in flex max-h-[calc(100dvh-24px)] w-full max-w-[1100px] flex-col overflow-hidden rounded-2xl border border-ink sm:max-h-[90dvh]" role="dialog" aria-modal="true" aria-labelledby="decision-desk-title">
      <header className="glass-dark-header flex items-center justify-between gap-3 bg-ink px-4 py-4 text-white sm:px-7">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-brand text-ink"><FileText size={20} strokeWidth={1.8}/></span>
          <div><p className="font-mono text-[10px] uppercase tracking-widest text-[#b9b4aa]">BriefReady / Focus mode</p><h2 id="decision-desk-title" className="workspace-heading text-lg sm:text-2xl">Decision desk<span className="text-brand">.</span></h2></div>
        </div>
        <button ref={closeButton} onClick={close} aria-label="Close decision desk" className="grid size-9 place-items-center rounded-md border border-white/20 hover:bg-white/10"><X size={18}/></button>
      </header>
      {!q?<div className="p-8"><h3 className="workspace-heading text-3xl">No open decisions.</h3><p className="mt-3 text-sm text-mute">Review the quote readiness and lock the agreed scope when ready.</p><div className="mt-6"><Btn onClick={onClose}>Return to workspace</Btn></div></div>:<>
        <div className="thin-scroll flex-1 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-7"><p className="font-mono text-[11px] font-semibold uppercase tracking-wide">Question {String(index+1).padStart(2,"0")} / {String(ranked.length).padStart(2,"0")}</p><p className="text-xs text-mute">{draftCount} answer {draftCount===1?"draft":"drafts"} · no decisions approved yet</p></div>
          <div className="grid lg:grid-cols-[.75fr_1.25fr]">
            <aside className="relative min-w-0 overflow-hidden border-b border-line bg-cream p-5 sm:p-7 lg:border-b-0 lg:border-r">
              <div className="flex items-baseline justify-between"><span className="workspace-heading text-[52px] leading-none text-ink">{String(index+1).padStart(2,"0")}<span className="text-brand">.</span></span><span className="font-mono text-[11px] uppercase text-mute">Source evidence</span></div>
              <p className="mt-4 text-xs font-medium uppercase tracking-wider text-mute">{point?.type??"Scope trade-off"}</p>
              <h3 className="mt-1 break-words text-lg font-semibold">{point?.text??conflict?.summary??"Open decision"}</h3>
              {fragments.length?fragments.map((f,i)=><blockquote key={i} className="mt-4 rounded-md border-l-4 border-brand bg-white p-4"><p className="font-mono text-[10px] uppercase tracking-wide text-mute">{f.label}{f.span?` · chars ${f.span.start}–${f.span.end}`:""}</p><p className="mt-2 break-words text-sm leading-relaxed">“{f.text}”</p></blockquote>):<div className="mt-4 rounded-md border border-dashed border-line p-4 text-sm leading-relaxed text-mute">No source quote is available. This is a missing decision rather than a confirmed requirement.</div>}
              <button onClick={()=>{if(!draftCount||window.confirm("Open the original card and discard the unprepared answer drafts?"))onInspect(q)}} className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-blue underline underline-offset-4">Inspect in brief <ArrowUpRight size={15}/></button>
            </aside>
            <section key={q.key} className="editorial-section min-w-0 p-5 sm:p-7">
              <div className="flex flex-wrap items-center gap-2"><span className={cn("rounded-md px-2 py-1 text-[11px] font-semibold",q.priority===1?"bg-brand text-ink":"bg-cream text-mute")}>Priority {q.priority}</span><span className="text-xs text-mute">{q.kind==="conflict"?"Trade-off":"Clarification"}</span></div>
              <h3 className="workspace-heading mt-4 break-words text-[clamp(24px,3vw,39px)] leading-[1.06]">{q.text}</h3>
              <p className="mt-3 break-words text-sm leading-relaxed text-mute">{q.reason}</p>
              <div className="mt-5 flex flex-wrap gap-2"><Btn onClick={copyQuestion}><MorphGlyph size={14} name={copied?"check":"copy"}/> {copied?"Copied":"Copy question"}</Btn><button onClick={onCopyAll} className="px-2 text-xs font-medium text-mute underline underline-offset-4">Copy top questions</button></div>
              <label className="mt-6 block text-sm font-semibold" htmlFor="desk-answer">Client’s actual answer <span className="font-normal text-mute">· optional</span></label>
              <textarea id="desk-answer" className="mt-2 min-h-28 w-full resize-y rounded-lg border border-line bg-white p-3 text-sm leading-relaxed" rows={4} maxLength={4000} placeholder="Paste what they said. Leave blank if the answer is still pending." value={drafts[q.key]??""} onChange={e=>setDrafts(d=>({...d,[q.key]:e.target.value}))}/>
              {prepared.length>20_000&&<p role="alert" className="mt-2 text-xs text-blue">The combined answers exceed the 20,000-character limit. Shorten the drafts before preparing a reply.</p>}<p className="mt-2 text-[11px] text-mute">Drafts stay in this desk until you send them to the reply editor. Nothing is sent to your client.</p>
            </section>
          </div>
        </div>
        <footer className="glass-dialog-footer flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-7">
          <div aria-label="Open questions" className="flex max-w-full flex-wrap items-center gap-2">
            <Btn disabled={index<=0} onClick={()=>advance(index-1)}><ArrowLeft size={15}/> Previous</Btn>
            <Btn disabled={index>=ranked.length-1} onClick={()=>advance(index+1)}>Next <ArrowRight size={15}/></Btn>
            <div className="hidden max-w-[160px] flex-wrap gap-1 sm:flex" aria-hidden>{ranked.slice(0,30).map((item,i)=><span key={item.key} className={cn("h-1.5 w-2 rounded-sm",i===index?"bg-brand":drafts[item.key]?.trim()?"bg-ink":"bg-line")}/>)}</div>
          </div>
          <Btn tone="blue" disabled={!draftCount||prepared.length>20_000} onClick={()=>onPrepareReply(prepared)}>Prepare reply {draftCount? `(${draftCount})`:""} <ArrowRight size={15}/></Btn>
        </footer>
      </>}
    </div>
  </div>;
}
