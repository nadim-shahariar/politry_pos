"use client";

import { useEffect, useState } from "react";
import { fetchLookup, subscribeLookupUpdates, type LookupItem } from "@/lib/client";

type Props = {
  kind?: string;
  value: unknown;
  onChange: (value: unknown) => void;
  options?: LookupItem[];
  disabled?: boolean;
  allowEmpty?: boolean;
  emptyLabel?: string;
  /** Label for a known selected value before lookup options arrive. */
  selectedLabel?: string;
};

export default function LookupSelect({
  kind,
  value,
  onChange,
  options,
  disabled,
  allowEmpty = true,
  emptyLabel = "",
  selectedLabel,
}: Props) {
  const [items, setItems] = useState<LookupItem[]>(options ?? []);
  const [loading, setLoading] = useState(Boolean(kind && !options));
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const receivable = kind === "accountsReceivable";

  useEffect(() => subscribeLookupUpdates((kinds) => {
    if (kind && kinds.includes(kind) && !options) setAttempt((current) => current + 1);
  }), [kind, options]);

  useEffect(() => {
    if (options) {
      setItems(options);
      setLoading(false);
      setError(null);
      return;
    }
    if (!kind) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    fetchLookup(kind, true).then((res) => {
      if (active) setItems(res);
    }).catch((error) => {
      if (active) setError(error instanceof Error ? error.message : "Unable to load options.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [kind, options, attempt]);

  const strValue = value === null || value === undefined ? "" : String(value);
  const hasCurrent = items.some((it) => String(it.value) === strValue);
  // Native select type-ahead matches the beginning of each option's text.
  const displayItems = receivable
    ? [...items].sort((a, b) => a.label.localeCompare(b.label))
    : items;

  return (
    <div className="lookup-select min-w-0">
    <select
      className="sel"
      value={strValue}
      aria-label={receivable ? "Customer — Accounts Receivable" : undefined}
      aria-busy={loading}
      aria-invalid={Boolean(error)}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
    >
      {allowEmpty ? <option value="">{loading ? "Loading…" : error ? (receivable ? "Unable to load accounts" : "Unable to load options") : emptyLabel || (receivable ? "Select Accounts Receivable…" : "")}</option> : null}
      {!hasCurrent && strValue ? <option value={strValue}>{selectedLabel ?? strValue}</option> : null}
      {displayItems.map((it) => (
        <option key={String(it.value)} value={String(it.value)}>
          {it.label}
        </option>
      ))}
    </select>
    {error || (receivable && !loading && !items.length) ? (
      <div className="mt-1 whitespace-normal text-[11px] text-red-700" role={error ? "alert" : "status"}>
        <span>{error || "No Accounts Receivable accounts found."}</span>{" "}
        {!options ? <button type="button" className="underline" disabled={disabled || loading} onClick={() => setAttempt((current) => current + 1)}>Retry</button> : null}
      </div>
    ) : null}
    </div>
  );
}
