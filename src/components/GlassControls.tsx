"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "./ui";

/** Same path topology across states so the browser interpolates the actual
 * stroke coordinates rather than replacing one SVG with another. */
const glyphs = {
  chevron: ["M6 9 L12 15 L18 9", "M12 12 L12 12 L12 12"],
  up: ["M6 15 L12 9 L18 15", "M12 12 L12 12 L12 12"],
  arrow: ["M4 12 L12 12 L20 12", "M14 6 L20 12 L14 18"],
  diagonal: ["M5 5 L12 12 L19 19", "M19 10 L19 19 L10 19"],
  menu: ["M4 6 L12 6 L20 6", "M4 12 L12 12 L20 12", "M4 18 L12 18 L20 18"],
  close: ["M6 6 L12 12 L18 18", "M12 12 L12 12 L12 12", "M6 18 L12 12 L18 6"],
  copy: ["M9 8 L20 8 L20 21 L9 21 L9 8", "M15 5 L15 3 L4 3 L4 16 L6 16"],
  check: ["M5 12 L9 16 L10 17 L16 11 L20 7", "M10 17 L10 17 L10 17 L10 17 L10 17"],
} as const;
export function MorphGlyph({name,size=18,className}:{name:keyof typeof glyphs;size?:number;className?:string}) {
  return <svg aria-hidden className={cn("morph-glyph",className)} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{glyphs[name].map((d,i)=><path key={i} d={d}/>)}</svg>;
}
/** Unrelated silhouettes crossfade/rotate in the same footprint. */
export function IconSwap({active,from,to}:{active:boolean;from:ReactNode;to:ReactNode}) {
  return <span aria-hidden className="icon-swap" data-active={active}><span>{from}</span><span>{to}</span></span>;
}

type Placement = {left:number;top?:number;bottom?:number;width:number;maxHeight:number;above:boolean};
function place(trigger:HTMLElement,minWidth:number,estimated:number):Placement {
  const r=trigger.getBoundingClientRect(), vw=document.documentElement.clientWidth, vh=window.innerHeight;
  const width=Math.min(vw-16,Math.max(r.width,minWidth));
  const down=vh-r.bottom-14, up=r.top-14, above=down<Math.min(estimated,260)&&up>down;
  return {left:Math.max(8,Math.min(r.left,vw-width-8)),...(above?{bottom:vh-r.top+6}:{top:r.bottom+6}),width,maxHeight:Math.max(60,above?up:down),above};
}
function useFloating(minWidth:number,estimated:number) {
  const trigger=useRef<HTMLButtonElement>(null), pop=useRef<HTMLDivElement>(null);
  const [position,setPosition]=useState<Placement|null>(null);
  function open(){if(trigger.current)setPosition(place(trigger.current,minWidth,estimated))}
  function close(restore=false){setPosition(null);if(restore)trigger.current?.focus({preventScroll:true})}
  const visible=!!position;
  useEffect(()=>{
    if(!visible)return;
    const outside=(event:PointerEvent)=>{if(!trigger.current?.contains(event.target as Node)&&!pop.current?.contains(event.target as Node))setPosition(null)};
    let frame=0;
    const resize=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
      if(!trigger.current)return;const r=trigger.current.getBoundingClientRect();
      if(r.bottom<=0||r.top>=window.innerHeight){setPosition(null);return}
      setPosition(place(trigger.current,minWidth,estimated));
    })};
    const scroll=(event:Event)=>{if(!pop.current?.contains(event.target as Node))resize()};
    document.addEventListener("pointerdown",outside,true);window.addEventListener("scroll",scroll,true);window.addEventListener("resize",resize);
    return()=>{document.removeEventListener("pointerdown",outside,true);window.removeEventListener("scroll",scroll,true);window.removeEventListener("resize",resize);cancelAnimationFrame(frame)};
  },[visible,minWidth,estimated]);
  const style:CSSProperties|undefined=position?{left:position.left,top:position.top,bottom:position.bottom,width:position.width,maxHeight:position.maxHeight,transformOrigin:position.above?"bottom left":"top left"}:undefined;
  return {position,trigger,pop,open,close,style};
}
type Option={value:string;label:string;status?:string};
export function GlassSelect({value,options,onChange,label,disabled=false,className,dark=false,status,minWidth=200}:{value:string;options:Option[];onChange:(value:string)=>void;label:string;disabled?:boolean;className?:string;dark?:boolean;status?:string;minWidth?:number}){
  const id=useId(), [index,setIndex]=useState(0), search=useRef({value:"",at:0});
  const {position,trigger,pop,open:openFloating,close,style}=useFloating(minWidth,options.length*43+16), isOpen=!!position;
  const selected=Math.max(0,options.findIndex(o=>o.value===value));
  const open=(next=selected)=>{if(disabled||!options.length)return;setIndex(next);openFloating()};
  const choose=(i:number)=>{const opt=options[i];if(opt){close(true);onChange(opt.value)}};
  function move(i:number){const next=Math.max(0,Math.min(options.length-1,i));setIndex(next);requestAnimationFrame(()=>{const el=document.getElementById(id+"-"+next),list=pop.current;if(!el||!list)return;const a=el.getBoundingClientRect(),b=list.getBoundingClientRect();if(a.bottom>b.bottom)list.scrollTop+=a.bottom-b.bottom;if(a.top<b.top)list.scrollTop-=b.top-a.top;})}
  function key(e:KeyboardEvent<HTMLButtonElement>){
    if(e.key==="Tab"){close();return}
    if(e.key==="Escape"&&isOpen){e.preventDefault();e.stopPropagation();close(true);return}
    if(["ArrowDown","ArrowUp","Home","End","Enter"," "].includes(e.key)){
      e.preventDefault();e.stopPropagation();
      if(!isOpen){open(e.key==="Home"?0:e.key==="End"?options.length-1:selected);return}
      if(e.key==="Enter"||e.key===" "){choose(index);return}
      move(e.key==="Home"?0:e.key==="End"?options.length-1:index+(e.key==="ArrowDown"?1:-1));return;
    }
    if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
      e.preventDefault();e.stopPropagation();const now=Date.now();search.current={value:(now-search.current.at<600?search.current.value:"")+e.key.toLowerCase(),at:now};
      const next=options.findIndex(o=>o.label.toLowerCase().startsWith(search.current.value));if(next>=0){if(isOpen)move(next);else open(next)}
    }
  }
  return <><button ref={trigger} type="button" role="combobox" aria-label={label} aria-expanded={isOpen} aria-haspopup="listbox" aria-controls={isOpen?id:undefined} aria-activedescendant={isOpen?id+"-"+index:undefined} disabled={disabled} data-status={status} className={cn("glass-select",dark&&"glass-select-dark",className)} onClick={e=>{e.stopPropagation();if(isOpen)close();else open()}} onKeyDown={key} onBlur={e=>{if(!pop.current?.contains(e.relatedTarget as Node))close()}}><span className="glass-select-label">{options[selected]?.label??value}</span><MorphGlyph name={isOpen?"up":"chevron"} size={16}/></button>
  {isOpen&&createPortal(<div ref={pop} id={id} role="listbox" aria-label={label} className={cn("glass-floating glass-options",dark&&"glass-floating-dark")} style={style} onClick={e=>e.stopPropagation()}>{options.map((o,i)=><div key={o.value} id={id+"-"+i} role="option" aria-selected={o.value===value} data-highlight={i===index} className="glass-option" onMouseDown={e=>e.preventDefault()} onPointerMove={e=>{if(e.pointerType==="mouse")setIndex(i)}} onClick={()=>choose(i)}>{o.status&&<span className="glass-option-dot" data-status={o.status}/>}<span>{o.label}</span><MorphGlyph name="check" size={14} className={o.value===value?"option-check":"option-check hidden-check"}/></div>)}</div>,document.body)}</>;
}

