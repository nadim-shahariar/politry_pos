"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { apiGet } from "@/lib/client";
import {
  buildAccountTree,
  keysToReveal,
  type AccountHead,
  type AccountTreeNode,
  type AccountType,
} from "@/lib/accountTree";

type Props = {
  open: boolean;
  title?: string;
  /** Account type to expand/focus when the dialog opens (e.g. 15 = Accounts Receivable). */
  typeId?: number;
  /** Limit selectable accounts to the requested type. */
  restrictType?: boolean;
  multiple?: boolean;
  keyboardSelect?: boolean;
  selectedIds?: number[];
  onSelectMultiple?: (nodes: AccountTreeNode[]) => void;
  onClose: () => void;
  onSelect: (node: AccountTreeNode) => void;
};

export default function AccountPickerDialog({
  open,
  title = "Chart of Accounts — Select an account",
  typeId,
  restrictType = false,
  multiple = false,
  keyboardSelect = false,
  selectedIds,
  onSelectMultiple,
  onClose,
  onSelect,
}: Props) {
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [types, setTypes] = useState<AccountType[]>([]);
  const [heads, setHeads] = useState<AccountHead[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["root", "n1", "n3", "n5", "n7"]));
  const [search, setSearch] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const findRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ value: "", time: 0 });

  useEffect(() => {
    if (!open) return;
    setChecked(new Set(selectedIds));
    setSearch("");
    setSelectedKey(null);
    typed.current = { value: "", time: 0 };
    if (keyboardSelect) listRef.current?.focus();
    else findRef.current?.focus();
  }, [open, selectedIds, keyboardSelect]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    apiGet<{ types: AccountType[]; heads: AccountHead[] }>("/api/accounts/tree").then((res) => {
      if (!active) return;
      if (res.ok) {
        setTypes(res.types);
        setHeads(res.heads);
        setExpanded(new Set(["root", "n1", "n3", "n5", "n7", typeId ? `t${typeId}` : ""]));
      } else {
        setError(res.error);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [open, typeId]);

  const tree = useMemo(() => buildAccountTree(
    restrictType && typeId ? types.filter((type) => type.Acc_Type_ID === typeId) : types,
    restrictType && typeId ? heads.filter((head) => head.Acc_Type_ID === typeId) : heads
  ), [types, heads, restrictType, typeId]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, AccountTreeNode>();
    (function walk(n: AccountTreeNode) {
      map.set(n.key, n);
      n.children.forEach(walk);
    })(tree);
    return map;
  }, [tree]);

  const leaves = useMemo(() => {
    const out: AccountTreeNode[] = [];
    (function walk(n: AccountTreeNode) {
      if (n.head) out.push(n);
      n.children.forEach(walk);
    })(tree);
    return out;
  }, [tree]);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const hits = leaves.filter(
      (l) =>
        l.label.toLowerCase().includes(q) ||
        (l.firstLvl ?? "").toLowerCase().includes(q) ||
        String(l.head?.Acc_Head_ID ?? "").includes(q)
    );
    hits.sort(
      (a, b) =>
        Number(!a.label.toLowerCase().startsWith(q)) -
        Number(!b.label.toLowerCase().startsWith(q))
    );
    return hits.slice(0, 300);
  }, [search, leaves]);

  const selected = selectedKey ? nodeMap.get(selectedKey) ?? null : null;

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const flat = useMemo(() => {
    const out: { node: AccountTreeNode; depth: number }[] = [];
    (function walk(n: AccountTreeNode, depth: number) {
      out.push({ node: n, depth });
      if (expanded.has(n.key)) n.children.forEach((c) => walk(c, depth + 1));
    })(tree, 0);
    return out;
  }, [tree, expanded]);

  function confirm(node: AccountTreeNode | null) {
    if (!node) return;
    onSelect(node);
    onClose();
  }

  // Reveal the focused type's first account when opening with a typeId
  useEffect(() => {
    if (!open || !typeId) return;
    const t = nodeMap.get(`t${typeId}`);
    if (t && t.children.length) setExpanded((p) => new Set(p).add(`t${typeId}`));
  }, [open, typeId, nodeMap]);

  const keyboardAccounts = useMemo(() => keyboardSelect
    ? [...leaves].sort((a, b) => a.label.localeCompare(b.label)) : [], [leaves, keyboardSelect]);

  useEffect(() => {
    if (!open || !keyboardSelect || loading) return;
    setSelectedKey((key) => keyboardAccounts.some((node) => node.key === key) ? key : keyboardAccounts[0]?.key ?? null);
  }, [open, keyboardSelect, keyboardAccounts, loading]);

  useEffect(() => {
    if (!open || !keyboardSelect) return;
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, keyboardSelect, selectedKey]);

  if (!open) return null;

  if (keyboardSelect && !multiple) {
    return <div data-save-blocker="true" className="fixed inset-0 z-[2000] flex items-center justify-center" style={{ background: "rgba(10,30,55,0.35)" }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="win-window flex flex-col" style={{ width: 760, maxWidth: "95vw", height: 560, maxHeight: "90vh" }}
        onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } }}>
        <div className="win-titlebar flex items-center justify-between px-3 py-2"><strong>{title}</strong><button className="btn btn-sm" onClick={onClose}>✕</button></div>
        <div className="flex min-h-0 flex-1 flex-col gap-2 bg-[#eef4fa] p-3">
          <div className="text-xs">Type a customer name to select · ↑ ↓ Move · Enter Select</div>
          {error && <div role="alert" className="text-red-700">{error}</div>}
          <div ref={listRef} role="listbox" aria-label="Customers" aria-activedescendant={selectedKey ? `customer-pick-${selectedKey}` : undefined} tabIndex={0}
            className="min-h-0 flex-1 overflow-auto border bg-white p-1"
            onKeyDown={(event) => {
              if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
              const index = keyboardAccounts.findIndex((node) => node.key === selectedKey);
              if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                event.preventDefault(); event.stopPropagation();
                typed.current = { value: "", time: 0 };
                const next = event.key === "Home" ? 0 : event.key === "End" ? keyboardAccounts.length - 1
                  : index < 0 ? 0 : Math.max(0, Math.min(keyboardAccounts.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)));
                setSelectedKey(keyboardAccounts[next]?.key ?? null);
              } else if (event.key === "Enter") {
                event.preventDefault(); event.stopPropagation();
                if (!loading && !error && selected?.head) confirm(selected);
              } else if (event.key.length === 1 || event.key === "Backspace") {
                event.preventDefault(); event.stopPropagation();
                const now = Date.now();
                const previous = now - typed.current.time < 900 ? typed.current.value : "";
                const value = event.key === "Backspace" ? previous.slice(0, -1) : previous + event.key.toLowerCase();
                typed.current = { value, time: now };
                if (!value) return;
                const repeated = [...value].every((character) => character === value[0]);
                const prefix = repeated ? value[0] : value;
                const ordered = repeated ? [...keyboardAccounts.slice(index + 1), ...keyboardAccounts.slice(0, index + 1)] : keyboardAccounts;
                const match = ordered.find((node) => node.label.toLowerCase().startsWith(prefix) || (node.firstLvl ?? "").toLowerCase().startsWith(prefix));
                if (match) setSelectedKey(match.key);
              }
            }}>
            {loading ? <p>Loading…</p> : keyboardAccounts.length === 0 ? <p>No customers found.</p> : keyboardAccounts.map((node) => <div
              id={`customer-pick-${node.key}`} key={node.key} role="option" aria-selected={node.key === selectedKey}
              className="cursor-default rounded px-2 py-1 text-sm"
              style={node.key === selectedKey ? { background: "#2f6bb0", color: "white" } : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => { setSelectedKey(node.key); typed.current = { value: "", time: 0 }; listRef.current?.focus(); }}
              onDoubleClick={() => confirm(node)}>
              {node.label}{node.firstLvl && node.firstLvl !== node.label ? ` — ${node.firstLvl}` : ""}
            </div>)}
          </div>
        </div>
        <div className="statusbar flex justify-end gap-2 p-3">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={loading || !!error || !selected?.head} onClick={() => confirm(selected)}>Select</button>
        </div>
      </div>
    </div>;
  }

  if (multiple) {
    const query = search.trim().toLowerCase();
    const visible = leaves.filter((node) => `${node.head?.Acc_Head_ID} ${node.firstLvl ?? ""} ${node.label}`.toLowerCase().includes(query));
    return <div data-save-blocker="true" className="fixed inset-0 z-[2000] flex items-center justify-center" style={{ background: "rgba(10,30,55,0.35)" }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="win-window flex flex-col" style={{ width: 760, maxWidth: "95vw", height: 560, maxHeight: "90vh" }}>
        <div className="win-titlebar flex items-center justify-between px-3 py-2"><strong>{title}</strong><button className="btn btn-sm" onClick={onClose}>✕</button></div>
        <div className="flex min-h-0 flex-1 flex-col gap-2 bg-[#eef4fa] p-3">
          <input ref={findRef} aria-label="Find customer" className="inp" placeholder="Search customer name or ID…" value={search} onChange={(event) => setSearch(event.target.value)} />
          {error && <div role="alert" className="text-red-700">{error}</div>}
          <div className="flex items-center gap-2">
            <button className="btn btn-sm" disabled={loading} onClick={() => setChecked((previous) => new Set([...previous, ...visible.map((node) => Number(node.head!.Acc_Head_ID))]))}>Select matching</button>
            <button className="btn btn-sm" onClick={() => setChecked(new Set())}>Clear selection</button>
            <span>{checked.size} selected</span>
          </div>
          <div className="min-h-0 flex-1 overflow-auto border bg-white p-2">
            {loading ? <p>Loading…</p> : visible.length === 0 ? <p>No customers found.</p> : visible.map((node) => {
              const id = Number(node.head!.Acc_Head_ID);
              return <label key={id} className="flex cursor-pointer items-center gap-2 border-b px-2 py-2">
                <input type="checkbox" checked={checked.has(id)} onChange={() => setChecked((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; })} />
                <span>{id} — {node.firstLvl && node.firstLvl !== node.label ? `${node.firstLvl} / ` : ""}{node.label}</span>
              </label>;
            })}
          </div>
        </div>
        <div className="statusbar flex justify-end gap-2 p-3">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={loading || !!error || checked.size === 0} onClick={() => { onSelectMultiple?.(leaves.filter((node) => checked.has(Number(node.head!.Acc_Head_ID)))); onClose(); }}>Select customers ({checked.size})</button>
        </div>
      </div>
    </div>;
  }

  return (
    <div
      data-save-blocker="true"
      className="fixed inset-0 z-[2000] flex items-center justify-center"
      style={{ background: "rgba(10,30,55,0.35)" }}
      tabIndex={-1}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        const el = e.target as HTMLElement;
        if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === " ") return;
        if (e.key.length === 1) {
          e.preventDefault();
          setSearch((s) => s + e.key);
          findRef.current?.focus();
        } else if (e.key === "Backspace") {
          e.preventDefault();
          setSearch((s) => s.slice(0, -1));
          findRef.current?.focus();
        }
      }}
    >
      <div className="win-window flex flex-col" style={{ width: 760, height: 560 }}>
        <div className="win-titlebar flex h-[26px] items-center justify-between px-2">
          <span className="text-[12px] font-semibold">{title}</span>
          <button
            className="flex h-[17px] w-[21px] items-center justify-center rounded-[2px] border border-[#8fb2d6] text-[10px]"
            style={{ background: "linear-gradient(to bottom,#f7c8c0,#e8897c)", color: "#fff" }}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col bg-[#eef4fa] p-2">
          <div className="mb-2 flex items-center gap-2">
            <label className="lbl">Find:</label>
            <input
              ref={findRef}
              className="inp"
              style={{ maxWidth: 320 }}
              placeholder="Type a name or ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <span className="text-[11px]" style={{ color: "#5a6a78" }}>
              {loading ? "Loading…" : `${leaves.length} account(s)`}
            </span>
          </div>

          {error ? <div className="mb-1 text-[11px] text-red-700">⚠ {error}</div> : null}

          <div
            className="grid-scroll min-h-0 flex-1 p-1"
            style={{ background: "#fff" }}
            onMouseDown={(e) => e.preventDefault()}
          >
            {search.trim() ? (
              matches.length === 0 ? (
                <div className="p-3 text-[12px]" style={{ color: "#6a7b8a" }}>
                  No match.
                </div>
              ) : (
                matches.map((m) => (
                  <div
                    key={m.key}
                    data-pick-key={m.key}
                    className="cursor-default rounded-[2px] px-2 py-[2px] text-[12px]"
                    style={
                      m.key === selectedKey
                        ? { background: "linear-gradient(to bottom,#3d7ec4,#2f6bb0)", color: "#fff" }
                        : undefined
                    }
                    onClick={() => setSelectedKey(m.key)}
                    onDoubleClick={() => confirm(m)}
                  >
                    {String(m.head?.Acc_Head_ID ?? "")} — {m.label}
                  </div>
                ))
              )
            ) : (
              flat.map(({ node, depth }) => {
                const hasChildren = node.children.length > 0;
                const isOpen = expanded.has(node.key);
                const isSel = node.key === selectedKey;
                return (
                  <div
                    key={node.key}
                    data-pick-key={node.key}
                    className="flex items-center"
                    style={{ paddingLeft: depth * 18 }}
                  >
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        if (hasChildren) toggle(node.key);
                      }}
                      className="mr-1 inline-flex h-[15px] w-[15px] shrink-0 cursor-pointer items-center justify-center border border-[#8ba9c6] text-[10px] font-bold leading-none"
                      style={{
                        background: "linear-gradient(to bottom,#ffffff,#dce8f5)",
                        color: "#2a4a68",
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
                      onClick={() => setSelectedKey(node.key)}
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

          <div className="mt-2 text-[11px]" style={{ color: "#3a5064" }}>
            {selected?.head
              ? `Selected: ${selected.head.Acc_Head_ID} — ${selected.label}`
              : "Select an account (double-click to pick)."}
          </div>
        </div>

        <div className="statusbar flex items-center justify-end gap-2 px-3 py-2">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={!selected?.head}
            onClick={() => confirm(selected)}
          >
            Select
          </button>
        </div>
      </div>
    </div>
  );
}
