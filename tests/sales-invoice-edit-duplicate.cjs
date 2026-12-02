// Run with: node tests/sales-invoice-edit-duplicate.cjs (no database connection).
// Editing an invoice on the legacy composite detail key must never reach SQL
// with two lines for the same goods/store/status.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, dependencies = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(source, { exports, require: (name) => dependencies[name] ?? require(name), Date, Number, Object, Map, Set, JSON });
  return exports;
}
const { TRANSACTIONS } = load('lib/screens/transactions.ts');
const config = TRANSACTIONS.salesInvoice;
const { coerceValue } = load('lib/crud.ts', { './db': {}, './meta': {}, './sql': {} });
function column(name, dataType = 'varchar') {
  return { name, dataType, nullable: true, identity: false, maxLength: dataType === 'varchar' ? 100 : null,
    precision: null, scale: null, isPrimaryKey: false };
}
const headerColumns = [...config.headerFields.map((field) => field.col), 'Acc_Cus_ID'];
const detailColumns = [...config.detailFields.map((field) => field.col), 'S_Inv_ID'];
const metas = {
  Sales_Invoice: {
    table: 'Sales_Invoice', primaryKey: ['S_Inv_ID'],
    columns: headerColumns.map((name) => column(name,
      name.endsWith('_date') || name === 'Collection_Date' ? 'datetime'
        : ['Acc_Cus_ID', 'Acc_Emp_ID', 'G_Total'].includes(name) ? 'money'
        : name === 'Posted' ? 'bit' : 'varchar')),
  },
  Sales_Invoice_detail: {
    table: 'Sales_Invoice_detail',
    primaryKey: ['S_Inv_ID', 'Acc_Item_Sales_ID', 'Godown_ID', 'Status'],
    columns: detailColumns.map((name) => column(name,
      ['Qty', 'Sales_Price', 'Product_Discount', 'Cost_Price', 'Acc_Item_Sales_ID', 'Godown_ID'].includes(name) ? 'money' : 'varchar')),
  },
};
let poolCalls = 0;
const service = load('lib/documentTransactions.ts', {
  'mssql': {
    Transaction: class { constructor() { throw new Error('The duplicate guard must stop before opening a transaction.'); } },
    Request: class {},
    ISOLATION_LEVEL: { SERIALIZABLE: 'SERIALIZABLE' },
  },
  './db': { getPool: async () => { poolCalls++; return {}; } },
  './meta': { getTableMeta: async (table) => metas[table] },
  './crud': { coerceValue },
  './sql': { ident: (name) => `[${name}]` },
  './discounts': load('lib/discounts.ts'),
  './entryValidation': load('lib/entryValidation.ts'),
  './voucherNumber': load('lib/voucherNumber.ts'),
  './ledgerSequence': { ledgerHasSeqNo: async () => true },
  './screens/transactions': { TRANSACTIONS },
  './salesInvoiceBatch': load('lib/salesInvoiceBatch.ts'),
});
const line = {
  Acc_Cus_ID: 1510453, Godown_ID: 1, Acc_Item_Sales_ID: 5120025,
  Qty: 10, Sales_Price: 155, Product_Discount: 0, Status: 'Sales', Descs: '',
};
const edit = (details) => ({
  mode: 'edit', originalKey: 'SI26-12-0002',
  values: { S_Inv_ID: 'SI26-12-0002', S_Inv_date: '2026-12-02', Acc_Emp_ID: 1, Acc_Cus_ID: 1510453 },
  details,
});
(async () => {
  await assert.rejects(
    service.saveDocument('salesInvoice', edit([line, { ...line, Qty: 5, Sales_Price: 220 }])),
    (error) => /Line 2 repeats line 1/.test(error.message) &&
      /Goods 5120025/.test(error.message) &&
      /Store 1/.test(error.message) &&
      /Status Sales/.test(error.message) &&
      /separate invoice/.test(error.message)
  );
  assert.equal(poolCalls, 0, 'No database work may happen for a rejected duplicate line.');
  // Numeric strings and trailing spaces are the same SQL Server key.
  await assert.rejects(
    service.saveDocument('salesInvoice', edit([line, { ...line, Godown_ID: ' 1 ', Status: 'sales ', Qty: 5 }])),
    /Line 2 repeats line 1/
  );
  console.log('Passed edit-time duplicate goods key rejection, SQL-free failure, and key normalization.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
