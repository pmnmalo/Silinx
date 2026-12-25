// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The MCP's side of #8643: a part package's (.silinx-part.json) Check and Try it, as the Part editor's toolbar does them
// (core/part-try.js): check_drawing's Check Part (its draft's problems, a state machine's or a module's deeper check);
// try_it's, the part run alone, every input at 0 first, each step's inputs set and its outputs read; the refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { draftProblems } from '../core/part-edit.js';
import { partCheck } from '../core/part-try.js';

// (here, not in a before: two of a file's top level start together, and the next one's calls need the workspace, #10624)
const tmp = await scratchEnv('silinx-mcp-part-try-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const no = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); return r.text; };
const fixture = (f) => JSON.parse(fs.readFileSync(new URL(`./fixtures/parts/${f}`, import.meta.url), 'utf8'));
const MAJ = 'parts/maj3.silinx-part.json', TOG = 'parts/toggle.silinx-part.json';

before(async () => {
  await ok('new_project', { name: 'parts' });
  await ok('write_file', { project: 'parts', path: MAJ, text: JSON.stringify(fixture('maj3.silinx-part.json'), null, 2) });
  await ok('write_file', { project: 'parts', path: TOG, text: JSON.stringify(fixture('toggle.silinx-part.json'), null, 2) });
});

test('#8643 check_drawing of a part package: Check Part, as its editor\'s Check; its errors and warnings', async () => {
  assert.deepEqual(await call('check_drawing', { project: 'parts', file: MAJ }), { isError: false, text: 'Process "Check Part" of maj3.silinx-part.json completed successfully.',
    data: { project: 'parts', file: MAJ, ok: true, errors: [], warnings: [] } });
  assert.equal((await ok('check_drawing', { project: 'parts', file: TOG })).text, 'Process "Check Part" of toggle.silinx-part.json completed successfully.');
  // (a draft's error: an output pin with no name; its draftProblems')
  const bad = fixture('maj3.silinx-part.json');
  bad.pins[4].name = '';
  await ok('write_file', { project: 'parts', path: 'parts/bad.silinx-part.json', text: JSON.stringify(bad) });
  const want = draftProblems(bad).filter((d) => d.severity === 'error');
  assert.ok(want.length);
  const r = await ok('check_drawing', { project: 'parts', file: 'parts/bad.silinx-part.json' });
  assert.deepEqual(r.data.errors.map((e) => e.message), want.map((d) => d.message));
  assert.equal(r.text.split('\n').at(-1), `Process "Check Part" of bad.silinx-part.json failed (${want.length} error(s), ${draftProblems(bad).filter((d) => d.severity === 'warning').length} warning(s)).`);
  // (a module's deeper check: its HDL that does not compile, the error the editor adds after the draft's)
  const hdl = { ...fixture('maj3.silinx-part.json'), id: 'majv', behaviour: { kind: 'hdl', delay: 20, language: 'verilog', module: 'majv', source: 'module majv(input A, input B, input C, output Y); assign Y = nope; endmodule\n' } };
  const deep = await partCheck(hdl);
  assert.equal(deep.at(-1).severity, 'error');
  await ok('write_file', { project: 'parts', path: 'parts/majv.silinx-part.json', text: JSON.stringify(hdl) });
  assert.deepEqual((await ok('check_drawing', { project: 'parts', file: 'parts/majv.silinx-part.json' })).data.errors.map((e) => e.message), deep.filter((d) => d.severity === 'error').map((d) => d.message));
});

test('#8643 try_it of a part package: its Try it, the inputs at 0 then set step by step, its outputs', async () => {
  assert.deepEqual(await call('try_it', { project: 'parts', file: MAJ, cycles: [{}, { A: 1 }, { B: '1' }, { a: 0 }, { C: 1, B: 0 }] }), { isError: false,
    text: ['Try it: maj3.silinx-part.json, 5 step(s)', 'Step 1: A=0  B=0  C=0 → Y=0', 'Step 2: A=1  B=0  C=0 → Y=0', 'Step 3: A=1  B=1  C=0 → Y=1',
      'Step 4: A=0  B=1  C=0 → Y=0', 'Step 5: A=0  B=0  C=1 → Y=0'].join('\n'),
    data: { project: 'parts', file: MAJ, kind: 'part', steps: [
      { inputs: { A: '0', B: '0', C: '0' }, outputs: { Y: '0' } }, { inputs: { A: '1', B: '0', C: '0' }, outputs: { Y: '0' } }, { inputs: { A: '1', B: '1', C: '0' }, outputs: { Y: '1' } },
      { inputs: { A: '0', B: '1', C: '0' }, outputs: { Y: '0' } }, { inputs: { A: '0', B: '0', C: '1' }, outputs: { Y: '0' } }] } });
  // (a state machine: its clock's rising edges toggle Q while T is 1)
  const t = await ok('try_it', { project: 'parts', file: TOG, cycles: [{ RST: 1 }, { CLK: 1 }, { RST: 0, CLK: 0, T: 1 }, { CLK: 1 }, { CLK: 0 }, { CLK: 1 }] });
  assert.deepEqual(t.data.steps.map((s) => s.outputs.Q), ['0', '0', '0', '1', '1', '0']);
});

test('#8643 try_it of a part package refused: a part with Check\'s error, an input not there, a level not 0 or 1, no cycles, ngspice', async () => {
  assert.match(await no('try_it', { project: 'parts', file: 'parts/bad.silinx-part.json', cycles: [{}] }), /^try_it: bad\.silinx-part\.json: it cannot be tried: \S/);
  assert.equal(await no('try_it', { project: 'parts', file: MAJ, cycles: [{ A: 1 }, { D: 1 }] }), 'try_it: cycles[1]: \'D\' is not an input of maj3.silinx-part.json (A, B, C)');
  assert.equal(await no('try_it', { project: 'parts', file: MAJ, cycles: [{ A: 2 }] }), 'try_it: cycles[0].A: 0 or 1');
  assert.equal(await no('try_it', { project: 'parts', file: MAJ }), 'try_it: cycles: a drawing\'s inputs, one object per clock cycle (a circuit\'s per step)');
  assert.equal(await no('try_it', { project: 'parts', file: MAJ, cycles: [{}], ngspice: true }), 'try_it: ngspice: a circuit\'s');
  assert.equal(await no('try_it', { project: 'parts', file: 'parts/none.silinx-part.json', cycles: [{}] }), 'try_it: no part \'parts/none.silinx-part.json\' in the project \'parts\'');
  assert.equal(await no('check_drawing', { project: 'parts', file: 'notes.txt' }), 'check_drawing: \'notes.txt\' is not an ASM chart, a state diagram, a Petri net, a circuit, a register map, a schematic or a part (.asm.json, .fsm.json, .pn.json, .circ.json, .regs.json, .sch.json, .silinx-part.json)');
});
