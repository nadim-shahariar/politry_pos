const cents = value => Math.round(Number(value || 0) * 100);

function planPostingRepair({ kind, headers, details, ledger, stock, creditAccounts = [] }) {
  if (!headers.length && !details.length) {
    if (ledger.reduce((sum, row) => sum + cents(row.DR) - cents(row.CR), 0) !== 0) {
      throw new Error('Orphan ledger is unbalanced; manual review required.');
    }
    return { action: ledger.length || stock.length ? 'remove-orphan-postings' : 'none' };
  }
  if (kind !== 'cash' || headers.length !== 1 || !details.length || stock.length) {
    throw new Error('Source data requires manual review.');
  }
  const header = headers[0], expected = details.reduce((sum, row) => sum + cents(row.Amount), 0);
  if (expected <= 0 || cents(header.Amount) !== expected) throw new Error('Header does not match source total.');
  const cash = ledger.filter(row => Number(row.Acc_Head_ID) === Number(header.Acc_Dr_ID));
  if (cash.length !== 1 || cents(cash[0].CR) !== 0) throw new Error('Unexpected cash postings.');
  const factor = cents(cash[0].DR) / expected;
  if (!Number.isInteger(factor) || factor < 1 || factor > 10) throw new Error('Not an exact repeated posting.');
  const accounts = new Map();
  for (const row of details) {
    const id = Number(row.Acc_Cr_ID);
    if (id === Number(header.Acc_Dr_ID) || cents(row.Amount) <= 0) throw new Error('Invalid source account/amount.');
    const group = accounts.get(id) || { amount: 0, count: 0 };
    group.amount += cents(row.Amount); group.count++; accounts.set(id, group);
  }
  const credits = ledger.filter(row => Number(row.Acc_Head_ID) !== Number(header.Acc_Dr_ID));
  if (credits.some(row => cents(row.DR) !== 0 || cents(row.CR) <= 0 ||
      (!accounts.has(Number(row.Acc_Head_ID)) && !creditAccounts.includes(Number(row.Acc_Head_ID))))) {
    throw new Error('Unexpected non-receivable postings.');
  }
  if (credits.length !== details.length * factor || credits.reduce((sum, row) => sum + cents(row.CR), 0) !== expected * factor) {
    throw new Error('Posting totals/counts are not exact repetitions.');
  }
  // Require one complete copy of every current source line. Earlier copies may
  // contain an account corrected during editing, but must still be receivables.
  const available = new Map();
  for (const row of credits) {
    const key = `${Number(row.Acc_Head_ID)}:${cents(row.CR)}`;
    available.set(key, (available.get(key) || 0) + 1);
  }
  for (const row of details) {
    const key = `${Number(row.Acc_Cr_ID)}:${cents(row.Amount)}`;
    if (!available.get(key)) throw new Error('Current source line is missing from postings.');
    available.set(key, available.get(key) - 1);
  }
  return { action: factor === 1 ? 'none' : 'rebuild-cash-postings', factor, expected: expected / 100, actual: cents(cash[0].DR) / 100 };
}
module.exports = { planPostingRepair };
