"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiGet, apiSend, subscribeLookupUpdates } from "@/lib/client";
import {
  buildAccountTree,
  type AccountHead,
  type AccountTreeNode,
  type AccountType,
} from "@/lib/accountTree";

const DEFAULT_TYPE_ID = 15;

function formatDate(d: Date): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dd = String(d.getDate()).padStart(2, "0");
  return `${dd}-${months[d.getMonth()]}-${d.getFullYear()}`;
}

function toInputDate(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

type Props = { onStatus?: (text: string) => void };

export default function ChartOfAccountsScreen({ onStatus }: Props) {
  const [types, setTypes] = useState<AccountType[]>([]);
  const [heads, setHeads] = useState<AccountHead[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(
    new Set(["root", "n1", "n3", "n5", "n7", `t${DEFAULT_TYPE_ID}`])
  );
  const [selectedKey, setSelectedKey] = useState<string>("root");
  const [mode, setMode] = useState<"browse" | "new" | "edit">("browse");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [openingDate, setOpeningDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [draftId, setDraftId] = useState<number | null>(null);
  const [draftTypeId, setDraftTypeId] = useState<number | null>(DEFAULT_TYPE_ID);
  const [head, setHead] = useState<string>("");
  const [subhead, setSubhead] = useState<string>("");
  const [opBal, setOpBal] = useState<string>("0");
  const [active, setActive] = useState<boolean>(true);

  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiGet<{ types: AccountType[]; heads: AccountHead[] }>("/api/accounts/tree");
    if (res.ok) {
      setTypes(res.types);
      setHeads(res.heads);
      onStatusRef.current?.(`${res.heads.length} account head(s)`);
    } else {
      setError(res.error);
      onStatusRef.current?.("Load failed");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => subscribeLookupUpdates((kinds) => {
    if (kinds.includes("accountsReceivable")) void load();
  }), [load]);

  const tree = useMemo(() => buildAccountTree(types, heads), [types, heads]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, AccountTreeNode>();
    const walk = (n: AccountTreeNode) => {
      map.set(n.key, n);
      n.children.forEach(walk);
    };
    walk(tree);
    return map;
  }, [tree]);

  const selected = nodeMap.get(selectedKey) ?? tree;

  function selectNode(node: AccountTreeNode) {
    setSelectedKey(node.key);
    setError(null);
    if (node.kind === "leaf" && node.head) {
      setDraftId(node.head.Acc_Head_ID);
      setDraftTypeId(node.head.Acc_Type_ID);
      setHead(node.head.First_Lvl ?? "");
      setSubhead(node.head.Second_Lvl ?? "");
      setOpBal(String(node.head.OP_Bal ?? 0));
      setActive(Boolean(node.head.Active));
      setMode("edit");
      onStatus?.(String(node.head.Acc_Head_ID));
    } else {
      setDraftId(null);
      setDraftTypeId(
        (node.kind === "nature"
          ? types.find((x) => x.Acc_Natuer === Number(node.key.slice(1)))?.Acc_Type_ID
          : node.typeId) ?? DEFAULT_TYPE_ID
      );
      setHead("");
      setSubhead("");
      setOpBal("0");
      setActive(true);
      setMode("new");
      onStatus?.(node.label);
    }
  }

  const isLeaf = selected.kind === "leaf";

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function expandAll() {
    setExpanded(new Set(nodeMap.keys()));
  }
  function collapseAll() {
    setExpanded(new Set(["root"]));
  }

  function flash(t: string) {
    setNotice(t);
    window.setTimeout(() => setNotice(null), 2500);
  }

  function resolveTypeId(): number | null {
    return draftTypeId;
  }

  function canCreate(): boolean {
    return resolveTypeId() !== null;
  }

  function doNew() {
    setDraftId(null);
    setHead("");
    setSubhead("");
    setOpBal("0");
    setActive(true);
    setMode("new");
    setError(null);
    onStatus?.("New account head");
  }

  function nextFreeId(typeId: number): number {
    const used = new Set(heads.map((h) => Number(h.Acc_Head_ID)));
    const ids = heads
      .filter((h) => h.Acc_Type_ID === typeId)
      .map((h) => Number(h.Acc_Head_ID) || 0);
    let id = ids.length ? Math.max(...ids) + 1 : typeId * 100000 + 1;
    while (used.has(id)) id += 1;
    return id;
  }

  const saveInFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  async function save() {
    if (saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    try { await saveRecord(); }
    catch (error) { setError(error instanceof Error ? error.message : "Unable to save account."); }
    finally { saveInFlight.current = false; setSaving(false); }
  }
  async function saveRecord() {
    setError(null);
    const headName = head.trim();
    const subheadName = subhead.trim();
    const firstLvl = headName || subheadName;
    if (!firstLvl) {
      setError("Enter the account name in the Subhead field.");
      return;
    }
    const typeId = draftTypeId;
    if (typeId === null) {
      setError("Select an Account Type first — that decides where the account is saved.");
      return;
    }
    const secondLvl = headName ? subheadName || null : null;
    const isNew = mode === "new" || draftId === null;
    let createdId: number | null = null;

    if (isNew) {
      const id = nextFreeId(typeId);
      const res = await apiSend(`/api/data/Acc_Head`, "POST", {
        values: {
          Acc_Head_ID: id,
          Acc_Type_ID: typeId,
          First_Lvl: firstLvl,
          Second_Lvl: secondLvl,
          OP_Bal: Number(opBal) || 0,
          OP_Date: openingDate || null,
          Active: active,
        },
      });
      if (!res.ok) {
        setError(res.error);
        onStatus?.("Save failed");
        return;
      }
      setDraftId(id);
      createdId = id;
    } else {
      const res = await apiSend(`/api/data/Acc_Head/row`, "PUT", {
        keys: { Acc_Head_ID: draftId },
        values: {
          First_Lvl: firstLvl,
          Second_Lvl: secondLvl,
          OP_Bal: Number(opBal) || 0,
          OP_Date: openingDate || null,
          Active: active,
        },
      });
      if (!res.ok) {
        setError(res.error);
        onStatus?.("Save failed");
        return;
      }
    }
    flash(createdId !== null ? "Account created — revealed in the tree." : "Account saved.");
    onStatus?.("Saved");

    if (createdId !== null) {
      const type = types.find((t) => t.Acc_Type_ID === typeId);
      setExpanded((prev) => {
        const next = new Set(prev);
        next.add("root");
        next.add(`t${typeId}`);
        if (type) next.add(`n${type.Acc_Natuer}`);
        if (secondLvl) next.add(`g${typeId}:${firstLvl}`);
        return next;
      });
      await load();
      setSelectedKey(`t${typeId}`);
      setDraftId(null);
      setDraftTypeId(typeId);
      setHead("");
      setSubhead("");
      setOpBal("0");
      setActive(true);
      setMode("new");
    } else {
      await load();
      setMode("edit");
    }
  }

  async function doDelete() {
    if (!isLeaf || !selected.head) {
      setError("Select an account to delete.");
      return;
    }
    if (!window.confirm(`Delete account "${selected.label}"?`)) return;
    const res = await apiSend(`/api/data/Acc_Head/row`, "DELETE", {
      keys: { Acc_Head_ID: selected.head.Acc_Head_ID },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSelectedKey("root");
    setMode("browse");
    flash("Account deleted.");
    await load();
  }

  const flat = useMemo(() => {
    const out: { node: AccountTreeNode; depth: number }[] = [];
    (function flatten(n: AccountTreeNode, depth: number) {
      out.push({ node: n, depth });
      if (expanded.has(n.key)) n.children.forEach((c) => flatten(c, depth + 1));
    })(tree, 0);
    return out;
  }, [tree, expanded]);

  useEffect(() => {
    if (!selectedKey) return;
    const el = document.querySelector(`[data-coa-key="${selectedKey.replace(/"/g, '\\"')}"]`);
    if (el) el.scrollIntoView({ block: "nearest" });
  }, [selectedKey, flat]);

  return (
    <div className="flex h-full flex-col bg-[#eef4fa]">
      {/* header */}
      <div className="flex items-start justify-between px-3 pt-2">
        <div>
          <div className="text-[15px] font-bold" style={{ color: "#0b3c66" }}>
            Chart of Accounts
          </div>
          <div className="text-[11px]" style={{ color: "#4a6b88" }}>
            Select or Create a new item...
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label className="lbl">Opening Date :</label>
          <input
            type="text"
            className="inp"
            style={{ width: 110 }}
            readOnly
            value={formatDate(new Date(openingDate || Date.now()))}
          />
          <input
            type="date"
            className="inp"
            style={{ width: 140 }}
            value={openingDate}
            onChange={(e) => setOpeningDate(e.target.value)}
          />
        </div>
      </div>

      {/* tree */}
      <fieldset className="groupbox mx-3 mt-2 flex min-h-0 flex-1 flex-col p-2">
        <legend className="fieldset-legend px-1">Chart of Accounts</legend>
        <div className="mb-1 flex items-center gap-2">
          <button className="btn btn-sm" onClick={expandAll}>
            Expand All
          </button>
          <button className="btn btn-sm" onClick={collapseAll}>
            Collapse All
          </button>
          <span className="text-[11px]" style={{ color: "#5a6a78" }}>
            {heads.length} head(s)
          </span>
        </div>
        <div className="grid-scroll min-h-0 flex-1 p-1" style={{ background: "#fff" }}>
          {loading ? (
            <div className="p-3 text-[12px]" style={{ color: "#6a7b8a" }}>
              Loading…
            </div>
          ) : (
            flat.map(({ node, depth }) => {
              const hasChildren = node.children.length > 0;
              const isOpen = expanded.has(node.key);
              const isSel = node.key === selectedKey;
              return (
                <div
                  key={node.key}
                  data-coa-key={node.key}
                  className="flex items-center"
                  style={{ paddingLeft: depth * 18 }}
                >
                  <span
                    title={hasChildren ? (isOpen ? "Collapse" : "Expand") : undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (hasChildren) toggle(node.key);
                    }}
                    className="mr-1 inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center border border-[#8ba9c6] text-[10px] font-bold leading-none"
                    style={{
                      background: "linear-gradient(to bottom,#ffffff,#dce8f5)",
                      color: "#2a4a68",
                      cursor: hasChildren ? "pointer" : "default",
                      visibility: hasChildren ? "visible" : "hidden",
                    }}
                  >
                    {isOpen ? "−" : "+"}
                  </span>
                  <span
                    className="my-[1px] flex-1 cursor-default select-none truncate rounded-[2px] px-1 text-[12px]"
                    style={
                      isSel
                        ? { background: "linear-gradient(to bottom,#3d7ec4,#2f6bb0)", color: "#fff" }
                        : { color: "#1c2b3a" }
                    }
                    onClick={() => selectNode(node)}
                    onDoubleClick={() => hasChildren && toggle(node.key)}
                  >
                    <span style={{ color: isSel ? "#dbeeff" : "#7f9ab5" }}>── </span>
                    {node.label}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </fieldset>

      {/* detail */}
      <fieldset className="groupbox mx-3 mt-2 p-2">
        <legend className="fieldset-legend px-1">Account Head/Subhead...</legend>
        <div className="grid grid-cols-4 items-end gap-x-4 gap-y-2">
          <div>
            <label className="lbl">Head:</label>
            <input
              className="inp"
              disabled
              placeholder="Chart of account"
              value={head}
              onChange={(e) => setHead(e.target.value)}
            />
          </div>
          <div>
            <label className="lbl">Subhead:</label>
            <input
              className="inp"
              value={subhead}
              onChange={(e) => setSubhead(e.target.value)}
            />
          </div>
          <div>
            <label className="lbl">Opening Balance:</label>
            <input
              type="number"
              step="0.01"
              className="inp"
              value={opBal}
              onChange={(e) => setOpBal(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-2 pb-1">
            <input
              id="coa-active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            <label htmlFor="coa-active" className="lbl" style={{ paddingBottom: 0 }}>
              Active
            </label>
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
            {mode === "new"
              ? "New account — select an account type, type the name in Head, then Save."
              : mode === "edit"
                ? "Editing — change Head / Subhead / Opening Balance, then Save."
                : "Ready"}
          </span>
        )}
      </div>

      {/* buttons */}
      <div className="statusbar flex items-center justify-end gap-2 px-3 py-2">
        <button
          className="btn"
          onClick={() => {
            setMode("browse");
            setError(null);
            selectNode(tree);
          }}
        >
          ✕ Close
        </button>
        <button className="btn" onClick={doDelete} disabled={!isLeaf}>
          Delete
        </button>
        <button className="btn" disabled>
          &nbsp;
        </button>
        <button className="btn" onClick={() => setMode("edit")} disabled={!isLeaf}>
          Edit
        </button>
        <button className="btn" onClick={doNew}>
          New
        </button>
        <button data-save-shortcut title="Save (Alt+S)" disabled={saving} className="btn btn-primary" onClick={save}>
          Save
        </button>
      </div>
    </div>
  );
}
