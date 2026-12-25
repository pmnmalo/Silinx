// The bits of a Verilog net that nothing drives read z in the simulation, beside bits that are driven (#10896): the whole net started at x
// as soon as one of its bits had a driver. A variable's bits that nothing writes stay x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { asText } from '../packages/silinx-fpga/src/synth-open-yosys.js';

const MODS = `module o2(output [1:0] p); assign p = 2'b10; endmodule
module io2(inout [1:0] p); assign p = 2'b10; endmodule
module o4(output [3:0] p); assign p[0] = 1'b1; endmodule
module r4(output reg [3:0] p); initial p[0] = 1'b1; endmodule
`;
/** What `shown` (y) reads at 10 ns. */
function seen(body, shown = ['y']) {
  const sim = new Simulator(elaborate(compile([{ path: 't.sv', lang: 'verilog', text: `${MODS}module tb;\nreg a = 0; reg [1:0] k = 1;\n${body}\ninitial begin #10 ${shown.map(y => `$display("%b", ${y});`).join(' ')} $finish; end\nendmodule` }]), 'tb'), {});
  sim.run(1e9);
  assert.deepEqual(sim.log.filter(l => l.kind === 'warning' || l.kind === 'error'), []);
  const lines = sim.log.map(l => l.text).filter(l => /^[01xz]+$/.test(l));
  return shown.length > 1 ? lines : lines[0];
}

test('#10896 the bits of a net that nothing drives are z, whatever drives the others', () => {
  for (const [body, y] of [
    ['wire [3:0] y; assign y[0] = a;', 'zzz0'],
    ['wire [3:0] y; assign y[0] = a; assign y[3] = ~a;', '1zz0'],
    ['wire [3:0] y; assign {y[3], y[1]} = {a, ~a};', '0z1z'],
    ['wire [3:0] y; assign y[1 +: 2] = 2\'b01;', 'z01z'],
    ['wire [0:3] y; assign y[0:1] = 2\'b01;', '01zz'],
    ['wire [1:0][1:0] y; assign y[1] = 2\'b10;', '10zz'],
    ['wire [3:0] y; o2 u (y[1:0]);', 'zz10'],
    ['wire [3:0] y; o2 u ({y[3], y[0]});', '1zz0'],
    ['wire [3:0] y; io2 u (y[1:0]);', 'zz10'],
    ['wire [3:0] y; io2 u ({y[3], y[0]});', '1zz0'],
    ['wire [3:0] y; o4 u (y);', 'zzz1'],
    ['wire [4:0] n; wire [3:0] y = n[4:1]; o4 u (n[4:1]);', 'zzz1'],
    ['wire [2:0] n; assign n[0] = a; wire y = n[2:1] === 2\'bzz;', '1'],
  ]) assert.equal(seen(body), y, body);
});

test('#10896 a variable\'s bits that nothing writes stay x, and so do the bits that a driver of a moving place may take', () => {
  for (const [body, y] of [
    ['logic [3:0] y; assign y[0] = 1\'b1;', 'xxx1'],
    ['wire [3:0] y; r4 u (y);', 'xxx1'],
    ['wire [3:0] y; assign y[k] = a;', 'xx0x'],
    ['wire [3:0] y;', 'zzzz'],
  ]) assert.equal(seen(body), y, body);
});

test('#10896 a driven bit is x until its driver has a value', () => {
  assert.equal(seen('wire [3:0] y; reg u; assign y[1] = u;'), 'zzxz');
});

// (an independent reference: Yosys folds the same expression of the constant 4'bzz10, by its own four-state arithmetic)
test('#10896 a net driven in part read by logic: its z read as x by the operators, as Yosys works them out on the constant', { timeout: 120000 }, async () => {
  const exprs = ['~n', "n & 4'b0101", "n | 4'b0101", "n ^ 4'b0011", '{3\'b0, &n}', '{3\'b0, |n}', '{3\'b0, ^n}', "n + 4'd1", "{3'b0, n == 4'b0010}", "{3'b0, n[1:0] == 2'b10}",
    "{3'b0, n === 4'bzz10}", "n[1] ? 4'b1001 : 4'b0", "n[3] ? 4'b1001 : 4'b1000", '{n[0], n[3:1]}', 'n << 1', "{3'b0, !n}", "{3'b0, n && 1'b0}"];
  const text = `module r();\nlocalparam [3:0] n = 4'bzz10;\n${exprs.map((e, k) => `(* keep *) wire [3:0] y${k}; assign y${k} = ${e};`).join('\n')}\nendmodule\n`;
  const out = await yosysNode(['-q', '-p', 'read_verilog -sv r.v; proc; opt_expr -keepdc; write_json r.json'], { 'r.v': text }, () => {});
  const r = JSON.parse(asText(out['r.json'])).modules.r;
  assert.deepEqual(Object.keys(r.cells), [], 'all folded');
  const reference = exprs.map((_, k) => [...r.netnames[`y${k}`].bits].reverse().join(''));
  assert.deepEqual(seen(`wire [3:0] n; assign n[0] = a; assign n[1] = ~a;\n${exprs.map((e, k) => `wire [3:0] y${k}; assign y${k} = ${e};`).join('\n')}`, exprs.map((_, k) => `y${k}`)), reference);
  assert.equal(reference[0], 'xx01');
});
