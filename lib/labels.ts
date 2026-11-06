const ACRONYMS: Record<string, string> = {
  id: "ID",
  no: "No",
  cnic: "CNIC",
  gstin: "GSTIN",
  dr: "DR",
  cr: "CR",
  op: "OP",
  qty: "Qty",
  amt: "Amount",
  descr: "Description",
  descs: "Description",
};

/** Turns a database column name such as Acc_Item_Sales_ID into a friendly label. */
export function humanize(column: string): string {
  const parts = column.split(/[_\s]+/).filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (ACRONYMS[lower]) {
      out.push(ACRONYMS[lower]);
      continue;
    }
    // Split camelCase remnants
    const words = part
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .split(" ")
      .filter(Boolean);
    for (const w of words) {
      out.push(w.charAt(0).toUpperCase() + w.slice(1));
    }
  }
  return out.join(" ");
}
