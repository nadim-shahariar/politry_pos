"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { MasterDetailConfig } from "@/lib/screens/transactions";
import type { FieldSpec } from "@/lib/screens";
import { apiGet, apiSend, fetchLookup, subscribeLookupUpdates, formatCell, type LookupItem } from "@/lib/client";
import type { AccountTreeNode } from "@/lib/accountTree";
import { validateSalesInvoiceBatch } from "@/lib/salesInvoiceBatch";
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
  const [detailEdit, setDetailEdit] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lookups, setLookups] = useState<Record<string, LookupItem[]>>({});
  const [lookupRevision, setLookupRevision] = useState(0);
  const [pickerField, setPickerField] = useState<FieldSpec | null>(null);
  const [stock, setStock] = useState<number | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const nextLineKey = useRef(0);
  const customerLines = Boolean(config.autoInvoiceNumber && mode === "new");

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
      orderBy: config.initialDetailRow ? config.headerPk : config.headerDateCol,
      orderDir: "desc",
      top: "300",
    });
    if (search.trim()) {
      qs.set("search", search.trim());
      qs.set("searchOn", (config.searchOn ?? [config.headerPk]).join(","));
    }
    const res = await apiGet<{ rows: Record<string, unknown>[] }>(
      `/api/data/${encodeURIComponent(config.headerTable)}?${qs.toString()}`
    );
    if (res.ok) {
      setHeaders(res.rows);
      onStatusRef.current?.(`${res.rows.length} record(s)`);
    } else setError(res.error);
    setLoading(false);
  }, [config, search]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => subscribeLookupUpdates((kinds) => {
    if (!allFields.some((field) => field.lookup && kinds.includes(field.lookup))) return;
    setLookups((current) => Object.fromEntries(Object.entries(current).filter(([kind]) => !kinds.includes(kind))));
    setLookupRevision((current) => current + 1);
  }), [allFields]);

  useEffect(() => {
    let active = true;
    (async () => {
      const kinds = new Set(allFields.filter((f) => f.type === "select" && f.lookup).map((f) => f.lookup!));
      await Promise.allSettled(
        [...kinds].map(async (kind) => {
          const items = await fetchLookup(kind, true);
          if (active && (kind !== "accountsReceivable" || items.length)) {
            setLookups((current) => ({ ...current, [kind]: items }));
          }
        })
      );
    })();
    return () => {
      active = false;
    };
  }, [allFields, lookupRevision]);

  async function loadDetails(key: unknown) {
    setDetailEdit(-1);
    if (key === null || key === undefined) {
      setDetails([]);
      return;
    }
    const qs = new URLSearchParams({
      filterCol: config.detailFk,
      filterVal: String(key),
      top: "500",
    });
    if (config.serialCol) {
      qs.set("orderBy", config.serialCol);
      if (config.initialDetailRow) qs.set("orderDir", "desc");
    }
    const res = await apiGet<{ rows: DetailRow[] }>(
      `/api/data/${encodeURIComponent(config.detailTable)}?${qs.toString()}`
    );
    setDetails(res.ok ? res.rows : []);
  }

  function flash(t: string) {
    setNotice(t);
    window.setTimeout(() => setNotice(null), 2500);
  }

  function makeDetailRow(): DetailRow {
    const blank: DetailRow = { __lineKey: ++nextLineKey.current, __customerId: "" };
    for (const f of config.detailFields) {
      if (f.defaultValue !== undefined) blank[f.col] = f.defaultValue;
      else blank[f.col] = f.type === "checkbox" ? false : "";
    }
    return blank;
  }

  async function doNew() {
    const blank: Record<string, unknown> = {};
    for (const f of config.headerFields) {
      if (f.defaultValue !== undefined) blank[f.col] = f.defaultValue;
      else blank[f.col] = f.type === "checkbox" ? false : "";
    }
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    if (!blank[config.headerDateCol]) blank[config.headerDateCol] = today;
    if (config.autoInvoiceNumber && "Collection_Date" in blank && !blank.Collection_Date) {
      blank.Collection_Date = today;
    }

    setValues(blank);
    setOriginalKey(null);
    setSelected(-1);
    const initialRows = config.initialDetailRow ? [makeDetailRow()] : [];
    setDetails(initialRows);
    setDetailSel(initialRows.length ? 0 : -1);
    setDetailEdit(initialRows.length ? 0 : -1);
    setMode("new");
    setError(null);
    setNotice(null);
    onStatus?.("New record");

  }

  function doEdit() {
    if (!hasRecord) {
      setError("Select a record first.");
      return;
    }
    setValues((current) => {
      const next = { ...current };
      for (const field of config.headerFields) {
        if (
          field.defaultValue !== undefined &&
          (next[field.col] === "" || next[field.col] === null || next[field.col] === undefined)
        ) {
          next[field.col] = field.defaultValue;
        }
      }
      return next;
    });
    setMode("edit");
    setError(null);
    onStatus?.("Editing record");
  }

  function cancelEdit() {
    if (selected >= 0 && headers[selected]) {
      const row = headers[selected];
      setValues({ ...row });
      setOriginalKey(row[config.headerPk]);
      setDetailSel(-1);
      loadDetails(row[config.headerPk]);
    } else {
      setValues({});
      setOriginalKey(null);
      setSelected(-1);
      setDetails([]);
      setDetailSel(-1);
    }
    setMode("browse");
    setError(null);
    onStatus?.("Ready");
  }

  function doSelect(index: number, row: Record<string, unknown>) {
    setSelected(index);
    setValues({ ...row });
    setOriginalKey(row[config.headerPk]);
    setDetailSel(-1);
    setMode(config.sidebarEditActions ? "browse" : "edit");
    loadDetails(row[config.headerPk]);
    onStatus?.(String(row[config.headerPk] ?? ""));
  }

  function addDetailRow() {
    const blank = makeDetailRow();
    const prepend = config.initialDetailRow && !customerLines;
    const newIndex = prepend ? 0 : details.length;
    setDetails((d) => (prepend ? [blank, ...d] : [...d, blank]));
    setDetailSel(newIndex);
    setDetailEdit(newIndex);
  }

  function updateDetail(index: number, col: string, v: unknown) {
    setDetails((d) => d.map((row, i) => (i === index ? { ...row, [col]: v } : row)));
    if (config.autoInvoiceNumber && col === "Acc_Item_Sales_ID" && v) {
      const lineKey = details[index]?.__lineKey;
      const previousPrice = details[index]?.Sales_Price;
      const keys = encodeURIComponent(JSON.stringify({ Acc_Item_Sales_ID: Number(v) }));
      apiGet<{ row: Record<string, unknown> | null }>(`/api/data/Sales_Item/row?keys=${keys}`).then((res) => {
        if (!res.ok || !res.row) return;
        setDetails((current) =>
          current.map((row, i) =>
            (lineKey !== undefined ? row.__lineKey === lineKey : i === index) && String(row.Acc_Item_Sales_ID) === String(v)
              ? {
                  ...row,
                  Sales_Price: row.Sales_Price === previousPrice ? res.row?.Sales_Price ?? row.Sales_Price : row.Sales_Price,
                  Cost_Price: res.row?.Cost_Price ?? row.Cost_Price,
                }
              : row
          )
        );
      });
    }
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
    if (savingRef.current) return;
    setError(null);
    if (customerLines) {
      try {
        const payload = validateSalesInvoiceBatch({
          date: values[config.headerDateCol], employeeId: values.Acc_Emp_ID,
          transport: values.Transport_Name, comments: values.Descs,
          orderNo: values.Sales_Order_No, collectionDate: values.Collection_Date,
          posted: values.Posted,
          lines: details.map((row) => ({
            customerId: row.__customerId, storeId: row.Godown_ID,
            itemId: row.Acc_Item_Sales_ID, qty: row.Qty, price: row.Sales_Price,
            discount: row.Product_Discount, status: row.Status, particulars: row.Descs,
          })),
        });
        savingRef.current = true;
        setSaving(true);
        const result = await apiSend<{ invoices: { invoiceId: string }[] }>("/api/sales-invoices/batch", "POST", payload);
        if (!result.ok) { setError(result.error); return; }
        setValues({});
        setOriginalKey(null);
        setSelected(-1);
        setDetails([]);
        setDetailSel(-1);
        setMode("browse");
        setNotice(`Saved ${result.invoices.length} invoice(s): ${result.invoices.map((invoice) => invoice.invoiceId).join(", ")}`);
        onStatus?.(`${result.invoices.length} invoice(s) saved.`);
        await load();
      } catch (error) {
        setError(error instanceof Error ? error.message : "Unable to save invoices.");
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
      return;
    }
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
    const rowsInSaveOrder = config.initialDetailRow ? [...rowsToSave].reverse() : rowsToSave;
    for (const row of rowsInSaveOrder) {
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

    if (config.resetAfterSave) {
      setValues({});
      setOriginalKey(null);
      setSelected(-1);
      setDetails([]);
      setDetailSel(-1);
      setMode("browse");
      await load();
      return;
    }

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
  const visibleHeaderFields = config.headerFields.filter((f) =>
    !f.hidden && !(customerLines && ["Acc_Cus_ID", "S_Inv_ID", "Destination"].includes(f.col))
  );
  const visibleDetailFields: FieldSpec[] = [
    ...(config.autoInvoiceNumber ? [{ col: "__customerId", label: "Customer (Accounts Receivable)", type: "select" as const, lookup: "accountsReceivable" }] : []),
    ...config.detailFields.filter((f) => !f.hidden),
  ];
  const zoneOf = (z: "left" | "right" | "bottom" | "footer") =>
    visibleHeaderFields.filter((f) => (f.zone ?? "left") === z);

  function fieldNode(f: FieldSpec) {
    const companionCol = f.companionCol;
    return (
      <FormField
        key={f.col}
        field={f}
        value={values[f.col]}
        onChange={(v) => {
          setValues((p) => ({ ...p, [f.col]: v }));
          if (config.autoInvoiceNumber && f.col === "Acc_Cus_ID") {
            setValues((current) => ({ ...current, Destination: "" }));
            if (!v) return;
            const keys = encodeURIComponent(JSON.stringify({ Acc_Cus_ID: Number(v) }));
            apiGet<{ row: Record<string, unknown> | null }>(`/api/data/Customer/row?keys=${keys}`).then((res) => {
              if (!res.ok || !res.row) return;
              const address = String(res.row.Address ?? "").trim();
              const phones = [res.row.Phone1, res.row.Phone2, res.row.Phone3]
                .map((phone) => String(phone ?? "").trim())
                .filter(Boolean)
                .join(", ");
              setValues((current) =>
                String(current.Acc_Cus_ID) === String(v)
                  ? {
                      ...current,
                      Destination: [address, phones ? `Phone: ${phones}` : ""].filter(Boolean).join(". "),
                    }
                  : current
              );
            });
          }
        }}
        disabled={config.sidebarEditActions && mode === "browse"}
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
    <div className="master-detail flex h-full min-h-0 min-w-0 flex-col">
      <AccountPickerDialog
        open={pickerField !== null}
        title={pickerField?.picker?.title ?? "Chart of Accounts — Select an account"}
        typeId={pickerField?.picker?.typeId}
        onClose={() => setPickerField(null)}
        onSelect={applyPick}
      />
      {printOpen ? (
        <PrintPreview
          config={config}
          values={values}
          details={details}
          lookups={lookups}
          visibleDetailFields={visibleDetailFields.filter((field) => field.col !== "__customerId")}
          grandTotal={grandTotal}
          totalCarton={totalCarton}
          totalDiscount={totalDiscount}
          netTotal={netTotal}
          onClose={() => setPrintOpen(false)}
        />
      ) : null}
      <div className="px-3 pt-2 text-[13px] font-semibold" style={{ color: "#20527d" }}>
        {config.caption}
      </div>

      <fieldset disabled={saving} className="transaction-layout flex min-h-0 min-w-0 flex-1 gap-3 overflow-auto p-3">
        <div className="transaction-actions flex w-[92px] shrink-0 flex-col gap-1.5">
          {config.sidebarEditActions && mode !== "browse" ? (
            <>
              <button className="btn btn-primary" onClick={save}>
                {saving ? "Saving…" : "Save"}
              </button>
              <button className="btn" onClick={cancelEdit}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button className="btn" onClick={doNew}>
                New
              </button>
              <button
                className="btn"
                onClick={doEdit}
                disabled={!hasRecord && !config.sidebarEditActions}
              >
                Edit
              </button>
            </>
          )}
          <button
            className="btn"
            onClick={doDelete}
            disabled={!hasRecord && !config.sidebarEditActions}
          >
            Delete
          </button>
          <button className="btn" onClick={() => setShowSearch((s) => !s)}>
            Search
          </button>
        </div>

        <div className="transaction-editor flex min-w-0 flex-1 flex-col gap-2">
          <fieldset className="groupbox min-w-0 p-2">
            <legend className="fieldset-legend px-1">{config.title}</legend>
            {customerLines ? <p className="mb-2 text-[11px] text-[#20527d]">Select a customer on each line and enter its quantity and price. Invoice numbers are assigned on save; lines for the same customer form one invoice.</p> : null}
            {classic ? (
              <div className="transaction-header flex items-start gap-5">
                <div className="transaction-header-left flex w-[360px] shrink-0 flex-col gap-1.5">
                  {zoneOf("left").map(fieldNode)}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  {zoneOf("right").map(fieldNode)}
                </div>
              </div>
            ) : (
              <div className="transaction-fields grid grid-cols-4 gap-x-3 gap-y-1.5">
                {visibleHeaderFields.map(fieldNode)}
              </div>
            )}

            {classic && (zoneOf("bottom").length > 0 || config.showStock) ? (
              <div className="mt-2 flex flex-wrap items-end gap-3 border-t border-[#dbe6f0] pt-2">
                {config.autoInvoiceNumber ? (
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
                ) : null}
                {zoneOf("bottom").map(fieldNode)}
                {config.showStock ? (
                  <div className="flex flex-wrap items-center gap-2">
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

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-semibold" style={{ color: "#20527d" }}>
              Lines
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold" style={{ color: "#20527d" }}>
                Grand Total: {formatCell(grandTotal, "money")}
              </span>
              <button
                className="btn btn-sm"
                onClick={addDetailRow}
                disabled={config.sidebarEditActions && mode === "browse"}
              >
                + Add Line
              </button>
              <button
                className="btn btn-sm"
                onClick={() => detailSel >= 0 && removeDetailRow(detailSel)}
                disabled={detailSel < 0 || (config.sidebarEditActions && mode === "browse")}
              >
                Remove Line
              </button>
            </div>
          </div>

          <div
            className={`transaction-lines ${customerLines ? "customer-invoice-lines" : ""} min-h-0 flex-1 ${
              config.fitDetailGrid ? "fit-detail-grid overflow-auto" : "overflow-auto"
            }`}
          >
            <table className="grid" style={config.fitDetailGrid ? { tableLayout: "fixed" } : undefined}>
              <thead>
                <tr>
                  {config.serialCol ? <th style={{ width: 36 }}>#</th> : null}
                  {visibleDetailFields.map((f) => {
                    const fixedWidth = config.detailColumnWidths?.[f.col];
                    return (
                      <th
                        key={f.col}
                        style={
                          fixedWidth
                            ? { width: fixedWidth, minWidth: 0 }
                            : { width: f.col === "__customerId" ? 260 : undefined, minWidth: f.type === "select" ? 150 : 100 }
                        }
                      >
                        {f.label}
                      </th>
                    );
                  })}
                  {config.amount ? (
                    <th style={{ width: config.lineTotalWidth ?? 110, textAlign: "right" }}>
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
                      key={String(row.__lineKey ?? i)}
                      className={detailSel === i ? "selected" : ""}
                      onClick={() => setDetailSel(i)}
                      onDoubleClick={() => {
                        if (mode !== "browse") {
                          setDetailSel(i);
                          setDetailEdit(i);
                        }
                      }}
                    >
                      {config.serialCol ? <td style={{ textAlign: "center" }}>{i + 1}</td> : null}
                      {visibleDetailFields.map((f) => (
                        <td key={f.col}>
                          <div
                            style={{
                              pointerEvents:
                                config.initialDetailRow && !customerLines && detailEdit !== i ? "none" : undefined,
                            }}
                          >
                            <DetailCell
                              field={f}
                              value={f.col === "__customerId" && !customerLines ? values.Acc_Cus_ID : row[f.col]}
                              options={f.lookup ? lookups[f.lookup] : undefined}
                              disabled={
                                (config.sidebarEditActions && mode === "browse") ||
                                (f.col === "__customerId" && !customerLines) ||
                                Boolean(config.initialDetailRow && !customerLines && detailEdit !== i)
                              }
                              onChange={(v) => updateDetail(i, f.col, v)}
                            />
                          </div>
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
          className="transaction-records flex min-w-0 flex-col gap-2"
          style={{ width: config.recordPanelWidth ?? 320, flexShrink: 0 }}
        >
          <span className="text-[12px] font-semibold" style={{ color: "#20527d" }}>
            Records
          </span>
          {showSearch ? (
            <div className="flex items-end gap-1.5">
              <input
                className="inp min-w-0 flex-1"
                placeholder="Search…"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setSearch(searchDraft);
                }}
              />
              <button className="btn btn-sm" onClick={() => setSearch(searchDraft)}>
                Find
              </button>
              <button
                className="btn btn-sm"
                onClick={() => {
                  setSearchDraft("");
                  setSearch("");
                }}
              >
                Clear
              </button>
            </div>
          ) : null}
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
      </fieldset>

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

      <div className="statusbar flex shrink-0 flex-wrap items-center justify-end gap-2 px-3 py-2">
        <button
          className="btn"
          disabled={saving}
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
        {config.printable ? (
          <button className="btn" disabled={saving || customerLines} onClick={() => setPrintOpen(true)}>
            Print
          </button>
        ) : null}
        {!config.sidebarEditActions ? (
          <>
            <button className="btn btn-primary" onClick={save}>
              Save
            </button>
            <button className="btn" onClick={() => save().then(() => doNew())}>
              Save &amp; New
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function DetailCell({
  field,
  value,
  options,
  disabled,
  onChange,
}: {
  field: FieldSpec;
  value: unknown;
  options?: LookupItem[];
  disabled?: boolean;
  onChange: (v: unknown) => void;
}) {
  if (field.type === "select") {
    return (
      <LookupSelect
        kind={field.lookup}
        options={options}
        value={value}
        selectedLabel={
          field.defaultValue !== undefined && String(value) === String(field.defaultValue)
            ? field.defaultLabel
            : undefined
        }
        disabled={disabled}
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
      disabled={disabled}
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

function PrintPreview({
  config,
  values,
  details,
  lookups,
  visibleDetailFields,
  grandTotal,
  totalCarton,
  totalDiscount,
  netTotal,
  onClose,
}: {
  config: MasterDetailConfig;
  values: Record<string, unknown>;
  details: DetailRow[];
  lookups: Record<string, LookupItem[]>;
  visibleDetailFields: FieldSpec[];
  grandTotal: number;
  totalCarton: number;
  totalDiscount: number;
  netTotal: number;
  onClose: () => void;
}) {
  const resolve = (f: FieldSpec, raw: unknown): string => {
    if (raw === null || raw === undefined || raw === "") return "";
    if (f.type === "checkbox") return raw ? "Yes" : "No";
    if (f.type === "date") return formatCell(raw, "date");
    if (f.type === "money") return formatCell(raw, "money");
    if (f.lookup && lookups[f.lookup]) {
      const hit = lookups[f.lookup].find((i) => String(i.value) === String(raw));
      if (hit) return hit.label;
    }
    return String(raw);
  };

  const printHeaderFields = config.headerFields.filter((f) => f.col !== "G_Total");

  const lineTotal = (row: DetailRow): number => {
    if (config.amount?.qty && config.amount.rate) {
      return (Number(row[config.amount.qty]) || 0) * (Number(row[config.amount.rate]) || 0);
    }
    return Number(row[config.amount?.total ?? ""]) || 0;
  };

  const printableRows = details.filter((row) =>
    config.detailFields.some((f) => {
      if (f.defaultValue !== undefined) return false;
      const v = row[f.col];
      return v !== "" && v !== null && v !== undefined;
    })
  );

  const th: CSSProperties = {
    border: "1px solid #7a7a7a",
    padding: "4px 6px",
    background: "#e9eef5",
    fontWeight: 600,
  };
  const td: CSSProperties = { border: "1px solid #b9b9b9", padding: "4px 6px", verticalAlign: "top" };
  const align = (f: FieldSpec): CSSProperties["textAlign"] =>
    f.type === "number" || f.type === "money" ? "right" : "left";

  const totals: [string, string][] = [
    ["Total Carton", formatCell(totalCarton, "number")],
    ["Grand Total", formatCell(grandTotal, "money")],
    ["Discount", formatCell(totalDiscount, "money")],
    ["NetTotal", formatCell(netTotal, "money")],
  ];

  const cellCount = visibleDetailFields.length + 1 + (config.amount ? 1 : 0);

  return (
    <div
      className="print-overlay fixed inset-0 z-[3000] flex items-start justify-center overflow-auto"
      style={{ background: "rgba(10,30,55,0.5)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="print-page my-6 w-[880px] max-w-[96vw] bg-white shadow-2xl">
        <div
          className="print-hide flex items-center justify-between border-b border-[#dbe6f0] px-4 py-2"
          style={{ background: "#f4f8fc" }}
        >
          <span className="text-[13px] font-semibold" style={{ color: "#20527d" }}>
            {config.title} — Print Preview
          </span>
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={() => window.print()}>
              Print
            </button>
            <button className="btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="print-area p-6 text-black" style={{ fontSize: 12 }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 18, fontWeight: 700 }}>M. M. Ali Shah Poultry Complex</div>
            <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>{config.title}</div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-1">
            {printHeaderFields.map((f) => (
              <div key={f.col} className="flex">
                <span
                  style={{
                    width: 120,
                    flexShrink: 0,
                    textAlign: "right",
                    fontWeight: 600,
                    paddingRight: 6,
                  }}
                >
                  {f.label}:
                </span>
                <span
                  className="min-w-0 flex-1"
                  style={{ borderBottom: "1px solid #999", paddingLeft: 4, minHeight: 16 }}
                >
                  {resolve(f, values[f.col])}
                </span>
              </div>
            ))}
          </div>

          <table className="mt-4 w-full border-collapse" style={{ fontSize: 11 }}>
            <thead>
              <tr>
                <th style={{ ...th, width: 28, textAlign: "center" }}>#</th>
                {visibleDetailFields.map((f) => (
                  <th key={f.col} style={{ ...th, textAlign: align(f) }}>
                    {f.label}
                  </th>
                ))}
                {config.amount ? (
                  <th style={{ ...th, width: 100, textAlign: "right" }}>
                    {config.lineTotalLabel ?? "Amount"}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {printableRows.length === 0 ? (
                <tr>
                  <td colSpan={cellCount} style={{ ...td, textAlign: "center", padding: 12 }}>
                    No line items.
                  </td>
                </tr>
              ) : (
                printableRows.map((row, i) => (
                  <tr key={i}>
                    <td style={{ ...td, textAlign: "center" }}>{i + 1}</td>
                    {visibleDetailFields.map((f) => (
                      <td key={f.col} style={{ ...td, textAlign: align(f) }}>
                        {resolve(f, row[f.col])}
                      </td>
                    ))}
                    {config.amount ? (
                      <td style={{ ...td, textAlign: "right" }}>
                        {formatCell(lineTotal(row), "money")}
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <div className="mt-4 flex justify-end">
            <table style={{ fontSize: 12 }}>
              <tbody>
                {totals.map(([label, value]) => (
                  <tr key={label}>
                    <td style={{ ...td, border: "none", textAlign: "right", fontWeight: 600, paddingRight: 14 }}>
                      {label}:
                    </td>
                    <td
                      style={{
                        ...td,
                        border: "none",
                        textAlign: "right",
                        minWidth: 120,
                        borderBottom: "1px solid #999",
                      }}
                    >
                      {value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-8 flex justify-between" style={{ fontSize: 11 }}>
            <span>Prepared By: ______________________</span>
            <span>Authorized Signature: ______________________</span>
          </div>
        </div>
      </div>
    </div>
  );
}
