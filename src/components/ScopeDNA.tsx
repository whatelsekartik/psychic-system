"use client";
import { useState } from "react";
import { Network, ArrowUpRight, Plus, X, Move, Link2 } from "lucide-react";
import { suggestedLinks, type Negotiation, type ScopeLink } from "@/lib/negotiation";
import type { Brief, BriefPoint } from "@/lib/types";
import { Btn, cn } from "./ui";

export default function ScopeDNA({brief, data, onChange, onInspect}:{
  brief:Brief; data:Negotiation; onChange:(next:Negotiation)=>void; onInspect:(id:string)=>void;
}){
  const [selected,setSelected]=useState<string|null>(null);
  const [target,setTarget]=useState("");
  const [zoom,setZoom]=useState(.9);
  const [showSuggestions,setShowSuggestions]=useState(true);
  const points=brief.points;
  const group=(p:BriefPoint)=>p.type==="deliverable"?0:["feature","constraint"].includes(p.type)?1:2;
  const groups=[0,0,0];
  const positions=Object.fromEntries(points.map(p=>{const col=group(p);const row=groups[col]++;return [p.id,data.positions[p.id]??{x:30+col*246,y:58+row*118}]}));
  const links=[...data.links.filter(l=>positions[l.from]&&positions[l.to]),...suggestedLinks(points).filter(l=>!data.links.some(d=>d.from===l.from&&d.to===l.to||d.from===l.to&&d.to===l.from))];
  const current=points.find(p=>p.id===selected);
  const width=Math.max(780,...Object.values(positions).map(p=>p.x+220));
  const height=Math.max(510,...Object.values(positions).map(p=>p.y+136));
  function saveLink(link:ScopeLink){onChange({...data,links:[...data.links.filter(l=>!(l.from===link.from&&l.to===link.to||l.from===link.to&&l.to===link.from)),{...link,confirmed:true}]})}
  function removeLink(link:ScopeLink){onChange({...data,links:data.links.filter(l=>!(l.from===link.from&&l.to===link.to))})}
  function node(p:BriefPoint){const pos=positions[p.id];return <button key={p.id} type="button" className={cn("absolute w-[200px] min-h-[90px] rounded-md border border-line bg-white p-3 text-left shadow-sm transition-shadow touch-none",selected===p.id&&"ring-2 ring-blue", p.label==="Missing"&&"border-l-4 border-l-[#bd7769]",p.label==="Unclear"&&"border-l-4 border-l-[#b18d50]",p.label==="Confirmed"&&"border-l-4 border-l-[#7c9e80]")} style={{left:pos.x,top:pos.y}}
    onClick={()=>setSelected(p.id)} onPointerDown={e=>{setSelected(p.id);const el=e.currentTarget;const startX=e.clientX,startY=e.clientY;el.setPointerCapture(e.pointerId);
      const move=(m:PointerEvent)=>{el.style.left=Math.max(0,pos.x+(m.clientX-startX)/zoom)+"px";el.style.top=Math.max(0,pos.y+(m.clientY-startY)/zoom)+"px"};
      const stop=(up:PointerEvent)=>{el.removeEventListener("pointermove",move);el.removeEventListener("pointerup",stop);el.removeEventListener("pointercancel",stop);if(Math.abs(up.clientX-startX)+Math.abs(up.clientY-startY)>3)onChange({...data,positions:{...data.positions,[p.id]:{x:Math.max(0,pos.x+(up.clientX-startX)/zoom),y:Math.max(0,pos.y+(up.clientY-startY)/zoom)}}})};
      el.addEventListener("pointermove",move);el.addEventListener("pointerup",stop);el.addEventListener("pointercancel",stop);
    }}>
      <span className="flex justify-between font-mono text-[10px] uppercase">{p.type}<Move size={12}/></span><strong className="mt-1 block line-clamp-2 text-sm">{p.text}</strong><span className="text-[11px] font-bold">{p.label}</span>
    </button>}
  return <section className="grid min-h-[570px] gap-4 xl:grid-cols-[minmax(0,1fr)_285px]">
    <div className="brut min-w-0 overflow-hidden rounded-xl bg-white flex flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3"><div className="flex items-center gap-2"><Network size={19}/><h2 className="font-extrabold">Scope DNA</h2></div><div className="flex flex-wrap items-center gap-2"><Btn onClick={()=>setZoom(z=>Math.max(.55,z-.15))}>−</Btn><span className="font-mono text-xs">{Math.round(zoom*100)}%</span><Btn onClick={()=>setZoom(z=>Math.min(1.5,z+.15))}>+</Btn><Btn onClick={()=>{onChange({...data,positions:{}});setZoom(.9)}}>Reset</Btn><label className="flex items-center gap-1.5 text-xs text-mute"><input type="checkbox" checked={showSuggestions} onChange={e=>setShowSuggestions(e.target.checked)}/> Suggestions</label></div></header>
      {!points.length?<div className="p-8 text-sm">Capture and analyze a request to create your scope map.</div>:<div className="thin-scroll relative flex-1 min-h-[460px] max-h-[68vh] overflow-auto bg-cream" style={{backgroundImage:"radial-gradient(#cbc8bd 0.8px, transparent 0.8px)",backgroundSize:"20px 20px"}}><div style={{width:width*zoom,height:height*zoom}}><div className="relative origin-top-left" style={{width,height,transform:`scale(${zoom})`}}>
        <div aria-hidden className="pointer-events-none absolute top-4 left-[30px] flex w-[730px] text-[10px] font-mono uppercase tracking-widest text-mute"><span className="w-[246px]">01 / Deliverables</span><span className="w-[246px]">02 / Implementation</span><span>03 / Commercial terms</span></div><svg className="absolute inset-0 pointer-events-none" width={width} height={height}>{links.filter(l=>l.confirmed||showSuggestions).map((l,i)=>{const a=positions[l.from],b=positions[l.to];return a&&b?<path key={i} d={`M${a.x+100},${a.y+45} C${a.x+180},${a.y+45} ${b.x+20},${b.y+45} ${b.x+100},${b.y+45}`} fill="none" stroke={l.confirmed?"#a74722":"#a5a299"} opacity={selected&&(l.from!==selected&&l.to!==selected)?0.13:l.confirmed?0.9:0.55} strokeWidth={l.confirmed?2.5:1.4} strokeDasharray={l.confirmed?undefined:"6 7"}/>:null})}</svg>{points.map(node)}</div></div></div>}
      <p className="border-t border-line p-2 text-xs font-mono">Drag nodes · solid = confirmed dependency · dashed = suggested, not verified</p>
    </div>
    <aside className="brut thin-scroll  rounded-xl bg-white p-4">
      <h3 className="font-mono text-xs uppercase text-mute">Evidence inspector</h3>{current?<><h2 className="mt-3 text-xl font-extrabold">{current.text}</h2><p className="mt-2 text-sm">{current.label} · {current.type}</p><blockquote className="mt-3 rounded-xl bg-cream p-3 text-sm">{current.quote || "No original quote; ask for evidence."}</blockquote><Btn onClick={()=>onInspect(current.id)}><ArrowUpRight size={14}/>Inspect in brief</Btn><h3 className="mt-5 font-extrabold">Dependencies</h3>
      {links.filter(l=>l.from===current.id||l.to===current.id).slice(0,20).map((l,i)=><div key={i} className="my-2 rounded-lg border border-line p-2 text-xs"><p>{points.find(p=>p.id===(l.from===current.id?l.to:l.from))?.text}</p><p className="text-mute">{l.reason}</p><button className="mt-1 font-bold underline" onClick={()=>l.confirmed?removeLink(l):saveLink(l)}>{l.confirmed?"Remove confirmed link":"Confirm dependency"}</button></div>)}
      <label className="text-xs font-bold">Add manual dependency<select className="mt-1 w-full rounded-lg border border-line p-2" value={target} onChange={e=>setTarget(e.target.value)}><option value="">Select another point</option>{points.filter(p=>p.id!==current.id).map(p=><option key={p.id} value={p.id}>{p.text}</option>)}</select></label><Btn disabled={!target} onClick={()=>{saveLink({from:current.id,to:target,reason:"Operator confirmed",confirmed:true});setTarget("")}}><Plus size={14}/> Connect</Btn></>:<div className="mt-4 text-sm text-mute"><Link2 size={24}/><p className="mt-2">Select a point to inspect its evidence and dependencies.</p></div>}
      {current&&<button className="mt-3 text-xs underline" onClick={()=>setSelected(null)}><X size={12} className="inline"/> Clear selection</button>}
    </aside>
  </section>
}
