"use client";
import {useEffect,useRef,useState} from 'react';
import {apiGet} from '@/lib/client';
import {printReport} from '@/lib/printing';
import type {buildMonthlyDues} from '@/lib/monthlyDues';
type Data=ReturnType<typeof buildMonthlyDues>&{month:string};
const number=(value:number)=>value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export default function MonthlyDuesPanel(){
  const [month,setMonth]=useState(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).slice(0,7));
  const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[refresh,setRefresh]=useState(0);
  const report=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const controller=new AbortController();let active=true;setData(null);setError('');setLoading(true);
    void (async()=>{try{if(!month)throw new Error('মাস নির্বাচন করুন।');const result=await apiGet<Data>(`/api/reports/monthlyDues?${new URLSearchParams({month})}`,controller.signal);if(!result.ok)throw new Error(result.error);if(active)setData(result);}catch(error){if(active)setError(error instanceof Error?error.message:'Unable to load monthly dues.');}finally{if(active)setLoading(false);}})();
    return()=>{active=false;controller.abort();};
  },[month,refresh]);
  return <div className="flex flex-col gap-3">
    <div className="flex flex-wrap items-end gap-3"><label className="flex flex-col gap-1">মাস নির্বাচন<input className="inp" type="month" value={month} onChange={e=>{setData(null);setMonth(e.target.value);}}/></label><button className="btn" disabled={loading} onClick={()=>setRefresh(value=>value+1)}>Refresh</button><button className="btn" data-print-shortcut disabled={!data} onClick={()=>printReport(report.current)}>Print</button></div>
    {loading&&<p role="status">Loading…</p>}{error&&<p role="alert" className="text-red-700">{error}</p>}
    {data&&<div ref={report} className="print-area bg-white p-4"><div className="text-[18px] font-bold italic">M. M. Ali Shah Poultry Complex</div><h2 className="mb-3 font-bold">মাসের বিক্রি ও বাকি — {data.month}</h2>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">{[['মোট বিক্রি (KG)',number(data.totals.kg)],['মোট বিক্রি (টাকা)',number(data.totals.sales)],['জমা / সমন্বয়',number(data.totals.applied)],['এই মাসের বাকি',number(data.totals.due)]].map(([label,value])=><div key={label} className="rounded border border-[#b8cee4] bg-[#f4f9ff] p-3"><div>{label}</div><strong className="text-[23px] text-[#20527d]">{value}</strong></div>)}</div>
      <p className="mb-3 text-[11px] text-[#5a6a78]">শুধু নির্বাচিত মাসের বিক্রি ও কেজি দেখানো হয়েছে। মাসের জমা ও ক্রেডিট সমন্বয় বিক্রি থেকে বাদ দিয়ে বাকি হিসাব করা হয়েছে; জমা বিক্রির বেশি হলে বাকি শূন্য। জমা কোন মাসের ইনভয়েসের জন্য তা আলাদা করা নেই, তাই এই মাসের সব ক্রেডিট এই মাসের বিক্রির বিপরীতে ধরা হয়েছে।</p>
      <div className="overflow-x-auto"><table className="grid w-full"><thead><tr><th>Customer</th><th>মোট KG</th><th>মাসের বিক্রি (টাকা)</th><th>জমা / সমন্বয়</th><th>এই মাসের বাকি</th></tr></thead><tbody>{data.customers.map(row=><tr key={row.customerId}><td>{row.customerName}</td>{[row.kg,row.sales,row.applied,row.balance].map((value,index)=><td key={index} className="text-right">{number(value)}</td>)}</tr>)}{!data.customers.length&&<tr><td colSpan={5}>এই মাসে কোনো বিক্রি নেই।</td></tr>}<tr className="font-bold"><td>Total</td>{[data.totals.kg,data.totals.sales,data.totals.applied,data.totals.due].map((value,index)=><td key={index} className="text-right">{number(value)}</td>)}</tr></tbody></table></div>
    </div>}
  </div>;
}
