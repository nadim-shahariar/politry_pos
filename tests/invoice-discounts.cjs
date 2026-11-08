const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/discounts.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: exportsObject });
const { getLineAmounts, getDiscountPercent } = exportsObject;
assert.equal(getLineAmounts(10, 200, '5%').discount, 100);
assert.equal(getLineAmounts(10, 200, '5%').net, 1900);
assert.equal(getLineAmounts(20, 200, '5%').discount, 200);
assert.equal(getDiscountPercent(10, 200, 100), '5');
assert.equal(getDiscountPercent(10, 200, '7.5%'), '7.5');
assert.equal(getLineAmounts(10, 200, 100).discount, 100, 'Saved currency discounts retain their value.');
assert.throws(() => getLineAmounts(10, 200, '101%'));
assert.throws(() => getLineAmounts(10, 200, '-1%'));
console.log('Passed percentage calculation, quantity changes, saved discount display, and invalid percentage checks.');
