import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export default function AnchoredActionMenu({anchor, onClose, children}: {anchor: HTMLElement | null; onClose:()=>void; children:ReactNode}) {
  const panel=useRef<HTMLDivElement>(null);
  const close=useRef(onClose); close.current=onClose;
  const [position,setPosition]=useState({left:0,top:0,ready:false});
  useLayoutEffect(()=>{
    if(!anchor)return;
    const place=()=>{
      const el=panel.current;if(!el||!anchor.isConnected){close.current();return;}
      const r=anchor.getBoundingClientRect();const w=el.offsetWidth,h=el.offsetHeight;
      setPosition({left:Math.max(8,Math.min(r.right-w,window.innerWidth-w-8)),top:Math.max(8,Math.min(r.bottom+5+h<=window.innerHeight-8?r.bottom+5:r.top-h-5,window.innerHeight-h-8)),ready:true});
    };
    const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!anchor.contains(e.target)&&!panel.current?.contains(e.target))close.current();};
    const key=(e:KeyboardEvent)=>{
      if(e.key==="Escape"){e.preventDefault();close.current();anchor.focus();}
      else if(e.key==="ArrowDown"||e.key==="ArrowUp"){const buttons=Array.from(panel.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])")??[]);if(!buttons.length)return;e.preventDefault();const i=buttons.indexOf(document.activeElement as HTMLButtonElement);buttons[(i+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length]?.focus();}
    };
    place();panel.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
    document.addEventListener("pointerdown",outside);document.addEventListener("keydown",key);document.addEventListener("scroll",place,true);window.addEventListener("resize",place);
    return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",key);document.removeEventListener("scroll",place,true);window.removeEventListener("resize",place);};
  },[anchor]);
  if(!anchor)return null;
  return createPortal(<div ref={panel} role="group" aria-label="Thao tác lô sản xuất" onClick={e=>e.stopPropagation()} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg py-1 text-left" style={{position:"fixed",left:position.left,top:position.top,width:192,maxWidth:"calc(100vw - 16px)",maxHeight:"calc(100vh - 16px)",overflowY:"auto",zIndex:70,visibility:position.ready?"visible":"hidden"}} onBlur={e=>{if(e.relatedTarget instanceof Node&&!e.currentTarget.contains(e.relatedTarget)&&e.relatedTarget!==anchor)close.current();}}>{children}</div>,document.body);
}
