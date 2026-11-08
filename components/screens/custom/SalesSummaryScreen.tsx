"use client";
import {useEffect,useRef,useState} from 'react';
import {apiGet} from '@/lib/client';
import type {SalesSummaryRow} from '@/lib/salesSummary';
import {printReport} from '@/lib/printing';
import AccountPickerDialog from '../../ui/AccountPickerDialog';

type Result = {rows:SalesSummaryRow[];totals:Omit<SalesSummaryRow,'period'>};
type Mode = 'monthly'|'yearly'|'custom';
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const number = (value:number) => value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function bounds(mode:Mode,month:string,year:string) {
  if(mode==='monthly') {
    const [y,m]=month.split('-').map(Number);
    return {from:`${month}-01`,to:new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)};
  }
  return {from:`${year}-01-01`,to:`${year}-12-31`};
}
export default function SalesSummaryScreen({onStatus}:{onStatus?:(text:string)=>void}) {
  const [mode,setMode]=useState<Mode>('monthly');
  const [month,setMonth]=useState(()=>today().slice(0,7));
  const [year,setYear]=useState(()=>today().slice(0,4));
  const [from,setFrom]=useState(()=>`${today().slice(0,7)}-01`);
  const [to,setTo]=useState(today);
  const [group,setGroup]=useState<'month'|'year'>('month');
  const [account,setAccount]=useState<number|null>(null);
  const [customer,setCustomer]=useState('All Customers');
  const [picker,setPicker]=useState(false);
  const [data,setData]=useState<Result|null>(null);
  const [loaded,setLoaded]=useState<{from:string;to:string;customer:string;group:'month'|'year'}|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const request=useRef<AbortController|null>(null);
  const version=useRef(0);
  const report=useRef<HTMLDivElement>(null);
  function invalidate(){version.current++;request.current?.abort();setLoading(false);setData(null);setLoaded(null);setError(null);}
  useEffect(()=>()=>{version.current++;request.current?.abort();},[]);
  async function load() {
    const current=++version.current;
    request.current?.abort();const controller=new AbortController();request.current=controller;
    setError(null);setLoading(true);setData(null);setLoaded(null);
    try {
      const range=mode==='custom'?{from,to}:bounds(mode,month,year);
      if(!range.from||!range.to||range.from>range.to)throw new Error('Select a valid date range.');
      const grouping=mode==='yearly'?'month':group;
      const query=new URLSearchParams({...range,group:grouping});
      if(account)query.set('account',String(account));
      const result=await apiGet<Result>(`/api/reports/salesSummary?${query}`,controller.signal);
      if(current!==version.current)return;
      if(!result.ok)throw new Error(result.error);
      setData(result);setLoaded({...range,customer,group:grouping});onStatus?.(`${result.rows.length} period(s)`);
    } catch(error) {if(current===version.current)setError(error instanceof Error?error.message:'Report failed.');}
    finally {if(current===version.current)setLoading(false);}
  }
  const headers=['Period','Sales KG','Sales Amount (Net)','Opening Due','Receivable Debit','Credits / Returns','Closing Due'];
  function cells(row:SalesSummaryRow){return [row.period,number(row.kg),number(row.sales),number(row.opening),number(row.debit),number(row.credit),number(row.closing)];}
  function exportCSV(){
    if(!data||!loaded)return;
    const escape=(value:string)=>`"${value.replace(/"/g,'""')}"`;
    const content=[headers,...data.rows.map(cells),cells({period:'Total',...data.totals})].map(row=>row.map(escape).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download=`sales-summary-${loaded.from}-${loaded.to}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="flex h-full min-h-0 flex-col gap-3 overflow-auto bg-[#eef4fa] p-3">
    <AccountPickerDialog open={picker} restrictType typeId={15} title="Select Customer for Sales Summary" onClose={()=>setPicker(false)} onSelect={(node)=>{if(node.head){invalidate();setAccount(Number(node.head.Acc_Head_ID));setCustomer([node.firstLvl,node.label].filter((value,index,array)=>value&&array.indexOf(value)===index).join(' / '));}}} />
    <strong className="text-[15px] text-[#20527d]">Sales &amp; Due Summary — বিক্রি ও বাকি</strong>
    <fieldset className="groupbox flex flex-wrap items-end gap-3 p-3">
      <label className="flex flex-col gap-1">Report Type<select className="sel" value={mode} onChange={event=>{invalidate();setMode(event.target.value as Mode);setGroup('month');}}><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="custom">Custom Dates</option></select></label>
      {mode==='monthly'&&<label className="flex flex-col gap-1">Month<input className="inp" type="month" value={month} onChange={event=>{invalidate();setMonth(event.target.value);}} /></label>}
      {mode==='yearly'&&<label className="flex flex-col gap-1">Year<input className="inp" type="number" min="1753" max="9998" value={year} onChange={event=>{invalidate();setYear(event.target.value);}} /></label>}
      {mode==='custom'&&<><label className="flex flex-col gap-1">From<input className="inp" type="date" value={from} onChange={event=>{invalidate();setFrom(event.target.value);}} /></label><label className="flex flex-col gap-1">To<input className="inp" type="date" value={to} onChange={event=>{invalidate();setTo(event.target.value);}} /></label>
      <label className="flex flex-col gap-1">Group By<select className="sel" value={group} onChange={event=>{invalidate();setGroup(event.target.value as 'month'|'year');}}><option value="month">Month</option><option value="year">Year</option></select></label></>}
      <label className="flex flex-col gap-1">Customer<div className="flex gap-1"><input className="inp" readOnly value={customer} /><button className="btn" onClick={()=>setPicker(true)}>…</button>{account&&<button className="btn" onClick={()=>{invalidate();setAccount(null);setCustomer('All Customers');}}>All</button>}</div></label>
      <button className="btn btn-primary" disabled={loading} onClick={load}>{loading?'Loading…':'Show Report'}</button>
      <button data-print-shortcut title="Print (Alt+P)" className="btn" disabled={!data} onClick={()=>printReport(report.current)}>Print</button><button className="btn" disabled={!data} onClick={exportCSV}>Export CSV</button>
    </fieldset>
    {error&&<div role="alert" className="text-red-700">⚠ {error}</div>}
    {data&&loaded?<div ref={report} className="print-area sales-summary bg-white p-4">
      <div className="text-[18px] font-bold italic">M. M. Ali Shah Poultry Complex</div>
      <div className="mb-1 text-[15px] font-bold">Sales &amp; Due Summary</div>
      <div>{loaded.from} — {loaded.to} | {loaded.customer}</div>
      <div className="my-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[['বিক্রি (KG)',data.totals.kg],['বিক্রি (টাকা, নেট)',data.totals.sales],['জমা/রিটার্ন ও অন্যান্য ক্রেডিট',data.totals.credit],['শেষ তারিখে মোট বাকি',data.totals.closing]].map(([label,value])=><div key={label} className="border border-[#b8cee4] bg-[#f4f9ff] p-3"><div>{label}</div><strong className="text-[19px]">{number(Number(value))}</strong></div>)}
      </div>
      <div className="overflow-x-auto"><table className="grid w-full"><thead><tr>{headers.map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>
        {data.rows.map(row=><tr key={row.period}>{cells(row).map((value,index)=><td key={index} style={{textAlign:index?'right':'left',whiteSpace:'nowrap',fontWeight:index===6?700:400}}>{value}</td>)}</tr>)}
        <tr className="font-bold">{cells({period:'Total',...data.totals}).map((value,index)=><td key={index} style={{textAlign:index?'right':'left',whiteSpace:'nowrap'}}>{value}</td>)}</tr>
      </tbody></table></div>
      <div className="mt-3 text-[11px] leading-relaxed">বিক্রি = ইনভয়েসের নেট টাকা; KG = ইনভয়েসে বিক্রির পরিমাণ। বাকি = আগের বাকি + লেজারের ডেবিট − ক্রেডিট। ক্রেডিটে জমা, Sale Return Note ও অন্যান্য সমন্বয় অন্তর্ভুক্ত। শেষের বাকি পুরোনো পাওনাসহ মোট বাকি; শুধু এই সময়ের বিক্রির অপরিশোধিত টাকা নয়। ঋণাত্মক বাকি মানে অগ্রিম/ক্রেডিট ব্যালেন্স।</div>
    </div>:!loading&&<div className="p-5 text-center text-[#5a6a78]">মাস, বছর বা তারিখ নির্বাচন করে Show Report চাপুন।</div>}
  </div>;
}
