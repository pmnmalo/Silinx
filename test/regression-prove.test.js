// A regression's proof (#8704, core/regression-prove.js): a formal item's check by Verify's functions in the real Yosys,
// the MCP's and the interface's alike: an equivalence proved, one that differs (its message Verify's), the module's
// assertions, a state diagram's property proved and one that fails, a property of a module with no drawing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { proveCheck } from '../core/regression-prove.js';
import { generateFsm } from '../core/fsm-hdl.js';

const CNT = `module cnt (input clk, rst, en, output reg [3:0] q = 0);
  always @(posedge clk) if (rst) q <= 0; else if (en) q <= q + 1;
endmodule
`;
const REF = top => `module cnt_ref (input clk, rst, en, output [3:0] q);
  reg [3:0] c = 0;
  assign q = c;
  always @(posedge clk) if (rst) c <= 0; else if (en) c <= ${top === 15 ? 'c + 1' : `(c == ${top}) ? 0 : c + 1`};
endmodule
`;
const ASSERTED = `module sat8 (input clk, rst, en, output reg [3:0] q = 0);
  always @(posedge clk) if (rst) q <= 0; else if (en && q != 8) q <= q + 1;
  always @(posedge clk) assert (q <= 8);
endmodule
`;
// A -go-> B -> A; D never entered
const FSM = { version: 1, kind: 'fsm', name: 'ab', lang: 'verilog', clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, encoding: 'binary', style: '3process',
  inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'x', width: 1, default: '0' }],
  states: [{ id: 's1', name: 'A', x: 0, y: 0, outputs: { x: '1' } }, { id: 's2', name: 'B', x: 200, y: 0, outputs: {} }, { id: 's3', name: 'D', x: 200, y: 200, outputs: {} }],
  transitions: [{ id: 't1', from: 's1', to: 's2', cond: 'go' }, { id: 't2', from: 's2', to: 's1', cond: '' }, { id: 't3', from: 's3', to: 's1', cond: '' }], initial: 's1' };
const g = generateFsm(FSM, 'verilog');
const src = (path, text) => ({ path, lang: 'verilog', text, role: 'design' });
const proof = (module, p) => ({ kind: 'proof', module, proof: p, items: ['x'] });
const drawingOf = m => { if (m === 'ab') return FSM; throw new Error(`'${m}' is not the module of a state diagram or an ASM chart of the project`); };
const prove = (c, srcs) => proveCheck(c, { srcs, run: yosysNode, drawingOf });

test('#8704 an equivalence: proved; a difference, Verify\'s message', async () => {
  assert.deepEqual(await prove(proof('cnt', { proof: 'equivalence', reference: 'cnt_ref' }), [src('src/cnt.v', CNT), src('sim/cnt_ref.v', REF(15))]), { status: 'proved', messages: [] });
  assert.deepEqual(await prove(proof('cnt', { proof: 'equivalence', reference: 'cnt_ref' }), [src('src/cnt.v', CNT), src('sim/cnt_ref.v', REF(9))]),
    { status: 'failed', messages: ['ERROR:Verify - \'cnt\' differs from its reference \'cnt_ref\' at clock cycle 11: q = 1010, the reference\'s q = 0000.'] });
});

test('#8704 the module\'s assertions; a property of its state diagram; no drawing', async () => {
  const a = await prove(proof('sat8', { proof: 'assertions' }), [src('src/sat8.v', ASSERTED)]);
  assert.equal(a.status, 'proved', JSON.stringify(a));
  const srcs = [src(`src/${g.filename}`, g.code)];
  assert.deepEqual(await prove(proof('ab', { proof: 'property', property: 'never', state: 'D' }), srcs), { status: 'proved', messages: [] });
  assert.deepEqual(await prove(proof('ab', { proof: 'property', property: 'never', state: 'B' }), srcs), { status: 'failed', messages: ['ERROR:Verify - \'ab\' reaches state B at clock cycle 2.'] });
  await assert.rejects(prove(proof('cnt', { proof: 'property', property: 'never', state: 'B' }), srcs), /'cnt' is not the module of a state diagram/);
});
