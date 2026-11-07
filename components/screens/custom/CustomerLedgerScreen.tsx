"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { apiGet, fetchLookup, type LookupItem } from "@/lib/client";
import AccountPickerDialog from "../../ui/AccountPickerDialog";
import type { AccountTreeNode } from "@/lib/accountTree";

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
  openingBalance: number;
  rows: LedgerRow[];
};

const COMPANY = [
  "M. Ali Shah Poultry Complex",
  "Ruznul Market (Ground floor), Chowkbazar, Chittagong, Bangladesh.",
  "Ph: 031-635145, 2860285, 01721-021424, 01824-664314, 01711-114108",
];

/** column widths must sum to 100 so header and body always line up */
const COLS = [
  { label: "Voucher_ID", width: "18%" },
  { label: "Date / Rate", width: "15%" },
  { label: "Particular / Qty", width: "25%" },
  { label: "Balance B/D", width: "11%" },
  { label: "DR", width: "10%" },
  { label: "CR", width: "10%" },
  { label: "Balance", width: "11%" },
];

/** Header and every body row share this exact template, so columns can never drift. */
const GRID_TEMPLATE = COLS.map((c) => c.width).join(" ");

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
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function resizeReportWindow(width: number, height: number) {
  window.dispatchEvent(
    new CustomEvent("accinv:resize-active-window", { detail: { width, height } })
  );
}

type Props = { onStatus?: (text: string) => void };

