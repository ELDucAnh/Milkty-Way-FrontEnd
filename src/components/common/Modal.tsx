import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

export interface ModalProps {
  open?: boolean; isOpen?: boolean; title: string; children: ReactNode;
  onClose: () => void; footer?: ReactNode; size?: "sm"|"md"|"lg"|"xl"|"2xl";
  closeOnBackdrop?: boolean; className?: string;
}
const sizes = { sm: 400, md: 520, lg: 680, xl: 860, "2xl": 1080 };
const selectors = 'button:not([disabled]),a[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
// MW-02: one shared centered dialog, stack-aware focus and scroll locking.
let locks = 0, previousOverflow = "";
function lockBody() { if (locks++ === 0) { previousOverflow = document.body.style.overflow; document.body.style.overflow = "hidden"; } }
function unlockBody() { if (locks > 0 && --locks === 0) document.body.style.overflow = previousOverflow; }
function topDialog() { const nodes = document.querySelectorAll<HTMLElement>('[data-mw-dialog]'); return nodes[nodes.length - 1]; }
export default function Modal({open,isOpen,title,children,onClose,footer,size="md",className="",closeOnBackdrop=true}: ModalProps) {
  const active = open ?? isOpen ?? false;
  const titleId = useId(), ref = useRef<HTMLDivElement>(null), close = useRef(onClose);
  useEffect(()=>{close.current=onClose;},[onClose]);
  useEffect(()=>{
    if(!active)return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog=ref.current; if(!dialog)return;
    const isTop=()=>topDialog()===dialog;
    const focusables=()=>Array.from(dialog.querySelectorAll<HTMLElement>(selectors)).filter(el=>el.getClientRects().length>0);
    const focusFirst=()=>{(focusables()[0]??dialog).focus();};
    lockBody(); if(isTop())focusFirst();
    const key=(event:KeyboardEvent)=>{
      if(!isTop()||event.defaultPrevented)return;
      if(event.key==='Escape'){event.preventDefault();close.current();return;}
      if(event.key!=='Tab')return;
      const els=focusables(),first=els[0],last=els[els.length-1];
      if(!first||!last){event.preventDefault();dialog.focus();return;}
      if(event.shiftKey&&(document.activeElement===first||document.activeElement===dialog)){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    };
    const focus=(event:FocusEvent)=>{if(!isTop()||!(event.target instanceof Node))return;const owner=event.target instanceof Element?event.target.closest("[data-mw-tooltip-owner]")?.getAttribute("data-mw-tooltip-owner"):null;if(!dialog.contains(event.target)&&owner!==titleId)focusFirst();};
    document.addEventListener('keydown',key);document.addEventListener('focusin',focus);
    return()=>{document.removeEventListener('keydown',key);document.removeEventListener('focusin',focus);unlockBody();queueMicrotask(()=>{const top=topDialog();if(before?.isConnected&&(!top||top.contains(before)))before.focus();else if(top&&!top.contains(document.activeElement))top.focus();});};
  },[active,titleId]);
  if(!active)return null;
  return createPortal(<div className="modal-backdrop" style={{position:"fixed",inset:0,zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:16,overflow:"hidden"}} onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget&&closeOnBackdrop&&topDialog()===ref.current)onClose();}}>
    <div data-mw-dialog ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`modal-box ${className}`} style={{width:"100%",maxWidth:sizes[size],maxHeight:"calc(100dvh - 32px)",display:"flex",flexDirection:"column",minWidth:0,margin:0,overflow:"hidden"}}>
      <div className="modal-header" style={{flexShrink:0}}><h2 id={titleId} className="text-[17px] font-bold text-[var(--heading-color)]">{title}</h2><button type="button" className="btn btn-ghost btn-icon" aria-label="Đóng hộp thoại" onClick={onClose}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div>
      <div className="modal-body" style={{minHeight:0,overflowY:"auto",overscrollBehavior:"contain"}}>{children}</div>
      {footer!==undefined&&<div className="modal-footer flex-wrap" style={{flexShrink:0}}>{footer}</div>}
    </div>
  </div>,document.body);
}
