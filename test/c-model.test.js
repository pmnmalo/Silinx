// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// core/c-model.js (#8644): View C Model's module (#1530), the interface's and the MCP's related_view's: a module's C model
// from the project's HDL sources (its test benches left out), the console's messages, and its refusals: a module that
// does not elaborate, and what core/hdl-c.js cannot model (hdlToCSafe's message).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cModelOf } from '../core/c-model.js';
import { hdlToCSafe } from '../core/hdl-c.js';
import { compile, elaborate } from '../core/compile.js';
import { loadPrimitives, primitiveSources } from '../core/unisim-lazy.js';

const v = (path, text, role) => ({ path, lang: 'verilog', text, ...(role ? { role } : {}) });
const andg = v('src/andg.v', 'module andg(input a, input b, output y); assign y = a & b; endmodule\n');
const cnt = v('src/cnt.v', 'module cnt(input clk, input rst, output reg [3:0] q); always @(posedge clk) if (rst) q <= 0; else q <= q + 1; endmodule\n');
const tb = v('sim/tb.v', 'module tb; reg a, b; wire y; andg u(.a(a), .b(b), .y(y)); initial begin a = 0; b = 1; end endmodule\n', 'sim');

test('#8644 cModelOf: a combinational and a sequential module, their C as hdlToCSafe writes it; the messages', async () => {
  await loadPrimitives();
  const want = (srcs, mod) => hdlToCSafe(elaborate(compile([...primitiveSources(srcs), ...srcs]), mod)).text;
  const a = await cModelOf([andg, cnt, tb], 'andg');
  assert.deepEqual(a, { ok: true, text: want([andg, cnt], 'andg'), name: 'andg_model.c', top: 'andg', clock: null, message: 'The C model of \'andg\': combinational.' });
  assert.match(a.text, /andg_eval/);
  const c = await cModelOf([andg, cnt], 'cnt');
  assert.deepEqual({ ...c, text: undefined }, { ok: true, text: undefined, name: 'cnt_model.c', top: 'cnt', clock: 'clk', message: 'The C model of \'cnt\': sequential, cnt_step a rising edge of clk.' });
  assert.match(c.text, /cnt_step/);
  // (a VHDL module)
  const vh = { path: 'src/inv.vhd', lang: 'vhdl', text: 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (a : in std_logic; y : out std_logic); end inv;\narchitecture rtl of inv is begin y <= not a; end rtl;\n' };
  assert.equal((await cModelOf([vh], 'inv')).message, 'The C model of \'inv\': combinational.');
});

test('#8644 cModelOf refused: a module not there, one with errors, a test bench\'s (left out), what a C model cannot hold', async () => {
  assert.deepEqual(await cModelOf([andg], 'nosuch'), { ok: false, elaboration: true, error: '\'nosuch\' does not elaborate: correct it first.' });
  assert.deepEqual(await cModelOf([v('src/bad.v', 'module bad(input a, output y); assign y = nope; endmodule\n')], 'bad'), { ok: false, elaboration: true, error: '\'bad\' does not elaborate: correct it first.' });
  assert.deepEqual(await cModelOf([andg, tb], 'tb'), { ok: false, elaboration: true, error: '\'tb\' does not elaborate: correct it first.' });
  const neg = v('src/neg.v', 'module neg(input clk, input d, output reg q); always @(negedge clk) q <= d; endmodule\n');
  assert.deepEqual(await cModelOf([neg], 'neg'), { ok: false, elaboration: false, error: 'the C model of \'neg\': a falling edge of \'clk\': only rising edges are modelled (line 1, src/neg.v)' });
});
