"use client";

import { useEffect, useState } from "react";
import { fetchLookup, type LookupItem } from "@/lib/client";

type Props = {
  kind?: string;
  value: unknown;
  onChange: (value: unknown) => void;
  options?: LookupItem[];
  disabled?: boolean;
  allowEmpty?: boolean;
  emptyLabel?: string;
};

export default function LookupSelect({
  kind,
  value,
  onChange,
  options,
  disabled,
  allowEmpty = true,
  emptyLabel = "",
}: Props) {
  const [items, setItems] = useState<LookupItem[]>(options ?? []);

  useEffect(() => {
    if (options) {
      setItems(options);
      return;
    }
    if (!kind) return;
    let active = true;
    fetchLookup(kind).then((res) => {
      if (active) setItems(res);
    });
    return () => {
      active = false;
    };
  }, [kind, options]);

  const strValue = value === null || value === undefined ? "" : String(value);
  const hasCurrent = items.some((it) => String(it.value) === strValue);

  return (
    <select
      className="sel"
      value={strValue}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
    >
      {allowEmpty ? <option value="">{emptyLabel}</option> : null}
      {!hasCurrent && strValue ? <option value={strValue}>{strValue}</option> : null}
      {items.map((it) => (
        <option key={String(it.value)} value={String(it.value)}>
          {it.label}
        </option>
      ))}
    </select>
  );
}
