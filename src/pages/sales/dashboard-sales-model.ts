import type { SalesOrder, SalesOrderItem } from "../shared/sales-orders-store";
export type PeriodKind = "day"|"week"|"month"|"quarter"|"year";
export type Period = {kind: PeriodKind; date: string};
export type Metric = "revenue"|"customers"|"cups";
const nf = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"});
export function localParts(value: string|Date) {
  const d=new Date(value);if(!Number.isFinite(d.getTime()))return null;
  const parts=Object.fromEntries(nf.formatToParts(d).map(p=>[p.type,p.value]));
  return {date:parts.year+"-"+parts.month+"-"+parts.day,hour:Number(parts.hour)};
}
const iso=(d:Date)=>d.toISOString().slice(0,10);
const date=(v:string)=>new Date(v+"T00:00:00Z");
const plus=(d:Date,n:number)=>new Date(d.getTime()+n*86400000);
export function todayVN(){return localParts(new Date())!.date;}
export function periodRange(p:Period){
  const valid=/^\d{4}-\d{2}-\d{2}$/.test(p.date)&&Number.isFinite(date(p.date).getTime());
  const d=date(valid?p.date:todayVN()),y=d.getUTCFullYear(),m=d.getUTCMonth();
  let start=d,end=plus(d,1);
  if(p.kind==="week"){start=plus(d,-((d.getUTCDay()+6)%7));end=plus(start,7);}
  if(p.kind==="month"||p.kind==="quarter"||p.kind==="year"){const first=p.kind==="year"?0:p.kind==="quarter"?Math.floor(m/3)*3:m;const months=p.kind==="year"?12:p.kind==="quarter"?3:1;start=new Date(Date.UTC(y,first,1));end=new Date(Date.UTC(y,first+months,1));}
  return {start:iso(start),end:iso(end)};
}
export function previousPeriod(p:Period):Period {const r=periodRange(p);return {...p,date:iso(plus(date(r.start),-1))};}
export function weekValue(v:string){const d=date(v);const thu=plus(d,3-((d.getUTCDay()+6)%7));const y=thu.getUTCFullYear(),jan4=new Date(Date.UTC(y,0,4));const monday=plus(jan4,-((jan4.getUTCDay()+6)%7));const week=1+Math.floor((thu.getTime()-monday.getTime())/(7*86400000));return y+"-W"+String(week).padStart(2,"0");}
export function fromWeek(v:string){const m=/^(\d{4})-W(\d{2})$/.exec(v);if(!m)return null;const d=new Date(Date.UTC(Number(m[1]),0,4));return iso(plus(d,-((d.getUTCDay()+6)%7)+(Number(m[2])-1)*7));}
export function inPeriod(orders:readonly SalesOrder[],p:Period,branch="ALL") {const r=periodRange(p);return orders.filter(o=>{const d=localParts(o.createdAt)?.date;return !!d&&d>=r.start&&d<r.end&&(branch==="ALL"||o.branchId===branch);});}
export function recordedSale(o:SalesOrder){return o.onlineDecision!=="rejected"&&!o.replacedByOrderId&&(o.payment==="paid"||o.payment==="partially-refunded");}
const nonnegative=(n:number)=>Number.isFinite(n)?Math.max(0,n):0;
export function net(o:SalesOrder){return nonnegative(o.netTotal??(o.total-(o.refundedAmount??0)));}
export function itemQty(i:SalesOrderItem){return nonnegative(i.quantity-(i.returnedQty??0));}
export function summary(rows:readonly SalesOrder[]){const sales=rows.filter(recordedSale);return {revenue:sales.reduce((s,o)=>s+net(o),0),customers:sales.length,cups:sales.reduce((s,o)=>s+o.items.reduce((n,i)=>n+itemQty(i),0),0),returns:rows.filter(o=>!o.replacedByOrderId&&(o.onlineDecision==="rejected"||o.payment==="refunded"||o.payment==="partially-refunded"||(o.refundedAmount??0)>0)).length};}
export function buckets(p:Period){const {start,end}=periodRange(p);if(p.kind==="day")return Array.from({length:24},(_,i)=>({key:String(i),label:String(i).padStart(2,"0")+":00"}));if(p.kind==="year"||p.kind==="quarter"){const out:{key:string;label:string}[]=[];let d=date(start);while(iso(d)<end){const key=iso(d).slice(0,7);out.push({key,label:"T"+(d.getUTCMonth()+1)});d=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1));}return out;}const out:{key:string;label:string}[]=[];for(let d=date(start);iso(d)<end;d=plus(d,1)){const key=iso(d);out.push({key,label:key.slice(8,10)+"/"+key.slice(5,7)});}return out;}
export function chartData(rows:readonly SalesOrder[],p:Period,metric:Metric){const xs=buckets(p),values=new Map(xs.map(x=>[x.key,0]));for(const o of rows.filter(recordedSale)){const part=localParts(o.createdAt);if(!part)continue;const key=p.kind==="day"?String(part.hour):p.kind==="year"||p.kind==="quarter"?part.date.slice(0,7):part.date;if(!values.has(key))continue;const value=metric==="revenue"?net(o):metric==="customers"?1:o.items.reduce((n,i)=>n+itemQty(i),0);values.set(key,(values.get(key)??0)+value);}return xs.map(x=>values.get(x.key)??0);}
export function productTotals(rows:readonly SalesOrder[]){const map=new Map<string,{key:string;name:string;qty:number;gross:number}>();for(const o of rows.filter(recordedSale)){for(const i of o.items){const qty=itemQty(i);if(qty<=0)continue;const key=i.sku??i.productId??(i.posProductId!==undefined?String(i.posProductId):i.name);const cur=map.get(key)??{key,name:i.name,qty:0,gross:0};cur.qty+=qty;cur.gross+=qty*nonnegative(i.unitPrice);map.set(key,cur);}}return [...map.values()].sort((a,b)=>b.qty-a.qty||a.name.localeCompare(b.name,"vi"));}
