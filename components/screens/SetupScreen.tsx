"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SetupScreen as SetupScreenConfig, FieldSpec } from "@/lib/screens";
import { apiGet, apiSend, fetchLookup, invalidateLookups } from "@/lib/client";
import type { AccountTreeNode } from "@/lib/accountTree";
import { validateSetupEntry } from "@/lib/entryValidation";
import DataGrid, { type GridColumn } from "../ui/DataGrid";
import FormField from "../ui/FormField";
import AccountPickerDialog from "../ui/AccountPickerDialog";

type Mode = "browse" | "new" | "edit";

type Props = {
  config: SetupScreenConfig;
  onStatus?: (text: string) => void;
};

export default function SetupScreen({ config, onStatus }: Props) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<Mode>("browse");
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [originalKeys, setOriginalKeys] = useState<Record<string, unknown> | null>(null);
  const [selected, setSelected] = useState(-1);
  const [search, setSearch] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [labelMaps, setLabelMaps] = useState<Record<string, Record<string, string>>>({});
  const [pickerField, setPickerField] = useState<FieldSpec | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const isCustomer = config.table === "Customer";
  const [linkedAccountId, setLinkedAccountId] = useState<number | null>(null);


  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams();
    if (search) qs.set("search", search);
    if (config.searchOn?.length) qs.set("searchOn", config.searchOn.join(","));
    if (config.orderBy) qs.set("orderBy", config.orderBy);
    if (config.fixedFilter) {
      qs.set("filterCol", config.fixedFilter.column);
      qs.set("filterVal", String(config.fixedFilter.value));
    }
    qs.set("top", "1000");
    const res = await apiGet<{ rows: Record<string, unknown>[] }>(
      `/api/data/${encodeURIComponent(config.table)}?${qs.toString()}`
    );
    if (res.ok) {
      setRows(res.rows);
      onStatusRef.current?.(`${res.rows.length} record(s) loaded`);
    } else {
      setError(res.error);
      onStatusRef.current?.("Load failed");
    }
    setLoading(false);
  }, [config, search]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let active = true;
    (async () => {
      const maps: Record<string, Record<string, string>> = {};
      for (const c of config.grid) {
        if (c.lookup) {
          const items = await fetchLookup(c.lookup);
          maps[c.col] = Object.fromEntries(items.map((i) => [String(i.value), i.label]));
        }
      }
      if (active) setLabelMaps(maps);
    })();
    return () => {
      active = false;
    };
  }, [config]);

  const gridColumns: GridColumn[] = useMemo(
    () =>
      config.grid.map((c) => ({
        key: c.col,
        label: c.label,
        width: c.width,
        align: c.align,
        format: c.format,
        labelMap: c.lookup ? labelMaps[c.col] : undefined,
      })),
    [config, labelMaps]
  );

  function flash(text: string) {
    setNotice(text);
    window.setTimeout(() => setNotice(null), 2500);
  }

  function doNew() {
    setLinkedAccountId(null);
    const blank: Record<string, unknown> = {};
    for (const f of config.fields) {
      if (f.defaultValue !== undefined) blank[f.col] = f.defaultValue;
      else blank[f.col] = f.type === "checkbox" ? false : "";
    }
    setValues(blank);
    setOriginalKeys(null);
    setSelected(-1);
    setMode("new");
    setError(null);
    onStatus?.("New record");
  }

  function doEdit() {
    if (selected < 0 && originalKeys === null) {
      setError("Select a record first.");
      return;
    }
    setValues((current) => {
      const next = { ...current };
      for (const field of config.fields) {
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
    setLinkedAccountId(null);
    if (selected >= 0 && rows[selected]) {
      const row = rows[selected];
      setValues({ ...row });
      setOriginalKeys({ [config.pk]: row[config.pk] });
    } else {
      setValues({});
      setOriginalKeys(null);
      setSelected(-1);
    }
    setMode("browse");
    setError(null);
    onStatus?.("Ready");
  }

  function doSelect(index: number, row: Record<string, unknown>) {
    setLinkedAccountId(null);
    setSelected(index);
    setValues({ ...row });
    const keys: Record<string, unknown> = {};
    keys[config.pk] = row[config.pk];
    setOriginalKeys(keys);
    setMode(config.sidebarEditActions ? "browse" : "edit");
    onStatus?.(String(row[config.pk] ?? ""));
  }

  function keyValues(): Record<string, unknown> {
    if (originalKeys) return originalKeys;
    const keys: Record<string, unknown> = {};
    keys[config.pk] = values[config.pk];
    return keys;
  }

  async function save(closeAfter: boolean, keepNew: boolean) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      setError(null);
      validateSetupEntry(config, values);
      const payload: Record<string, unknown> = {};
      for (const f of config.fields) {
        if (f.readOnly) continue;
        payload[f.col] = values[f.col];
      }
      const isNew = mode === "new" || originalKeys === null;

      const res = isNew
        ? await apiSend<{ row: Record<string, unknown> }>(
            isCustomer ? "/api/customers" : `/api/data/${encodeURIComponent(config.table)}`,
            "POST",
            { values: payload, ...(isCustomer && linkedAccountId !== null ? { accountId: linkedAccountId } : {}) }
          )
        : await apiSend<{ row: Record<string, unknown> }>(
            isCustomer ? `/api/customers/${encodeURIComponent(String(keyValues()[config.pk]))}` : `/api/data/${encodeURIComponent(config.table)}/row`,
            "PUT",
            { keys: keyValues(), values: payload }
          );

      if (!res.ok) {
        setError(res.error);
        onStatus?.("Save failed");
        return;
      }
      if (isCustomer) invalidateLookups("customer", "accountsReceivable", "accHead");
      flash(isCustomer && isNew ? `Customer ${res.row?.[config.pk]} created in Accounts Receivable.` : "Record saved.");
      onStatus?.("Record saved");

      if (config.resetAfterSave) {
        setLinkedAccountId(null);
        setValues({});
        setOriginalKeys(null);
        setSelected(-1);
        setMode("browse");
        await load();
        return;
      }

      if (keepNew) {
        doNew();
        await load();
        return;
      }

      setMode("edit");
      if (res.row) {
        setValues({ ...res.row });
        const keys: Record<string, unknown> = {};
        keys[config.pk] = res.row[config.pk];
        setOriginalKeys(keys);
        setSelected(-1);
      }
      await load();
      if (closeAfter) {
        onStatus?.("Saved");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save the record.");
      onStatus?.("Save failed");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function doDelete() {
    if (selected < 0 && originalKeys === null) {
      setError("Select a record first.");
      return;
    }
    if (!window.confirm("Delete the selected record?")) return;
    const res = await apiSend<{ affected: number }>(
      `/api/data/${encodeURIComponent(config.table)}/row`,
      "DELETE",
      { keys: keyValues() }
    );
    if (!res.ok) {
      setError(res.error);
      return;
    }
    flash("Record deleted.");
    setValues({});
    setOriginalKeys(null);
    setSelected(-1);
    setMode("browse");
    await load();
  }

  async function applyPick(node: AccountTreeNode) {
    const field = pickerField;
    setPickerField(null);
    if (!field || !node.head) return;
    const id = Number(node.head.Acc_Head_ID);
    if (!Number.isFinite(id)) return;
    if (isCustomer && Number(node.head.Acc_Type_ID) !== 15) {
      setError("Select an Accounts Receivable account.");
      return;
    }
    const name = isCustomer
      ? [node.head.Fifth_Lvl, node.head.Forth_Lvl, node.head.Third_Lvl, node.head.Second_Lvl, node.head.First_Lvl]
          .map((value) => String(value ?? "").trim()).find(Boolean) || node.label
      : node.label;

    // If a record with this key already exists, load it so the user can update the details.
    const keys: Record<string, unknown> = { [config.pk]: id };
    const res = await apiGet<{ row: Record<string, unknown> | null }>(
      `/api/data/${encodeURIComponent(config.table)}/row?keys=${encodeURIComponent(JSON.stringify(keys))}`
    );
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (res.row) {
      setLinkedAccountId(null);
      setValues({ ...res.row });
      setOriginalKeys(keys);
      setSelected(-1);
      setMode("edit");
      setError(null);
      flash(`Loaded existing record ${id} — update the details and Save.`);
      return;
    }

    setLinkedAccountId(isCustomer ? id : null);
    setValues((prev) => {
      const next: Record<string, unknown> = isCustomer && originalKeys
        ? Object.fromEntries(config.fields.map((field) => [field.col, field.defaultValue ?? (field.type === "checkbox" ? false : "")]))
        : { ...prev };
      next[field.col] = id;
      if (field.picker?.nameColumn) next[field.picker.nameColumn] = name;
      return next;
    });
    setOriginalKeys(null);
    setSelected(-1);
    setMode("new");
    setError(null);
    flash(`Selected ${id} — ${name}. Fill the remaining details and Save.`);
  }

  const hasRecord = selected >= 0 || originalKeys !== null;

  return (
    <div className="flex h-full flex-col">
      <AccountPickerDialog
        open={pickerField !== null}
        title={pickerField?.picker?.title ?? "Chart of Accounts — Select an account"}
        typeId={pickerField?.picker?.typeId}
        restrictType={isCustomer}
        onClose={() => setPickerField(null)}
        onSelect={applyPick}
      />
      <div className="flex items-center gap-2 px-3 pt-2">
        <span className="text-[13px] font-semibold" style={{ color: "#20527d" }}>
          {config.caption ?? "Setup: Select or create a new record..."}
        </span>
      </div>

      <fieldset disabled={saving} className="flex min-h-0 min-w-0 flex-1 gap-3 p-3">
        {/* left toolbar */}
        <div className="flex w-[92px] flex-col gap-1.5">
          {config.sidebarEditActions && mode !== "browse" ? (
            <>
              <button data-save-shortcut title="Save (Alt+S)" className="btn btn-primary" disabled={saving} onClick={() => save(false, false)}>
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

        {/* form + grid */}
        <div
          className={`flex min-w-0 flex-1 flex-col overflow-y-auto ${
            config.compactForm ? "compact-setup gap-2" : "gap-3"
          }`}
        >
          <fieldset className={`groupbox shrink-0 ${config.compactForm ? "p-2" : "p-3"}`}>
            <legend className="fieldset-legend px-1">Record</legend>
            {isCustomer && mode === "new" ? <p className="mb-2 text-[11px] text-[#20527d]">{linkedAccountId !== null ? "Customer details will be saved under the selected Accounts Receivable account." : "Leave Customer No as Assigned on save for a new customer, or use … to select an existing account."}</p> : null}
            <div
              className={`grid gap-x-4 ${config.compactForm ? "gap-y-1" : "gap-y-2"}`}
              style={{
                gridTemplateColumns: `repeat(${config.formColumns ?? 3}, minmax(0, 1fr))`,
              }}
            >
              {config.fields.map((f) => (
                <FormField
                  key={f.col}
                  field={f}
                  value={values[f.col]}
                  onChange={(v) => setValues((prev) => ({ ...prev, [f.col]: v }))}
                  disabled={config.sidebarEditActions && mode === "browse"}
                  onPick={f.picker ? () => setPickerField(f) : undefined}
                />
              ))}
            </div>

            {showSearch ? (
              <div className="mt-3 flex items-end gap-2 border-t border-[#dbe6f0] pt-2">
                <div className="flex-1">
                  <label className="lbl">Search:</label>
                  <input
                    className="inp"
                    value={searchDraft}
                    onChange={(e) => setSearchDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") setSearch(searchDraft);
                    }}
                  />
                </div>
                <button className="btn" onClick={() => setSearch(searchDraft)}>
                  Find
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    setSearchDraft("");
                    setSearch("");
                  }}
                >
                  Clear
                </button>
              </div>
            ) : null}
          </fieldset>

          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold" style={{ color: "#20527d" }}>
              Description
            </span>
            <span className="text-[11px]" style={{ color: "#5a6a78" }}>
              {rows.length} row(s)
            </span>
          </div>
          <div className="min-h-0 flex-1" style={{ minHeight: config.gridMinHeight }}>
            <DataGrid
              columns={gridColumns}
              rows={rows}
              selectedIndex={selected}
              onSelect={doSelect}
              onDoubleClick={doSelect}
              loading={loading}
            />
          </div>
        </div>
      </fieldset>

      {/* status / message line */}
      <div className="px-3 pb-1">
        {error ? (
          <div className="text-[11px] text-red-700">⚠ {error}</div>
        ) : notice ? (
          <div className="text-[11px] text-green-700">{notice}</div>
        ) : (
          <div className="text-[11px]" style={{ color: "#5a6a78" }}>
            {mode === "new" ? "New record — fill the fields and Save." : mode === "edit" ? "Editing — change fields and Save." : "Ready"}
          </div>
        )}
      </div>

      {/* bottom buttons */}
      <div className="statusbar flex items-center justify-end gap-2 px-3 py-2">
        <button
          className="btn"
          disabled={saving}
          onClick={() => {
            setMode("browse");
            setValues({});
            setOriginalKeys(null);
            setSelected(-1);
            setError(null);
          }}
        >
          Close
        </button>
        {!config.sidebarEditActions ? (
          <>
            <button data-save-shortcut title="Save (Alt+S)" className="btn btn-primary" disabled={saving} onClick={() => save(false, false)}>
              Save
            </button>
            <button className="btn" disabled={saving} onClick={() => save(false, true)}>
              Save &amp; New
            </button>
            <button className="btn" disabled={saving} onClick={() => save(true, false)}>
              Save &amp; Close
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
