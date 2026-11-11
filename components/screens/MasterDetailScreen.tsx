"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { TRANSACTIONS, type MasterDetailConfig } from "@/lib/screens/transactions";
import type { FieldSpec } from "@/lib/screens";
import { apiGet, apiSend, fetchLookup, formatCell, type LookupItem } from "@/lib/client";
import type { AccountTreeNode } from "@/lib/accountTree";
import { isMeaningfulLine } from "@/lib/entryValidation";
import { validateSalesInvoiceBatch } from "@/lib/salesInvoiceBatch";
import { getLineAmounts, getDiscountPercent } from "@/lib/discounts";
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
  const [pickerField, setPickerField] = useState<FieldSpec | null>(null);
  const [stock, setStock] = useState<number | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const dateSearchEnabled = config.autoInvoiceNumber || config.headerTable === "Credit_Voucher_Cash";
  const [showSearch, setShowSearch] = useState(!dateSearchEnabled);
  const [searchDate, setSearchDate] = useState("");
  const [recordPage, setRecordPage] = useState(0);
  const [hasMoreRecords, setHasMoreRecords] = useState(false);
  const appliedSearch = useRef({ recent: false, term: "", date: "" });
  const recordPageSize = 50;
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const navigatingRef = useRef(false);
  const focusNewLine = useRef(false);
  const detailRequest = useRef(0);
  const listRequest = useRef(0);
  const selectedRecord = useRef<Record<string, unknown> | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsReady, setDetailsReady] = useState(false);
  const isCashCredit = config.headerTable === "Credit_Voucher_Cash";
  const isSalesReturn = config.headerTable === "Sales_Return";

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

  function changeSearchDate(date: string) {
    if (savingRef.current) return false;
    if (mode !== "browse" && !window.confirm("Discard unsaved changes and search another date?")) return false;
    ++detailRequest.current;
    selectedRecord.current = null;
    setSelected(-1);
    setOriginalKey(null);
    setValues({});
    setDetails([]);
    setDetailsLoading(false);
    setDetailsReady(false);
    setMode("browse");
    setSearchDate(date);
    return true;
  }

  const load = useCallback(async (recent = false, term = search, date = searchDate, page = 0) => {
    const request = ++listRequest.current;
    setLoading(true);
    setHeaders([]);
    setHasMoreRecords(false);
    setError(null);
    if (recent) { setSearch(""); setSearchDraft(""); setSearchDate(""); }
    const qs = new URLSearchParams({
      orderBy: config.headerDateCol,
      orderDir: "desc",
      pageSize: String(recordPageSize),
      offset: String(page * recordPageSize),
    });
    if (!recent && dateSearchEnabled && date) {
      qs.set("dateCol", config.headerDateCol);
      qs.set("date", date);

    }
    if (!recent && term.trim()) {
      qs.set("search", term.trim());
    }
    const res = await apiGet<{ rows: Record<string, unknown>[]; hasMore?: boolean }>(
      `/api/data/${encodeURIComponent(config.headerTable)}?${qs.toString()}`
    );
    if (request !== listRequest.current) return;
    if (res.ok) {
      setHeaders(res.rows);
      setRecordPage(page);
      setHasMoreRecords(res.hasMore === true);
      appliedSearch.current = { recent, term, date };
      setSelected(res.rows.findIndex((row) => String(row[config.headerPk]) === String(selectedRecord.current?.[config.headerPk])));
      onStatusRef.current?.(`${res.rows.length} record(s)`);
    } else setError(res.error);
    setLoading(false);
    return res.ok ? res.rows : undefined;
  }, [config, search, searchDate, dateSearchEnabled]);

  const initialListLoad = useRef(load);
  initialListLoad.current = load;
  useEffect(() => {
    void initialListLoad.current();
  }, [config]);

  function findRecords(date = searchDate) {
    if (!changeSearchDate(date)) return;
    setSearch(searchDraft);
    void load(false, searchDraft, date);
  }

  useEffect(() => {
    let active = true;
    (async () => {
      const kinds = new Set(allFields.filter((f) => f.type === "select" && f.lookup).map((f) => f.lookup!));
      await Promise.allSettled(
        [...kinds].map(async (kind) => {
          const items = await fetchLookup(kind);
          if (active) setLookups((current) => ({ ...current, [kind]: items }));
        })
      );
    })();
    return () => {
      active = false;
    };
  }, [allFields]);

  async function loadDetails(key: unknown, customerId: unknown = values.Acc_Cus_ID) {
    const request = ++detailRequest.current;
    setDetailsLoading(true);
    setDetailsReady(false);
    setDetails([]);
    setDetailEdit(-1);
    if (key === null || key === undefined) {
      setDetails([]);
      setDetailsLoading(false);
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
    if (request !== detailRequest.current) return;
    setDetailsLoading(false);
    setDetailsReady(res.ok);
    if (res.ok) setDetails(res.rows.map((row) => config.autoInvoiceNumber ? { ...row, Acc_Cus_ID: customerId } : row));
    else setError(res.error);
  }

  function flash(t: string) {
    setNotice(t);
    window.setTimeout(() => setNotice(null), 2500);
  }

  function makeDetailRow(): DetailRow {
    const blank: DetailRow = {};
    for (const f of config.detailFields) {
      if (f.defaultValue !== undefined) blank[f.col] = f.defaultValue;
      else blank[f.col] = f.type === "checkbox" ? false : "";
    }
    return blank;
  }

  async function doNew() {
    if (savingRef.current) return;
    ++detailRequest.current;
    selectedRecord.current = null;
    setDetailsLoading(false);
    setDetailsReady(true);
    const blank: Record<string, unknown> = {};
    for (const f of config.headerFields) {
      if (f.defaultValue !== undefined) blank[f.col] = f.defaultValue;
      else blank[f.col] = f.type === "checkbox" ? false : "";
    }
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    if (config.autoInvoiceNumber) blank.Collection_Date = today;
    if (!blank[config.headerDateCol]) blank[config.headerDateCol] = today;

    setValues(blank);
    setOriginalKey(null);
    setSelected(-1);
    const initialRows = config.initialDetailRow ? [makeDetailRow()] : [];
    setDetails(initialRows);
    setDetailSel(initialRows.length ? 0 : -1);
    setDetailEdit(initialRows.length ? 0 : -1);
    setMode("new");
    setError(null);
    onStatus?.("New record");

    if (isCashCredit) {
      const res = await apiGet<{ voucherNo: string }>("/api/credit-vouchers/next-number");
      if (res.ok) setValues((current) => ({ ...current, [config.headerPk]: res.voucherNo }));
      else setError(res.error);
    }
    if (config.autoInvoiceNumber) {
      const res = await apiGet<{ invoiceId: string; manualNo: string }>(
        `/api/sales-invoices/next-number?date=${encodeURIComponent(today)}`
      );
      if (res.ok) {
        setValues((current) => ({
          ...current,
          [config.headerPk]: res.invoiceId,
          S_Inv_No_Manual: res.manualNo,
        }));
      } else {
        setError(res.error);
      }
    }
  }

  function doEdit() {
    if (savingRef.current) return;
    if (detailsLoading || !detailsReady) return;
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
    if (dateSearchEnabled) setShowSearch(false);
    setError(null);
    onStatus?.("Editing record");
  }

  function cancelEdit() {
    if (savingRef.current) return;
    if (selectedRecord.current) {
      const row = selectedRecord.current;
      setValues({ ...row });
      setOriginalKey(row[config.headerPk]);
      setDetailSel(-1);
      loadDetails(row[config.headerPk], row.Acc_Cus_ID);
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

  function doSelect(index: number, row: Record<string, unknown>, edit = false, discardConfirmed = false) {
    if (savingRef.current) return;
    if (String(selectedRecord.current?.[config.headerPk]) === String(row[config.headerPk])) {
      if (edit) { setMode("edit"); if (dateSearchEnabled) setShowSearch(false); }
      return;
    }
    if (!discardConfirmed && mode !== "browse" && !window.confirm("Discard unsaved changes and open this record?")) return;
    selectedRecord.current = { ...row };
    setError(null);
    setSelected(index);
    setValues({ ...row });
    setOriginalKey(row[config.headerPk]);
    setDetailSel(-1);
    setMode(edit || !config.sidebarEditActions ? "edit" : "browse");
    if (edit && dateSearchEnabled) setShowSearch(false);
    loadDetails(row[config.headerPk], row.Acc_Cus_ID);
    onStatus?.(String(row[config.headerPk] ?? ""));
  }

  async function navigateRecord(direction: "previous" | "next") {
    if (savingRef.current || navigatingRef.current || loading || detailsLoading) return;
    if (mode !== "browse" && !window.confirm("Discard unsaved changes and open this record?")) return;
    navigatingRef.current = true;
    try {
      const criteria = appliedSearch.current;
      const filtered = !criteria.recent && Boolean(criteria.term.trim() || criteria.date);
      let rows = headers;
      let index = selected < 0 ? 0 : selected + (direction === "previous" ? 1 : -1);
      if (filtered || selected < 0 && recordPage !== 0) {
        rows = await load(true, "", "", 0) ?? [];
        index = 0;
      } else if (index >= rows.length && hasMoreRecords) {
        rows = await load(true, "", "", recordPage + 1) ?? [];
        index = 0;
      } else if (index < 0 && recordPage > 0) {
        rows = await load(true, "", "", recordPage - 1) ?? [];
        index = rows.length - 1;
      }
      if (rows[index]) doSelect(index, rows[index], false, true);
    } finally {
      navigatingRef.current = false;
    }
  }

  function addDetailRow() {
    if (savingRef.current || detailsLoading || (config.sidebarEditActions && mode === "browse")) return;
    focusNewLine.current = true;
    const blank = makeDetailRow();
    const newIndex = config.initialDetailRow ? 0 : details.length;
    setDetails((d) => (config.initialDetailRow ? [blank, ...d] : [...d, blank]));
    setDetailSel(newIndex);
    setDetailEdit(newIndex);
  }

  function focusNextLineField(control: HTMLElement) {
    let cell = control.closest("td")?.nextElementSibling;
    while (cell) {
      const next = cell.querySelector<HTMLElement>("select:not([disabled]), input:not([disabled]), textarea:not([disabled])");
      if (next) { next.focus(); return; }
      cell = cell.nextElementSibling;
    }
  }

  function onLineEnter(event: KeyboardEvent<HTMLTableRowElement>, index: number) {
    if ((!config.autoInvoiceNumber && !isCashCredit) || event.key !== "Enter" ||
        event.defaultPrevented || event.repeat || event.nativeEvent.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        savingRef.current || detailsLoading || !detailsReady || mode === "browse") return;
    const control = event.target as HTMLElement;
    if (!["INPUT", "SELECT"].includes(control.tagName)) return;
    const column = control.closest("td")?.getAttribute("data-field");
    if (!column) return;
    // Empty ordinary selects retain their native Enter-to-open behavior.
    if (control.tagName === "SELECT" && !(control as HTMLSelectElement).value) return;
    event.preventDefault();
    event.stopPropagation();
    const required = config.autoInvoiceNumber
      ? ["Acc_Cus_ID", "Godown_ID", "Acc_Item_Sales_ID", "Qty", "Sales_Price"]
      : ["Acc_Cr_ID", "Amount"];
    const valid = (name: string) => {
      const raw = details[index]?.[name];
      return raw !== null && raw !== undefined && String(raw).trim() !== "" && Number.isFinite(Number(raw)) && Number(raw) > 0;
    };
    const optional = !required.includes(column);
    const missing = optional ? required.find((name) => !valid(name)) : !valid(column) ? column : undefined;
    if (missing) {
      setError(`Fill in ${config.detailFields.find((field) => field.col === missing)?.label ?? missing} before continuing.`);
      event.currentTarget.querySelector<HTMLElement>(`[data-field="${missing}"] select, [data-field="${missing}"] input`)?.focus();
      return;
    }
    setError(null);
    if (optional) addDetailRow();
    else focusNextLineField(control);
  }

  function updateDetail(index: number, col: string, v: unknown) {
    if (config.autoInvoiceNumber && mode === "edit" && col === "Acc_Cus_ID") {
      setValues((current) => ({ ...current, Acc_Cus_ID: v }));
      setDetails((rows) => rows.map((row) => ({ ...row, Acc_Cus_ID: v })));
      return;
    }
    const updatedRow = { ...details[index], [col]: v };
    const documentRequest = detailRequest.current;
    setDetails((d) => d.map((row, i) => (i === index ? updatedRow : row)));
    if (config.autoInvoiceNumber && col === "Acc_Item_Sales_ID" && v) {
      const keys = encodeURIComponent(JSON.stringify({ Acc_Item_Sales_ID: Number(v) }));
      apiGet<{ row: Record<string, unknown> | null }>(`/api/data/Sales_Item/row?keys=${keys}`).then((res) => {
        if (!res.ok || !res.row || documentRequest !== detailRequest.current) return;
        setDetails((current) =>
          current.map((row, i) =>
            row === updatedRow
              ? {
                  ...row,
                  Sales_Price: res.row?.Sales_Price ?? row.Sales_Price,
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
  const totalDiscount = details.reduce((sum, row) => {
    if (!config.autoInvoiceNumber) return sum + (Number(row.Product_Discount) || 0);
    try { return sum + getLineAmounts(row.Qty, row.Sales_Price, row.Product_Discount).discount; }
    catch { return sum; } // Keep drafts editable; Save validates the discount.
  }, 0);
  const totalCarton = details.reduce((sum, row) => sum + (Number(row[config.amount?.qty ?? "Qty"]) || 0), 0);
  const netTotal = grandTotal - totalDiscount;

  async function save() {
    setError(null);
    if (savingRef.current) return;
    if (mode === "browse" || detailsLoading || !detailsReady) {
      setError("Open a record and wait for its lines to load before saving.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const isNew = mode === "new" || originalKey === null;
      if (config.autoInvoiceNumber && isNew) {
        const batch = validateSalesInvoiceBatch({
          date: values.S_Inv_date, employeeId: values.Acc_Emp_ID,
          transport: values.Transport_Name, comments: values.Descs,
          orderNo: values.Sales_Order_No, collectionDate: values.Collection_Date, posted: values.Posted,
          lines: details.filter((row) => isMeaningfulLine(config.detailFields, row)).map((row) => ({ customerId: row.Acc_Cus_ID, storeId: row.Godown_ID,
            itemId: row.Acc_Item_Sales_ID, qty: row.Qty, price: row.Sales_Price,
            discount: getLineAmounts(row.Qty, row.Sales_Price, row.Product_Discount).discount, status: row.Status, particulars: row.Descs })),
        });
        const result = await apiSend("/api/sales-invoices/batch", "POST", batch);
        if (!result.ok) { setError(result.error); return; }
      } else {
        if (config.autoInvoiceNumber && details.some((row) => String(row.Acc_Cus_ID) !== String(values.Acc_Cus_ID))) {
          setError("An existing invoice belongs to one customer. Use New to enter lines for different customers.");
          return;
        }
        const configKey = config.autoInvoiceNumber ? "salesInvoice" : isCashCredit ? "creditVoucherCash" :
          Object.keys(TRANSACTIONS).find((key) => TRANSACTIONS[key].headerTable === config.headerTable);
        if (!configKey) throw new Error("Unknown document type.");
        const result = await apiSend<{ key: unknown }>(`/api/documents/${configKey}`, "POST", {
          mode: isNew ? "new" : "edit", originalKey, values,
          autoNumber: isCashCredit && isNew, details,
        });
        if (!result.ok) { setError(result.error); return; }
        setOriginalKey(result.key);
      }
      flash("Saved.");
      onStatus?.("Saved");

      if (config.resetAfterSave) {
        if (dateSearchEnabled && !isNew) {
          const savedRow = { ...values, [config.headerPk]: originalKey };
          selectedRecord.current = savedRow;
          setMode("browse");
          await load();
          await loadDetails(originalKey, savedRow.Acc_Cus_ID);
          return;
        }
        selectedRecord.current = null;
        ++detailRequest.current;
        setDetailsReady(false);
        setValues({});
        setOriginalKey(null);
        setSelected(-1);
        setDetails([]);
        setDetailSel(-1);
        setMode("browse");
        await load(true);
        return;
      }

      setMode("edit");
      setSelected(-1);
      setOriginalKey(originalKey ?? values[config.headerPk]);
      await load();
      await loadDetails(originalKey ?? values[config.headerPk]);
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save document.");
    } finally { savingRef.current = false; setSaving(false); }
  }

  async function doDelete() {
    if (savingRef.current) return;
    if (selected < 0 && originalKey === null) {
      setError("Select a record first.");
      return;
    }
    if (!window.confirm("Delete this record and its lines?")) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const keyValue = originalKey;
      const documentKey = isSalesReturn ? "salesReturn" : config.autoInvoiceNumber ? "salesInvoice" : isCashCredit ? "creditVoucherCash" : null;
      const res = documentKey
        ? await apiSend(`/api/documents/${documentKey}`, "DELETE", { key: keyValue })
        : await (async () => {
            const deleted = await apiSend(`/api/data/${encodeURIComponent(config.detailTable)}/filter`, "DELETE", { column: config.detailFk, value: keyValue });
            if (!deleted.ok) return deleted;
            return apiSend(`/api/data/${encodeURIComponent(config.headerTable)}/row`, "DELETE", { keys: { [config.headerPk]: keyValue } });
          })();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      flash("Deleted.");
      selectedRecord.current = null;
      ++detailRequest.current;
      setDetailsReady(false);
      setValues({});
      setOriginalKey(null);
      setSelected(-1);
      setDetails([]);
      setMode("browse");
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to delete document.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const hasRecord = selected >= 0 || originalKey !== null;
  const headerGridCols: GridColumn[] = [
    { key: config.headerPk, label: "Doc No", width: 140 },
    { key: config.headerDateCol, label: "Date", format: "date", width: 100 },
    ...(config.autoInvoiceNumber ? [{ key: "CustomerNames", label: "Customer", width: 220 }] : []),
    ...config.headerFields
      .filter((f) => f.type === "select" && f.col !== "Acc_Emp_ID")
      .slice(0, 2)
      .map((f) => ({
        key: f.col,
        label: f.label,
        width: 180,
        labelMap: f.lookup
          ? Object.fromEntries((lookups[f.lookup] ?? []).map((i) => [String(i.value), i.label]))
          : undefined,
      })),
    { key: config.headerFields.find((field) => ["G_Total", "J_Total", "Amount"].includes(field.col))?.col ?? "G_Total", label: "Total", format: "money", align: "right", width: 110 },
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
        value={f.col === "Amount" && f.readOnly && config.amount?.total === "Amount" ? grandTotal : values[f.col]}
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
        disabled={saving || (config.sidebarEditActions && mode === "browse") || detailsLoading || (mode === "edit" && f.col === config.headerPk)}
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

  const recordsPanel = (
        <div
          className={`${dateSearchEnabled && showSearch ? "min-h-0 flex-1" : "transaction-records"} flex min-w-0 flex-col gap-2`}
          style={{ width: dateSearchEnabled && showSearch ? "100%" : dateSearchEnabled ? 320 : config.recordPanelWidth ?? 320, flexShrink: 0 }}
        >
          <span className="text-[12px] font-semibold" style={{ color: "#20527d" }}>
            {search.trim() || searchDate ? "Search results" : "Recent records"} — click to open
          </span>
          {dateSearchEnabled && !showSearch ? <>
            <div className="flex gap-1">
              <input className="inp min-w-0 flex-1" aria-label="Search recent records"
                placeholder="No, customer, amount…" value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") findRecords(""); }} />
              <button className="btn btn-sm" disabled={saving} onClick={() => findRecords("")}>Find</button>
            </div>
            <div className="flex flex-wrap gap-1">
              <button className="btn btn-sm" disabled={saving || detailsLoading || !hasRecord || !detailsReady} onClick={doEdit}>Edit</button>
              <button className="btn btn-sm" disabled={saving || detailsLoading || !hasRecord || !detailsReady} onClick={doDelete}>Delete</button>
              <button className="btn btn-sm" disabled={saving} onClick={() => { if (changeSearchDate("")) void load(true); }}>Recent / Refresh</button>
            </div>
            <span className="text-[11px]">{loading ? "Loading…" : `${headers.length} record(s)`}. Double-click to edit.</span>
          </> : null}
          {showSearch && dateSearchEnabled ? (
            <div className="flex flex-col gap-1.5">
              {dateSearchEnabled ? (
                <>
                  <label className="lbl" htmlFor="search-invoice-number">Search records</label>
                  <input id="search-invoice-number" aria-label="Search records" className="inp"
                    placeholder="Invoice / voucher no, customer, amount, comments…" value={searchDraft}
                    onChange={(event) => setSearchDraft(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Enter") findRecords(); }} />
                  <span className="text-[11px]">Search by number, name, amount or comments. Date is optional.</span>
                </>
              ) : null}
              <label className="lbl" htmlFor={`search-date-${config.headerTable}`}>Search by date</label>
              <input id={`search-date-${config.headerTable}`} aria-label="Search records by date" autoFocus type="date" className="inp" value={searchDate}
                onChange={(event) => changeSearchDate(event.target.value)} />
              <div className="flex flex-wrap gap-1.5">
                <button className="btn btn-sm" disabled={saving || (!searchDate && !searchDraft.trim())} onClick={() => findRecords()}>Find</button>
                <button className="btn btn-sm" onClick={() => { if (changeSearchDate("")) void load(true); }}>Clear / Recent</button>
                <button className="btn btn-sm" disabled={saving || detailsLoading || !hasRecord || !detailsReady} onClick={doEdit}>Edit</button>
                <button className="btn btn-sm" disabled={saving || detailsLoading || !hasRecord || !detailsReady} onClick={doDelete}>Delete</button>
              </div>
              <span className="text-[11px]">{loading ? "Loading records…" : `${headers.length} record(s)${searchDate ? ` on ${searchDate}` : " — recent records"}`}</span>
            </div>
          ) : null}
          {showSearch && !dateSearchEnabled ? (
            <div className="flex items-end gap-1.5">
              <input
                className="inp min-w-0 flex-1"
                aria-label="Search saved records"
                placeholder="Number, name, date, amount…"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") findRecords("");
                }}
              />
              <button className="btn btn-sm" onClick={() => findRecords("")}>
                Find
              </button>
              <button
                className="btn btn-sm"
                onClick={() => {
                  if (changeSearchDate("")) void load(true);
                }}
              >
                Clear
              </button>
            </div>
          ) : null}
          <div className="min-h-0 flex-1">
            <DataGrid
              columns={dateSearchEnabled && !showSearch
                ? [headerGridCols[0], headerGridCols[1], headerGridCols[headerGridCols.length - 1]]
                  .map((column, index) => ({ ...column, width: [128, 82, 88][index] }))
                : headerGridCols}
              rows={headers}
              selectedIndex={selected}
              onSelect={doSelect}
              onDoubleClick={(index, row) => doSelect(index, row, true)}
              loading={loading}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <button className="btn btn-sm" disabled={loading || saving || recordPage === 0} onClick={() => {
              const criteria = appliedSearch.current;
              if (changeSearchDate(criteria.recent ? "" : criteria.date)) void load(criteria.recent, criteria.term, criteria.date, recordPage - 1);
            }}>Previous</button>
            <span>{loading ? "Loading…" : `Page ${recordPage + 1} · ${headers.length} records`}</span>
            <button className="btn btn-sm" disabled={loading || saving || !hasMoreRecords} onClick={() => {
              const criteria = appliedSearch.current;
              if (changeSearchDate(criteria.recent ? "" : criteria.date)) void load(criteria.recent, criteria.term, criteria.date, recordPage + 1);
            }}>Next</button>
          </div>
        </div>
  );

  return (
    <div className={`master-detail ${dateSearchEnabled ? "document-workspace" : ""} flex h-full min-h-0 min-w-0 flex-col`}>
      {dateSearchEnabled && showSearch ? createPortal(
        <div className="fixed inset-0 z-[4000] flex items-center justify-center bg-black/40 p-3" onKeyDown={(event) => { if (event.key === "Escape") setShowSearch(false); }}>
          <section role="dialog" aria-modal="true" aria-label={`${config.title} — Search records`}
            className="flex h-[min(680px,90dvh)] w-full max-w-[1000px] min-w-0 flex-col gap-3 rounded border border-[#8fb2d6] bg-white p-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{config.title} — Search records</h2>
              <button type="button" className="btn" onClick={() => setShowSearch(false)}>Close Search</button>
            </div>
            {recordsPanel}
            {error ? <div role="alert" className="text-sm text-red-700">{error}</div> : null}
          </section>
        </div>, document.body
      ) : null}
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
          visibleDetailFields={visibleDetailFields}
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

      <div className="transaction-layout flex min-h-0 flex-1 gap-3 overflow-auto p-3">
        <div className="transaction-actions flex w-[92px] shrink-0 flex-col gap-1.5">
          {config.sidebarEditActions && mode !== "browse" ? (
            <>
              <button data-save-shortcut title="Save (Alt+S)" className="btn btn-primary" disabled={saving || detailsLoading || !detailsReady} onClick={save}>
                Save
              </button>
              <button className="btn" onClick={cancelEdit} disabled={saving}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button className="btn" disabled={saving} onClick={doNew}>
                New
              </button>
              <button
                className="btn"
                onClick={doEdit}
                disabled={saving || detailsLoading || !hasRecord || !detailsReady}
              >
                Edit
              </button>
            </>
          )}
          <button
            className="btn"
            onClick={doDelete}
            disabled={saving || detailsLoading || !hasRecord || !detailsReady}
          >
            Delete
          </button>
          <button className="btn" onClick={() => {
            setShowSearch(true);
          }}>
            Search
          </button>
        </div>

        <div className="transaction-editor flex min-w-0 flex-1 flex-col gap-2">
          <fieldset className="groupbox min-w-0 p-2">
            <legend className="fieldset-legend px-1">{config.title}</legend>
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
              {config.autoInvoiceNumber && mode === "new" ? "Lines — select a customer for each line" : "Lines"}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold" style={{ color: "#20527d" }}>
                {isSalesReturn ? "Deduct from Receivable" : "Grand Total"}: {formatCell(grandTotal, "money")}
              </span>
              <button
                className="btn btn-sm"
                onClick={addDetailRow}
                disabled={saving || detailsLoading || (config.sidebarEditActions && mode === "browse")}
              >
                + Add Line
              </button>
              <button
                className="btn btn-sm"
                onClick={() => detailSel >= 0 && removeDetailRow(detailSel)}
                disabled={saving || detailsLoading || detailSel < 0 || (config.sidebarEditActions && mode === "browse")}
              >
                Remove Line
              </button>
            </div>
          </div>

          <div
            className={`transaction-lines min-w-0 min-h-0 flex-1 ${config.autoInvoiceNumber ? "customer-invoice-lines" : ""} ${
              config.fitDetailGrid ? "fit-detail-grid overflow-auto" : "overflow-auto"
            }`}
          >
            <table className="grid transaction-line-table" style={config.fitDetailGrid ? { tableLayout: "fixed" } : undefined}>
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
                            : { minWidth: f.type === "select" ? 150 : 100 }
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
                      {detailsLoading ? "Loading document lines…" : "No lines. Use + Add Line."}
                    </td>
                  </tr>
                ) : (
                  details.map((row, i) => (
                    <tr
                      key={i}
                      onKeyDown={(event) => onLineEnter(event, i)}
                      ref={(node) => {
                        if (!node || !focusNewLine.current || i !== detailSel) return;
                        focusNewLine.current = false;
                        node.querySelector<HTMLElement>("select:not([disabled]), input:not([disabled]), textarea:not([disabled])")?.focus();
                        node.scrollIntoView({ block: "nearest", inline: "nearest" });
                      }}
                      className={detailSel === i ? "selected" : ""}
                      onClick={() => setDetailSel(i)}
                      onDoubleClick={() => {
                        if (mode !== "browse") {
                          setDetailSel(i);
                          setDetailEdit(i);
                        }
                      }}
                    >
                      {config.serialCol ? <td data-label="Line" style={{ textAlign: "center" }}>{i + 1}</td> : null}
                      {visibleDetailFields.map((f) => (
                        <td key={f.col} data-label={f.label} data-field={f.col}>
                          <div
                            style={{
                              pointerEvents:
                                mode === "browse" ? "none" : undefined,
                            }}
                          >
                            <DetailCell
                              field={f}
                              value={config.autoInvoiceNumber && f.col === "Product_Discount" ? getDiscountPercent(row.Qty, row.Sales_Price, row.Product_Discount) : row[f.col]}
                              options={f.lookup ? lookups[f.lookup] : undefined}
                              disabled={
                                (config.sidebarEditActions && mode === "browse") || detailsLoading || saving
                              }
                              onChange={(v) => updateDetail(i, f.col, config.autoInvoiceNumber && f.col === "Product_Discount" && v !== "" ? `${v}%` : v)}
                              onEnterNext={(config.autoInvoiceNumber || isCashCredit) && f.lookup === "accountsReceivable" ? focusNextLineField : undefined}
                            />
                          </div>
                        </td>
                      ))}
                      {config.amount ? (
                        <td data-label={config.lineTotalLabel ?? "Total"} className="transaction-line-total" style={{ textAlign: "right" }}>
                          {formatCell(rowTotal(row), "money")}
                          {config.autoInvoiceNumber && <div className="text-[11px] font-normal">Discount: {getDiscountPercent(row.Qty, row.Sales_Price, row.Product_Discount)}%</div>}
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {classic ? (
            <div className="transaction-totals flex flex-wrap items-end justify-end gap-4 border-t border-[#dbe6f0] pt-2">
              <TotalBox label={isSalesReturn ? "Total Return KG" : "Total Carton"} value={totalCarton} format="number" />
              <TotalBox label={isSalesReturn ? "Deduct from Receivable" : "Grand Total"} value={grandTotal} format="money" />
              {!isSalesReturn && <>
                <TotalBox label="Discount" value={totalDiscount} format="money" />
                <TotalBox label="NetTotal" value={netTotal} format="money" />
              </>}
            </div>
          ) : null}
        </div>

        {!(dateSearchEnabled && showSearch) ? recordsPanel : null}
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

      <div className="statusbar flex shrink-0 flex-wrap items-center justify-end gap-2 px-3 py-2">
        {dateSearchEnabled ? (
          <div className="mr-auto flex items-center gap-2" aria-label="Recent entry navigation">
            <button className="btn" aria-label="Previous saved entry" disabled={loading || saving || detailsLoading || (selected >= 0 && selected === headers.length - 1 && !hasMoreRecords) || !headers.length} onClick={() => void navigateRecord("previous")}>Previous</button>
            <span className="text-[11px]">{originalKey === null ? "Recent entries · latest first" : String(originalKey)}</span>
            <button className="btn" aria-label="Next saved entry" disabled={loading || saving || detailsLoading || (selected === 0 && recordPage === 0) || !headers.length} onClick={() => void navigateRecord("next")}>Next</button>
          </div>
        ) : null}
        <button
          className="btn"
          disabled={saving}
          onClick={() => {
            ++detailRequest.current;
            selectedRecord.current = null;
            setDetailsLoading(false);
            setDetailsReady(false);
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
          <button data-print-shortcut title="Print (Alt+P)" className="btn" onClick={() => setPrintOpen(true)}>
            Print
          </button>
        ) : null}
        {!config.sidebarEditActions ? (
          <>
            <button data-save-shortcut title="Save (Alt+S)" className="btn btn-primary" disabled={saving || detailsLoading || !detailsReady} onClick={save}>
              Save
            </button>
            <button className="btn" onClick={() => save().then((saved) => { if (saved) void doNew(); })}>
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
  onEnterNext,
}: {
  field: FieldSpec;
  value: unknown;
  options?: LookupItem[];
  disabled?: boolean;
  onChange: (v: unknown) => void;
  onEnterNext?: (control: HTMLSelectElement) => void;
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
        onEnterNext={onEnterNext}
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
            <button data-print-shortcut title="Print (Alt+P)" className="btn btn-primary" onClick={() => window.print()}>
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
                        {config.autoInvoiceNumber && f.col === "Product_Discount" ? `${getDiscountPercent(row.Qty, row.Sales_Price, row.Product_Discount)}%` : resolve(f, row[f.col])}
                      </td>
                    ))}
                    {config.amount ? (
                      <td style={{ ...td, textAlign: "right" }}>
                        {formatCell(lineTotal(row), "money")}
                        {config.autoInvoiceNumber && <div>Discount: {getDiscountPercent(row.Qty, row.Sales_Price, row.Product_Discount)}%</div>}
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
