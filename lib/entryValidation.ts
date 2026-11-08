import type { SetupScreen, FieldSpec } from './screens/types';
import type { MasterDetailConfig } from './screens/transactions';
export const isBlankEntryValue = (value: unknown) => value == null || typeof value === 'string' && !value.trim();
export function validateSetupEntry(config: SetupScreen, values: Record<string, unknown>, partial = false): void {
  const name = config.fields.find((field) => !field.hidden && !field.readOnly && field.type !== 'select' && /(?:^Name$|_Name$)/i.test(field.col));
  if (name && (!partial || name.col in values) && isBlankEntryValue(values[name.col])) throw new Error(`Enter ${name.label}.`);
  if (!partial && !name && !config.fields.some((field) => field.col !== config.pk && !field.readOnly && field.type !== 'checkbox' && field.defaultValue === undefined && !isBlankEntryValue(values[field.col]))) throw new Error('Fill in the entry before saving.');
}
export function isMeaningfulLine(fields: FieldSpec[], row: Record<string, unknown>): boolean {
  return fields.some((field) => !field.hidden && field.type !== 'checkbox' && field.defaultValue === undefined && !isBlankEntryValue(row[field.col]));
}
export function validateDocumentLine(config: MasterDetailConfig, row: Record<string, unknown>, index: number): void {
  const at = `in line ${index + 1}`;
  for (const field of config.detailFields) {
    if (field.hidden || field.col === 'Acc_Cus_ID' && config.autoInvoiceNumber) continue;
    if (field.type === 'select' && ['accHead','accountsReceivable','salesItem','purchaseItem','godown','customer','supplier'].includes(field.lookup ?? '') && isBlankEntryValue(row[field.col])) throw new Error(`Select ${field.label} ${at}.`);
  }
  function number(column: string, positive: boolean) {
    const value = row[column];
    if (isBlankEntryValue(value) || !['string','number'].includes(typeof value) || !Number.isFinite(Number(value)) || (positive ? Number(value) <= 0 : Number(value) < 0)) {
      const label = config.detailFields.find((field) => field.col === column)?.label ?? column;
      throw new Error(`Enter a valid ${label} ${at}${positive ? ' (greater than zero)' : ''}.`);
    }
  }
  if (config.amount?.qty && config.amount.rate) { number(config.amount.qty,true); number(config.amount.rate,false); }
  else if (config.amount) number(config.amount.total,true);
  if (config.headerTable === 'Journal_Voucher') {
    const dr = Number(row.DR_Amt || 0), cr = Number(row.CR_Amt || 0);
    if (!Number.isFinite(dr) || !Number.isFinite(cr) || dr < 0 || cr < 0 || (dr > 0) === (cr > 0)) throw new Error(`Enter either a debit or credit amount ${at}.`);
  }
}

export function validateDocumentHeader(config: MasterDetailConfig, values: Record<string, unknown>): void {
  for (const field of config.headerFields) {
    if (!/^Acc_(?:Dr|Cr|Cus|Sup)_ID$/.test(field.col)) continue;
    const raw = values[field.col];
    if (isBlankEntryValue(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) <= 0) throw new Error(`Select ${field.label}.`);
  }
}
