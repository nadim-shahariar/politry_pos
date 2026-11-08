"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReportScreen as ReportScreenConfig } from "@/lib/screens";
import { apiGet, formatCell } from "@/lib/client";
import DataGrid, { type GridColumn } from "../ui/DataGrid";

type Props = {
  config: ReportScreenConfig;
  onStatus?: (text: string) => void;
};

const MONEY_RE = /(amt|amount|total|balance|dr$|cr$|price|rate|value|margin|cost|paid|due|outstanding|discount)/i;
const DATE_RE = /(date|_dt$)/i;
const NUM_RE = /(qty|quantity|serial|no$|id$|_id$|count|packs|carton|stock|weight|level)/i;

function deriveColumns(rows: Record<string, unknown>[]): GridColumn[] {
  if (!rows.length) return [];
  return Object.keys(rows[0]).map((key) => {
    let format: GridColumn["format"] = "text";
    let align: GridColumn["align"] = "left";
    if (MONEY_RE.test(key)) {
      format = "money";
      align = "right";
    } else if (DATE_RE.test(key)) {
      format = "date";
    } else if (NUM_RE.test(key)) {
      format = "number";
      align = "right";
    }
    return { key, label: key.replace(/_/g, " "), format, align };
  });
}

export default function ReportScreen({ config, onStatus }: Props) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const requestVersion = useRef(0);
  const pendingRequest = useRef<AbortController | null>(null);

  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    pendingRequest.current?.abort();
    const controller = new AbortController();
    pendingRequest.current = controller;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      for (const filter of config.filters ?? []) {
        if (filter === "date") continue;
        if (text) qs.set(filter, text);
      }
      const res = await apiGet<{ title: string; rows: Record<string, unknown>[] }>(
        `/api/reports/${encodeURIComponent(config.reportKey)}?${qs.toString()}`,
        controller.signal
      );
      if (version !== requestVersion.current) return;
      if (res.ok) {
        setRows(res.rows);
        onStatusRef.current?.(`${res.rows.length} row(s)`);
      } else {
        setRows([]);
        setError(res.error);
        onStatusRef.current?.("Report failed");
      }
    } catch (error) {
      if (version !== requestVersion.current) return;
      setRows([]);
      setError(error instanceof Error ? error.message : "Unable to load report.");
      onStatusRef.current?.("Report failed");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [config, from, to, text]);

  useEffect(() => {
    void load();
    return () => {
      requestVersion.current++;
      pendingRequest.current?.abort();
    };
  }, [load]);

  const columns = useMemo(() => deriveColumns(rows), [rows]);

  const totals = useMemo(() => {
    if (!rows.length) return null;
    const moneyCols = columns.filter((c) => c.format === "money");
    if (!moneyCols.length) return null;
    const acc: Record<string, number> = {};
    for (const c of moneyCols) {
      acc[c.key] = rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0);
    }
    return acc;
  }, [rows, columns]);

  function exportCsv() {
    if (!columns.length) return;
    const head = columns.map((c) => `"${c.label}"`).join(",");
    const body = rows
      .map((r) => columns.map((c) => `"${formatCell(r[c.key], c.format).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([`${head}\n${body}`], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${config.reportKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const hasDate = (config.filters ?? []).includes("date");
  const textFilter = (config.filters ?? []).find((f) => f !== "date");

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-3 pt-2">
        <span className="text-[13px] font-semibold" style={{ color: "#20527d" }}>
          {config.title}
        </span>
      </div>

      <fieldset className="groupbox mx-3 mt-2 p-2">
        <legend className="fieldset-legend px-1">Filters</legend>
        <div className="flex flex-wrap items-end gap-3">
          {hasDate ? (
            <>
              <div>
                <label className="lbl">From Date:</label>
                <input type="date" className="inp" value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div>
                <label className="lbl">To Date:</label>
                <input type="date" className="inp" value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
            </>
          ) : null}
          {textFilter ? (
            <div>
              <label className="lbl">{textFilter.charAt(0).toUpperCase() + textFilter.slice(1)}:</label>
              <input
                className="inp"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && load()}
              />
            </div>
          ) : null}
          <button className="btn" onClick={load}>
            Apply
          </button>
          <button
            className="btn"
            onClick={() => {
              setFrom("");
              setTo("");
              setText("");
            }}
          >
            Clear
          </button>
          <div className="flex-1" />
          <button className="btn" onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </button>
        </div>
      </fieldset>

      {error ? <div className="px-3 pt-2 text-[11px] text-red-700">⚠ {error}</div> : null}

      <div className="min-h-0 flex-1 p-3">
        <DataGrid columns={columns} rows={rows} loading={loading} emptyText="No data." />
      </div>

      <div className="statusbar flex items-center gap-4 px-3 py-1 text-[11px]" style={{ color: "#3a5064" }}>
        <span>{rows.length} row(s)</span>
        {totals
          ? Object.entries(totals).map(([k, v]) => (
              <span key={k}>
                Σ {k}: {v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            ))
          : null}
      </div>
    </div>
  );
}
