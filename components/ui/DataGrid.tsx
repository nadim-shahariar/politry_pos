"use client";

import { formatCell } from "@/lib/client";

export type GridColumn = {
  key: string;
  label: string;
  width?: number;
  align?: "left" | "right" | "center";
  format?: "money" | "date" | "number" | "text";
  labelMap?: Record<string, string>;
};

type Props = {
  columns: GridColumn[];
  rows: Record<string, unknown>[];
  selectedIndex?: number;
  onSelect?: (index: number, row: Record<string, unknown>) => void;
  onDoubleClick?: (index: number, row: Record<string, unknown>) => void;
  loading?: boolean;
  emptyText?: string;
  maxHeight?: number | string;
};

export default function DataGrid({
  columns,
  rows,
  selectedIndex = -1,
  onSelect,
  onDoubleClick,
  loading,
  emptyText = "No records found.",
  maxHeight = "100%",
}: Props) {
  const fixedLayout =
    columns.length > 0 && columns.every((c) => typeof c.width === "number");

  return (
    <div className="grid-scroll" style={{ maxHeight }}>
      <table
        className="grid"
        style={fixedLayout ? { tableLayout: "fixed" } : undefined}
      >
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                style={{ width: c.width, textAlign: c.align ?? "left" }}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={columns.length} style={{ textAlign: "center", padding: 16, color: "#6a7b8a" }}>
                Loading…
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} style={{ textAlign: "center", padding: 16, color: "#6a7b8a" }}>
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row, i) => (
              <tr
                key={i}
                className={i === selectedIndex ? "selected" : ""}
                onClick={() => onSelect?.(i, row)}
                onDoubleClick={() => onDoubleClick?.(i, row)}
              >
                {columns.map((c) => {
                  const raw = row[c.key];
                  const mapped =
                    c.labelMap && raw !== null && raw !== undefined
                      ? c.labelMap[String(raw)] ?? formatCell(raw, c.format)
                      : formatCell(raw, c.format);
                  return (
                    <td key={c.key} style={{ textAlign: c.align ?? "left" }}>
                      {mapped}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
