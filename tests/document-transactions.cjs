// Run with: node tests/document-transactions.cjs. No database connection is made.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, dependencies) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(source, { exports, require: (name) => dependencies[name] ?? require(name), Date, Number, Object });
  return exports;
}
const { TRANSACTIONS } = load('lib/screens/transactions.ts', {});
const { nextCashCreditNumber } = load('lib/voucherNumber.ts', {});
assert.equal(nextCashCreditNumber([]), 'CC0001');
assert.equal(nextCashCreditNumber([{ voucherNo: 'RN000001' }, { voucherNo: 'CC0010' }]), 'CC0011');
assert.equal(nextCashCreditNumber([{ voucherNo: 'CC009' }, { voucherNo: 'CC100' }]), 'CC101');
assert.equal(nextCashCreditNumber([{ voucherNo: 'CC26-11-0009' }, { voucherNo: 'CC26-10-0100' }]), 'CC26-11-0010');
assert.throws(() => nextCashCreditNumber([{ voucherNo: 'CC9007199254740993' }]));

const { coerceValue } = load('lib/crud.ts', { './db': {}, './meta': {}, './sql': {} });
const discounts = fs.existsSync('lib/discounts.ts') ? load('lib/discounts.ts', {}) : {
  getLineAmounts(qty, price, raw) {
    const gross = Number(qty) * Number(price);
    const discount = String(raw ?? '').endsWith('%') ? gross * Number(String(raw).slice(0,-1)) / 100 : Number(raw || 0);
    return { gross, discount, net: gross - discount };
  },
};
function column(name, dataType = 'varchar', options = {}) {
  return { name, dataType, nullable: true, identity: false, maxLength: dataType === 'varchar' ? 100 : null,
    precision: dataType === 'numeric' ? 7 : null, scale: 0, isPrimaryKey: false, ...options };
}
const metas = {
  Credit_Voucher_Cash: { table: 'Credit_Voucher_Cash', primaryKey: ['CC_Voucher_ID'], columns: [
    column('CC_Voucher_ID'), column('Voucher_Date','datetime'), column('Acc_Dr_ID','numeric'), column('Acc_Emp_ID','numeric'),
    column('Amount','money'), column('Posted','bit'), column('Particulars'),
  ] },
  Credit_Voucher_Cash_Detail: { table: 'Credit_Voucher_Cash_Detail', primaryKey: ['Sr_No'], columns: [
    column('Sr_No','numeric'), column('CC_Voucher_ID'), column('Acc_Cr_ID','numeric'), column('Amount','money'), column('Particulars'),
  ] },
  Sales_Invoice: { table: 'Sales_Invoice', primaryKey: ['S_Inv_ID'], columns: [
    column('S_Inv_ID'), column('S_Inv_date','datetime'), column('Acc_Cus_ID','numeric'), column('Acc_Emp_ID','numeric'), column('G_Total','money'),
  ] },
  Sales_Invoice_detail: { table: 'Sales_Invoice_detail', primaryKey: ['Sr_No'], columns: [
    column('Sr_No','numeric'), column('S_Inv_ID'), column('Qty','numeric'), column('Sales_Price','money'), column('Product_Discount','money'),
    column('Acc_Item_Sales_ID','numeric'), column('Godown_ID','numeric'), column('Status'), column('Descs'),
  ] },
  Ledger: { table: 'Ledger', primaryKey: ['Ledger_ID'], columns: [
    column('Ledger_ID','numeric'), column('Seq_No','numeric'),
  ] },
};
function harness({ failDetail = false, failDeleteHeader = false, duplicate = false, missing = false, maxSerial = 10, withSeq = true, originalSeq = 100 } = {}) {
  const harnessMetas = withSeq ? metas : {
    ...metas,
    Ledger: { ...metas.Ledger, columns: metas.Ledger.columns.filter((col) => col.name !== 'Seq_No') },
  };
  const initialHeader = { CC_Voucher_ID: 'CC001', Voucher_Date: '2026-11-08', Amount: 50, Particulars: 'original' };
  const initialDetail = { Sr_No: 10, CC_Voucher_ID: 'CC001', Acc_Cr_ID: 1510001, Amount: 50, Particulars: 'original line' };
  const headers = new Map(missing ? [] : [['CC001', structuredClone(initialHeader)]]);
  const details = new Map([[10, structuredClone(initialDetail)]]);
  let ledger = [{ account: 1510001, dr: 0, cr: 100 }, { account: 1110001, dr: 100, cr: 0 }];
  let commits = 0, rollbacks = 0, snapshot, detailInserts = 0;
  const seqUpdates = [];
  const calls = [];
  class Transaction {
    async begin(level) { assert.equal(level, 'SERIALIZABLE'); snapshot = [structuredClone(headers), structuredClone(details), structuredClone(ledger)]; }
    async commit() { commits++; }
    async rollback() {
      rollbacks++;
      headers.clear(); details.clear();
      ledger = snapshot[2];
      for (const [key, value] of snapshot[0]) headers.set(key, value);
      for (const [key, value] of snapshot[1]) details.set(key, value);
    }
  }
  class Request {
    constructor(tx) { assert.ok(tx instanceof Transaction); this.params = {}; }
    input(key, value) { this.params[key] = value; }
    async query(text) {
      const params = this.params;
      calls.push({ text, params });
      if (text.startsWith('SELECT Acc_Head_ID')) return { recordset: params.account === 999 ? [] : [{ Acc_Head_ID: params.account }] };
      if (text.startsWith('SELECT MIN(ISNULL(Seq_No, Ledger_ID))')) return { recordset: [{ seq: originalSeq }] };
      if (text.startsWith('UPDATE dbo.Ledger SET Seq_No=@seq')) {
        assert.ok(params.documentKey, 'Sequence update must target the saved voucher.');
        seqUpdates.push({ documentKey: params.documentKey, seq: params.seq, at: calls.length });
        return { recordset: [], rowsAffected: [1] };
      }
      if (text.startsWith('SELECT CC_Voucher_ID AS voucherNo')) return { recordset: [...headers.keys()].map((voucherNo) => ({ voucherNo })) };
      if (text.startsWith('SELECT [CC_Voucher_ID]')) return { recordset: duplicate ? [initialHeader] : headers.has(params.documentKey) ? [headers.get(params.documentKey)] : [] };
      if (text.includes('AS maxSerial')) return { recordset: [{ maxSerial: Math.max(maxSerial, ...details.keys()) }] };
      if (text.includes('COUNT_BIG')) return { recordset: [{ n: details.size }] };
      if (text.startsWith('SELECT * FROM')) return { recordset: headers.has(params.documentKey) ? [headers.get(params.documentKey)] : [] };
      if (text.startsWith('DELETE FROM')) {
        const table = /DELETE FROM \[dbo\]\.\[([^\]]+)\]/.exec(text)[1];
        if (table === 'Ledger') { ledger = []; }
        else if (table === 'Credit_Voucher_Cash') {
          if (failDeleteHeader) throw new Error('Simulated header delete failure');
          headers.delete(params.documentKey);
        } else for (const [key, row] of details) if (row.CC_Voucher_ID === params.documentKey) details.delete(key);
        return { recordset: [], rowsAffected: [1] };
      }
      const write = /^(INSERT INTO|UPDATE) \[dbo\]\.\[([^\]]+)\]/.exec(text);
      if (write) {
        const table = write[2];
        const target = table === 'Credit_Voucher_Cash' ? headers : details;
        if (write[1] === 'INSERT INTO') {
          if (table.endsWith('_Detail') && ++detailInserts === 2 && failDetail) throw new Error('Simulated detail insert failure');
          const cols = /\(([^)]+)\) VALUES/.exec(text)[1].split(',').map((c) => c.trim().slice(1,-1));
          const row = Object.fromEntries(cols.map((col, i) => [col, params[`v${i+1}`]]));
          const key = table === 'Credit_Voucher_Cash' ? row.CC_Voucher_ID : row.Sr_No;
          if (target.has(key)) throw new Error('Duplicate key');
          target.set(key, row);
          if (table === 'Credit_Voucher_Cash_Detail') {
            ledger.push({ account: row.Acc_Cr_ID, dr: 0, cr: row.Amount });
            let cash = ledger.find(entry => entry.account === 1110001);
            if (!cash) { cash = { account: 1110001, dr: 0, cr: 0 }; ledger.push(cash); }
            cash.dr += row.Amount;
          }
        } else {
          const row = { ...target.get(params.documentKey) };
          for (const [, col, value] of text.matchAll(/\[([^\]]+)\] = @(v\d+)/g)) row[col] = params[value];
          target.set(params.documentKey, row);
        }
        return { recordset: [], rowsAffected: [1] };
      }
      throw new Error(`Unexpected SQL in test: ${text}`);
    }
  }
  const service = load('lib/documentTransactions.ts', {
    './entryValidation': load('lib/entryValidation.ts', {}),
    './voucherNumber': load('lib/voucherNumber.ts', {}),
    'mssql': { Transaction, Request, ISOLATION_LEVEL: { SERIALIZABLE: 'SERIALIZABLE' } },
    './db': { getPool: async () => ({}) }, './meta': { getTableMeta: async (table) => harnessMetas[table] },
    './crud': { coerceValue }, './sql': { ident: (name) => `[${name}]` }, './discounts': discounts,
    './ledgerSequence': { ledgerHasSeqNo: async () => withSeq },
    './salesInvoiceBatch': load('lib/salesInvoiceBatch.ts', {}),
    './screens/transactions': { TRANSACTIONS },
  });
  return { ...service, headers, details, calls, initialHeader, initialDetail, ledger: () => ledger, seqUpdates: () => seqUpdates, state: () => ({ commits, rollbacks }) };
}
const edit = { mode: 'edit', originalKey: 'CC001', values: { CC_Voucher_ID: 'CC001', Voucher_Date: '2026-11-08', Acc_Dr_ID: 1110001, Particulars: 'edited' },
  details: [{ Acc_Cr_ID: 1510001, Amount: 75, Particulars: 'first' }, { Acc_Cr_ID: 1510002, Amount: 25, Particulars: 'second' }] };
