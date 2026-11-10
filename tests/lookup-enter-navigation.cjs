const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
let states = [], cursor = 0, value = '', advanced = 0, prevented = 0;
const jsx = (type, props) => ({ type, props });
const react = {
  useState(initial) {
    const index = cursor++;
    if (!(index in states)) states[index] = initial;
    return [states[index], next => { states[index] = typeof next === 'function' ? next(states[index]) : next; }];
  },
  useEffect() {},
};
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/ui/LookupSelect.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText, { exports: exportsObject, require(name) {
  if (name === 'react') return react;
  if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
  if (name === '@/lib/client') return {};
  throw new Error(name);
} });
function render(enhanced = true) {
  cursor = 0;
  const tree = exportsObject.default({ kind: 'accountsReceivable', value,
    options: [{ value: 1510001, label: 'Customer A' }, { value: 1510002, label: 'Customer B' }],
    onChange(next) { value = next; }, onEnterNext: enhanced ? () => { advanced++; } : undefined });
  return tree.props.children[0];
}
function enter(select, extra = {}) {
  select.props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: false },
    currentTarget: { value }, preventDefault() { prevented++; }, stopPropagation() {}, ...extra });
}
let select = render();
assert.equal(select.props.size, undefined);
enter(select, { repeat: true });
assert.equal(render().props.size, undefined);
enter(render());
assert.equal(render().props.size, 8, 'First Enter opens the account selection list.');
enter(render());
assert.equal(advanced, 0, 'An empty selection cannot advance.');
render().props.onChange({ target: { value: '1510002' } });
enter(render());
assert.equal(value, '1510002');
assert.equal(advanced, 1, 'Confirming a selected customer advances exactly once.');
assert.equal(render().props.size, undefined);
enter(render());
enter(render(), { key: 'Escape' });
assert.equal(render().props.size, undefined);
assert.equal(advanced, 1, 'Escape closes the list without advancing.');
const before = prevented;
enter(render(false));
assert.equal(prevented, before, 'Unrelated lookup controls keep native keyboard behavior.');
console.log('Passed Enter-open, selected-customer confirmation, blank selection, repeat protection, Escape and ordinary lookup behavior.');
