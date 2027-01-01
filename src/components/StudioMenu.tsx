"use client";

import { useEffect, useRef } from "react";
import { ArrowRight, X, FileText, ScanLine, Network, Users, Command, Sparkles } from "lucide-react";
import { MorphGlyph } from "./GlassControls";
import { Wordmark, Mascot } from "./fx";
import type { StudioView } from "./NegotiationStudio";
import type { Mood } from "./fx";

type Props = {
  active: StudioView;
  close: () => void;
  navigate: (view: StudioView) => void;
  onDecision: () => void;
  onSample: () => void;
  onCommand: () => void;
  onHelp: () => void;
  onMotion: () => void;
  openCount: number;
  busy: boolean;
  stale: boolean;
  motion: boolean;
  mood: Mood;
};

const views:StudioView[]=["Overview","Brief","Scope DNA","Negotiation","Client room","Black box","Delivery"];

/** Adapted from Kartik's Algoground SiteMenu: native modal, large route
 * directory, editorial feature cards, angled backdrop and staggered motion. */
export default function StudioMenu({active,close,navigate,onDecision,onSample,onCommand,onHelp,onMotion,openCount,busy,stale,motion,mood}:Props) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current;
    if(!dialog)return;
    dialog.showModal();
    return()=>{if(dialog.open)dialog.close()};
  },[]);
  const route=(view:StudioView)=>{close();navigate(view)};
  const decision=()=>{close();if(openCount&&!busy&&!stale)onDecision();else navigate("Brief")};
  const picks=[
    {title:"Brief",topic:"Evidence",description:"Capture the original request and inspect every source-linked requirement.",label:"Workroom",Icon:FileText,run:()=>route("Brief")},
    {title:"Decision desk",topic:"Focus",description:openCount?`${openCount} open ${openCount===1?"decision":"decisions"}. Review the next question with its evidence.`:"Review one unresolved decision at a time, with the original evidence.",label:"Interactive review",Icon:ScanLine,run:decision},
    {title:"Scope DNA",topic:"Impact",description:"Map requirements, dependencies and what changes could affect.",label:"Scope map",Icon:Network,run:()=>route("Scope DNA")},
    {title:"Client room",topic:"Approval",description:"Send focused questions or return a review against a locked version.",label:"Collaboration",Icon:Users,run:()=>route("Client room")},
  ];
  return <dialog ref={ref} id="studio-menu" className="br-site-menu" aria-label="Explore BriefReady" onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="br-menu-backdrop" aria-hidden><div className="br-menu-fins">{Array.from({length:7},(_,i)=><i key={i} style={{transform:`translateY(${i*13}vh) rotate(${-30+i*2}deg)`}}/>)}</div></div>
    <section className="br-menu-pane">
      <div className="br-menu-top"><span className="flex items-center gap-2"><span className="brand-mascot"><Mascot mood={mood} className="!size-9"/></span><span className="text-[19px]"><Wordmark/></span></span><ArrowRight className="ml-auto mr-4 hidden text-white/65 sm:block" size={19}/><button type="button" aria-label="Close menu" title="Close menu" onClick={close} autoFocus><X size={22} strokeWidth={1.7}/></button></div>
      <nav className="br-menu-routes" aria-label="Workspace sections">{views.map((view,i)=><button key={view} type="button" aria-current={active===view?"page":undefined} style={{animationDelay:`${70+i*35}ms`}} onClick={()=>route(view)}><span>{view}</span><MorphGlyph name={active===view?"diagonal":"arrow"}/></button>)}</nav>
      <div className="br-menu-more"><small>Workspace tools</small>
        <button onClick={()=>{close();onCommand()}}><Command size={14}/> Quick actions <kbd>⌘ K</kbd></button>
        <button disabled={busy} onClick={()=>{close();onSample()}}><Sparkles size={14}/> Load bakery example</button>
        <button onClick={()=>{close();onHelp()}}>Keyboard shortcuts</button>
        <button aria-pressed={motion} onClick={onMotion}>Motion <span>{motion?"on":"off"}</span></button>
      </div>
    </section>
    <section className="br-menu-picks" aria-label="Featured workspace tools">{picks.map(({title,topic,description,label,Icon,run},i)=><button type="button" key={title} className="br-menu-ticket" style={{animationDelay:`${i*55}ms`}} onClick={run}><div><h2>{title} <ArrowRight size={17}/><span>{topic}</span></h2><p>{description}</p><small>({label})</small></div><span className="br-menu-stamp"><Icon strokeWidth={1.45}/></span></button>)}
      <button type="button" className="br-menu-all" onClick={()=>route("Overview")}>Back to project overview <ArrowRight size={20}/></button>
    </section>
  </dialog>;
}
