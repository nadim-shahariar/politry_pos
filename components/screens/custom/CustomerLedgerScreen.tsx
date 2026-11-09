"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { apiGet, fetchLookup, type LookupItem } from "@/lib/client";
import AccountPickerDialog from "../../ui/AccountPickerDialog";
import type { AccountTreeNode } from "@/lib/accountTree";
import { printReport } from "@/lib/printing";
import { ledgerBangla } from "@/lib/ledgerBangla";

type LedgerRow = {
  Ledger_ID: number;
  Voucher_ID: string | null;
  Voucher_Date: string | null;
  Particular: string | null;
  DR: number | null;
  CR: number | null;
  Qty: number | null;
  Item_Rate: number | null;
  ItemName: string | null;
  ChequeNo: string | null;
};

type LedgerResponse = {
  accountPath: string;
  customerLine: string;
  postingWarnings?: { invoiceId: string; expectedAmount: number; postedAmount: number; extraAmount: number; sourceLines: number; salePostingCount: number }[];
  openingBalance: number;
  rows: LedgerRow[];
};

const COMPANY = [
  "M. M. Ali Shah Poultry Complex",
  "43, Nuzrul Market (Ground Floor), Chawkbazar, Chittagong,",
  "Bangladesh. Ph: 031-635145, 2860285, 01721-021424, 01819-342023, 01824-664314, 01711-114108",
];

/** column widths must sum to 100 so header and body always line up */
const COLS = [
  { label: "Voucher_ID", width: "16%" },
  { label: "Date / Rate", width: "15%" },
  { label: "Particular / Qty", width: "21%" },
  { label: "DR", width: "16%" },
  { label: "CR", width: "16%" },
  { label: "Balance", width: "16%" },
];


