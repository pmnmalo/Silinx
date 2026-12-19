// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The MCP's side of #8644: the Processes' View C Model (#1530) as related_view { view: 'c' }: a module's C model, the
// one core/c-model.js cModelOf writes for the interface, with its console line; the module of an HDL source (its only
// one, the one named as the file, or the one given) or of a drawing's HDL file; nothing written; the refusals, said as
// the interface says them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled, NOTE } from './mcp-label.js';
import { cModelOf } from '../core/c-model.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-c-model-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
// (a view holds the source's names: labelled, as every related view, #4174)
const label = (rel) => { const content = `the view of ${rel}, which holds its names and text`; return { untrusted: { content, nonce: 'N', note: NOTE(content) } }; };
const no = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); return r.text; };

const ANDG = 'module andg(input a, input b, output y); assign y = a & b; endmodule\n';
const CNT = 'module cnt(input clk, input rst, output reg [3:0] q); always @(posedge clk) if (rst) q <= 0; else q <= q + 1; endmodule\n';
const TWO = 'module inv(input a, output y); assign y = ~a; endmodule\nmodule buf1(input a, output y); assign y = a; endmodule\n';
const machine = {
  name: 'me', lang: 'verilog', inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'z', width: 1, default: '0' }],
  states: [{ id: 'a', name: 'A', x: 0, y: 0 }, { id: 'b', name: 'B', x: 0, y: 0, outputs: { z: '1' } }],
  transitions: [{ id: 't1', from: 'a', to: 'b', cond: 'go' }, { id: 't2', from: 'b', to: 'a', cond: 'go' }], initial: 'a',
};

test('#8644 related_view c: a module\'s C model, as View C Model writes it, its console line first; nothing written', async () => {
  const pj = 'cmodel';
  await ok('new_project', { name: pj });
  await ok('write_file', { project: pj, path: 'xc3s250e/src/andg.v', text: ANDG });
  await ok('write_file', { project: pj, path: 'xc3s250e/src/cnt.v', text: CNT });
  const sources = [{ path: 'xc3s250e/src/andg.v', lang: 'verilog', text: ANDG }, { path: 'xc3s250e/src/cnt.v', lang: 'verilog', text: CNT }];
  const a = await cModelOf(sources, 'andg');
  assert.deepEqual(await call('related_view', { project: pj, path: 'xc3s250e/src/andg.v', view: 'c' }), { isError: false, text: `The C model of 'andg': combinational.\n\n${a.text}`,
    data: { project: pj, path: 'xc3s250e/src/andg.v', view: 'c', module: 'andg', name: 'andg_model.c', clock: null, text: a.text, ...label('xc3s250e/src/andg.v') } });
  const c = await ok('related_view', { project: pj, path: 'xc3s250e/src/cnt.v', view: 'c' });
  assert.equal(c.text.split('\n')[0], 'The C model of \'cnt\': sequential, cnt_step a rising edge of clk.');
  assert.deepEqual({ ...c.data, text: undefined }, { project: pj, path: 'xc3s250e/src/cnt.v', view: 'c', module: 'cnt', name: 'cnt_model.c', clock: 'clk', text: undefined, ...label('xc3s250e/src/cnt.v') });
  assert.equal(c.data.text, (await cModelOf(sources, 'cnt')).text);
  assert.ok(!(await ok('project_info', { project: pj })).text.includes('_model.c'));
  // (a file of two modules: the one given)
  await ok('write_file', { project: pj, path: 'xc3s250e/src/gates.v', text: TWO });
  assert.equal((await ok('related_view', { project: pj, path: 'xc3s250e/src/gates.v', view: 'c', module: 'buf1' })).data.name, 'buf1_model.c');
  // (a drawing: its HDL file's module)
  await ok('write_file', { project: pj, path: 'xc3s250e/src/me.fsm.json', text: JSON.stringify(machine, null, 2) });
  const f = await ok('related_view', { project: pj, path: 'xc3s250e/src/me.fsm.json', view: 'c' });
  assert.equal(f.text.split('\n')[0], 'The C model of \'me\': sequential, me_step a rising edge of clk.');
  assert.equal(f.data.module, 'me');
});

test('#8644 related_view c refused: a module that does not elaborate, what a C model cannot hold, no module, which module, not a source', async () => {
  const pj = 'cmodel-no';
  await ok('new_project', { name: pj });
  await ok('write_file', { project: pj, path: 'src/bad.v', text: 'module bad(input a, output y); assign y = nope; endmodule\n' });
  assert.equal(await no('related_view', { project: pj, path: 'src/bad.v', view: 'c' }), 'related_view: \'bad\' does not elaborate: correct it first.');
  await ok('write_file', { project: pj, path: 'src/neg.v', text: 'module neg(input clk, input d, output reg q); always @(negedge clk) q <= d; endmodule\n' });
  assert.equal(await no('related_view', { project: pj, path: 'src/neg.v', view: 'c' }), 'related_view: the C model of \'neg\': a falling edge of \'clk\': only rising edges are modelled (line 1, src/neg.v)');
  await ok('write_file', { project: pj, path: 'src/gates.v', text: TWO });
  assert.equal(await no('related_view', { project: pj, path: 'src/gates.v', view: 'c' }), 'related_view: src/gates.v holds inv, buf1: give module');
  assert.equal(await no('related_view', { project: pj, path: 'src/gates.v', view: 'c', module: 'nand9' }), 'related_view: no module \'nand9\' in src/gates.v: inv, buf1');
  await ok('write_file', { project: pj, path: 'notes.txt', text: 'hello\n' });
  assert.equal(await no('related_view', { project: pj, path: 'notes.txt', view: 'c' }), 'related_view: notes.txt: an HDL source (.vhd, .v) or a drawing has a C model');
  assert.equal(await no('related_view', { project: pj, path: 'src/none.v', view: 'c' }), `related_view: no file 'src/none.v' in the project '${pj}'`);
});
