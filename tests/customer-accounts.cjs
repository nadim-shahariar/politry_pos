// Run with: node tests/customer-accounts.cjs. All database operations are mocked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const accountColumns = [
  ['Acc_Head_ID', 'numeric', 7], ['Acc_Type_ID', 'tinyint', 3],
  ['First_Lvl', 'varchar', null, 70], ['Second_Lvl', 'varchar', null, 70],
  ['Third_Lvl', 'varchar', null, 70], ['Forth_Lvl', 'varchar', null, 70], ['Fifth_Lvl', 'varchar', null, 70],
  ['OP_Bal', 'money'], ['OP_Date', 'smalldatetime'], ['Active', 'bit'], ['Status', 'varchar', null, 1],
];
const profileColumns = [
  ['Acc_Cus_ID', 'numeric', 7], ['Name', 'varchar', null, 70], ['Address', 'varchar', null, 250],
  ['Phone1', 'varchar', null, 25], ['Phone2', 'varchar', null, 25], ['Phone3', 'varchar', null, 24],
  ['Fax', 'varchar', null, 15], ['Email', 'varchar', null, 35], ['Credit_Limit', 'money'], ['Acc_Emp_ID', 'numeric', 7],
];
function meta(table) {
  return { table, columns: (table === 'Acc_Head' ? accountColumns : profileColumns).map(([name, dataType, precision, maxLength]) => ({
    name, dataType, precision: precision ?? null, maxLength: maxLength ?? null, nullable: true, identity: false,
  })) };
}
function harness({ lastId = 1510100, occupiedAccounts = [], occupiedProfiles = [], account, existingId, accountId,
  employeeExists = true, profileExists = true, failProfile = false } = {}) {
  const calls = [];
  const accounts = new Map(occupiedAccounts.map((id) => [id, { Acc_Head_ID: id, Acc_Type_ID: 3 }]));
  const profiles = new Map(occupiedProfiles.map((id) => [id, { Acc_Cus_ID: id }]));
  if (account) accounts.set(accountId ?? existingId, { Acc_Head_ID: accountId ?? existingId, ...account });
  if (existingId && profileExists) profiles.set(existingId, { Acc_Cus_ID: existingId, Name: 'Old name', Acc_Emp_ID: 1 });
  let committed = 0, rolledBack = 0, begun = 0, savedAccounts, savedProfiles;
  class Transaction {
    async begin(level) {
      assert.equal(level, 'SERIALIZABLE');
      begun++;
      savedAccounts = structuredClone(accounts);
      savedProfiles = structuredClone(profiles);
    }
    async commit() { committed++; }
    async rollback() {
      rolledBack++;
      accounts.clear(); profiles.clear();
      for (const [id, row] of savedAccounts) accounts.set(id, row);
      for (const [id, row] of savedProfiles) profiles.set(id, row);
    }
  }
  class Request {
    constructor(tx) { assert.ok(tx instanceof Transaction); this.params = {}; }
    input(name, value) { this.params[name] = value; }
    async query(text) {
      calls.push({ text, params: { ...this.params } });
      const params = this.params;
      if (/SELECT MAX\(Acc_Head_ID\)/.test(text)) return { recordset: [{ lastId }] };
      if (/SELECT COUNT_BIG/.test(text)) return { recordset: [{ n: profiles.size }] };
      if (/UNION ALL SELECT Acc_Cus_ID/.test(text)) return { recordset: accounts.has(params.id) || profiles.has(params.id) ? [{ id: params.id }] : [] };
      if (/SELECT Acc_Emp_ID/.test(text)) return { recordset: employeeExists ? [{ Acc_Emp_ID: params.id }] : [] };
      if (/SELECT Acc_Cus_ID FROM/.test(text)) return { recordset: profiles.has(params.id) ? [profiles.get(params.id)] : [] };
      if (/SELECT Acc_Type_ID/.test(text)) return { recordset: accounts.has(params.id) ? [accounts.get(params.id)] : [] };
      if (/SELECT \* FROM \[dbo\]\.\[Customer\]/.test(text)) return { recordset: profiles.has(params.id) ? [profiles.get(params.id)] : [] };
      const write = /^(INSERT INTO|UPDATE) \[dbo\]\.\[(Acc_Head|Customer)\]/.exec(text);
      if (write) {
        const table = write[2];
        if (table === 'Customer' && failProfile) throw new Error('Simulated profile insert failure');
        const rows = table === 'Acc_Head' ? accounts : profiles;
        const key = table === 'Acc_Head' ? 'Acc_Head_ID' : 'Acc_Cus_ID';
        if (write[1] === 'INSERT INTO') {
          const columns = /\(([^)]+)\) VALUES/.exec(text)[1].split(',').map((column) => column.trim().replace(/[\[\]]/g, ''));
          const row = Object.fromEntries(columns.map((column, index) => [column, params[`v${index + 1}`]]));
          if (rows.has(Number(row[key]))) throw new Error('Duplicate key');
          rows.set(Number(row[key]), row);
        } else {
          const row = { ...rows.get(params.id) };
          const columns = [...text.matchAll(/\[([^\]]+)\] = @(v\d+)/g)];
          for (const [, column, param] of columns) row[column] = params[param];
          rows.set(params.id, row);
        }
        return { recordset: [] };
      }
      throw new Error(`Unexpected query in test: ${text}`);
    }
  }
  const exports = {};
  const dependencies = {
    mssql: { Transaction, Request, ISOLATION_LEVEL: { SERIALIZABLE: 'SERIALIZABLE' } },
    './db': { getPool: async () => ({}) },
    './meta': { getTableMeta: async (table) => meta(table) },
    './crud': { coerceValue: (_, value) => value === undefined ? undefined : value },
    './sql': { ident: (name) => `[${name}]` },
    './accountTree': { ACCOUNTS_RECEIVABLE_TYPE_ID: 15 },
  };
  const source = ts.transpileModule(fs.readFileSync('lib/customerAccounts.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(source, { exports, require: (name) => dependencies[name] ?? require(name), console, Date, Intl });
  return { save: exports.saveCustomerAccount, calls, accounts, profiles,
    state: () => ({ committed, rolledBack, begun }) };
}
const input = { Name: '  New customer  ', Acc_Emp_ID: 1, Address: 'Address', Phone1: '0123', Credit_Limit: 100,
  Acc_Cus_ID: 3333333, Acc_Head_ID: 3333333, Acc_Type_ID: 3, OP_Bal: 99999, Security_Deposit: 50, Collateral: 25 };
(async () => {
  const created = harness();
  const row = await created.save(input);
  assert.equal(row.Acc_Cus_ID, 1510101);
  assert.equal(row.Name, 'New customer');
  const account = created.accounts.get(row.Acc_Cus_ID);
  assert.equal(account.Acc_Type_ID, 15, 'User-supplied account type must not choose account classification.');
  assert.equal(account.First_Lvl, 'New customer');
  assert.equal(account.OP_Bal, 0);
  assert.equal(account.Active, true);
  assert.equal(created.profiles.get(row.Acc_Cus_ID).Acc_Cus_ID, account.Acc_Head_ID);
  assert.ok(!('Security_Deposit' in row) && !('Collateral' in row), 'Fields absent from the real schema must not be inserted.');
  assert.deepEqual(created.state(), { committed: 1, rolledBack: 0, begun: 1 });
  assert.ok(created.calls[0].text.includes('TABLOCKX, HOLDLOCK'));
  assert.ok(created.calls[1].text.includes('TABLOCKX, HOLDLOCK'));

  const collided = harness({ occupiedAccounts: [1510101], occupiedProfiles: [1510102] });
  assert.equal((await collided.save(input)).Acc_Cus_ID, 1510103, 'Existing account and orphan profile IDs must both be skipped.');

  const failed = harness({ failProfile: true });
  await assert.rejects(failed.save(input), /profile insert failure/);
  assert.equal(failed.accounts.size, 0, 'Profile failure must roll back the newly created account.');
  assert.equal(failed.profiles.size, 0);
  assert.deepEqual(failed.state(), { committed: 0, rolledBack: 1, begun: 1 });

  for (const invalid of [{ ...input, Name: ' ' }, { ...input, Acc_Emp_ID: '' }, { ...input, Acc_Emp_ID: 0 }, { ...input, Name: 'x'.repeat(71) }]) {
    const bad = harness();
    await assert.rejects(bad.save(invalid), /required|employee|at most/);
    assert.equal(bad.state().begun, 0);
  }
  const missingEmployee = harness({ employeeExists: false });
  await assert.rejects(missingEmployee.save(input), /employee no longer exists/);
  assert.equal(missingEmployee.accounts.size, 0);
  assert.equal(missingEmployee.state().rolledBack, 1);

  const exhausted = harness({ lastId: 9999999 });
  await assert.rejects(exhausted.save(input), /No customer account numbers/);
  assert.equal(exhausted.accounts.size, 0);
  assert.equal(exhausted.state().rolledBack, 1);

  const original = { Acc_Type_ID: 15, First_Lvl: 'Receivables group', Second_Lvl: 'Customer region', Third_Lvl: 'Old name',
    Forth_Lvl: null, Fifth_Lvl: null, OP_Bal: 1234.5, OP_Date: '2024-01-01', Active: false, Status: 'F' };
  const edited = harness({ existingId: 1510100, account: original });
  await edited.save({ ...input, Name: 'Changed name' }, 1510100);
  const updatedAccount = edited.accounts.get(1510100);
  assert.equal(updatedAccount.Third_Lvl, 'Changed name');
  for (const field of ['First_Lvl', 'Second_Lvl', 'OP_Bal', 'OP_Date', 'Acc_Type_ID', 'Active', 'Status']) assert.equal(updatedAccount[field], original[field]);
  const accountWrites = edited.calls.filter((call) => call.text.startsWith('UPDATE [dbo].[Acc_Head]'));
  assert.equal(accountWrites.length, 1);
  assert.ok(accountWrites[0].text.includes('[Third_Lvl] = @v1'));
  assert.ok(!accountWrites[0].text.includes('[OP_Bal]'));
  assert.equal(edited.profiles.get(1510100).Name, 'Changed name');

  const unchanged = harness({ existingId: 1510100, account: original });
  await unchanged.save({ ...input, Name: 'Old name', Address: 'Updated address' }, 1510100);
  assert.equal(unchanged.calls.filter((call) => call.text.startsWith('UPDATE [dbo].[Acc_Head]')).length, 0,
    'An unchanged leaf name must not trigger an account update/opening-balance ledger rewrite.');
  assert.equal(unchanged.profiles.get(1510100).Address, 'Updated address');
  const wrongType = harness({ existingId: 1510100, account: { ...original, Acc_Type_ID: 3 } });
  await assert.rejects(wrongType.save(input, 1510100), /different account type/);
  assert.equal(wrongType.state().rolledBack, 1);
  const selectedId = 1510099;
  const linked = harness({ accountId: selectedId, account: original });
  const linkedRow = await linked.save({ ...input, Name: 'Old name' }, undefined, selectedId);
  assert.equal(linkedRow.Acc_Cus_ID, selectedId, 'Explicitly selected existing account must become the customer ID.');
  assert.equal(linked.accounts.size, 1, 'Linking must not create another account.');
  assert.equal(linked.calls.filter((call) => call.text.startsWith('INSERT INTO [dbo].[Acc_Head]')).length, 0);
  assert.equal(linked.calls.filter((call) => call.text.startsWith('UPDATE [dbo].[Acc_Head]')).length, 0);
  assert.equal(linked.profiles.get(selectedId).Name, 'Old name');
  assert.equal(linked.accounts.get(selectedId).OP_Bal, original.OP_Bal);
  assert.deepEqual(linked.state(), { committed: 1, rolledBack: 0, begun: 1 });

  const linkedRenamed = harness({ accountId: selectedId, account: original });
  await linkedRenamed.save({ ...input, Name: 'Renamed linked customer' }, undefined, selectedId);
  const renamedLinkedAccount = linkedRenamed.accounts.get(selectedId);
  assert.equal(renamedLinkedAccount.Third_Lvl, 'Renamed linked customer');
  for (const field of ['First_Lvl', 'Second_Lvl', 'OP_Bal', 'OP_Date', 'Acc_Type_ID', 'Active', 'Status']) assert.equal(renamedLinkedAccount[field], original[field]);
  assert.equal(linkedRenamed.accounts.size, 1);

  const missingSelected = harness();
  await assert.rejects(missingSelected.save(input, undefined, selectedId), /account.*(exist|found)|select/i);
  assert.equal(missingSelected.accounts.size, 0);
  assert.equal(missingSelected.profiles.size, 0);
  assert.equal(missingSelected.state().committed, 0);
  assert.equal(missingSelected.state().rolledBack, 1);

  const wrongSelected = harness({ accountId: selectedId, account: { ...original, Acc_Type_ID: 3 } });
  await assert.rejects(wrongSelected.save(input, undefined, selectedId), /different account type|receivable/i);
  assert.equal(wrongSelected.profiles.size, 0);
  assert.equal(wrongSelected.accounts.get(selectedId).Acc_Type_ID, 3);
  assert.equal(wrongSelected.state().rolledBack, 1);

  const duplicateSelected = harness({ accountId: selectedId, account: original, occupiedProfiles: [selectedId] });
  await assert.rejects(duplicateSelected.save(input, undefined, selectedId), /already|existing.*customer/i);
  assert.equal(duplicateSelected.accounts.get(selectedId).Third_Lvl, original.Third_Lvl);
  assert.equal(duplicateSelected.profiles.size, 1);
  assert.equal(duplicateSelected.state().committed, 0);
  assert.equal(duplicateSelected.state().rolledBack, 1);

  const linkedFailure = harness({ accountId: selectedId, account: original, failProfile: true });
  await assert.rejects(linkedFailure.save({ ...input, Name: 'Attempted rename' }, undefined, selectedId), /profile insert failure/);
  assert.equal(linkedFailure.accounts.size, 1);
  assert.equal(linkedFailure.accounts.get(selectedId).Third_Lvl, original.Third_Lvl, 'Failed profile insert must also roll back an account rename.');
  assert.equal(linkedFailure.profiles.size, 0);
  assert.equal(linkedFailure.state().rolledBack, 1);
  console.log('Passed automatic customer/account creation, explicit account linking, ID/type safety, rollback, capacity, and hierarchy-preserving updates.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
