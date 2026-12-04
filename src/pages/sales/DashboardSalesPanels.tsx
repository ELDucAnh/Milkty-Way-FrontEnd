import { useEffect, useMemo, useState } from "react";
import TemplateChart from "../../components/sales/TemplateChart";
import { loadOrders, STORAGE_ORDERS, type SalesOrder } from "../shared/sales-orders-store";
import { formatCurrency } from "../shared/formatters";
import { buckets, chartData, fromWeek, inPeriod, localParts, previousPeriod, productTotals, recordedSale, summary, todayVN, weekValue, type Metric, type Period, type PeriodKind } from "./dashboard-sales-model";
type Branch={id:string;name:string;code?:string};
const names:Record<Metric,string>={revenue:"Doanh thu thuần",customers:"Lượng khách (lượt giao dịch)",cups:"Số ly"};
const periods:Record<PeriodKind,string>={day:"Ngày",week:"Tuần",month:"Tháng",quarter:"Quý",year:"Năm"};
const colors=["#10B981","#3B82F6","#F59E0B","#8B5CF6","#EF4444","#06B6D4","#64748B","#D946EF","#84CC16","#F97316","#6366F1","#0D9488"];
export function useDashboardOrders(owner:boolean,branchScope:string|null){
  const [orders,setOrders]=useState<SalesOrder[]>(()=>loadOrders());
  useEffect(()=>{const refresh=()=>setOrders(loadOrders());const storage=(e:StorageEvent)=>{if(e.key===STORAGE_ORDERS||e.key===null)refresh();};window.addEventListener("storage",storage);window.addEventListener("focus",refresh);return()=>{window.removeEventListener("storage",storage);window.removeEventListener("focus",refresh);};},[]);
  return useMemo(()=>owner?orders:branchScope?orders.filter(o=>o.branchId===branchScope):[],[orders,owner,branchScope]);
}
export function PeriodControl({value,onChange,kinds}: {value:Period;onChange:(p:Period)=>void;kinds:PeriodKind[]}){
  const year=value.date.slice(0,4),month=Number(value.date.slice(5,7));
  const setDate=(d:string)=>{if(d)onChange({...value,date:d});};
  return <div className="flex flex-wrap items-center gap-2">
    <select aria-label="Loại kỳ" className="form-input form-select w-auto" value={value.kind} onChange={e=>onChange({...value,kind:e.target.value as PeriodKind})}>{kinds.map(k=><option key={k} value={k}>{periods[k]}</option>)}</select>
    {value.kind==="day"&&<input type="date" aria-label="Chọn ngày" className="form-input w-auto" value={value.date} onChange={e=>setDate(e.target.value)}/>}
    {value.kind==="week"&&<input type="week" aria-label="Chọn tuần" className="form-input w-auto" value={weekValue(value.date)} onChange={e=>{const d=fromWeek(e.target.value);if(d)setDate(d);}}/>}
    {value.kind==="month"&&<input type="month" aria-label="Chọn tháng" className="form-input w-auto" value={value.date.slice(0,7)} onChange={e=>{if(e.target.value)setDate(e.target.value+"-01");}}/>}
    {(value.kind==="year"||value.kind==="quarter")&&<select aria-label="Chọn năm" className="form-input form-select w-auto" value={year} onChange={e=>setDate(e.target.value+"-"+(value.kind==="quarter"?String(Math.floor((month-1)/3)*3+1).padStart(2,"0"):"01")+"-01")}>{[...new Set([Number(year),...Array.from({length:16},(_,i)=>Number(todayVN().slice(0,4))-10+i)])].sort((a,b)=>b-a).map(y=><option key={y}>{y}</option>)}</select>}
    {value.kind==="quarter"&&<select aria-label="Chọn quý" className="form-input form-select w-auto" value={Math.ceil(month/3)} onChange={e=>setDate(year+"-"+String((Number(e.target.value)-1)*3+1).padStart(2,"0")+"-01")}>{[1,2,3,4].map(q=><option key={q} value={q}>Quý {q}</option>)}</select>}
  </div>;
}
export function DashboardSalesChart({orders,branches,branch,owner,period,onPeriodChange}:{orders:readonly SalesOrder[];branches:readonly Branch[];branch:string;owner:boolean;period:Period;onPeriodChange:(p:Period)=>void}){
  const [metric,setMetric]=useState<Metric>("revenue");const [chosen,setChosen]=useState<string[]>([]);
  const rows=useMemo(()=>inPeriod(orders,period,branch),[orders,period,branch]);
  const comparison=owner&&branch==="ALL";
  const visible=comparison?branches.filter(b=>chosen.includes(b.id)):[];
  const labels=buckets(period).map(x=>x.label);
  const divisor=metric==="revenue"?1000000:1;
  const series=visible.length?visible.map((b)=>({label:b.code??b.id,color:colors[branches.findIndex(x=>x.id===b.id)%colors.length],data:chartData(rows.filter(o=>o.branchId===b.id),period,metric).map(n=>n/divisor)})):[{label:branch==="ALL"?"Toàn chuỗi":branch,color:colors[0],data:chartData(rows,period,metric).map(n=>n/divisor)}];
  const traffic=rows.filter(recordedSale).filter(o=>!visible.length||visible.some(b=>b.id===o.branchId)), hours=new Map<number,number>(), stores=new Map<string,number>();for(const o of traffic){const h=localParts(o.createdAt)?.hour;if(h!==undefined)hours.set(h,(hours.get(h)??0)+1);stores.set(o.branchId,(stores.get(o.branchId)??0)+1);}
  const peak=[...hours].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0];const top=[...stores].sort((a,b)=>b[1]-a[1])[0];
  return <section className="xl:col-span-8 card p-4 border border-[var(--border)] min-w-0">
    <div className="flex flex-wrap justify-between items-start gap-3 mb-3"><div><h2 className="text-sm font-semibold text-[var(--heading-color)]">{names[metric]}</h2><p className="text-xs text-[var(--muted)]">Dữ liệu đơn bán đã ghi nhận · {periods[period.kind]}</p></div><PeriodControl value={period} onChange={onPeriodChange} kinds={["day","week","month","year"]}/></div>
    <div className="flex flex-wrap gap-2 mb-3">{(["revenue","customers","cups"] as const).map(m=><button type="button" key={m} aria-pressed={metric===m} className={"btn btn-sm "+(metric===m?"btn-primary":"btn-secondary")} onClick={()=>setMetric(m)}>{m==="revenue"?"Doanh thu":m==="customers"?"Lượng khách":"Số ly"}</button>)}</div>
    {comparison&&<div className="flex flex-wrap gap-1.5 mb-3 items-center"><span className="text-xs text-[var(--muted)]">So sánh chi nhánh:</span>{branches.map((b,i)=><button type="button" key={b.id} title={b.name} aria-pressed={chosen.includes(b.id)} onClick={()=>setChosen(p=>p.includes(b.id)?p.filter(x=>x!==b.id):[...p,b.id])} className={"btn btn-secondary btn-sm "+(chosen.includes(b.id)?"!border-[var(--primary)]":"opacity-70")}><span aria-hidden="true" style={{width:8,height:8,borderRadius:"50%",backgroundColor:colors[i%colors.length]}}/>{b.code??b.id}</button>)}<button type="button" className="btn btn-ghost btn-sm" onClick={()=>setChosen([])}>Toàn chuỗi</button></div>}
    {traffic.length>0?<div className="h-[270px] w-full"><TemplateChart series={series} labels={labels} bars={metric==="cups"} seriesLabel={names[metric]} unitSuffix={metric==="revenue"?"triệu đ":metric==="cups"?"ly":"lượt"} xAxisTitle={period.kind==="day"?"Giờ":period.kind==="year"?"Tháng":"Ngày"} yAxisTitle={names[metric]}/></div>:<div className="min-h-[200px] grid place-items-center text-sm text-[var(--muted)] border border-[var(--border)] rounded-lg">Không có đơn bán trong kỳ đã chọn.</div>}
    <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 flex flex-wrap gap-3 items-center text-xs"><span>Giờ cao điểm: <strong className="text-[var(--heading-color)]">{peak?String(peak[0]).padStart(2,"0")+":00 – "+String((peak[0]+1)%24).padStart(2,"0")+":00 ("+peak[1]+" lượt)":"Chưa có dữ liệu"}</strong></span>{comparison&&<span>CN dẫn đầu: <strong className="text-[var(--heading-color)]">{top?top[0]+" · "+top[1]+" lượt":"—"}</strong></span>}</div>
  </section>;
}
export function TopProducts({orders,branches,owner,branch}:{orders:readonly SalesOrder[];branches:readonly Branch[];owner:boolean;branch:string}){
  const [period,setPeriod]=useState<Period>({kind:"month",date:todayVN()});const [selected,setSelected]=useState("ALL");const scope=owner?selected:branch;
  const rows=productTotals(inPeriod(orders,period,scope)).slice(0,5);const previous=new Map(productTotals(inPeriod(orders,previousPeriod(period),scope)).map(x=>[x.key,x.qty]));
  return <section className="card p-0 border border-[var(--border)] mt-3.5"><div className="px-4 py-3 flex flex-wrap gap-3 justify-between items-center border-b border-[var(--border)]"><div><h2 className="text-sm font-semibold text-[var(--heading-color)]">Top 5 món bán chạy</h2><p className="text-xs text-[var(--muted)]">Theo số ly sau trả hàng; doanh thu dòng trước chiết khấu đơn.</p></div><div className="flex flex-wrap gap-2">{owner&&<select aria-label="Chi nhánh Top 5" value={selected} onChange={e=>setSelected(e.target.value)} className="form-input form-select w-auto"><option value="ALL">Toàn chuỗi</option>{branches.map(b=><option key={b.id} value={b.id}>{b.code??b.id} · {b.name}</option>)}</select>}<PeriodControl value={period} onChange={setPeriod} kinds={["day","month","quarter","year"]}/></div></div><div className="overflow-x-auto"><table className="w-full text-[13px] text-left"><thead className="bg-[var(--background)] text-[var(--muted)] text-xs"><tr>{["Món đồ uống","Sản lượng","Doanh thu dòng","So với kỳ trước"].map((t,i)=><th key={t} className={"px-4 py-2 "+(i?"text-right":"")}>{t}</th>)}</tr></thead><tbody>{rows.map(x=>{const old=previous.get(x.key);const change=old&&old>0?(x.qty-old)/old*100:null;return <tr key={x.key} className="border-t border-[var(--border)]"><td className="px-4 py-2 font-medium">{x.name}</td><td className="px-4 py-2 text-right">{x.qty.toLocaleString("vi-VN")} ly</td><td className="px-4 py-2 text-right">{formatCurrency(x.gross)}</td><td className="px-4 py-2 text-right">{change===null?"—":(change>0?"+":"")+change.toFixed(1)+"%"}</td></tr>;})}{!rows.length&&<tr><td colSpan={4} className="text-center px-4 py-8 text-[var(--muted)]">Không có món bán trong kỳ đã chọn.</td></tr>}</tbody></table></div></section>;
}
export {summary,inPeriod,todayVN};
