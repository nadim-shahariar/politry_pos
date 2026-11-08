export type SalesMonth = { period: string; kg: number; sales: number; debit: number; credit: number };
export type SalesSummaryRow = SalesMonth & { opening: number; closing: number };
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
/** Credits include collections, return notes and other receivable reductions. */
export function buildSalesSummary(months: SalesMonth[], opening: number, from: Date, toExclusive: Date, group: 'month' | 'year') {
  const grouped = new Map<string, SalesMonth>();
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  while (cursor < toExclusive) {
    const key = cursor.toISOString().slice(0, group === 'year' ? 4 : 7);
    if (!grouped.has(key)) grouped.set(key, { period: key, kg: 0, sales: 0, debit: 0, credit: 0 });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  for (const month of months) {
    const key = month.period.slice(0, group === 'year' ? 4 : 7);
    const row = grouped.get(key);
    if (!row) continue;
    for (const field of ['kg', 'sales', 'debit', 'credit'] as const) row[field] += Number(month[field]) || 0;
  }
  let running = money(Number(opening) || 0);
  const rows: SalesSummaryRow[] = [...grouped.values()].map((row) => {
    const start = running;
    running = money(running + row.debit - row.credit);
    return { ...row, kg: money(row.kg), sales: money(row.sales), debit: money(row.debit), credit: money(row.credit), opening: start, closing: running };
  });
  const totals = rows.reduce((sum, row) => ({kg: sum.kg + row.kg, sales: sum.sales + row.sales, debit: sum.debit + row.debit, credit: sum.credit + row.credit}), {kg:0,sales:0,debit:0,credit:0});
  return { rows, totals: {kg:money(totals.kg),sales:money(totals.sales),debit:money(totals.debit),credit:money(totals.credit),opening:money(opening),closing:running} };
}
