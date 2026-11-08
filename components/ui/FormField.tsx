"use client";

import type { FieldSpec } from "@/lib/screens";
import LookupSelect from "./LookupSelect";

type Props = {
  field: FieldSpec;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  onPick?: () => void;
  /** Second control rendered on the same row (classic layout). */
  companion?: { field: FieldSpec; value: unknown; onChange: (value: unknown) => void };
};

const INLINE_LABEL_WIDTH = 100;

function toInputDate(value: unknown): string {
  if (!value) return "";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function renderControl(
  field: FieldSpec,
  value: unknown,
  onChange: (v: unknown) => void,
  isDisabled: boolean | undefined
) {
  const disabled = isDisabled || field.readOnly;
  switch (field.type ?? "text") {
    case "textarea":
      return (
        <textarea
          className="txt"
          rows={2}
          disabled={disabled}
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "select":
      return (
        <LookupSelect
          kind={field.lookup}
          options={field.options}
          value={value}
          disabled={disabled}
          onChange={onChange}
        />
      );
    case "checkbox":
      return (
        <input
          type="checkbox"
          disabled={disabled}
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
      );
    case "date":
      return (
        <input
          type="date"
          className="inp"
          disabled={disabled}
          value={toInputDate(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "number":
    case "money":
      return (
        <input
          type="number"
          step={field.type === "money" ? "0.01" : "any"}
          className="inp"
          disabled={disabled}
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    default:
      return (
        <input
          type="text"
          className="inp"
          disabled={disabled}
          placeholder={field.placeholder}
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

export default function FormField({ field, value, onChange, disabled, onPick, companion }: Props) {
  const isDisabled = disabled || field.readOnly;
  const control = renderControl(field, value, onChange, isDisabled);

  const withPicker = Boolean(field.picker && onPick);

  const body = withPicker ? (
    <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1">{control}</div>
      <button
        type="button"
        className="btn btn-sm shrink-0"
        title={field.picker?.title ?? "Select from Chart of Accounts"}
        onClick={onPick}
      >
        …
      </button>
    </div>
  ) : (
    control
  );

  if (field.inlineLabel) {
    return (
      <div
        className="form-field form-field-inline flex min-w-0 items-center gap-2"
        style={{ gridColumn: field.span ? `span ${field.span}` : undefined }}
      >
        {field.label ? (
          <label
            className="lbl shrink-0"
            style={{
              width: INLINE_LABEL_WIDTH,
              textAlign: field.labelAlign ?? "right",
              paddingBottom: 0,
            }}
          >
            {field.label}:
          </label>
        ) : (
          <span style={{ width: INLINE_LABEL_WIDTH, flexShrink: 0 }} />
        )}
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <div className="min-w-0 flex-1">{body}</div>
          {companion ? (
            <div className="w-[110px] shrink-0">
              {renderControl(companion.field, companion.value, companion.onChange, isDisabled)}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      className="form-field flex min-w-0 flex-col"
      style={{ gridColumn: field.span ? `span ${field.span}` : undefined }}
    >
      <label
        className="lbl"
        style={field.labelAlign ? { textAlign: field.labelAlign } : undefined}
      >
        {field.label}
        {field.label ? ":" : ""}
      </label>
      {body}
    </div>
  );
}
