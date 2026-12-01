// Read-only route/criteria tests; no connection to a real database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, dependencies = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(source, { exports, require: (name) => dependencies[name] ?? require(name), URL, URLSearchParams, Date });
  return exports;
}
const { parseLedgerCriteria } = load('lib/ledgerCriteria.ts');
const ledgerSequence = load('lib/ledgerSequence.ts', {
  './meta': { getTableMeta: async () => ({ columns: [{ name: 'Ledger_ID' }, { name: 'Seq_No' }] }) },
});
assert.equal(ledgerSequence.ledgerOrderBy(true, 'ASC', 'L'), 'L.Voucher_Date ASC, ISNULL(L.Seq_No, L.Ledger_ID) ASC, L.Ledger_ID ASC');
assert.equal(ledgerSequence.ledgerOrderBy(false, 'DESC', ''), 'Voucher_Date DESC, Ledger_ID DESC');
const valid = parseLedgerCriteria(new URLSearchParams('account=1510001&item=5120025&from=2026-11-01&to=2026-11-08'));
assert.equal(valid.toExclusive.toISOString(), '2026-11-09T00:00:00.000Z');
assert.equal(valid.from.toISOString(), '2026-11-01T00:00:00.000Z');
assert.equal(parseLedgerCriteria(new URLSearchParams()).from, null);
for (const query of ['from=2026-02-30', 'from=2026-11-09&to=2026-11-08', 'to=2026-13-01', 'item=not-a-number', 'account=1.5', 'from=1700-01-01']) {
  assert.throws(() => parseLedgerCriteria(new URLSearchParams(query)));
}
const ledger = [
  { Ledger_ID: 1, Voucher_ID: 'SI26-10-0001', Acc_Head_ID: 1510001, Acc_Item_Sales_ID: 5120025, Voucher_Date: '2026-10-31T12:00:00.000Z', DR: 100, CR: 0 },
  { Ledger_ID: 2, Voucher_ID: 'SI26-10-0002', Acc_Head_ID: 1510001, Acc_Item_Sales_ID: 5120026, Voucher_Date: '2026-10-31T12:00:00.000Z', DR: 900, CR: 0 },
  { Ledger_ID: 3, Voucher_ID: 'SI26-11-0401', Acc_Head_ID: 1510001, Acc_Item_Sales_ID: 5120025, Voucher_Date: '2026-11-08T23:59:59.000Z', DR: 40, CR: 0 },
  { Ledger_ID: 4, Voucher_ID: 'SI26-11-0402', Acc_Head_ID: 1510001, Acc_Item_Sales_ID: 5120025, Voucher_Date: '2026-11-09T00:00:00.000Z', DR: 999, CR: 0 },
];
let authenticated = true;
let postingChecks = [];
let customer = { Address: 'Example address', Phone1: ' 01700123456 ', Phone2: '01800123456' };
const calls = [];
const { GET } = load('app/api/reports/customerLedger/route.ts', {
  'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
  '@/lib/apiAuth': {
    requireApiSession: async () => { if (!authenticated) throw Object.assign(new Error('Please log in again.'), { status: 401 }); },
    apiErrorResponse: (error, fallback) => ({ body: { ok: false, error: error.message }, status: error.status ?? fallback }),
  },
  '@/lib/ledgerCriteria': { parseLedgerCriteria },
  '@/lib/ledgerSequence': ledgerSequence,
  '@/lib/db': { query: async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("AS salePostingCount")) {
      assert.ok(sql.includes('WITH SelectedInvoices AS'));
      assert.ok(!sql.includes('CROSS APPLY'));
      assert.ok(Object.keys(params).every(key => key.startsWith('auditInvoice')));
      return postingChecks;
    }
    if (sql.includes('FROM Acc_Head A')) return [{ Acc_Head_ID: 1510001, First_Lvl: 'Example Customer', Type_Name: 'Accounts Receivable', Acc_Natuer: 1 }];
    if (sql.includes('FROM Customer')) { assert.ok(sql.includes('Phone1, Phone2')); return [customer]; }
    const scoped = ledger.filter((row) => (!params.account || row.Acc_Head_ID === params.account) && (!params.item || row.Acc_Item_Sales_ID === params.item));
    if (sql.includes('AS bal')) {
      assert.ok(sql.includes('AND Voucher_Date < @from'));
      assert.ok(sql.includes('Acc_Item_Sales_ID = @item'));
      return [{ bal: scoped.filter((row) => new Date(row.Voucher_Date) < params.from).reduce((sum, row) => sum + row.DR - row.CR, 0) }];
    }
    assert.ok(sql.includes('L.Voucher_Date < @toExclusive'));
    return scoped.filter((row) => (!params.from || new Date(row.Voucher_Date) >= params.from) && (!params.toExclusive || new Date(row.Voucher_Date) < params.toExclusive));
  } },
});
(async () => {
  const response = await GET(new Request('http://localhost/api/reports/customerLedger?account=1510001&item=5120025&from=2026-11-01&to=2026-11-08'));
  assert.equal(response.status, 200);
  assert.equal(response.body.customerLine, 'Example address , Phone: 01700123456 / 01800123456');
  assert.equal(response.body.openingBalance, 100, 'Opening balance excludes other items.');
  assert.equal(response.body.rows.length, 1);
  assert.equal(response.body.rows[0].Ledger_ID, 3, 'Transactions late on the To date are included.');
  const rowsCall = calls.find((call) => call.sql.includes('FROM Ledger L'));
  assert.ok(rowsCall.sql.includes('ORDER BY L.Voucher_Date ASC, ISNULL(L.Seq_No, L.Ledger_ID) ASC, L.Ledger_ID ASC'),
    'The ledger must keep each voucher at the position where it was first posted.');
  const scopedAudit=calls.find(call=>call.sql.includes('WITH SelectedInvoices AS'));
  assert.deepEqual(Object.values(scopedAudit.params),['SI26-11-0401'],'Audit must inspect only vouchers displayed in the report.');

  customer = { Address: 'Example address', Phone1: ' ', Phone2: '01800123456' };
  const secondary = await GET(new Request('http://localhost/api/reports/customerLedger?account=1510001'));
  assert.equal(secondary.body.customerLine, 'Example address , Phone: 01800123456');
  customer = { Address: 'Example address', Phone1: null, Phone2: null };
  const noPhone = await GET(new Request('http://localhost/api/reports/customerLedger?account=1510001'));
  assert.equal(noPhone.body.customerLine, 'Example address');

  const before = calls.length;
  const allHistory = await GET(new Request('http://localhost/api/reports/customerLedger?account=1510001&item=5120025&to=2026-11-08'));
  assert.equal(allHistory.body.openingBalance, 0, 'No start date must not count history twice.');
  assert.equal(allHistory.body.rows.length, 2);
  assert.ok(!calls.slice(before).some((call) => call.sql.includes('AS bal')));
  postingChecks = [{ invoiceId:'SI26-11-0401', expectedAmount:5316.5, postedAmount:10633, sourceLines:1, salePostingCount:2 }];
  const duplicate = await GET(new Request('http://localhost/api/reports/customerLedger?account=1510001&from=2026-11-01&to=2026-11-08'));
  assert.equal(duplicate.body.postingWarnings.length,1);
  assert.equal(duplicate.body.postingWarnings[0].extraAmount,5316.5);
  assert.equal(duplicate.body.postingWarnings[0].invoiceId,'SI26-11-0401');
  postingChecks = [{ invoiceId:'SI26-11-0401', expectedAmount:10633, postedAmount:10633, sourceLines:2, salePostingCount:2 }];
  const legitimate = await GET(new Request('http://localhost/api/reports/customerLedger?account=1510001'));
  assert.equal(legitimate.body.postingWarnings.length,0);
  const beforeEmpty=calls.length;
  await GET(new Request('http://localhost/api/reports/customerLedger?account=1510001&from=2027-01-01&to=2027-01-02'));
  assert.ok(!calls.slice(beforeEmpty).some(call=>call.sql.includes('WITH SelectedInvoices AS')),'An empty report must skip the posting audit.');
  const invalid = await GET(new Request('http://localhost/api/reports/customerLedger?from=2026-02-30'));
  assert.equal(invalid.status, 400);
  authenticated = false;
  const unauthenticated = await GET(new Request('http://localhost/api/reports/customerLedger'));
  assert.equal(unauthenticated.status, 401);
  console.log('Passed ledger criteria, opening/item balances, inclusive To date, invalid input, and authentication checks.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
