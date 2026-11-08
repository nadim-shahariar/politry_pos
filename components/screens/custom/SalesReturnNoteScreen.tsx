"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiSend, fetchLookup, type LookupItem } from '@/lib/client';
import { getLineAmounts } from '@/lib/discounts';
import AccountPickerDialog from '../../ui/AccountPickerDialog';
import LookupSelect from '../../ui/LookupSelect';

type Note = {id:string;date:string;customerId:number;customerName:string;amount:number;particular:string;employeeId:number};
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const money = (value:number) => value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export default function SalesReturnNoteScreen({onStatus}:{onStatus?:(text:string)=>void}) {
  const [rows,setRows] = useState<Note[]>([]);
  const [id,setId] = useState<string | undefined>();
  const [date,setDate] = useState(today);
  const [customerId,setCustomerId] = useState<number | null>(null);
  const [customerName,setCustomerName] = useState('');
  const [kg,setKg] = useState('');
  const [rate,setRate] = useState('');
  const [comments,setComments] = useState('');
  const [employeeId,setEmployeeId] = useState<unknown>(1);
  const [employees,setEmployees] = useState<LookupItem[]>([]);
  const [picker,setPicker] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<string | null>(null);
  const [notice,setNotice] = useState('');
  const [search,setSearch] = useState('');
  const inFlight = useRef(false);
  let amount = 0;
  try { amount = getLineAmounts(kg,rate).gross; } catch {}
  const load = useCallback(async () => {
    const result = await apiGet<{rows:Note[]}>('/api/sales-return-notes');
    if (result.ok) setRows(result.rows); else setError(result.error);
  },[]);
  useEffect(()=>{ void load(); let active=true; fetchLookup('employee').then((items)=>{if(active)setEmployees(items);}); return()=>{active=false;}; },[load]);
  function reset() { setId(undefined);setDate(today());setCustomerId(null);setCustomerName('');setKg('');setRate('');setComments('');setError(null); }
  function select(note:Note) {
    const match = /^Sale Return Note \| KG=([\d.e+-]+); Rate=([\d.e+-]+)(?: \| ([\s\S]*))?$/.exec(note.particular);
    if (!match) {setError('This note format cannot be edited.');return;}
    setId(note.id);setDate(note.date.slice(0,10));setCustomerId(note.customerId);setCustomerName(note.customerName);setKg(match[1]);setRate(match[2]);setComments(match[3]??'');setEmployeeId(note.employeeId);setError(null);setNotice('');
  }
  async function save() {
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError(null);setNotice('');
    try {
      const result=await apiSend<{id:string;amount:number}>('/api/sales-return-notes','POST',{id,date,customerId,kg,rate,employeeId,comments});
      if(!result.ok){setError(result.error);return;}
      reset();setNotice(`${result.id}: ${money(result.amount)} deducted from customer receivable.`);
      onStatus?.(`Saved ${result.id}`);await load();
    } finally {inFlight.current=false;setBusy(false);}
  }
  async function remove() {
    if(!id||inFlight.current||!window.confirm('Delete this Sale Return Note and restore the customer receivable?'))return;
    inFlight.current=true;setBusy(true);setError(null);
    try {
      const result=await apiSend('/api/sales-return-notes','DELETE',{id});
      if(!result.ok){setError(result.error);return;}
      reset();setNotice('Return note deleted. Receivable restored.');await load();
    } finally {inFlight.current=false;setBusy(false);}
  }
  const matchingRows = rows.filter((note) => `${note.id} ${note.customerName} ${note.particular}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="master-detail flex h-full min-h-0 flex-col bg-[#eef4fa]">
      <AccountPickerDialog
        open={picker}
        typeId={15}
        restrictType
        title="Select Customer for Sale Return Note"
        onClose={() => setPicker(false)}
        onSelect={(node) => {
          if (node.head) {
            setCustomerId(Number(node.head.Acc_Head_ID));
            setCustomerName([node.firstLvl, node.label].filter((value, index, array) => value && array.indexOf(value) === index).join(' / '));
          }
        }}
      />
      <div className="px-3 pt-2 text-[13px] font-semibold" style={{ color: '#20527d' }}>
        Sales Return: Select or create a Sale Return Note...
      </div>
      <div className="transaction-layout flex min-h-0 flex-1 gap-3 overflow-auto p-3">
        <div className="transaction-actions flex w-[92px] shrink-0 flex-col gap-1.5">
          <button className="btn" disabled={busy} onClick={() => { reset(); setNotice(''); }}>New</button>
          <button data-save-shortcut title="Save (Alt+S)" className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
          <button className="btn" disabled={busy} onClick={() => { reset(); setNotice(''); }}>Cancel</button>
          <button className="btn" disabled={busy || !id} onClick={remove}>Delete</button>
          <button className="btn" disabled={busy} onClick={load}>Refresh</button>
        </div>

        <div className="transaction-editor flex min-w-0 flex-1 flex-col gap-2">
          <fieldset className="groupbox min-w-0 p-2" disabled={busy}>
            <legend className="fieldset-legend px-1">Sales Return</legend>
            <div className="transaction-header flex items-start gap-5">
              <div className="transaction-header-left flex w-[360px] shrink-0 flex-col gap-1.5">
                <label className="flex items-center gap-2">
                  <span className="lbl w-[100px] shrink-0 text-right">Return No:</span>
                  <input className="inp min-w-0 flex-1" readOnly value={id ?? 'Auto on save'} />
                </label>
                <label className="flex items-center gap-2">
                  <span className="lbl w-[100px] shrink-0 text-right">Date:</span>
                  <input className="inp min-w-0 flex-1" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
                </label>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <label className="flex items-center gap-2">
                  <span className="lbl w-[80px] shrink-0 text-right">Posted By:</span>
                  <div className="min-w-0 flex-1"><LookupSelect kind="employee" options={employees} value={employeeId} disabled={busy} onChange={setEmployeeId} /></div>
                </label>
                <label className="flex items-center gap-2">
                  <span className="lbl w-[80px] shrink-0 text-right">Note:</span>
                  <input className="inp min-w-0 flex-1" readOnly value="Sale Return Note" />
                </label>
              </div>
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-semibold" style={{ color: '#20527d' }}>
            <span>Return Entry</span>
            <span>Return Amount: {money(amount)}</span>
          </div>
          <div className="transaction-lines fit-detail-grid min-h-0 min-w-0 flex-1 overflow-auto">
            <table className="grid transaction-line-table" style={{ tableLayout: 'fixed', width: '100%' }}>
              <thead><tr>
                <th style={{ width: 250 }}>Customer</th>
                <th style={{ width: 85 }}>Return KG</th>
                <th style={{ width: 95 }}>Rate / KG</th>
                <th style={{ width: 180 }}>Particulars (English)</th>
                <th style={{ width: 110, textAlign: 'right' }}>Subtotal</th>
              </tr></thead>
              <tbody><tr className="selected">
                <td data-label="Customer"><div className="flex items-center gap-1">
                  <input className="inp min-w-0 flex-1" readOnly value={customerName} placeholder="Select customer" aria-label="Customer" />
                  <button className="btn btn-sm" disabled={busy} onClick={() => setPicker(true)} aria-label="Select customer">…</button>
                </div></td>
                <td data-label="Return KG"><input className="inp w-full" aria-label="Return KG" type="number" min="0" step="any" disabled={busy} value={kg} onChange={(event) => setKg(event.target.value)} /></td>
                <td data-label="Rate / KG"><input className="inp w-full" aria-label="Rate per KG" type="number" min="0" step="0.01" disabled={busy} value={rate} onChange={(event) => setRate(event.target.value)} /></td>
                <td data-label="Particulars"><input className="inp w-full" aria-label="Particulars" maxLength={60} disabled={busy} value={comments} onChange={(event) => setComments(event.target.value)} /></td>
                <td data-label="Subtotal" className="transaction-line-total text-right">{money(amount)}</td>
              </tr></tbody>
            </table>
          </div>
          <div className="transaction-totals flex flex-wrap items-end justify-end gap-4 border-t border-[#dbe6f0] pt-2">
            <label className="flex flex-col gap-1"><span className="lbl">Total Return KG:</span><input className="inp text-right" style={{ width: 132 }} readOnly value={kg || '0'} /></label>
            <label className="flex flex-col gap-1 font-semibold"><span className="lbl">Deduct from Receivable:</span><input className="inp text-right font-bold" style={{ width: 150 }} readOnly value={money(amount)} /></label>
          </div>
          <div className="text-[11px]" style={{ color: '#5a6a78' }}>নির্বাচিত তারিখে কেজি × দর অনুযায়ী পাওনা কমবে। এটি পাওনা সমন্বয়ের নোট; স্টক পরিবর্তন করে না।</div>
          {error && <div role="alert" className="text-red-700">⚠ {error}</div>}
          {notice && <div role="status" className="text-green-800">{notice}</div>}
        </div>

        <div className="transaction-records flex min-w-0 flex-col gap-2" style={{ width: 250, flexShrink: 0 }}>
          <span className="text-[12px] font-semibold" style={{ color: '#20527d' }}>Records</span>
          <input className="inp" aria-label="Search return notes" placeholder="Search customer / note…" value={search} onChange={(event) => setSearch(event.target.value)} />
          <div className="min-h-[140px] flex-1 overflow-auto">
            <table className="grid w-full">
              <thead><tr><th>Return No / Customer</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
              <tbody>
                {matchingRows.map((note) => <tr key={note.id} className={note.id === id ? 'selected' : ''}>
                  <td><button className="w-full text-left" disabled={busy} onClick={() => select(note)}><strong>{note.id}</strong><div>{note.date.slice(0, 10)}</div><div>{note.customerName}</div></button></td>
                  <td className="text-right">{money(note.amount)}</td>
                </tr>)}
                {!matchingRows.length && <tr><td colSpan={2} className="p-3 text-center">No return notes found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
