// Run with: node tests/sales-invoice-batch.cjs (no database writes).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, dependencies) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  vm.runInNewContext(source, { exports, require: (name) => dependencies[name] ?? require(name), console: { error() {} }, Request, Response, Date, Set, Number });
  return exports;
}
const { validateSalesInvoiceBatch, groupInvoiceLines, planInvoiceGroups, hasLineKey } = load('lib/salesInvoiceBatch.ts', {});
const line = { customerId: 151001, storeId: 1, itemId: 5120025, qty: 10, price: 200 };
const input = { date: '2026-11-08', employeeId: 1, lines: [line, { ...line, customerId: 151002, qty: 20, price: 210, discount: 50 }, { ...line, qty: 5, price: 220 }] };
const validated = validateSalesInvoiceBatch(input);
assert.equal(validated.lines.length, 3);
assert.equal(groupInvoiceLines(validated.lines).size, 2);
assert.equal(groupInvoiceLines(validated.lines).get(151001).length, 2);
for (const invalid of [
  { ...input, date: '2026-02-30' },
  { ...input, lines: [] },
  { ...input, lines: [{ ...line, price: '' }] },
  { ...input, lines: [{ ...line, qty: -1 }] },
  { ...input, lines: [{ ...line, qty: true }] },
  { ...input, lines: [{ ...line, discount: 2001 }] },
  { ...input, lines: [{ ...line, storeId: '1; DROP TABLE Sales_Invoice' }] },
  { ...input, lines: [{ ...line, customerId: '' }] },
  { ...input, lines: Array(501).fill(line) },
]) assert.throws(() => validateSalesInvoiceBatch(invalid));

