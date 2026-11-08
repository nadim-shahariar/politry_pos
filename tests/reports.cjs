const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, dependencies = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText,
    { exports, require: (name) => dependencies[name] ?? require(name), URL, URLSearchParams, Date });
  return exports;
}
const { REPORTS } = load('lib/reports.ts');
let authenticated = true;
const calls = [];
const { GET } = load('app/api/reports/[key]/route.ts', {
  '@/lib/reports': { REPORTS },
  '@/lib/ledgerCriteria': load('lib/ledgerCriteria.ts'),
  'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
  '@/lib/apiAuth': {
    requireApiSession: async () => { if (!authenticated) throw Object.assign(new Error('Unauthorized'), { status: 401 }); },
    apiErrorResponse: (error, fallback) => ({ status: error.status ?? fallback }),
  },
  '@/lib/db': { query: async (sql, params) => { calls.push({ sql, params }); return []; } },
});
const get = (query = '', key = 'salesTransaction') => GET(new Request(`http://localhost/api/reports/${key}?${query}`), { params: Promise.resolve({ key }) });
(async () => {
  assert.equal((await get('from=2026-11-01&to=2026-11-08&customer=Example')).status, 200);
  assert.equal(calls[0].params.to.toISOString(), '2026-11-09T00:00:00.000Z');
  assert.equal(calls[0].params.customer, '%Example%');
  for (const def of Object.values(REPORTS)) assert.ok(!/<= @to\b/.test(def.sql));
  for (const input of ['from=2026-02-30', 'from=2026-11-09&to=2026-11-08', 'to=9999-12-31']) assert.equal((await get(input)).status, 400);
  assert.equal(calls.length, 1);
  assert.equal((await get('', 'constructor')).status, 404);
  authenticated = false;
  assert.equal((await get('', 'missing')).status, 401);
  assert.equal(calls.length, 1);
  console.log('Passed report authentication, unknown keys, date validation, and inclusive end dates.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