/** A floating action directory. Native buttons retain their semantics, and the
 * menu is clamped to the viewport, outside the document's clipping panels. */
export function GlassActionMenu({label,children,icon,className,minWidth=210}:{label:string;children:ReactNode;icon?:ReactNode;className?:string;minWidth?:number}){
  const id=useId();const {position,trigger,pop,open:openFloating,close,style}=useFloating(minWidth,290);const open=!!position;
  const controls=()=>Array.from(pop.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")??[]);
  function launch(focus:boolean){openFloating();if(focus)requestAnimationFrame(()=>controls()[0]?.focus())}
  return <><button type="button" ref={trigger} aria-label={label} aria-expanded={open} aria-controls={open?id:undefined} className={cn("glass-action-trigger",className)} onClick={()=>open?close():launch(false)} onKeyDown={e=>{if(e.key==="ArrowDown"||e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();if(open)controls()[0]?.focus();else launch(true)}else if(e.key==="Escape"&&open){e.stopPropagation();close(true)}else if(e.key==="Tab"&&open){const items=controls();if(!e.shiftKey&&items.length){e.preventDefault();items[0].focus()}else close()}}}>{icon}{label}<MorphGlyph name={open?"up":"chevron"} size={15}/></button>
  {open&&createPortal(<div id={id} ref={pop} role="group" aria-label={label+" options"} className="glass-floating glass-actions" style={style} onClick={e=>{if((e.target as HTMLElement).closest("button"))close(true);e.stopPropagation()}} onKeyDown={e=>{const items=controls(),idx=items.indexOf(document.activeElement as HTMLButtonElement);if(e.key==="Escape"){e.stopPropagation();close(true)}else if(e.key==="ArrowDown"||e.key==="ArrowUp"||e.key==="Home"||e.key==="End"){e.preventDefault();e.stopPropagation();items[e.key==="Home"?0:e.key==="End"?items.length-1:(idx+(e.key==="ArrowDown"?1:-1)+items.length)%items.length]?.focus()}else if(e.key==="Tab"&&((e.shiftKey&&idx===0)||(!e.shiftKey&&idx===items.length-1))){e.preventDefault();close(true)}}}>{children}</div>,document.body)}</>;
}