async function runCase({ failDetail = false, authenticated = true, numbers = { sequence: 5, manual: 100 }, batchInput = input, failAt = 2, legacyKey = false, includedKey = false } = {}) {
  const calls = [];
  let commits = 0, rollbacks = 0, detailInserts = 0, began = false;
  const insertedKeys = new Set();
  class Transaction {
    async begin(level) { assert.equal(level, 'SERIALIZABLE'); began = true; }
    async commit() { commits++; }
    async rollback() { rollbacks++; }
  }
  class SqlRequest {
    constructor(tx) { assert.ok(tx instanceof Transaction); this.params = {}; }
    input(key, value) { this.params[key] = value; }
    async query(text) {
      calls.push({ text, params: this.params });
      if (text.includes('AS sequence')) return { recordset: [numbers] };
      if (text.includes('MAX(Sr_No)')) return { recordset: [{ n: 900 }] };
      if (text.startsWith('SELECT Acc_Item')) return { recordset: [{ Cost_Price: 150 }] };
      if (text.startsWith('SELECT Address')) return { recordset: [{ Address: 'Example', Phone1: '123' }] };
      if (text.startsWith('INSERT INTO [Sales_Invoice_detail]')) {
        if (legacyKey || includedKey) {
          const key = JSON.stringify([this.params.p1, this.params.p2, this.params.p3, this.params.p7]);
          if (insertedKeys.has(key)) throw new Error('Violation of PRIMARY KEY constraint PK_Sales_Invoice_detail');
          insertedKeys.add(key);
        }
        detailInserts++;
        if (failDetail && detailInserts === failAt) throw new Error('Simulated second detail failure');
      }
      return { recordset: [{}] };
    }
  }
  const headerCols = ['S_Inv_ID', 'S_Inv_No_Manual', 'S_Inv_date', 'Acc_Cus_ID', 'Acc_Emp_ID', 'G_Total'];
  const detailCols = ['S_Inv_ID', ...(legacyKey || includedKey ? [] : ['Sr_No']), 'Godown_ID', 'Acc_Item_Sales_ID', 'Qty', 'Sales_Price', 'Cost_Price', 'Status'];
  const detailPrimaryKey = legacyKey ? ['S_Inv_ID', 'Acc_Item_Sales_ID', 'Godown_ID', 'Status']
    : includedKey ? ['S_Inv_ID', 'Acc_Item_Sales_ID', 'Godown_ID', 'Status', 'Qty']
    : ['Sr_No'];
  const { POST } = load('app/api/sales-invoices/batch/route.ts', {
    '@/lib/apiAuth': {
      requireApiSession: async () => { if (!authenticated) throw Object.assign(new Error('Please log in again.'), { status: 401 }); },
      assertSameOrigin: () => {},
      apiErrorResponse: (error, fallback = 400) => ({ body: { ok: false, error: error.message }, status: error.status ?? fallback }),
    },
    'next/headers': { cookies: async () => ({ get: () => ({ value: 'test' }) }) },
    'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
    'mssql': { Transaction, Request: SqlRequest, ISOLATION_LEVEL: { SERIALIZABLE: 'SERIALIZABLE' } },
    '@/lib/auth': { AUTH_COOKIE: 'test', readSessionToken: () => authenticated ? {} : null },
    '@/lib/db': { getPool: async () => ({}) },
    '@/lib/meta': { getTableMeta: async (table) => ({ table, primaryKey: table === 'Sales_Invoice' ? ['S_Inv_ID'] : detailPrimaryKey, columns: (table === 'Sales_Invoice' ? headerCols : detailCols).map((name) => ({ name, identity: false })) }) },
    '@/lib/crud': { coerceValue: (_, value) => value },
    '@/lib/sql': { ident: (name) => `[${name}]` },
    '@/lib/accountTree': { ACCOUNTS_RECEIVABLE_TYPE_ID: 15 },
    '@/lib/salesInvoiceBatch': { validateSalesInvoiceBatch, planInvoiceGroups, hasLineKey },
  });
  const response = await POST({ json: async () => batchInput });
  return { response, calls, commits, rollbacks, began };
}
(async () => {
  const success = await runCase();
  assert.equal(success.response.status, 200);
  assert.equal(success.commits, 1);
  assert.equal(success.rollbacks, 0);
  assert.equal(success.response.body.invoices[0].invoiceId, 'SI26-11-0006');
  assert.equal(success.response.body.invoices[1].invoiceId, 'SI26-11-0007');
  assert.equal(success.response.body.invoices[0].total, 3100);
  assert.equal(success.response.body.invoices[1].total, 4150);
  assert.ok(success.calls[0].text.includes('TABLOCKX, HOLDLOCK'));
  assert.ok(!success.calls[0].text.includes('TRY_CONVERT'), 'Number query must parse at database compatibility level 100.');
  const details = success.calls.filter((c) => c.text.startsWith('INSERT INTO [Sales_Invoice_detail]'));
  assert.equal(details[0].params.p2, 901);
  assert.equal(details[1].params.p2, 902);
  assert.equal(details.length, 3);
  assert.equal(details[0].params.p6, 200);
  assert.equal(details[1].params.p6, 220);
  assert.equal(details[2].params.p6, 210);
  assert.equal(details[0].params.p1, details[1].params.p1);
  assert.notEqual(details[0].params.p1, details[2].params.p1);
  const legacy = await runCase({ legacyKey: true });
  assert.equal(legacy.response.status, 200);
  assert.equal(legacy.response.body.invoices.length, 3, 'Repeated goods must get separate invoices on legacy composite keys.');
  assert.equal(legacy.response.body.invoices.reduce((sum, invoice) => sum + invoice.total, 0), 7250);
  const legacyDetails = legacy.calls.filter(c => c.text.startsWith('INSERT INTO [Sales_Invoice_detail]'));
  assert.deepEqual(legacyDetails.map(c => c.params.p5), [200, 220, 210], 'Keep every original price.');
  assert.equal(new Set(legacyDetails.map(c => c.params.p1)).size, 3);
  // Misleading/included PK columns must not defeat the safe split.
  assert.equal(hasLineKey(['S_Inv_ID', 'Acc_Item_Sales_ID', 'Godown_ID', 'Status'], [{ name: 'Qty', identity: false }]), false);
  assert.equal(hasLineKey(['S_Inv_ID', 'Sr_No'], []), true);
  assert.equal(hasLineKey(['S_Inv_ID', 'Line_ID'], [{ name: 'Line_ID', identity: true }]), true);
  const misleading = await runCase({ includedKey: true });
  assert.equal(misleading.response.status, 200);
  assert.equal(misleading.response.body.invoices.length, 3, 'An unexpected PK shape must still split repeated goods lines.');
  assert.equal(misleading.response.body.invoices.reduce((sum, invoice) => sum + invoice.total, 0), 7250);
  const sameStatus = validateSalesInvoiceBatch({ ...input, lines: [line, { ...line, status: 'sales ' }] });
  assert.equal(planInvoiceGroups(sameStatus.lines, ['S_Inv_ID', 'Acc_Item_Sales_ID', 'Godown_ID', 'Status']).length, 2);
  assert.equal(planInvoiceGroups(sameStatus.lines, ['S_Inv_ID', 'Sr_No']).length, 1);
  assert.equal(planInvoiceGroups(sameStatus.lines, ['S_Inv_ID', 'Acc_Item_Sales_ID', 'Godown_ID', 'Status', 'Qty'], true).length, 2);
  assert.equal(planInvoiceGroups(sameStatus.lines, [], true).length, 2);
  for (const count of [4, 10, 50, 500]) {
    for (const mixedCustomers of [false, true]) {
      const batchInput = { ...input, lines: Array.from({length:count}, (_,i)=>({...line,customerId:mixedCustomers ? 151001+i : 151001,qty:i+1})) };
      const result = await runCase({batchInput});
      assert.equal(result.response.status,200,`${count} lines, mixed=${mixedCustomers}`);
      assert.equal(result.commits,1);
      assert.equal(result.response.body.invoices.length,mixedCustomers ? count : 1);
      const writes=result.calls.filter(c=>c.text.startsWith('INSERT INTO [Sales_Invoice_detail]'));
      assert.equal(writes.length,count);
      assert.equal(new Set(writes.map(c=>c.params.p2)).size,count);
      assert.equal(result.response.body.invoices.reduce((sum,invoice)=>sum+invoice.total,0),count*(count+1)/2*line.price);
    }
  }
  const fourthFailure=await runCase({batchInput:{...input,lines:Array(5).fill(line)},failDetail:true,failAt:4});
  assert.equal(fourthFailure.response.status,400);
  assert.equal(fourthFailure.commits,0);assert.equal(fourthFailure.rollbacks,1);
  const failure = await runCase({ failDetail: true });
  assert.equal(failure.response.status, 400);
  assert.equal(failure.commits, 0);
  assert.equal(failure.rollbacks, 1);
  const overflow = await runCase({ numbers: { sequence: 5, manual: '9007199254740993' } });
  assert.equal(overflow.response.status, 400);
  assert.equal(overflow.commits, 0);
  assert.equal(overflow.rollbacks, 1);
  assert.ok(!overflow.calls.some((call) => call.text.startsWith('INSERT')));
  const unauth = await runCase({ authenticated: false });
  assert.equal(unauth.response.status, 401);
  assert.equal(unauth.began, false);
  console.log('Passed batch validation, invoice numbering, totals, rollback, and authentication checks.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
