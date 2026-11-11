const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const output = {}; let captured, count = 51, calls = 0;
vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/data/[table]/route.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
  exports: output, URL,
  require(name) { return {
    '@/lib/apiAuth': { requireApiSession: async () => ({}), apiErrorResponse: error => ({ status: 400, error: error.message }) },
    '@/lib/dataAccess': { assertTableAccess() {} },
    'next/server': { NextResponse: { json: body => body } },
    '@/lib/crud': { listRows: async (table, options) => { calls++; captured = options; return Array.from({ length: count }, (_, id) => ({ id })); } },
  }[name]; },
});
const get = query => output.GET(new Request(`http://localhost/api/data/Sales_Invoice?${query}`), { params: Promise.resolve({ table: 'Sales_Invoice' }) });
(async () => {
  const first = await get('pageSize=50&offset=0');
  assert.equal(first.rows.length, 50); assert.equal(first.hasMore, true); assert.equal(captured.top, 51);
  count = 7;
  const last = await get('pageSize=50&offset=50&search=Ali&dateCol=S_Inv_date&date=2026-11-11');
  assert.equal(last.rows.length, 7); assert.equal(last.hasMore, false); assert.equal(captured.offset, 50);
  assert.equal(captured.search, 'Ali'); assert.equal(captured.dateFilter.date, '2026-11-11');
  const before = calls;
  for (const query of ['pageSize=0', 'pageSize=201', 'pageSize=abc', 'offset=-1', 'offset=1.5']) assert.equal((await get(query)).status, 400);
  assert.equal(calls, before);
  count = 3; const legacy = await get('top=300'); assert.equal(legacy.rows.length, 3); assert.equal(legacy.hasMore, undefined);
  console.log('Passed page bounds, lookahead, last page, preserved search/date filters, and existing unpaged requests.');
})().catch(error => { console.error(error); process.exitCode = 1; });
