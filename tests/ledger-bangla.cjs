const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/ledgerBangla.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsObject });
const tr = exportsObject.ledgerBangla;
assert.equal(tr('Customer Ledger'), 'কাস্টমার লেজার');
assert.equal(tr('Asset/Accounts Receivable/Sumon Saw/Pilkhana'), 'সম্পদ/প্রাপ্য হিসাব/সুমন সও/পিলখানা');
assert.equal(tr('25,500,351.00'), '২৫,৫০০,৩৫১.০০');
assert.equal(tr('To Chicken'), 'প্রতি মুরগি');
assert.equal(tr('Cheque No.'), 'চেক নং');
assert.equal(tr('নাদিম'), 'নাদিম');
assert.ok(!/[A-Za-z]/.test(tr('By Unknown Customer')));
console.log('Passed ledger Bangla labels, customer names, numbers, and existing Bengali checks.');
