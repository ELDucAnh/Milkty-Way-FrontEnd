import { useId, useState } from "react";
export default function IngredientSearch({options, value, onChange}: {options: readonly {value:string; label:string}[]; value:string; onChange:(value:string)=>void}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const normalize = (s:string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi,"d").toLowerCase();
  const rows = options.filter(x=>normalize(x.label).includes(normalize(query)));
  const choose = (v:string) => {onChange(v);setOpen(false);setQuery("");setIndex(0);};
  return <div className="relative min-w-0" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node)){setOpen(false);setQuery("");}}}>
    <input role="combobox" aria-label="Tìm nguyên liệu" aria-expanded={open} aria-controls={id} aria-autocomplete="list" aria-activedescendant={open&&rows[index]?id+"-"+index:undefined} className="form-input min-w-[180px]" placeholder="Gõ mã hoặc tên nguyên liệu" value={open?query:options.find(x=>x.value===value)?.label??""} onFocus={()=>{setOpen(true);setQuery("");setIndex(0);}} onChange={e=>{setQuery(e.target.value);setIndex(0);setOpen(true);}} onKeyDown={e=>{if(e.key==="Escape"){setOpen(false);setQuery("");}else if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();setOpen(true);setIndex(i=>Math.min(Math.max(0,i+(e.key==="ArrowDown"?1:-1)),Math.max(0,rows.length-1)));}else if(e.key==="Enter"&&open){e.preventDefault();if(rows[index])choose(rows[index].value);}}}/>
    {open && <div id={id} role="listbox" className="absolute left-0 top-full mt-1 z-40 min-w-full w-max max-w-[min(300px,80vw)] max-h-60 overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-lg p-1">{rows.length?rows.map((x,i)=><button key={x.value} id={id+"-"+i} type="button" role="option" aria-selected={x.value===value} className={"block text-left w-full px-3 py-2 rounded text-xs "+(i===index?"bg-[var(--background)]":"")} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(x.value)}>{x.label}</button>):<p className="text-xs p-3 text-[var(--muted)]">Không tìm thấy nguyên liệu</p>}</div>}
  </div>;
}