function fmtDate(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${String(d.getDate()).padStart(2, "0")}-${months[d.getMonth()]}-${d.getFullYear()}`;
}

function money(value: number | null | undefined): string {
  return (Number(value) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function isoDateOffset(days: number): string {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function resizeReportWindow(width: number, height: number) {
  window.dispatchEvent(
    new CustomEvent("accinv:resize-active-window", { detail: { width, height } })
  );
}

type Props = { onStatus?: (text: string) => void };

export default function CustomerLedgerScreen({ onStatus }: Props) {
  const [customers, setCustomers] = useState<{ id: number; label: string }[]>([]);
  const selectedIds = useMemo(() => customers.map((customer) => customer.id), [customers]);
  const [items, setItems] = useState<LookupItem[]>([]);
  const [itemId, setItemId] = useState<string>("");
  const [from, setFrom] = useState(() => isoDateOffset(-7));
  const [to, setTo] = useState(() => isoDateOffset(0));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [data, setData] = useState<(LedgerResponse & { accountId: number })[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [bangla, setBangla] = useState(false);
  const [banglaAccounts, setBanglaAccounts] = useState<Record<number, string>>({});
  const tr = (text: string) => bangla ? ledgerBangla(text) : text;
  const amount = (value: number | null | undefined) => tr(money(value));
  const date = (value: string | null) => tr(fmtDate(value));
  const printRef = useRef<HTMLDivElement>(null);
  const requestVersion = useRef(0);
  const pendingRequest = useRef<AbortController | null>(null);

  useEffect(() => () => {
    requestVersion.current++;
    pendingRequest.current?.abort();
  }, []);

  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);

  useEffect(() => {
    let active = true;
    fetchLookup("salesItem").then((res) => {
      if (active) setItems(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const load = useCallback(
    async (showPreview: boolean) => {
      const version = ++requestVersion.current;
      pendingRequest.current?.abort();
      const controller = new AbortController();
      pendingRequest.current = controller;
      setLoading(true);
      setError(null);
      setData(null);
      try {
        if (!customers.length) throw new Error("Select at least one customer.");
        if (!from || !to) throw new Error("Select both Date From and Date To.");
        if (from > to) throw new Error("Date From must be on or before Date To.");
        const reports: (LedgerResponse & { accountId: number })[] = [];
        // Keep requests bounded, and publish only when every selected slip is ready.
        for (let offset = 0; offset < customers.length; offset += 4) {
          if (controller.signal.aborted) return;
          const group = await Promise.all(customers.slice(offset, offset + 4).map(async (customer) => {
            const qs = new URLSearchParams({ account: String(customer.id), from, to });
            if (itemId) qs.set("item", itemId);
            const res = await apiGet<LedgerResponse>(`/api/reports/customerLedger?${qs}`, controller.signal);
            if (!res.ok) throw new Error(`${customer.label}: ${res.error}`);
            return { ...res, accountId: customer.id };
          }));
          reports.push(...group);
        }
        if (version !== requestVersion.current) return;
        setData(reports);
        setBanglaAccounts({});
        if (showPreview) {
          setPreview(true);
          resizeReportWindow(1180, 720);
        }
        onStatusRef.current?.(`${reports.length} customer slip(s), ${reports.reduce((sum, report) => sum + report.rows.length, 0)} transaction(s)`);
      } catch (error) {
        if (version !== requestVersion.current) return;
        setData(null);
        setError(error instanceof Error ? error.message : "Unable to load ledger.");
        onStatusRef.current?.("Report failed");
      } finally {
        if (version === requestVersion.current) setLoading(false);
      }
    },
    [customers, from, to, itemId]
  );

  function clearCriteria() {
    requestVersion.current++;
    pendingRequest.current?.abort();
    setLoading(false);
    setData(null);
    setError(null);
    setPreview(false);
    setBangla(false);
    setBanglaAccounts({});
  }

  function pickCustomers(nodes: AccountTreeNode[]) {
    setCustomers(nodes.filter((node) => node.head).map((node) => ({ id: Number(node.head!.Acc_Head_ID), label: node.firstLvl && node.firstLvl !== node.label ? `${node.firstLvl} / ${node.label}` : node.label })));
    clearCriteria();
  }

  /* ---------------- report body (shared) ---------------- */
  function renderSlip(data: LedgerResponse & { accountId: number }) {
    let running = Number(data.openingBalance ?? 0);

    // Every row is built as exactly COLS.length cells so header and body always align.
    type Cell = { text?: string; node?: ReactNode; bold?: boolean };
    const rowsForRender: Cell[][] = [];
    if (data) {
      rowsForRender.push([
        { text: "-------" },
        { text: date(from) },
        { text: tr("Balance B/D") },
        { text: amount(data.openingBalance) },
        { text: amount(0) },
        { text: amount(data.openingBalance), bold: true },
      ]);
      for (const r of data.rows) {
        const postingWarning = data.postingWarnings?.find((warning) => warning.invoiceId === r.Voucher_ID);
        running += Number(r.DR || 0) - Number(r.CR || 0);
        rowsForRender.push([
          {
            node: (
              <>
                <div>{r.Voucher_ID ?? ""}</div>
                {r.ChequeNo ? <div>{tr(r.ChequeNo)}</div> : null}
              </>
            ),
          },
          {
            node: (
              <>
                <div>{date(r.Voucher_Date)}</div>
                <div>{amount(r.Item_Rate)}</div>
              </>
            ),
          },
          {
            node: (
              <>
                <div>{tr(r.Particular ?? "")}</div>
                <div style={{ fontSize: "var(--ledger-number-size, 14px)", fontWeight: 700, lineHeight: 1.1 }}>{tr("Qty")} : {amount(r.Qty)}</div>
                {postingWarning ? <div className="ledger-posting-warning">
                  Extra posting: {amount(postingWarning.extraAmount)}<br />
                  Included in DR above; see warning below.
                </div> : null}
              </>
            ),
          },
          { text: r.DR ? amount(r.DR) : amount(0) },
          { text: r.CR ? amount(r.CR) : amount(0) },
          { text: amount(running) },
        ]);
      }

    }

    const cellStyle = (i: number, bold?: boolean): React.CSSProperties => ({
      padding: "1px 4px",
      textAlign: i >= 3 ? "center" : "left",
      fontWeight: bold ? 800 : 700,
      verticalAlign: i >= 3 ? "middle" : "top",
      overflowWrap: i >= 3 ? "normal" : "anywhere",
      whiteSpace: i >= 3 ? "nowrap" : "normal",
      fontVariantNumeric: "tabular-nums",
      fontSize: i >= 3 ? "var(--ledger-number-size, 10.5px)" : undefined,
      paddingLeft: i >= 3 ? 2 : 4,
      paddingRight: i >= 3 ? 2 : 4,
    });

    return (
      <div key={data.accountId} className="print-area customer-ledger w-full bg-white p-5" lang={bangla ? "bn" : "en"} style={{ border: 0, color: "#111" }}>
        <div className="ledger-heading">
          <div style={{ textAlign: "left" }}>
            {COMPANY.map((line, i) => (
              <div
                key={i}
                style={{
                  fontWeight: 800,
                  paddingRight: i === 0 ? 112 : 0,
                  fontStyle: i === 0 ? "italic" : "normal",
                  fontSize: i === 0 ? "var(--ledger-company-size, 18px)" : "var(--ledger-info-size, 12px)",
                  color: "#111",
                }}
              >
                {tr(line)}
              </div>
            ))}
          </div>
          <div className="ledger-print-date">
            {tr("Print Date")} : {date(new Date().toISOString())}
          </div>
        </div>

        <div style={{ marginTop: 10, textAlign: "left", fontSize: 15, fontWeight: 700, fontFamily: "monospace" }}>
          {tr("Customer Ledger")}
        </div>
        <div style={{ marginTop: 6, fontSize: "var(--ledger-info-size, 12px)" }}>
          <strong>{tr("Period")} :</strong> {date(from)} {bangla ? "থেকে" : "To"} {date(to)}
        </div>
        <div style={{ fontSize: "var(--ledger-account-size, 13px)", fontWeight: 800 }}>{bangla ? banglaAccounts[data.accountId] ?? tr(data.accountPath) : data.accountPath}</div>
        <div style={{ fontSize: "var(--ledger-info-size, 12px)", marginBottom: 8 }}>{tr(data.customerLine)}</div>

        {data.postingWarnings?.length ? <div role="alert" className="ledger-posting-warning" style={{ marginBottom: 6 }}>
          {data.postingWarnings.map((warning) => <div key={warning.invoiceId}>
            {warning.invoiceId}: {warning.sourceLines} invoice line(s), {warning.salePostingCount} sale credit postings.
            Expected: {amount(warning.expectedAmount)}; posted DR: {amount(warning.postedAmount)};
            extra: {amount(warning.extraAmount)}. Balance below includes this extra posting.
          </div>)}
        </div> : null}
        <table className="customer-ledger-table">
          <colgroup>{COLS.map((col) => <col key={col.label} style={{ width: col.width }} />)}</colgroup>
          <thead>
            <tr>{COLS.map((col, i) => <th key={col.label} style={cellStyle(i, true)}>{tr(col.label)}</th>)}</tr>
          </thead>
          <tbody>
            {rowsForRender.map((cells, ri) => (
              <tr key={ri}>
                {cells.map((cell, ci) => <td key={ci} style={cellStyle(ci, cell.bold)}>{cell.node ?? cell.text ?? ""}</td>)}
              </tr>
            ))}
            <tr className="ledger-closing">
              <td colSpan={3} style={{ ...cellStyle(1, true), fontWeight: 800, fontSize: "var(--ledger-closing-size, 14px)", paddingTop: 2, paddingBottom: 2 }}>{tr("Closing Balance")}</td>
              <td colSpan={3} style={{ ...cellStyle(5, true), fontWeight: 800, fontSize: "var(--ledger-closing-size, 14px)", paddingTop: 2, paddingBottom: 2, whiteSpace: "nowrap", overflowWrap: "normal" }}>{amount(running)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  }

  const report = data ? <div ref={printRef} className="ledger-slips">{data.map(renderSlip)}</div> : null;

  /* ---------------- full-screen preview ---------------- */
  if (preview && data) {
    return (
      <div className="ledger-preview flex h-full min-h-0 min-w-0 flex-col bg-[#eef4fa]">
        <div
          className="print-hide flex flex-wrap items-center gap-2 border-b px-3 py-1.5"
          style={{ background: "linear-gradient(to bottom,#f7fbff,#e4eef9)", borderColor: "#8fb2d6" }}
        >
          <button data-print-shortcut title="Print (Alt+P)" className="btn btn-sm" onClick={() => printReport(printRef.current)}>
            {bangla ? "প্রিন্ট" : "Print"}
          </button>
          <button className="btn btn-sm" onClick={() => setBangla(!bangla)}>
            {bangla ? "Switch to English" : "Translate to Bangla Print"}
          </button>
          <button
            className="btn btn-sm"
            onClick={() => {
              setPreview(false);
              resizeReportWindow(720, 460);
            }}
          >
            Back to Criteria
          </button>
          <div style={{ flex: 1, fontSize: 11, color: "#3a5064" }}>
            Customer Ledger — {data.length} customer slip(s)
          </div>
        </div>
        {bangla && <div className="print-hide max-h-32 overflow-auto border-b">
          {data.map((slip) => <label key={slip.accountId} className="flex items-center gap-2 px-3 py-2 text-xs">
            বাংলা নাম ({slip.accountId}):
            <input className="inp flex-1" lang="bn" value={banglaAccounts[slip.accountId] ?? tr(slip.accountPath)} onChange={(event) => setBanglaAccounts((previous) => ({ ...previous, [slip.accountId]: event.target.value }))} />
          </label>)}
        </div>}
        <div className="min-h-0 flex-1 overflow-auto bg-white">{report}</div>
      </div>
    );
  }

  /* ---------------- criteria screen ---------------- */
  return (
    <div className="ledger-criteria flex h-full min-h-0 min-w-0 bg-[#eef4fa]">
      <AccountPickerDialog
        open={pickerOpen}
        title="Select Customers for Separate Slips"
        typeId={15}
        restrictType
        multiple
        selectedIds={selectedIds}
        onSelectMultiple={pickCustomers}
        onClose={() => setPickerOpen(false)}
        onSelect={() => {}}
      />

      <aside
        className="flex w-[118px] shrink-0 flex-col items-center gap-4 border-r px-3 py-5"
        style={{
          borderColor: "#89b4d8",
          background: "linear-gradient(to right,#0d8fb9,#22b8d0)",
        }}
      >
        <button className="btn w-full" onClick={() => load(false)} disabled={loading}>
          {loading ? "Loading…" : "Refresh"}
        </button>
        <div className="h-7" />
        <button className="btn btn-primary w-full" onClick={() => load(true)} disabled={loading}>
          Preview
        </button>
        <div
          className="flex h-9 w-9 items-center justify-center rounded-full border text-[18px] font-bold"
          style={{ borderColor: "#76d7e7", color: "#e9fcff", background: "#118eaf" }}
        >
          ↻
        </div>
        <div className="mt-auto w-full">
          <button className="btn w-full" onClick={clearCriteria}>
            ✕ Close
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-auto p-4">
        <div
          className="mb-4 px-3 py-2 text-center text-[15px] font-semibold"
          style={{ color: "#075579", background: "linear-gradient(to bottom,#36c9db,#18abc5)" }}
        >
          Accounts Ledger (Item Wise)
        </div>

        <fieldset className="groupbox p-4">
          <div className="ledger-criteria-fields grid grid-cols-[105px_1fr_32px] items-center gap-x-2 gap-y-3">
            <label className="lbl text-right">Customers:</label>
            <input
              className="inp"
              readOnly
              value={customers.map((customer) => customer.label).join(", ")}
              placeholder="Select one or more customers"
            />
            <button
              type="button"
              className="btn btn-sm"
              title="Select customers"
              onClick={() => setPickerOpen(true)}
            >
              …
            </button>

            {customers.length > 0 && <div className="col-span-3 flex max-h-24 flex-wrap gap-1 overflow-auto">
              {customers.map((customer) => <button key={customer.id} className="btn btn-sm" title={`Remove ${customer.label}`} onClick={() => { setCustomers((previous) => previous.filter((entry) => entry.id !== customer.id)); clearCriteria(); }}>{customer.label} ×</button>)}
            </div>}

            <label className="lbl text-right">Item:</label>
            <select
              className="sel"
              value={itemId}
              onChange={(e) => {
                setItemId(e.target.value);
                clearCriteria();
              }}
            >
              <option value="">— all items —</option>
              {items.map((it) => (
                <option key={String(it.value)} value={String(it.value)}>
                  {it.label}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm" disabled>
              …
            </button>

            <label className="lbl text-right">Date From:</label>
            <div className="ledger-date-range col-span-2 grid grid-cols-[1fr_74px_1fr] items-center gap-2">
              <input type="date" className="inp" value={from} onChange={(e) => { setFrom(e.target.value); clearCriteria(); }} />
              <label className="lbl text-right">Date To:</label>
              <input type="date" className="inp" value={to} onChange={(e) => { setTo(e.target.value); clearCriteria(); }} />
            </div>
          </div>
        </fieldset>

        {error ? <div className="mt-3 text-[11px] text-red-700">⚠ {error}</div> : null}
        {!error ? (
          <div className="mt-3 text-[11px]" style={{ color: "#5a6a78" }}>
            {data
              ? data.length + " customer slip(s) ready. Click Preview to open the report."
              : "Select customers and a date range, then click Preview. Each customer prints on a separate A5 slip."}
          </div>
        ) : null}
      </main>
    </div>
  );
}
