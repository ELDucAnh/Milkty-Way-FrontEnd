import { useEffect, useLayoutEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
export default function HoverInfo({label,summary,title,details,footerAction,align="right",children}: {label?:string;summary:string;title?:string;details?: readonly {label:string;value:string}[];footerAction?:{label:string;onClick:()=>void};align?:"left"|"right";children?:ReactNode}) {
  const id=useId(), trigger=useRef<HTMLButtonElement>(null), panel=useRef<HTMLDivElement>(null), timer=useRef<number|undefined>(undefined);
  const [open,setOpen]=useState(false);const [position,setPosition]=useState({left:0,top:0,ready:false});
  const stop=()=>window.clearTimeout(timer.current);
  const show=()=>{stop();setOpen(true);};
  const hide=()=>{stop();timer.current=window.setTimeout(()=>{setOpen(false);setPosition(p=>({...p,ready:false}));},220);};
  const close=()=>{stop();setOpen(false);setPosition(p=>({...p,ready:false}));};
  useEffect(()=>()=>window.clearTimeout(timer.current),[]);
  useLayoutEffect(()=>{
    if(!open)return;
    const place=()=>{const el=panel.current,btn=trigger.current;if(!el||!btn)return;const r=btn.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight;setPosition({left:Math.max(8,Math.min(align==="right"?r.right-w:r.left,window.innerWidth-w-8)),top:Math.max(8,Math.min(r.bottom+6+h<=window.innerHeight-8?r.bottom+6:r.top-h-6,window.innerHeight-h-8)),ready:true});};
    const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!trigger.current?.contains(e.target)&&!panel.current?.contains(e.target))close();};
    const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){close();if(panel.current?.contains(document.activeElement))trigger.current?.focus();}};
    place();window.addEventListener("resize",place);document.addEventListener("scroll",place,true);document.addEventListener("pointerdown",outside);document.addEventListener("keydown",key);
    return()=>{window.removeEventListener("resize",place);document.removeEventListener("scroll",place,true);document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",key);};
  },[open,align]);
  const interactive=!!footerAction||!!children;
  const owner=trigger.current?.closest("[data-mw-dialog]")?.getAttribute("aria-labelledby")??undefined;
  return <span className="inline-flex shrink-0" onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
    <button ref={trigger} type="button" aria-label={label??title??"Thông tin"} aria-expanded={open} aria-describedby={open&&!interactive?id:undefined} aria-controls={open&&interactive?id:undefined} onPointerEnter={e=>{if(e.pointerType!=="touch")show();}} onPointerLeave={e=>{if(e.pointerType!=="touch")hide();}} onFocus={show} onBlur={e=>{if(!panel.current?.contains(e.relatedTarget as Node))hide();}} onClick={e=>{e.stopPropagation();show();if(interactive&&e.detail===0)requestAnimationFrame(()=>panel.current?.querySelector<HTMLElement>("button,a,input,select,[tabindex='0']")?.focus());}} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();close();}else if(e.key==="Tab"&&!e.shiftKey&&open&&interactive){const next=panel.current?.querySelector<HTMLElement>("button,a,input,select,[tabindex='0']");if(next){e.preventDefault();next.focus();}}}} className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-xs font-bold text-[var(--muted)] hover:text-[var(--primary)] focus-visible:outline focus-visible:outline-2">i</button>
    {open&&createPortal(<div ref={panel} id={id} data-mw-tooltip-owner={owner} role={interactive?"group":"tooltip"} aria-label={interactive?title??label??"Thông tin":undefined} onPointerEnter={stop} onPointerLeave={hide} onFocus={stop} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node)&&e.relatedTarget!==trigger.current)hide();}} onClick={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==="Escape"){trigger.current?.focus();close();}}} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-xl text-left text-[var(--text)]" style={{position:"fixed",width:288,maxWidth:"calc(100vw - 16px)",maxHeight:"calc(100vh - 16px)",overflowY:"auto",left:position.left,top:position.top,zIndex:owner?1100:75,visibility:position.ready?"visible":"hidden"}}>
      {title&&<div className="font-semibold text-xs text-[var(--heading-color)] mb-2">{title}</div>}<p className="text-xs leading-relaxed text-[var(--muted)]">{summary}</p>
      {!!details?.length&&<dl className="mt-2 rounded-lg bg-[var(--background)] p-2 text-xs space-y-1">{details.map((d,i)=><div className="flex justify-between gap-2" key={d.label+i}><dt className="text-[var(--muted)]">{d.label}</dt><dd className="font-semibold text-right break-words">{d.value}</dd></div>)}</dl>}{children}{footerAction&&<button type="button" className="mt-2 text-xs font-semibold text-[var(--primary)] hover:underline" onClick={()=>{close();footerAction.onClick();}}>{footerAction.label} →</button>}
    </div>,document.body)}
  </span>;
}
