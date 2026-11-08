const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, deps, globals = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(source, { exports, require: (name) => deps[name], AbortController, setTimeout, clearTimeout, ...globals });
  return exports;
}
(async () => {
  let queryText;
  const server = load('lib/lookups.ts', {
    './db': { query: async (text) => {
      queryText = text;
      return [{ value: 15101, First_Lvl: ' Customer A ', Second_Lvl: 'Branch', Third_Lvl: null }, { value: 15102, First_Lvl: 'Customer B' }];
    } },
    './sql': { ident: (name) => `[${name}]` },
    './accountTree': { ACCOUNTS_RECEIVABLE_TYPE_ID: 15 },
  });
  const items = await server.resolveLookup('accountsReceivable');
  assert.ok(queryText.includes('FROM [Acc_Head]'));
  assert.ok(queryText.includes('[Acc_Type_ID] = 15'));
  assert.ok(!queryText.includes('CONCAT_WS'));
  assert.equal(items[0].value, 15101);
  assert.equal(items[0].label, 'Customer A · Branch (15101)');
  assert.equal(items[1].label, 'Customer B (15102)');

  let calls = 0;
  const client = load('lib/client.ts', {}, { fetch: async () => {
    calls++;
    const body = calls === 1 ? { ok: false, error: 'Connection timeout' } : { ok: true, items };
    return { json: async () => body };
  } });
  await assert.rejects(client.fetchLookup('accountsReceivable', true), /Connection timeout/);
  const [first, second] = await Promise.all([client.fetchLookup('accountsReceivable', true), client.fetchLookup('accountsReceivable', true)]);
  assert.equal(first.length, 2);
  assert.equal(second.length, 2);
  assert.equal(calls, 2, 'Concurrent requests share one fetch; failed requests can retry.');
  let updates = 0;
  const unsubscribe = client.subscribeLookupUpdates((kinds) => {
    assert.ok(kinds.includes('accountsReceivable'));
    updates++;
  });
  client.invalidateLookups('customer', 'accountsReceivable', 'accHead');
  await client.fetchLookup('accountsReceivable', true);
  assert.equal(calls, 3, 'Customer changes must invalidate the cached account list.');
  assert.equal(updates, 1);
  unsubscribe();
  client.invalidateLookups('accountsReceivable');
  assert.equal(updates, 1);

  // Simulate a stalled fetch, then a stalled response body, without a real wait.
  for (const stalledBody of [false, true]) {
    let expire;
    let signal;
    let attempts = 0;
    let cleared = false;
    const timeoutClient = load('lib/client.ts', {}, {
      setTimeout: (callback, ms) => { assert.equal(ms, 15000); expire = callback; return 1; },
      clearTimeout: () => { cleared = true; },
      fetch: async (_, options) => {
        signal = options.signal;
        attempts++;
        if (attempts > 1) return { json: async () => ({ ok: true, items }) };
        if (stalledBody) return { json: () => new Promise(() => {}) };
        return new Promise(() => {});
      },
    });
    const stalled = timeoutClient.fetchLookup('accountsReceivable', true);
    expire();
    await assert.rejects(stalled, /within 15 seconds/);
    assert.equal(signal.aborted, true);
    assert.equal(cleared, true);
    const retried = await timeoutClient.fetchLookup('accountsReceivable', true);
    assert.equal(retried.length, 2);
    assert.equal(attempts, 2);
  }
  console.log('Passed Accounts Receivable lookup, shared requests, stalled request/body timeout, abort, and retry checks.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
