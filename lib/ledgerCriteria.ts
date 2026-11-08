export type LedgerCriteria = {
  account: number | null;
  item: number | null;
  from: Date | null;
  toExclusive: Date | null;
};

function optionalId(value: string | null, label: string): number | null {
  if (!value?.trim()) return null;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) <= 0) {
    throw new Error(`Invalid ${label}.`);
  }
  return Number(value);
}

function optionalDate(value: string | null, label: string): Date | null {
  if (!value?.trim()) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Invalid ${label}.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || value < "1753-01-01") {
    throw new Error(`Invalid ${label}.`);
  }
  return date;
}

export function parseLedgerCriteria(params: URLSearchParams): LedgerCriteria {
  const account = optionalId(params.get("account"), "account");
  const item = optionalId(params.get("item"), "item");
  const from = optionalDate(params.get("from"), "From date");
  const to = optionalDate(params.get("to"), "To date");
  if (from && to && from > to) throw new Error("From date must not be after To date.");
  // SQL datetime parameters must remain representable after taking the next day.
  if (to?.toISOString().startsWith("9999-12-31")) throw new Error("To date must be before 31-Dec-9999.");
  const toExclusive = to ? new Date(to.getTime() + 24 * 60 * 60 * 1000) : null;
  return { account, item, from, toExclusive };
}
