const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('scripts/repair-invoice-postings.cjs', 'utf8').replace('main().catch(', 'globalThis.done = main().catch(');
const invoice = 'SI26-11-0402';
async function run({ apply = false, brokenRebuild = false, unsafe = false, correct = false } = {}) {
  const header = { S_Inv_ID: invoice, Acc_Cus_ID: 1510086, G_Total: 11439 };
  const line = { S_Inv_ID: invoice, Acc_Item_Sales_ID: 5120025, Godown_ID: 1, Qty: 73.8, Sales_Price: 155, Product_Discount: 0 };
  let ledger = [{ Acc_Head_ID: 1510086, DR: correct ? 11439 : 22878, CR: 0 }, { Acc_Head_ID: 5120025, DR: 0, CR: 11439 }];
  if (!correct) ledger.push({ Acc_Head_ID: 5120025, DR: 0, CR: unsafe ? 100 : 11439 });
  let details = [line], stock = [{ Issue_Qty_Packs: 73.8 }, { Issue_Qty_Packs: 73.8 }];
  let snapshot, commits = 0, rollbacks = 0, backups = 0, writes = 0;
  class Transaction {
    async begin() { snapshot = structuredClone({ ledger, details, stock }); }
    async commit() { commits++; }
    async rollback() { ({ ledger, details, stock } = snapshot); rollbacks++; }
  }
  class Request {
    input() { return this; }
    async query(text) {
      if (text.includes('sys.columns')) return { recordsets: [[header], details, ledger, stock, Object.keys(line).map(name => ({ name }))] };
      if (text.startsWith('DELETE')) { assert.equal(backups, 1, 'Back up before deleting any rows.'); writes++; details = []; ledger = []; stock = []; return {}; }
      if (text.startsWith('INSERT')) { writes++; details = [structuredClone(line)]; stock = [{ Issue_Qty_Packs: 73.8 }]; ledger = [{ Acc_Head_ID: 1510086, DR: brokenRebuild ? 22878 : 11439, CR: 0 }, { Acc_Head_ID: 5120025, DR: 0, CR: 11439 }]; return {}; }
      return { recordsets: [ledger, stock, details] };
    }
  }
  class Pool { async connect() { return this; } async close() {} }
  const processMock = { argv: ['node', 'repair', invoice, ...(apply ? ['--apply'] : [])], env: { DB_SERVER: '127.0.0.1', DB_USER: 'test', DB_PASSWORD: 'test', DB_NAME: 'test' }, cwd: () => '/test' };
  const context = { process: processMock, console: { log() {}, error() {} }, require(name) {
    if (name === 'node:fs') return { mkdirSync() {}, writeFileSync(file, text, options) { assert.equal(JSON.parse(text).ledger.length, 3); assert.equal(options.mode, 0o600); backups++; } };
    if (name === '@next/env') return { loadEnvConfig() {} };
    if (name === 'mssql') return { ConnectionPool: Pool, Transaction, Request, VarChar: () => {}, ISOLATION_LEVEL: { SERIALIZABLE: 1 } };
    return require(name);
  } };
  vm.runInNewContext(source, context);
  await context.done;
  return { commits, rollbacks, backups, writes, exitCode: processMock.exitCode, ledger, details };
}
(async () => {
  const dry = await run(); assert.equal(dry.writes, 0); assert.equal(dry.backups, 0); assert.equal(dry.rollbacks, 1);
  const applied = await run({ apply: true }); assert.equal(applied.commits, 1); assert.equal(applied.backups, 1); assert.equal(applied.ledger[0].DR, 11439); assert.equal(applied.details[0].Qty, 73.8);
  const broken = await run({ apply: true, brokenRebuild: true }); assert.equal(broken.commits, 0); assert.equal(broken.rollbacks, 1); assert.equal(broken.ledger[0].DR, 22878); assert.equal(broken.exitCode, 1);
  const unsafe = await run({ apply: true, unsafe: true }); assert.equal(unsafe.writes, 0); assert.equal(unsafe.exitCode, 1);
  const correct = await run({ apply: true, correct: true }); assert.equal(correct.writes, 0); assert.equal(correct.commits, 0);
  console.log('Passed repair dry-run, backup-before-write, source preservation, rollback, ambiguity rejection and repeat-run checks.');
})().catch(error => { console.error(error); process.exitCode = 1; });
