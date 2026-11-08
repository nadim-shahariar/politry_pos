export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "money"
  | "date"
  | "checkbox"
  | "select";

/** Named lookup kind, resolved server-side (see lib/lookups.ts). */
export type LookupKind = string;

export type FieldSpec = {
  col: string;
  label: string;
  type?: FieldType;
  readOnly?: boolean;
  span?: number;
  /** For select fields: the named lookup kind or a static option list. */
  lookup?: LookupKind;
  options?: { value: string | number; label: string }[];
  hidden?: boolean;
  placeholder?: string;
  /** Value used when a new (detail) row is created. */
  defaultValue?: unknown;
  /** Display name for the default select value while its lookup is unavailable. */
  defaultLabel?: string;
  /** Shows a "…" button that opens the Chart of Accounts picker. */
  picker?: { typeId?: number; nameColumn?: string; title?: string };
  /** Horizontal alignment of the label text (classic layouts right-align). */
  labelAlign?: "left" | "right";
  /** Classic header group this field belongs to. Defaults to "left". */
  zone?: "left" | "right" | "bottom" | "footer";
  /** Render the label to the left of the control instead of above it. */
  inlineLabel?: boolean;
  /** Column rendered as a second control on the same row (classic layout). */
  companionCol?: string;
};

export type GridSpec = {
  col: string;
  label: string;
  width?: number;
  align?: "left" | "right" | "center";
  lookup?: LookupKind;
  format?: "money" | "date" | "number" | "text";
};

export type SetupScreen = {
  kind: "setup";
  table: string;
  title: string;
  caption?: string;
  pk: string;
  fields: FieldSpec[];
  grid: GridSpec[];
  /** Number of columns in the record form (defaults to 3). */
  formColumns?: number;
  /** Minimum height in px for the record grid. */
  gridMinHeight?: number;
  /** Use tighter field, label, and grid spacing for tall single-column forms. */
  compactForm?: boolean;
  /** Show Save/Cancel in the left toolbar while creating or editing. */
  sidebarEditActions?: boolean;
  /** Clear the editor and return to browse mode after a successful save. */
  resetAfterSave?: boolean;
  orderBy?: string;
  searchOn?: string[];
  fixedFilter?: { column: string; value: string | number };
};

export type ReportScreen = {
  kind: "report";
  reportKey: string;
  title: string;
  filters?: string[];
};

export type ChartScreen = {
  kind: "chart";
  chartKey: string;
  title: string;
};

export type CustomScreen = {
  kind: "custom";
  componentKey: string;
  title: string;
  windowWidth?: number;
  windowHeight?: number;
};

export type ScreenConfig = SetupScreen | ReportScreen | ChartScreen | CustomScreen;
