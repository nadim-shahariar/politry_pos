// Verify selected-report isolation without opening a browser or printer dialog.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const children = [];
const events = new Map();
let printed = [];
class Input { constructor(value, checked = false) { this.value = value; this.checked = checked; } }
const body = { dataset: {}, appendChild(node) { children.push(node); } };
const document = {
  body,
  createElement() {
    return { child: null, appendChild(node) { this.child = node; }, remove() { const index = children.indexOf(this); if (index >= 0) children.splice(index, 1); } };
  },
};
const window = {
  addEventListener(type, listener) { events.set(type, listener); },
  removeEventListener(type, listener) { if (events.get(type) === listener) events.delete(type); },
  print() { printed.push(children.map((root) => root.child.name)); },
};
function report(name) {
  const sourceInput = new Input('typed value', true);
  const snapshotInput = new Input('', false);
  const snapshot = { name, style: {}, classList: { remove() {} }, querySelectorAll: () => [snapshotInput] };
  return { cloneNode: () => snapshot, querySelectorAll: () => [sourceInput], snapshotInput };
}
const exportsObject = {};
const source = ts.transpileModule(fs.readFileSync('lib/printing.ts', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
vm.runInNewContext(source, { exports: exportsObject, document, window, HTMLInputElement: Input });
const first = report('invoice');
exportsObject.printReport(first);
assert.deepEqual(printed[0], ['invoice']);
assert.equal(body.dataset.printingReport, 'true');
assert.equal(first.snapshotInput.value, 'typed value');
assert.equal(first.snapshotInput.checked, true);
exportsObject.printReport(report('ledger'));
assert.deepEqual(printed[1], ['ledger'], 'Another open preview must not be included.');
assert.equal(children.length, 1);
events.get('afterprint')();
assert.equal(children.length, 0);
assert.equal(body.dataset.printingReport, undefined);
assert.equal(events.size, 0);
window.print = () => { throw new Error('Print unavailable'); };
assert.throws(() => exportsObject.printReport(report('failed')), /Print unavailable/);
assert.equal(children.length, 0);
console.log('Passed selected-report print isolation, live value snapshot, repeated print, and cleanup checks.');