export default function CustomerLedgerScreen({ onStatus }: Props) {
  const [accountId, setAccountId] = useState<number | null>(null);
  const [accountLabel, setAccountLabel] = useState("");
  const [items, setItems] = useState<LookupItem[]>([]);
  const [itemId, setItemId] = useState<string>("");
  const [from, setFrom] = useState(() => isoDateOffset(-7));
  const [to, setTo] = useState(() => isoDateOffset(0));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [data, setData] = useState<LedgerResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);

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

      setLoading(true);
      setError(null);
      const qs = new URLSearchParams();
      if (accountId) qs.set("account", String(accountId));
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      if (itemId) qs.set("item", itemId);
      const res = await apiGet<LedgerResponse>(`/api/reports/customerLedger?${qs.toString()}`);
      if (res.ok) {
        setData(res);
        if (showPreview) {
          setPreview(true);
          resizeReportWindow(1180, 720);
        }
        onStatusRef.current?.(`${res.rows.length} transaction(s)`);
      } else {
        setData(null);
        setError(res.error);
        onStatusRef.current?.("Report failed");
      }
      setLoading(false);
    },
    [accountId, from, to, itemId]
  );

  function pickAccount(node: AccountTreeNode) {
    setPickerOpen(false);
    if (!node.head) return;
    setAccountId(Number(node.head.Acc_Head_ID));
    setAccountLabel(node.label);
    setData(null);
    setPreview(false);
  }

  /* ---------------- report body (shared) ---------------- */
  let running = Number(data?.openingBalance ?? 0);
  const drTotal = data ? data.rows.reduce((s, r) => s + (Number(r.DR) || 0), 0) : 0;
  const crTotal = data ? data.rows.reduce((s, r) => s + (Number(r.CR) || 0), 0) : 0;

  // Every row is built as exactly COLS.length cells so header and body always align.
  type Cell = { text?: string; node?: ReactNode; bold?: boolean };
  const rowsForRender: Cell[][] = [];
  if (data) {
    rowsForRender.push([
      { text: "Balance B/D", bold: true },
      { text: fmtDate(from) },
      {},
      { text: money(data.openingBalance) },
      {},
      {},
      { text: money(data.openingBalance), bold: true },
    ]);
    for (const r of data.rows) {
      running += Number(r.DR || 0) - Number(r.CR || 0);
      rowsForRender.push([
        {
          node: (
            <>
              <div>{r.Voucher_ID ?? ""}</div>
              {r.ChequeNo ? (
                <div style={{ fontSize: 10, color: "#5a6a78" }}>Cheque No: {r.ChequeNo}</div>
              ) : null}
              {r.ItemName ? (
                <div style={{ fontSize: 10, color: "#5a6a78" }}>Item Name: {r.ItemName}</div>
              ) : null}
            </>
          ),
        },
        {
          node: (
            <>
              <div>{fmtDate(r.Voucher_Date)}</div>
              <div style={{ fontSize: 10, color: "#5a6a78" }}>Rate: {money(r.Item_Rate)}</div>
            </>
          ),
        },
        {
          node: (
            <>
              <div>{r.Particular ?? ""}</div>
              <div style={{ fontSize: 10, color: "#5a6a78" }}>Qty: {money(r.Qty)}</div>
            </>
          ),
        },
        {},
        { text: r.DR ? money(r.DR) : "0.00" },
        { text: r.CR ? money(r.CR) : "0.00" },
        { text: money(running) },
      ]);
    }
    rowsForRender.push([
      { text: "Balance", bold: true },
      {},
      {},
      {},
      { text: money(drTotal), bold: true },
      { text: money(crTotal), bold: true },
      { text: money(running), bold: true },
    ]);
  }

  const cellStyle = (i: number, bold?: boolean): React.CSSProperties => ({
    padding: "4px 8px",
    textAlign: i >= 3 ? "right" : "left",
    fontWeight: bold ? 600 : undefined,
  });

  const report = data ? (
    <div className="print-area h-full min-h-full w-full bg-white p-5" style={{ border: 0, color: "#111" }}>
      <div className="flex items-start justify-between">
        <div style={{ flex: 1, textAlign: "left" }}>
          {COMPANY.map((line, i) => (
            <div
              key={i}
              style={{
                fontWeight: i === 0 ? 700 : 400,
                fontStyle: i === 0 ? "italic" : "normal",
                fontSize: i === 0 ? 19 : 11,
                color: "#111",
              }}
            >
              {line}
            </div>
          ))}
        </div>
        <div style={{ whiteSpace: "nowrap", fontSize: 11, color: "#1c2b3a" }}>
          Print Date : {fmtDate(new Date().toISOString())}
        </div>
      </div>

      <div style={{ marginTop: 12, textAlign: "left", fontSize: 15, fontWeight: 700 }}>
        Customer Ledger
      </div>
      <div style={{ marginTop: 6, fontSize: 11 }}>
        (Period : {fmtDate(from)} To {fmtDate(to)}
      </div>
      <div style={{ fontSize: 11, fontWeight: 700 }}>{data.accountPath}</div>
      <div style={{ fontSize: 11, marginBottom: 8 }}>{data.customerLine}</div>

      <div style={{ width: "100%", border: "1px solid #555", background: "#fff" }}>
        {/* header row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: GRID_TEMPLATE,
            background: "#eeeeee",
          }}
        >
          {COLS.map((c, i) => (
            <div
              key={c.label}
              style={{
                ...cellStyle(i),
                padding: "5px 8px",
                fontWeight: 600,
                color: "#24435f",
                borderRight: i < COLS.length - 1 ? "1px solid #777" : undefined,
              }}
            >
              {c.label}
            </div>
          ))}
        </div>

        {/* body rows */}
        {rowsForRender.map((cells, ri) => (
          <div
            key={ri}
            style={{
              display: "grid",
              gridTemplateColumns: GRID_TEMPLATE,
              borderTop: "1px solid #777",
            }}
          >
            {cells.map((cell, ci) => (
              <div
                key={ci}
                style={{
                  ...cellStyle(ci, cell.bold),
                  borderRight: ci < COLS.length - 1 ? "1px solid #777" : undefined,
                }}
              >
                {cell.node ?? cell.text ?? ""}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  ) : null;

  /* ---------------- full-screen preview ---------------- */
  if (preview && data) {
    return (
      <div className="flex h-full flex-col bg-[#eef4fa]">
        <div
          className="print-hide flex items-center gap-2 border-b px-3 py-1.5"
          style={{ background: "linear-gradient(to bottom,#f7fbff,#e4eef9)", borderColor: "#8fb2d6" }}
        >
          <button className="btn btn-sm" onClick={() => window.print()}>
            Print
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
            Customer Ledger — {data.accountPath}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-white">{report}</div>
      </div>
    );
  }

  /* ---------------- criteria screen ---------------- */
  const clearCriteria = () => {
    setData(null);
    setError(null);
    setPreview(false);
  };

  return (
    <div className="flex h-full bg-[#eef4fa]">
      <AccountPickerDialog
        open={pickerOpen}
        title="Report Criteria Screen — Select Account Head"
        typeId={15}
        onClose={() => setPickerOpen(false)}
        onSelect={pickAccount}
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

      <main className="min-w-0 flex-1 p-4">
        <div
          className="mb-4 px-3 py-2 text-center text-[15px] font-semibold"
          style={{ color: "#075579", background: "linear-gradient(to bottom,#36c9db,#18abc5)" }}
        >
          Accounts Ledger (Item Wise)
        </div>

        <fieldset className="groupbox p-4">
          <div className="grid grid-cols-[105px_1fr_32px] items-center gap-x-2 gap-y-3">
            <label className="lbl text-right">Account Head:</label>
            <input
              className="inp"
              readOnly
              value={accountLabel ? data?.accountPath ?? accountLabel : ""}
              placeholder="All Account Heads"
            />
            <button
              type="button"
              className="btn btn-sm"
              title="Select from Chart of Accounts"
              onClick={() => setPickerOpen(true)}
            >
              …
            </button>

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
            <div className="col-span-2 grid grid-cols-[1fr_74px_1fr] items-center gap-2">
              <input type="date" className="inp" value={from} onChange={(e) => setFrom(e.target.value)} />
              <label className="lbl text-right">Date To:</label>
              <input type="date" className="inp" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
        </fieldset>

        {error ? <div className="mt-3 text-[11px] text-red-700">⚠ {error}</div> : null}
        {!error ? (
          <div className="mt-3 text-[11px]" style={{ color: "#5a6a78" }}>
            {data
              ? data.rows.length + " transaction(s) ready. Click Preview to open the report."
              : "Account Head is optional. Select criteria and click Preview."}
          </div>
        ) : null}
      </main>
    </div>
  );
}
