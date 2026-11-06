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
  "M. M. Ali Shah Poultry Complex",
  "Chowkbazar, Chittagong, Bangladesh.",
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

type Props = { onStatus?: (text: string) => void };

export default function CustomerLedgerScreen({ onStatus }: Props) {
  const [accountId, setAccountId] = useState<number | null>(null);
  const [accountLabel, setAccountLabel] = useState("");
  const [items, setItems] = useState<LookupItem[]>([]);
  const [itemId, setItemId] = useState<string>("");
  const [from, setFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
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
      if (!accountId) {
        setError("Select an Account Head first.");
        return;
      }
      setLoading(true);
      setError(null);
      const qs = new URLSearchParams();
      qs.set("account", String(accountId));
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      if (itemId) qs.set("item", itemId);
      const res = await apiGet<LedgerResponse>(`/api/reports/customerLedger?${qs.toString()}`);
      if (res.ok) {
        setData(res);
        if (showPreview) setPreview(true);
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
    <div className="mx-auto bg-white p-5" style={{ width: "100%", maxWidth: 1100, border: "1px solid #c2d3e3" }}>
      <div className="flex items-start justify-between">
        <div style={{ flex: 1, textAlign: "center" }}>
          {COMPANY.map((line, i) => (
            <div
              key={i}
              style={{
                fontWeight: i === 0 ? 700 : 400,
                fontSize: i === 0 ? 17 : 11,
                color: "#1c2b3a",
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

      <div style={{ marginTop: 12, textAlign: "center", fontSize: 15, fontWeight: 700 }}>
        Customer Ledger
      </div>
      <div style={{ marginTop: 6, fontSize: 11 }}>
        (Period : {fmtDate(from)} To {fmtDate(to)}
      </div>
      <div style={{ fontSize: 11 }}>{data.accountPath}</div>
      <div style={{ fontSize: 11, marginBottom: 8 }}>{data.customerLine}</div>

      <div style={{ width: "100%", border: "1px solid #c2d3e3", background: "#fff" }}>
        {/* header row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: GRID_TEMPLATE,
            background: "linear-gradient(to bottom,#eaf2fb,#d3e3f5)",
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
                borderRight: i < COLS.length - 1 ? "1px solid #b8cee4" : undefined,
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
              borderTop: "1px solid #dbe6f0",
            }}
          >
            {cells.map((cell, ci) => (
              <div
                key={ci}
                style={{
                  ...cellStyle(ci, cell.bold),
                  borderRight: ci < COLS.length - 1 ? "1px solid #dbe6f0" : undefined,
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
          className="flex items-center gap-2 border-b px-3 py-1.5"
          style={{ background: "linear-gradient(to bottom,#f7fbff,#e4eef9)", borderColor: "#8fb2d6" }}
        >
          <button className="btn btn-sm" onClick={() => window.print()}>
            Print
          </button>
          <button
            className="btn btn-sm"
            onClick={() => {
              setPreview(false);
            }}
          >
            Back to Criteria
          </button>
          <div style={{ flex: 1, fontSize: 11, color: "#3a5064" }}>
            Customer Ledger — {data.accountPath}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-3">{report}</div>
      </div>
    );
  }

  /* ---------------- criteria screen ---------------- */
  return (
    <div className="flex h-full flex-col bg-[#eef4fa]">
      <AccountPickerDialog
        open={pickerOpen}
        title="Report Criteria Screen — Select Account Head"
        typeId={15}
        onClose={() => setPickerOpen(false)}
        onSelect={pickAccount}
      />

      <div className="px-3 pt-2 text-[13px] font-semibold" style={{ color: "#20527d" }}>
        Report Criteria Screen
      </div>

      <fieldset className="groupbox mx-3 mt-2 p-3">
        <legend className="fieldset-legend px-1">Accounts Ledger (Item Wise)</legend>
        <div className="grid grid-cols-4 items-end gap-x-4 gap-y-2">
          <div className="col-span-2">
            <label className="lbl">Account Head:</label>
            <div className="flex items-center gap-1">
              <input
                className="inp"
                readOnly
                value={accountLabel ? `${data?.accountPath ?? accountLabel}` : ""}
                placeholder="Select an account head…"
              />
              <button
                type="button"
                className="btn btn-sm shrink-0"
                title="Select from Chart of Accounts"
                onClick={() => setPickerOpen(true)}
              >
                …
              </button>
            </div>
          </div>
          <div className="col-span-2">
            <label className="lbl">Item:</label>
            <div className="flex items-center gap-1">
              <select
                className="sel"
                value={itemId}
                onChange={(e) => {
                  setItemId(e.target.value);
                  setData(null);
                  setPreview(false);
                }}
              >
                <option value="">— all items —</option>
                {items.map((it) => (
                  <option key={String(it.value)} value={String(it.value)}>
                    {it.label}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-sm shrink-0" disabled>
                …
              </button>
            </div>
          </div>
          <div>
            <label className="lbl">Date From :</label>
            <input type="date" className="inp" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="lbl">Date To :</label>
            <input type="date" className="inp" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="col-span-2 flex items-center gap-2">
            <button className="btn" onClick={() => load(false)} disabled={!accountId || loading}>
              {loading ? "Loading…" : "Refresh"}
            </button>
            <button className="btn btn-primary" onClick={() => load(true)} disabled={!accountId || loading}>
              Preview
            </button>
            <button
              className="btn"
              onClick={() => {
                setData(null);
                setError(null);
                setPreview(false);
              }}
            >
              Close
            </button>
          </div>
        </div>
      </fieldset>

      {error ? <div className="px-3 pt-2 text-[11px] text-red-700">⚠ {error}</div> : null}

      <div className="min-h-0 flex-1 overflow-auto p-3">
        {data ? (
          report
        ) : (
          <div className="text-[12px]" style={{ color: "#5a6a78" }}>
            {loading
              ? "Loading…"
              : "Select an Account Head and click Preview to see the Customer Ledger."}
          </div>
        )}
      </div>

      <div className="statusbar flex items-center justify-end gap-2 px-3 py-2">
        <button
          className="btn"
          onClick={() => {
            setData(null);
            setError(null);
            setPreview(false);
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
