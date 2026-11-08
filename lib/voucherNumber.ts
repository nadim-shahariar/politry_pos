/** Continue the most recently used cash-credit voucher format and numeric suffix. */
export function nextCashCreditNumber(rows: Record<string, unknown>[]): string {
  rows = rows.filter((row) => !/^RN\d+$/.test(String(row.voucherNo ?? "").trim()));
  const first = rows.map((row) => String(row.voucherNo ?? "").trim()).find((value) => /\d+$/.test(value));
  if (!first) return "CC0001";
  const match = /^(.*?)(\d+)$/.exec(first)!;
  const prefix = match[1];
  let maximum = 0;
  for (const row of rows) {
    const candidate = /^(.*?)(\d+)$/.exec(String(row.voucherNo ?? "").trim());
    if (candidate?.[1] === prefix) {
      const value = Number(candidate[2]);
      if (!Number.isSafeInteger(value)) throw new Error("Voucher number exceeds the supported range.");
      maximum = Math.max(maximum, value);
    }
  }
  if (!Number.isSafeInteger(maximum + 1)) throw new Error("Voucher number exceeds the supported range.");
  return `${prefix}${String(maximum + 1).padStart(match[2].length, "0")}`;
}
