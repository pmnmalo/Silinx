// The block a kept value is written in has only what the value depends on (#11928): Yosys said the warnings of the rest twice, once for each of the
// process's two blocks. The text's slice alone, then processes through Yosys to the netlist, against the simulator, with their exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { sliceOf } from '../packages/silinx-hdl/src/synth-slice.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const lines = (...x) => x.map(l => `${l}\n`).join('');

test('#11928 a block\'s slice: what the variable depends on, its conditions and flags, in order; the rest left out', () => {
  assert.equal(sliceOf(lines('v = a;', 'w = b;', 'x = v;'), 'v'), lines('v = a;'));
  assert.equal(sliceOf(lines('t = b;', 'if (c) begin', '  v = t;', '  w = a;', 'end else begin', '  w = b;', 'end'), 'v'), lines('t = b;', 'if (c) begin', '  v = t;', 'end else begin', 'end'));
  assert.equal(sliceOf(lines('ret = 0;', 'if (c) begin', '  ret = 1;', 'end', 'if (!ret) begin', '  v = a;', 'end', 'if (!ret) begin', '  w = a;', 'end'), 'v'),
    lines('ret = 0;', 'if (c) begin', '  ret = 1;', 'end', 'if (!ret) begin', '  v = a;', 'end'));
  // (a loop whose variable it needs, one that it does not; a value that comes round)
  assert.equal(sliceOf(lines('for (i = 0; (i < 4); i = i + 1) begin', '  w = i;', 'end', 'for (j = 0; (j < 4); j = j + 1) begin', '  w = j;', 'end', 'v = i;'), 'v'), lines('for (i = 0; (i < 4); i = i + 1) begin', 'end', 'v = i;'));
  assert.equal(sliceOf(lines('v = x;', 'x = y;', 'y = a;', 'z = a;'), 'v'), lines('v = x;', 'x = y;', 'y = a;'));
  // (an index is read; a part's name, a concatenation's each; an if and its else in lines of their own)
  assert.equal(sliceOf(lines('k = a;', 'v[k] = b;', '{v[0], x} <= c;', 'if (p) v[1] = d;', 'else v[2] = e;', 'if (q) w = d;', 'else w = e;'), 'v'),
    lines('k = a;', 'v[k] = b;', '{v[0], x} <= c;', 'if (p) v[1] = d;', 'else v[2] = e;'));
  assert.equal(sliceOf(lines('case (s)', "  2'h0: begin", '    v = a;', '    w = a;', '  end', '  default: begin', '    w = b;', '  end', 'endcase', 'case (s)', '  default: begin', '    w = b;', '  end', 'endcase'), 'v'),
    lines('case (s)', "  2'h0: begin", '    v = a;', '  end', '  default: begin', '  end', 'endcase'));
  // (a choice with nothing left stays: the next one would take its values)
  assert.equal(sliceOf(lines('casez (s)', "  2'b1?: begin", '    w = a;', '  end', "  2'b?1: begin", '    v = a;', '  end', 'endcase'), 'v'), lines('casez (s)', "  2'b1?: begin", '  end', "  2'b?1: begin", '    v = a;', '  end', 'endcase'));
  assert.equal(sliceOf(lines('\\q+1 = a;', 'w = \\q+1 ;', 'z = b;'), '\\q+1 '), lines('\\q+1 = a;'));
});

test('#11928 a block with a function\'s call, or a line of another form, is left whole', () => {
  for (const text of [lines('w = f(a);', 'v = b;'), lines('w = \\f+1 (a);', 'v = b;'), lines('$display(a);', 'v = b;'), lines('v = b;', 'while (c) begin', '  w = a;', 'end'), lines('if (c) begin', '  v = b;')]) assert.equal(sliceOf(text, 'v'), text);
  assert.equal(sliceOf(lines("w = $signed(32'(a));", 'v = b;'), 'v'), lines('v = b;'));   // (a cast is no function)
});

const LOOPS = 'task automatic p(); integer i, j; if (v) v = c & d; for (i = 1; i >= 0; i = i - 1) begin if (b) continue; for (j = 1; j >= 0; j = j - 1) begin end if (i == 1) begin break; end end endtask';
const latch = w => /Latch inferred for signal `\\t\.\\(.+?)' from/.exec(w)?.[1].trim() ?? w.trim();

test('#11928 a process with a kept value and a loop it does not need says each warning once', { timeout: 120000 }, async () => {
  const text = `module t (input a, b, c, d, output logic w, z);\nlogic v;\n${LOOPS}\nalways @(a, b, c, d) begin p(); w = v; z = a; end\nendmodule\n`;
  const r = await diffSynth({ name: 't', sources: [{ path: 't.sv', lang: 'verilog', text }], top: 't', sim: { cycles: 200 }, seed: 1 });
  assert.deepEqual([r.status, r.reason ?? null], ['pass', null]);
  const said = r.warnings.map(latch);
  assert.deepEqual(said.filter(x => !/logic loop/.test(x)), ['v', 'p0_p1_v1']);
  assert.equal(said.filter(x => /logic loop/.test(x)).length, 33);   // (the same as in one block: 65 with the loop in both)
});

test('#11928 a casez whose choices overlap, one with nothing for the kept value: the circuit is the simulation\'s', { timeout: 120000 }, async () => {
  const text = "module t (input a, b, input [1:0] s, output reg w, z); reg v; always @* begin z = b; casez (s) 2'b1?: z = a; 2'b?1: v = a; default: z = ~a; endcase w = v; end endmodule";
  const r = await diffSynth({ name: 't', sources: [{ path: 't.sv', lang: 'verilog', text }], top: 't', sim: { cycles: 300 }, seed: 1 });
  assert.deepEqual([r.status, r.reason ?? null, r.warnings.map(latch), r.cells.LDCE], ['pass', null, ['v'], 1]);
});

test('#11928 the kept value\'s block has its own statements alone, in VHDL too, and the circuit is the simulation\'s', { timeout: 120000 }, async () => {
  const source = { path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b, c : in std_logic; w, z : out std_logic); end;
architecture x of t is begin
process (all) variable v, u : std_logic; begin
  u := '0'; for i in 0 to 3 loop u := u xor a; end loop;
  if c = '1' then v := a and b; end if; w <= v; z <= u xor v;
end process; end;
` };
  const text = toVerilog(designOf([source], 't')).text, own = text.slice(text.indexOf('keeps'));
  assert.ok(!/\bfor \(/.test(own) && /\bif \(/.test(own), own);
  const r = await diffSynth({ name: 't', sources: [source], top: 't', sim: { cycles: 200 }, seed: 1 });
  assert.deepEqual([r.status, r.reason ?? null, r.warnings.length, r.cells.LDCE], ['pass', null, 1, 1]);
});
