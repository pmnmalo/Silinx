// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A CPU node's drawing's code (#7645, the maintainer's; its link kept by its open editor: UI cpu-drawing-code): a drawing
// with errors says it has no code yet, as an FPGA's says it has no HDL file. An Explorer 16/32's node runs C alone (its
// board's langs): C++ and MicroPython refused. A C++ node's messages say C++.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { ROOT } from './reactive-lib.mjs';
import { codeName } from '../core/drawing-code.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-cpu-drawing-code-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const TRAFFIC = (() => { const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8')); delete m.generatedFile; return m; })();
const partId = async (name, label) => JSON.parse(await P.readFile(name, 'bench.circ.json')).parts.find((p) => p.label === label).id;

test('#7645 a CPU node\'s drawing with errors: it has no code yet, said (as an FPGA\'s has no HDL file yet)', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pic24', name: 'E1' });
  const bad = structuredClone(TRAFFIC);
  bad.transitions[0].to = 'nowhere';
  const w = await ok('write_file', { project: 'E1', path: 'pic/bad.fsm.json', text: JSON.stringify(bad, null, 2) });
  assert.equal(w.text.split('\n').slice(1).join('\n'), 'WARNING: pic/bad.fsm.json has no C file yet: it has errors: A transition starts or ends at a state that does not exist');
  assert.ok(!(await P.fileTree('E1')).includes('pic/bad.c'));
});

test('#7645 an Explorer 16/32\'s node runs C alone: C++ and MicroPython refused; an Arduino\'s C++ said C++', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pic24', name: 'L1' });
  const pic = await partId('L1', 'pic');
  for (const lang of ['cpp', 'micropython']) {
    const r = await call('edit_circuit', { project: 'L1', path: 'bench.circ.json', operations: [{ op: 'set', id: pic, lang }] });
    assert.equal(r.isError, true, r.text);
    assert.match(r.text, new RegExp(`pic: the Explorer 16/32 runs C, not ${lang === 'cpp' ? 'C\\+\\+' : 'MicroPython'}`));
  }
  await ok('new_project_from_example', { example: 'uart-avr', name: 'L2' });
  await ok('write_file', { project: 'L2', path: 'uno/traffic.fsm.json', text: JSON.stringify(TRAFFIC, null, 2) });
  const e = await ok('edit_circuit', { project: 'L2', path: 'bench.circ.json', operations: [{ op: 'set', id: await partId('L2', 'uno'), lang: 'cpp' }] });
  assert.match(e.text, /uno\/traffic\.fsm\.json: its device's language is C\+\+: its file is now uno\/traffic\.cpp \(uno\/traffic\.c removed\)/);
  assert.deepEqual([codeName('c'), codeName('cpp'), codeName('micropython')], ['C', 'C++', 'MicroPython']);
});