(async () => {
  const success = harness();
  const saved = await success.saveDocument('creditVoucherCash', edit);
  assert.equal(saved.key, 'CC001');
  assert.equal(saved.row.Amount, 100);
  assert.equal(success.headers.get('CC001').Particulars, 'edited');
  assert.equal(success.details.size, 2);
  assert.ok(success.details.has(11) && success.details.has(12));
  assert.equal(success.details.get(11).Particulars, 'second', 'Prepending voucher UI order is reversed for persistence.');
  assert.deepEqual(success.state(), { commits: 1, rollbacks: 0 });
  assert.ok(success.calls[0].text.includes('TABLOCKX, HOLDLOCK'));

  for (let repeat = 0; repeat < 2; repeat++) {
    await success.saveDocument('creditVoucherCash', edit);
    assert.equal(success.ledger().length, 3);
    assert.equal(success.ledger().find(row => row.account === 1110001).dr, 100, 'Repeat edits must rebuild rather than accumulate cash debit.');
    assert.equal(success.ledger().reduce((sum, row) => sum + row.dr - row.cr, 0), 0);
  }
  assert.equal(success.seqUpdates().length, 3, 'Every edit must restore the original ledger position.');
  assert.ok(success.seqUpdates().every((update) => update.seq === 100), 'The position must not drift on repeated edits.');
  const seqSelect = success.calls.findIndex((call) => call.text.startsWith('SELECT MIN(ISNULL(Seq_No, Ledger_ID))'));
  const firstLedgerDelete = success.calls.findIndex((call) => call.text.startsWith('DELETE FROM') && call.text.includes('[Ledger]'));
  assert.ok(seqSelect > -1 && seqSelect < firstLedgerDelete, 'Read the voucher position before deleting the old postings.');
  const seqUpdate = success.calls.findIndex((call) => call.text.startsWith('UPDATE dbo.Ledger SET Seq_No=@seq'));
  assert.ok(seqUpdate > firstLedgerDelete, 'Restore the voucher position after the postings are rebuilt.');

  const noSeq = harness({ withSeq: false });
  await assert.rejects(noSeq.saveDocument('creditVoucherCash', edit), /ledger sequence migration/);
  assert.equal(noSeq.headers.get('CC001').Particulars, 'original', 'Without the ordering column the edit must be refused.');
  assert.equal(noSeq.seqUpdates().length, 0);
  const numbered = harness();
  const created = await numbered.saveDocument('creditVoucherCash', { ...edit, mode: 'new', autoNumber: true });
  assert.equal(created.key, 'CC002');
  const createdAgain = await numbered.saveDocument('creditVoucherCash', { ...edit, mode: 'new', autoNumber: true });
  assert.equal(createdAgain.key, 'CC003');
  assert.ok(numbered.calls[0].text.includes('TABLOCKX, HOLDLOCK'));
  const invalidAccount = harness();
  await assert.rejects(invalidAccount.saveDocument('creditVoucherCash', { ...edit, details: [{ Acc_Cr_ID: 999, Amount: 1 }] }), /Accounts Receivable/);
  assert.equal(invalidAccount.headers.get('CC001').Particulars, 'original');

  const failed = harness({ failDetail: true });
  await assert.rejects(failed.saveDocument('creditVoucherCash', edit), /detail insert failure/);
  assert.equal(failed.headers.get('CC001').Particulars, 'original');
  assert.equal(failed.details.size, 1);
  assert.equal(failed.details.get(10).Particulars, 'original line');
  assert.equal(failed.ledger().find(row => row.account === 1110001).dr, 100, 'Failed edit restores original ledger.');
  assert.deepEqual(failed.state(), { commits: 0, rollbacks: 1 });

  const deleted = harness();
  await deleted.deleteDocument('creditVoucherCash', 'CC001');
  assert.equal(deleted.headers.size, 0); assert.equal(deleted.details.size, 0); assert.equal(deleted.ledger().length, 0);
  assert.deepEqual(deleted.state(), { commits: 1, rollbacks: 0 });
  const failedDelete = harness({ failDeleteHeader: true });
  await assert.rejects(failedDelete.deleteDocument('creditVoucherCash', 'CC001'), /header delete failure/);
  assert.equal(failedDelete.headers.size, 1); assert.equal(failedDelete.details.size, 1); assert.equal(failedDelete.ledger().length, 2);
  assert.deepEqual(failedDelete.state(), { commits: 0, rollbacks: 1 });

  const missing = harness({ missing: true });
  await assert.rejects(missing.saveDocument('creditVoucherCash', edit), /no longer exists/);
  const duplicate = harness();
  await assert.rejects(duplicate.saveDocument('creditVoucherCash', { ...edit, mode: 'new' }), /already exists/);
  const overflow = harness({ maxSerial: 9999999 });
  await assert.rejects(overflow.saveDocument('creditVoucherCash', edit), /line number exceeds/);
  for (const [key, input] of [
    ['constructor', edit], ['unknown', edit], ['creditVoucherCash', { ...edit, details: [] }],
    ['creditVoucherCash', { ...edit, values: { ...edit.values, CC_Voucher_ID: 'other' } }],
    ['creditVoucherCash', { ...edit, details: [{ Acc_Cr_ID: 1510001, Amount: 'bad' }] }],
    ['salesInvoice', { ...edit, mode: 'new' }],
  ]) await assert.rejects(harness().saveDocument(key, input));
  console.log('Passed atomic document edit/delete, rollback, sequence, existence, and input validation checks.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
