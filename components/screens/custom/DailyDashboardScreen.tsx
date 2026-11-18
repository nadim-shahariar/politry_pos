"use client";
import {useEffect,useRef,useState} from 'react';
import MonthlyDuesPanel from './MonthlyDuesPanel';
import {apiGet} from '@/lib/client';
import {printReport} from '@/lib/printing';
import type {buildDailyDashboard} from '@/lib/dailyDashboard';
type Data=ReturnType<typeof buildDailyDashboard>;
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const number=(value:number)=>value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export default function DailyDashboardScreen({onStatus}:{onStatus?:(text:string)=>void}){
  const [view,setView]=useState<'daily'|'monthly'>('daily');
  const [from,setFrom]=useState(today),[to,setTo]=useState(today);
  const [data,setData]=useState<Data|null>(null),[range,setRange]=useState<{from:string;to:string}|null>(null);
  const [loading,setLoading]=useState(false),[error,setError]=useState<string|null>(null);
  const request=useRef<AbortController|null>(null),version=useRef(0),report=useRef<HTMLDivElement>(null);
  const onStatusRef=useRef(onStatus);onStatusRef.current=onStatus;
  function invalidate(){version.current++;request.current?.abort();setData(null);setRange(null);setLoading(false);setError(null);}
  async function load(start=from,end=to){
    const current=++version.current;request.current?.abort();const controller=new AbortController();request.current=controller;
    setLoading(true);setError(null);setData(null);setRange(null);
    try{
      if(!start||!end||start>end)throw new Error('Select a valid date range.');
      const result=await apiGet<Data>(`/api/reports/dailyDashboard?${new URLSearchParams({from:start,to:end})}`,controller.signal);
      if(current!==version.current)return;
      if(!result.ok)throw new Error(result.error);
      setData(result);setRange({from:start,to:end});onStatusRef.current?.(`${result.sales.length} invoice(s), ${result.receipts.length} cash receipt(s)`);
    }catch(error){if(current===version.current)setError(error instanceof Error?error.message:'Unable to load dashboard.');}
    finally{if(current===version.current)setLoading(false);}
  }
  useEffect(()=>{void load(today(),today());return()=>{version.current++;request.current?.abort();};},[]);
  return <div className="flex h-full min-h-0 flex-col gap-3 overflow-auto bg-[#eef4fa] p-3">
    <div className="flex gap-2"><button className={`btn ${view==='daily'?'btn-primary':''}`} aria-pressed={view==='daily'} onClick={()=>setView('daily')}>দৈনিক হিসাব</button><button className={`btn ${view==='monthly'?'btn-primary':''}`} aria-pressed={view==='monthly'} onClick={()=>setView('monthly')}>মাসভিত্তিক মার্কেটের বাকি</button></div>
    {view==='monthly'?<MonthlyDuesPanel/>:<>
    <div className="flex flex-wrap items-end gap-3"><strong className="mr-auto text-[17px] text-[#20527d]">Dashboard — দৈনিক হিসাব</strong>
      <label className="flex flex-col gap-1">From<input className="inp" type="date" value={from} onChange={e=>{invalidate();setFrom(e.target.value);}}/></label>
      <label className="flex flex-col gap-1">To<input className="inp" type="date" value={to} onChange={e=>{invalidate();setTo(e.target.value);}}/></label>
      <button className="btn" disabled={loading} onClick={()=>{const date=today();setFrom(date);setTo(date);void load(date,date);}}>Today</button>
      <button className="btn btn-primary" disabled={loading} onClick={()=>load()}>{loading?'Loading…':'Show / Refresh'}</button>
      <button data-print-shortcut title="Print (Alt+P)" className="btn" disabled={!data} onClick={()=>printReport(report.current)}>Print</button>
    </div>
    {error&&<div role="alert" className="text-red-700">⚠ {error}</div>}
    {data&&range&&<div ref={report} className="print-area daily-dashboard bg-white p-4">
      <div className="text-[18px] font-bold italic">M. M. Ali Shah Poultry Complex</div><div className="mb-3">Daily Sales &amp; Cash Dashboard | {range.from} — {range.to}</div>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{[['মোট বিক্রি (KG)',data.totals.kg],['মোট বিক্রি (টাকা, নেট)',data.totals.sales],['নগদ জমা পেয়েছি',data.totals.cash],['মোট কাস্টমার',data.totals.customers]].map(([label,value])=><div key={label} className="rounded border border-[#b8cee4] bg-[#f4f9ff] p-3"><div>{label}</div><strong className="text-[23px] text-[#20527d]">{label==='মোট কাস্টমার'?value:number(Number(value))}</strong></div>)}</div>
      <p className="mb-4 text-[11px] text-[#5a6a78]">বিক্রি ইনভয়েসের তারিখ অনুযায়ী; নগদ জমা ক্যাশ ভাউচারের তারিখ অনুযায়ী। নগদ জমায় পুরোনো পাওনার আদায় থাকতে পারে। ব্যাংক জমা ও Sale Return Note নগদ হিসেবে ধরা হয়নি।</p>
      <h2 className="mb-2 font-bold">কাস্টমার অনুযায়ী মোট হিসাব</h2>
      <div className="mb-5 overflow-x-auto"><table className="grid w-full"><thead><tr><th>Customer</th><th>Sales KG</th><th>মাল নিয়েছে (টাকা)</th><th>নগদ দিয়েছে</th></tr></thead><tbody>
        {data.customers.map(row=><tr key={row.customerId}><td>{row.customerName}</td><td className="text-right">{number(row.kg)}</td><td className="text-right">{number(row.sales)}</td><td className="text-right">{number(row.cash)}</td></tr>)}
        {!data.customers.length&&<tr><td colSpan={4}>এই তারিখে কোনো বিক্রি বা নগদ জমা নেই।</td></tr>}
        <tr className="font-bold"><td>Total</td><td className="text-right">{number(data.totals.kg)}</td><td className="text-right">{number(data.totals.sales)}</td><td className="text-right">{number(data.totals.cash)}</td></tr>
      </tbody></table></div>
      <h2 className="mb-2 font-bold">কার কাছ থেকে কত নগদ পেয়েছি</h2>
      <div className="mb-5 overflow-x-auto"><table className="grid w-full"><thead><tr><th>Date</th><th>Voucher</th><th>Customer</th><th>Particulars</th><th>Cash Received</th></tr></thead><tbody>
        {data.receipts.map((row,index)=><tr key={`${row.id}-${index}`}><td>{row.date}</td><td>{row.id}</td><td>{row.customerName}</td><td>{row.particular}</td><td className="text-right">{number(row.cash)}</td></tr>)}
        {!data.receipts.length&&<tr><td colSpan={5}>কোনো নগদ জমা নেই।</td></tr>}
        <tr className="font-bold"><td colSpan={4}>Total Cash</td><td className="text-right">{number(data.totals.cash)}</td></tr>
      </tbody></table></div>
      <h2 className="mb-2 font-bold">কে কত কেজি ও কত টাকার মাল নিয়েছে</h2>
      <div className="mb-5 overflow-x-auto"><table className="grid w-full"><thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>KG</th><th>Sales Amount (Net)</th></tr></thead><tbody>
        {data.sales.map((row,index)=><tr key={`${row.id}-${index}`}><td>{row.date}</td><td>{row.id}</td><td>{row.customerName}</td><td className="text-right">{number(row.kg)}</td><td className="text-right">{number(row.sales)}</td></tr>)}
        {!data.sales.length&&<tr><td colSpan={5}>কোনো বিক্রি নেই।</td></tr>}
        <tr className="font-bold"><td colSpan={3}>Total Sales</td><td className="text-right">{number(data.totals.kg)}</td><td className="text-right">{number(data.totals.sales)}</td></tr>
      </tbody></table></div>
      {data.days.length>1&&<><h2 className="mb-2 font-bold">দিন অনুযায়ী হিসাব</h2><div className="overflow-x-auto"><table className="grid w-full"><thead><tr><th>Date</th><th>Sales KG</th><th>Sales Amount</th><th>Cash Received</th></tr></thead><tbody>{data.days.map(row=><tr key={row.date}><td>{row.date}</td><td className="text-right">{number(row.kg)}</td><td className="text-right">{number(row.sales)}</td><td className="text-right">{number(row.cash)}</td></tr>)}</tbody></table></div></>}
    </div>}
    </>}
  </div>;
}
