const assert = require('node:assert/strict');
const { planPostingRepair } = require('../scripts/lib/posting-repair-plan.cjs');
const source = { kind: 'cash', headers: [{ Acc_Dr_ID: 1110001, Amount: 100 }],
  details: [{ Acc_Cr_ID: 1510001, Amount: 60 }, { Acc_Cr_ID: 1510002, Amount: 40 }], stock: [],
  ledger: [{ Acc_Head_ID: 1110001, DR: 200, CR: 0 },
    { Acc_Head_ID: 1510001, DR: 0, CR: 60 }, { Acc_Head_ID: 1510002, DR: 0, CR: 40 },
    { Acc_Head_ID: 1510001, DR: 0, CR: 60 }, { Acc_Head_ID: 1510002, DR: 0, CR: 40 }] };
assert.equal(planPostingRepair(source).factor, 2);
const changed = structuredClone(source);
changed.ledger[4].Acc_Head_ID = 1510003;
assert.throws(() => planPostingRepair(changed), /receivable/);
changed.creditAccounts = [1510003];
assert.equal(planPostingRepair(changed).action, 'rebuild-cash-postings');
const missing = structuredClone(changed); missing.details[1].Acc_Cr_ID = 1510004;
missing.creditAccounts.push(1510002);
assert.throws(() => planPostingRepair(missing), /missing/);
const wrong = structuredClone(source); wrong.ledger[1].CR++;
assert.throws(() => planPostingRepair(wrong), /totals/);
const correct = structuredClone(source); correct.ledger = correct.ledger.slice(0, 3); correct.ledger[0].DR = 100;
assert.equal(planPostingRepair(correct).action, 'none');
const orphan = { kind: 'invoice', headers: [], details: [], ledger: [{ DR: 50, CR: 0 }, { DR: 0, CR: 50 }], stock: [{}] };
assert.equal(planPostingRepair(orphan).action, 'remove-orphan-postings');
assert.equal(planPostingRepair({ ...orphan, ledger: [], stock: [] }).action, 'none');
assert.throws(() => planPostingRepair({ ...orphan, details: [{}] }), /manual review/);
assert.throws(() => planPostingRepair({ ...orphan, ledger: [{ DR: 1 }] }), /unbalanced/);
console.log('Passed exact duplication, corrected receivable accounts, source matching, orphan cleanup, ambiguity rejection and repeat-run checks.');
