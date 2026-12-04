import type { ReactNode } from "react";
import Modal from "./Modal";
// MW-02: backwards-compatible adapter for legacy SideDrawer call sites.
export default function CenteredPanel({isOpen,onClose,title,subtitle,badge,footer,children,widthClass="max-w-[520px]"}: {isOpen:boolean;onClose:()=>void;title:string;subtitle?:string;badge?:ReactNode;footer?:ReactNode;children:ReactNode;widthClass?:string}) {
  const width=Number(/max-w-\[(\d+)px\]/.exec(widthClass)?.[1]??520);
  return <Modal open={isOpen} onClose={onClose} title={title} size={width>=900?"2xl":width>=600?"xl":"lg"} footer={footer} closeOnBackdrop={true}>
    {(subtitle||badge)&&<div className="flex flex-wrap items-center gap-2 mb-4 text-xs text-[var(--muted)]">{subtitle&&<p>{subtitle}</p>}{badge}</div>}
    <div className="min-w-0 space-y-4">{children}</div>
  </Modal>;
}
