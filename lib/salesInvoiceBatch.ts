export type SalesInvoiceLine = {
  customerId: number;
  storeId: number;
  itemId: number;
  qty: number;
  price: number;
  discount: number;
  status: string;
  particulars: string;
};
export type SalesInvoiceBatch = {
  date: string;
  employeeId: number;
  transport: string;
  comments: string;
  orderNo: string;
  collectionDate: string | null;
  posted: boolean;
  lines: SalesInvoiceLine[];
};

export function validateSalesInvoiceBatch(input: unknown): SalesInvoiceBatch {
  if (!input || typeof input !== "object") throw new Error("Invoice data is required.");
  const b = input as Record<string, unknown>;
  const positive = (value: unknown, label: string, integer = false) => {
    const n = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
    if (!Number.isFinite(n) || n <= 0 || (integer && !Number.isSafeInteger(n))) {
      throw new Error(`${label} must be a positive ${integer ? "whole number" : "number"}.`);
    }
    return n;
  };
  const validDate = (value: unknown) => {
    const date = String(value ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date) throw new Error("A valid invoice date is required.");
    return date;
  };
  if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 500) {
    throw new Error("Add between 1 and 500 invoice lines.");
  }
  const lines = b.lines.map((row, index): SalesInvoiceLine => {
    if (!row || typeof row !== "object") throw new Error(`Line ${index + 1} is invalid.`);
    const label = `in line ${index + 1}`;
    const discount = row.discount === "" || row.discount == null ? 0 : Number(row.discount);
    if (!Number.isFinite(discount) || discount < 0) throw new Error(`Discount ${label} must not be negative.`);
    const line = {
      customerId: positive(row.customerId, `Customer ${label}`, true),
      storeId: positive(row.storeId, `Store ${label}`, true),
      itemId: positive(row.itemId, `Goods ${label}`, true),
      qty: positive(row.qty, `Quantity ${label}`),
      price: positive(row.price, `Price ${label}`),
      discount,
      status: String(row.status ?? "Sales"),
      particulars: String(row.particulars ?? ""),
    };
    if (!Number.isFinite(line.qty * line.price)) throw new Error(`Total ${label} is too large.`);
    if (discount > line.qty * line.price) throw new Error(`Discount ${label} cannot exceed the line amount.`);
    return line;
  });
  return {
    date: validDate(b.date),
    employeeId: positive(b.employeeId, "Posted by", true),
    transport: String(b.transport ?? "SELF").trim(),
    comments: String(b.comments ?? "").trim(),
    orderNo: String(b.orderNo ?? "1"),
    collectionDate: b.collectionDate ? validDate(b.collectionDate) : null,
    posted: b.posted === undefined ? true : b.posted === true,
    lines,
  };
}

/** Each customer's lines keep their own goods, quantities and rates. */
export function groupInvoiceLines(lines: SalesInvoiceLine[]): Map<number, SalesInvoiceLine[]> {
  const groups = new Map<number, SalesInvoiceLine[]>();
  for (const line of lines) groups.set(line.customerId, [...(groups.get(line.customerId) ?? []), line]);
  return groups;
}

/** Columns that make up the legacy sales-detail key, in primary-key order. */
export const LEGACY_DETAIL_KEY = ["Acc_Item_Sales_ID", "Godown_ID", "Status"] as const;

/**
 * True when the detail primary key already distinguishes repeated goods lines,
 * e.g. a serial (`Sr_No`) or identity column. Without one, two lines for the
 * same goods/store/status collide on the legacy composite key.
 */
export function hasLineKey(
  primaryKey: readonly string[],
  columns: readonly { name: string; identity?: boolean }[] = []
): boolean {
  return primaryKey.some((column) => {
    if (column === "Sr_No") return true;
    return columns.find((candidate) => candidate.name === column)?.identity === true;
  });
}

/**
 * Plan the invoice number groups for a batch.
 *
 * Legacy databases key details by invoice/item/store/status rather than a line
 * number, so repeated goods lines must be written to separate invoices. If the
 * caller cannot prove the key has a line identifier, `splitRepeatedLines`
 * forces the safe behaviour instead of relying on primary-key metadata.
 */
export function planInvoiceGroups(
  lines: SalesInvoiceLine[],
  primaryKey: readonly string[] = [],
  splitRepeatedLines = false
): [number, SalesInvoiceLine[]][] {
  const fields: Record<string, keyof SalesInvoiceLine> = {
    Acc_Item_Sales_ID: "itemId", Godown_ID: "storeId", Status: "status",
  };
  const detailKey = primaryKey.filter((column) => column !== "S_Inv_ID");
  const known = detailKey.length > 0 && detailKey.every((column) => column in fields);
  const legacy = splitRepeatedLines || known;
  if (!legacy) return [...groupInvoiceLines(lines)];
  // If metadata was unexpected (empty or including non-key columns), split on
  // the business key the legacy constraint actually enforces.
  const keyColumns = known ? detailKey : [...LEGACY_DETAIL_KEY];
  const result: [number, SalesInvoiceLine[]][] = [];
  for (const [customerId, customerLines] of groupInvoiceLines(lines)) {
    const buckets: { keys: Set<string>; lines: SalesInvoiceLine[] }[] = [];
    for (const line of customerLines) {
      // SQL Server's usual collation ignores case and trailing spaces.
      const key = JSON.stringify(keyColumns.map((column) => {
        const value = line[fields[column]];
        return typeof value === "string" ? value.trimEnd().toLowerCase() : value;
      }));
      let bucket = buckets.find((candidate) => !candidate.keys.has(key));
      if (!bucket) { bucket = { keys: new Set(), lines: [] }; buckets.push(bucket); }
      bucket.keys.add(key);
      bucket.lines.push(line);
    }
    result.push(...buckets.map((bucket): [number, SalesInvoiceLine[]] => [customerId, bucket.lines]));
  }
  return result;
}
