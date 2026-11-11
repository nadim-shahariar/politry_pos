const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const nodes = ['Ali', 'Anwar', 'Karim'].map((label, index) => ({ key: `a${index}`, label, head: { Acc_Head_ID: index + 1 }, children: [] }));
const states = [new Set(), [], [], new Set(), '', 'a0', false, null];
let cursor = 0, chosen, closed = 0;
const refs = []; let refCursor = 0;
const react = { ...React, useState(initial) { const index = cursor++; return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }]; }, useMemo: fn => fn(), useEffect() {}, useRef(value) { const index = refCursor++; return refs[index] ??= { current: value }; } };
const output = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/ui/AccountPickerDialog.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports: output, require(name) {
  if (name === 'react') return react;
  if (name === '@/lib/client') return {};
  if (name === '@/lib/accountTree') return { buildAccountTree: () => ({ key: 'root', children: nodes }) };
  return require(name);
}, Date });
function render() { cursor = 0; refCursor = 0; return output.default({ open: true, keyboardSelect: true, onSelect: node => { chosen = node; }, onClose: () => { closed++; } }); }
function find(node, role) { if (!node || typeof node !== 'object') return; if (node.props?.role === role) return node; for (const child of React.Children.toArray(node.props?.children)) { const result = find(child, role); if (result) return result; } }
function key(value) { const list = find(render(), 'listbox'); list.props.onKeyDown({ key: value, nativeEvent: {}, preventDefault() {}, stopPropagation() {} }); }
key('k'); assert.equal(states[5], 'a2');
key('ArrowUp'); assert.equal(states[5], 'a1');
key('ArrowDown'); assert.equal(states[5], 'a2');
key('ArrowDown'); assert.equal(states[5], 'a2');
key('Home'); assert.equal(states[5], 'a0');
key('a'); assert.equal(states[5], 'a1');
key('a'); assert.equal(states[5], 'a0');
key('ArrowDown'); key('k'); key('a'); assert.equal(states[5], 'a2');
key('Enter'); assert.equal(chosen.label, 'Karim'); assert.equal(closed, 1);
console.log('Passed direct typing, repeated initials, name prefixes, arrow navigation, boundaries, and Enter selection.');
