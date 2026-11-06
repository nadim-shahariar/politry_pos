"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MasterDetailConfig } from "@/lib/screens/transactions";
import type { FieldSpec } from "@/lib/screens";
import { apiGet, apiSend, fetchLookup, formatCell, type LookupItem } from "@/lib/client";
import type { AccountTreeNode } from "@/lib/accountTree";
import DataGrid, { type GridColumn } from "../ui/DataGrid";
import FormField from "../ui/FormField";
import LookupSelect from "../ui/LookupSelect";
import AccountPickerDialog from "../ui/AccountPickerDialog";

type DetailRow = Record<string, unknown>;

type Props = {
  config: MasterDetailConfig;
  onStatus?: (text: string) => void;
};

export default function MasterDetailScreen({ config, onStatus }: Props) {
  const [headers, setHeaders] = useState<Record<string, unknown>[]>([]);
  const [mode, setMode] = useState<"browse" | "new" | "edit">("browse");
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [originalKey, setOriginalKey] = useState<unknown>(null);
  const [selected, setSelected] = useState(-1);
  const [details, setDetails] = useState<DetailRow[]>([]);
  const [detailSel, setDetailSel] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lookups, setLookups] = useState<Record<string, LookupItem[]>>({});
  const [pickerField, setPickerField] = useState<FieldSpec | null>(null);
  const [stock, setStock] = useState<number | null>(null);

  useEffect(() => {
    if (!config.showStock) return;
    let active = true;
    (async () => {
      try {
        const res = await apiGet<{ rows: Record<string, unknown>[] }>(
          "/api/data/vCurrentStockFinished?top=500"
        );
        if (active && res.ok) {
          setStock(res.rows.reduce((s, r) => s + (Number(r.vStock) || 0), 0));
        }
      } catch {
        setStock(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [config]);

  function applyPick(node: AccountTreeNode) {
    const field = pickerField;
    setPickerField(null);
    if (!field || !node.head) return;
    setValues((prev) => ({ ...prev, [field.col]: node.head!.Acc_Head_ID }));
  }

  const allFields = useMemo(
    () => [...config.headerFields, ...config.detailFields],
    [config]
  );

  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams({
      orderBy: config.headerDateCol,
      orderDir: "desc",
      top: "300",
    });
    const res = await apiGet<{ rows: Record<string, unknown>[] }>(
      `/api/data/${encodeURIComponent(config.headerTable)}?${qs.toString()}`
    );
    if (res.ok) {
      setHeaders(res.rows);
      onStatusRef.current?.(`${res.rows.length} record(s)`);
    } else setError(res.error);
    setLoading(false);
  }, [config]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let active = true;
    (async () => {
      const out: Record<string, LookupItem[]> = {};
      const kinds = new Set(allFields.filter((f) => f.type === "select" && f.lookup).map((f) => f.lookup!));
      for (const k of kinds) out[k] = await fetchLookup(k);
      if (active) setLookups(out);
    })();
    return () => {
      active = false;
    };
  }, [allFields]);

  async function loadDetails(key: unknown) {
    if (key === null || key === undefined) {
      setDetails([]);
      return;
    }
    const qs = new URLSearchParams({
      filterCol: config.detailFk,
      filterVal: String(key),
      top: "500",
    });
    if (config.serialCol) qs.set("orderBy", config.serialCol);
    const res = await apiGet<{ rows: DetailRow[] }>(
      `/api/data/${encodeURIComponent(config.detailTable)}?${qs.toString()}`
    );
    setDetails(res.ok ? res.rows : []);
  }

  function flash(t: string) {
    setNotice(t);
    window.setTimeout(() => setNotice(null), 2500);
  }

  function doNew() {
    const blank: Record<string, unknown> = {};
    for (const f of config.headerFields) {
      if (f.defaultValue !== undefined) blank[f.col] = f.defaultValue;
      else blank[f.col] = f.type === "checkbox" ? false : "";
    }
    setValues(blank);
    setOriginalKey(null);
    setSelected(-1);
    setDetails([]);
    setDetailSel(-1);
    setMode("new");
    onStatus?.("New record");
  }

  function doSelect(index: number, row: Record<string, unknown>) {
    setSelected(index);
    setValues({ ...row });
    setOriginalKey(row[config.headerPk]);
    setDetailSel(-1);
    setMode("edit");
    loadDetails(row[config.headerPk]);
    onStatus?.(String(row[config.headerPk] ?? ""));
  }

  function addDetailRow() {
    const blank: Record<string, unknown> = {};
    for (const f of config.detailFields) {
      if (f.defaultValue !== undefined) blank[f.col] = f.defaultValue;
      else blank[f.col] = f.type === "checkbox" ? false : "";
    }
    setDetails((d) => [...d, blank]);
    setDetailSel(details.length);
  }

  function updateDetail(index: number, col: string, v: unknown) {
    setDetails((d) => d.map((row, i) => (i === index ? { ...row, [col]: v } : row)));
  }

  function removeDetailRow(index: number) {
    setDetails((d) => d.filter((_, i) => i !== index));
    setDetailSel(-1);
  }

  function rowTotal(row: DetailRow): number {
    if (!config.amount) return 0;
    if (config.amount.qty && config.amount.rate) {
      return (Number(row[config.amount.qty]) || 0) * (Number(row[config.amount.rate]) || 0);
    }
    return Number(row[config.amount.total]) || 0;
  }

  const grandTotal = details.reduce((s, r) => s + rowTotal(r), 0);
  const totalDiscount = details.reduce((s, r) => s + (Number(r["Product_Discount"]) || 0), 0);
  const totalCarton = details.reduce((s, r) => s + (Number(r["Qty"]) || 0), 0);
  const netTotal = grandTotal - totalDiscount;

  async function save() {
    setError(null);
    const keyValue = originalKey ?? values[config.headerPk];
    if (!keyValue) {
      setError("A key / document number is required.");
      return;
    }

    const headerPayload: Record<string, unknown> = {};
    for (const f of config.headerFields) {
      if (f.readOnly) continue;
      headerPayload[f.col] = values[f.col];
    }
    // ensure the key is present
    if (headerPayload[config.headerPk] === undefined) {
      headerPayload[config.headerPk] = keyValue;
    }
    // Stamp the document total into whichever header column holds it.
    const totalCol = config.headerFields.find((f) =>
      ["G_Total", "J_Total", "Amount"].includes(f.col)
    )?.col;
    if (totalCol) headerPayload[totalCol] = grandTotal;

    const isNew = mode === "new" || originalKey === null;
    if (isNew) {
      const res = await apiSend<{ row: Record<string, unknown> }>(
        `/api/data/${encodeURIComponent(config.headerTable)}`,
        "POST",
        { values: headerPayload }
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
    } else {
      const res = await apiSend<{ row: Record<string, unknown> }>(
        `/api/data/${encodeURIComponent(config.headerTable)}/row`,
        "PUT",
        { keys: { [config.headerPk]: keyValue }, values: headerPayload }
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
    }

    // replace detail rows
    await apiSend(
      `/api/data/${encodeURIComponent(config.detailTable)}/filter`,
      "DELETE",
      { column: config.detailFk, value: keyValue }
    );

    // Only persist lines the user actually filled in. Fields that carry a
    // defaultValue are pre-seeded, so they cannot alone make a row meaningful.
    const rowsToSave = details.filter((row) =>
      config.detailFields.some((f) => {
        if (f.defaultValue !== undefined) return false;
        const v = row[f.col];
        return v !== "" && v !== null && v !== undefined;
      })
    );

    // Serial columns (Sr_No) are the PRIMARY KEY of the detail tables and hold a
    // table-wide sequence — not one sequence per voucher — so start after the
    // current maximum or the insert collides with an existing row.
    let serial = 0;
    if (config.serialCol) {
      const top = await apiGet<{ rows: Record<string, unknown>[] }>(
        `/api/data/${encodeURIComponent(config.detailTable)}?orderBy=${config.serialCol}&orderDir=desc&top=1`
      );
      if (top.ok && top.rows.length) {
        serial = Number(top.rows[0][config.serialCol]) || 0;
      }
    }

    let lineNo = 0;
    for (const row of rowsToSave) {
      lineNo += 1;
      const payload: Record<string, unknown> = { [config.detailFk]: keyValue };
      for (const f of config.detailFields) payload[f.col] = row[f.col];
      if (config.serialCol) payload[config.serialCol] = ++serial;

      let res = await apiSend(
        `/api/data/${encodeURIComponent(config.detailTable)}`,
        "POST",
        { values: payload }
      );

      // Recover from a race by re-reading the sequence and retrying once.
      if (!res.ok && config.serialCol && /duplicate key|PRIMARY KEY|duplicate/i.test(res.error)) {
        const top = await apiGet<{ rows: Record<string, unknown>[] }>(
          `/api/data/${encodeURIComponent(config.detailTable)}?orderBy=${config.serialCol}&orderDir=desc&top=1`
        );
        if (top.ok && top.rows.length) {
          serial = Number(top.rows[0][config.serialCol]) || serial;
        }
        payload[config.serialCol] = ++serial;
        res = await apiSend(
          `/api/data/${encodeURIComponent(config.detailTable)}`,
          "POST",
          { values: payload }
        );
      }

      if (!res.ok) {
        setError(`Detail row ${lineNo}: ${res.error}`);
        return;
      }
    }

    flash("Saved.");
    onStatus?.("Saved");
    setMode("edit");
    setSelected(-1);
    setOriginalKey(keyValue);
    await load();
    await loadDetails(keyValue);
  }

  async function doDelete() {
    if (selected < 0 && originalKey === null) {
      setError("Select a record first.");
      return;
    }
    if (!window.confirm("Delete this record and its lines?")) return;
    const keyValue = originalKey;
    await apiSend(
      `/api/data/${encodeURIComponent(config.detailTable)}/filter`,
      "DELETE",
      { column: config.detailFk, value: keyValue }
    );
    const res = await apiSend(
      `/api/data/${encodeURIComponent(config.headerTable)}/row`,
      "DELETE",
      { keys: { [config.headerPk]: keyValue } }
    );
    if (!res.ok) {
      setError(res.error);
      return;
    }
    flash("Deleted.");
    setValues({});
    setOriginalKey(null);
    setSelected(-1);
    setDetails([]);
    setMode("browse");
    await load();
  }

  const hasRecord = selected >= 0 || originalKey !== null;
  const headerGridCols: GridColumn[] = [
    { key: config.headerPk, label: "Doc No", width: 140 },
    { key: config.headerDateCol, label: "Date", format: "date", width: 100 },
    ...config.headerFields
      .filter((f) => f.type === "select")
      .slice(0, 2)
      .map((f) => ({
        key: f.col,
        label: f.label,
        width: 180,
        labelMap: f.lookup
          ? Object.fromEntries((lookups[f.lookup] ?? []).map((i) => [String(i.value), i.label]))
          : undefined,
      })),
    { key: "G_Total", label: "Total", format: "money", align: "right", width: 110 },
  ];

  const classic = config.headerLayout === "classic";
  const visibleHeaderFields = config.headerFields.filter((f) => !f.hidden);
  const visibleDetailFields = config.detailFields.filter((f) => !f.hidden);
  const zoneOf = (z: "left" | "right" | "bottom" | "footer") =>
    visibleHeaderFields.filter((f) => (f.zone ?? "left") === z);

  function fieldNode(f: FieldSpec) {
    const companionCol = f.companionCol;
    return (
      <FormField
        key={f.col}
        field={f}
        value={values[f.col]}
        onChange={(v) => setValues((p) => ({ ...p, [f.col]: v }))}
        onPick={f.picker ? () => setPickerField(f) : undefined}
        companion={
          companionCol
            ? {
                field: { col: companionCol, label: "", type: "text" },
                value: values[companionCol],
                onChange: (v) => setValues((p) => ({ ...p, [companionCol]: v })),
              }
            : undefined
        }
      />
    );
  }

  return (
    <div className="flex h-full flex-col">
      <AccountPickerDialog
        open={pickerField !== null}
        title={pickerField?.picker?.title ?? "Chart of Accounts — Select an account"}
        typeId={pickerField?.picker?.typeId}
        onClose={() => setPickerField(null)}
        onSelect={applyPick}
      />
      <div className="px-3 pt-2 text-[13px] font-semibold" style={{ color: "#20527d" }}>
        {config.caption}
      </div>

      <div className="flex min-h-0 flex-1 gap-3 p-3">
        <div className="flex w-[92px] flex-col gap-1.5">
          <button className="btn" onClick={doNew}>
            New
          </button>
          <button className="btn" onClick={() => setMode("edit")} disabled={!hasRecord}>
            Edit
          </button>
          <button className="btn" onClick={doDelete} disabled={!hasRecord}>
            Delete
          </button>
          <button className="btn" onClick={load}>
            Refresh
          </button>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <fieldset className="groupbox p-2">
            <legend className="fieldset-legend px-1">{config.title}</legend>
            {classic ? (
              <div className="flex items-start gap-5">
                <div className="flex w-[360px] shrink-0 flex-col gap-1.5">
                  {zoneOf("left").map(fieldNode)}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  {zoneOf("right").map(fieldNode)}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-x-3 gap-y-1.5">
                {visibleHeaderFields.map(fieldNode)}
              </div>
            )}

            {classic && (zoneOf("bottom").length > 0 || config.showStock) ? (
              <div className="mt-2 flex flex-wrap items-end gap-3 border-t border-[#dbe6f0] pt-2">
                <input
                  className="inp"
                  style={{ width: 62 }}
                  readOnly
                  value={
                    values.Acc_Cus_ID === null || values.Acc_Cus_ID === undefined
                      ? ""
                      : String(values.Acc_Cus_ID)
                  }
                />
                {zoneOf("bottom").map(fieldNode)}
                {config.showStock ? (
                  <div className="flex items-center gap-2">
                    <label
                      className="lbl shrink-0"
                      style={{ width: 100, textAlign: "right", paddingBottom: 0 }}
                    >
                      Stock:
                    </label>
                    <input
                      className="inp"
                      style={{ width: 112 }}
                      readOnly
                      value={stock === null ? "" : formatCell(stock, "number")}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            {classic && zoneOf("footer").length > 0 ? (
              <div className="mt-1 flex flex-wrap items-center gap-3">
                {zoneOf("footer").map(fieldNode)}
              </div>
            ) : null}
          </fieldset>

          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold" style={{ color: "#20527d" }}>
              Lines
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold" style={{ color: "#20527d" }}>
                Grand Total: {formatCell(grandTotal, "money")}
              </span>
              <button className="btn btn-sm" onClick={addDetailRow}>
                + Add Line
              </button>
              <button
                className="btn btn-sm"
                onClick={() => detailSel >= 0 && removeDetailRow(detailSel)}
                disabled={detailSel < 0}
              >
                Remove Line
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            <table className="grid">
              <thead>
                <tr>
                  {config.serialCol ? <th style={{ width: 36 }}>#</th> : null}
                  {visibleDetailFields.map((f) => (
                    <th key={f.col} style={{ minWidth: f.type === "select" ? 150 : 100 }}>
                      {f.label}
                    </th>
                  ))}
                  {config.amount ? (
                    <th style={{ width: 110, textAlign: "right" }}>
                      {config.lineTotalLabel ?? "Amount"}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {details.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        visibleDetailFields.length + (config.serialCol ? 1 : 0) + (config.amount ? 1 : 0)
                      }
                      style={{ textAlign: "center", padding: 12, color: "#6a7b8a" }}
                    >
                      No lines. Use “+ Add Line”.
                    </td>
                  </tr>
                ) : (
                  details.map((row, i) => (
                    <tr
                      key={i}
                      className={detailSel === i ? "selected" : ""}
                      onClick={() => setDetailSel(i)}
                    >
                      {config.serialCol ? <td style={{ textAlign: "center" }}>{i + 1}</td> : null}
                      {visibleDetailFields.map((f) => (
                        <td key={f.col}>
                          <DetailCell
                            field={f}
                            value={row[f.col]}
                            options={f.lookup ? lookups[f.lookup] : undefined}
                            onChange={(v) => updateDetail(i, f.col, v)}
                          />
                        </td>
                      ))}
                      {config.amount ? (
                        <td style={{ textAlign: "right" }}>{formatCell(rowTotal(row), "money")}</td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {classic ? (
            <div className="flex flex-wrap items-end justify-end gap-4 border-t border-[#dbe6f0] pt-2">
              <TotalBox label="Total Carton" value={totalCarton} format="number" />
              <TotalBox label="Grand Total" value={grandTotal} format="money" />
              <TotalBox label="Discount" value={totalDiscount} format="money" />
              <TotalBox label="NetTotal" value={netTotal} format="money" />
            </div>
          ) : null}
        </div>

        {/* header list */}
        <div
          className="flex flex-col gap-2"
          style={{ width: config.recordPanelWidth ?? 320, flexShrink: 0 }}
        >
          <span className="text-[12px] font-semibold" style={{ color: "#20527d" }}>
            Records
          </span>
          <div className="min-h-0 flex-1">
            <DataGrid
              columns={headerGridCols}
              rows={headers}
              selectedIndex={selected}
              onSelect={doSelect}
              onDoubleClick={doSelect}
              loading={loading}
            />
          </div>
        </div>
      </div>

      <div className="px-3 pb-1 text-[11px]">
        {error ? (
          <span className="text-red-700">⚠ {error}</span>
        ) : notice ? (
          <span className="text-green-700">{notice}</span>
        ) : (
          <span style={{ color: "#5a6a78" }}>
            {mode === "new" ? "New record." : mode === "edit" ? "Editing." : "Ready"}
          </span>
        )}
      </div>

      <div className="statusbar flex items-center justify-end gap-2 px-3 py-2">
        <button
          className="btn"
          onClick={() => {
            setMode("browse");
            setValues({});
            setOriginalKey(null);
            setSelected(-1);
            setDetails([]);
            setError(null);
          }}
        >
          Close
        </button>
        <button className="btn btn-primary" onClick={save}>
          Save
        </button>
        <button className="btn" onClick={() => save().then(() => doNew())}>
          Save &amp; New
        </button>
      </div>
    </div>
  );
}

function DetailCell({
  field,
  value,
  options,
  onChange,
}: {
  field: { col: string; type?: string; lookup?: string };
  value: unknown;
  options?: LookupItem[];
  onChange: (v: unknown) => void;
}) {
  if (field.type === "select") {
    return (
      <LookupSelect
        kind={field.lookup}
        options={options}
        value={value}
        onChange={onChange}
      />
    );
  }
  const inputType = field.type === "date" ? "date" : field.type === "number" || field.type === "money" ? "number" : "text";
  let v = value === null || value === undefined ? "" : String(value);
  if (field.type === "date" && v) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) v = d.toISOString().slice(0, 10);
  }
  return (
    <input
      type={inputType}
      step={field.type === "money" ? "0.01" : undefined}
      className="inp"
      style={{ minWidth: 80 }}
      value={v}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function TotalBox({
  label,
  value,
  format,
}: {
  label: string;
  value: number;
  format: "money" | "number";
}) {
  return (
    <div className="flex flex-col">
      <label className="lbl" style={{ paddingBottom: 1 }}>
        {label}:
      </label>
      <input
        className="inp"
        style={{ width: 132, textAlign: "right" }}
        readOnly
        value={formatCell(value, format)}
      />
    </div>
  );
}
