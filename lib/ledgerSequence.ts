import { getTableMeta } from "./meta";

/**
 * Ledger rows are ordered by Voucher_Date and then by Ledger_ID. Because the
 * legacy triggers assign Ledger_ID as MAX(Ledger_ID) + 1, re-posting an
 * existing voucher moves its entries to the end of that date. Seq_No keeps the
 * position the voucher was first posted at.
 *
 * The column is optional so the application still runs against databases that
 * have not applied migrations/20261201_ledger_sequence.sql; in that case the
 * reports fall back to Ledger_ID and cash voucher edits that would rebuild
 * postings are refused instead of silently changing the order.
 */
export async function ledgerHasSeqNo(): Promise<boolean> {
  const meta = await getTableMeta("Ledger");
  return meta.columns.some((column) => column.name === "Seq_No");
}

/** ORDER BY body for ledger listings, without the ORDER BY keyword. */
export function ledgerOrderBy(hasSeqNo: boolean, direction: "ASC" | "DESC", alias = "L"): string {
  const p = alias ? `${alias}.` : "";
  return hasSeqNo
    ? `${p}Voucher_Date ${direction}, ISNULL(${p}Seq_No, ${p}Ledger_ID) ${direction}, ${p}Ledger_ID ${direction}`
    : `${p}Voucher_Date ${direction}, ${p}Ledger_ID ${direction}`;
}
