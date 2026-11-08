// Exercise the screen's loading action and rendered slips without a database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const customers = [{ id: 1510001, label: 'First customer' }, { id: 1510002, label: 'Second customer' }];
const states = [customers, [], '', '2026-11-01', '2026-11-08', false, null, false, null, false, false, {}];
let cursor = 0;
const callbacks = [];
const calls = [];
let failId = null;
const react = { ...React,
  useState(initial) { const index = cursor++; if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial; return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value; }]; },
  useRef: (current) => ({ current }), useEffect() {}, useMemo: (fn) => fn(),
  useCallback(fn) { callbacks.push(fn); return fn; },
};
const exportsObject = {};
const source = ts.transpileModule(fs.readFileSync('components/screens/custom/CustomerLedgerScreen.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
vm.runInNewContext(source, { exports: exportsObject, URLSearchParams, AbortController, Intl, Date,
  CustomEvent: class {}, window: { dispatchEvent() {} },
  require(name) {
    if (name === 'react') return react;
    if (name === '@/lib/client') return { apiGet: async (url) => {
      const query = new URL(url, 'http://localhost').searchParams;
      calls.push(query);
      const id = Number(query.get('account'));
      if (id === failId) return { ok: false, error: 'Report failed' };
      return { ok: true, accountPath: id === 1510001 ? 'First customer' : 'Second customer', customerLine: 'Address', openingBalance: id === 1510001 ? 100 : 900,
        rows: id === 1510001 ? [{ Ledger_ID: 1, Voucher_ID: 'V1', DR: 40, CR: 10 }] : [] };
    } };
    if (name.includes('AccountPickerDialog')) return { default: () => null };
    if (name === '@/lib/printing') return { printReport() {} };
    if (name === '@/lib/ledgerBangla') return { ledgerBangla: (text) => text };
    return require(name);
  },
});
function render() { cursor = 0; callbacks.length = 0; return exportsObject.default({}); }
(async () => {
  render();
  await callbacks[0](true);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map((query) => query.get('account')), ['1510001', '1510002']);
  for (const query of calls) { assert.equal(query.get('from'), '2026-11-01'); assert.equal(query.get('to'), '2026-11-08'); }
  assert.equal(states[6].length, 2);
  const html = renderToStaticMarkup(render());
  assert.equal((html.match(/class="print-area customer-ledger/g) || []).length, 2);
  assert.equal((html.match(/M\. M\. Ali Shah Poultry Complex/g) || []).length, 2);
  const slips = html.split('class="print-area customer-ledger').slice(1);
  assert.ok(slips[0].includes('First customer') && slips[0].includes('130.00'));
  assert.ok(!slips[0].includes('Second customer'));
  assert.ok(slips[1].includes('Second customer') && slips[1].includes('900.00'));
  assert.ok(!slips[1].includes('V1'), 'An empty customer slip must not inherit another customer’s transactions.');
  states[9] = false;
  failId = 1510002;
  render(); await callbacks[0](true);
  assert.equal(states[6], null, 'Never print a partial batch after a failed customer request.');
  assert.match(states[8], /Second customer/);
  states[0] = [];
  const before = calls.length;
  render(); await callbacks[0](true);
  assert.equal(calls.length, before, 'Empty selections must not request an all-account report.');
  states[0] = customers; states[3] = '2026-11-09';
  render(); await callbacks[0](true);
  assert.equal(calls.length, before, 'Reversed dates must not load slips.');
  console.log('Passed separate customer slips, repeated headings, isolated balances, date scope, empty history, atomic failure, and input validation.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
