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
