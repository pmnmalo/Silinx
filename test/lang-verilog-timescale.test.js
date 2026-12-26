// A `timescale holds for the modules after it, until another one (IEEE 1364-2005 19.8, #11116): several in a file, in an
// `include, one after a module.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sim } from './lang-util.js';
import { compile } from '../core/compile.js';

const lines = src => sim(src).log.filter(l => l.kind === 'print').map(l => `${l.time} ${l.text}`);
const scales = r => Object.fromEntries(r.units.filter(u => u.kind === 'module' || u.kind === 'package').map(u => [u.name, u.timescale ? `${u.timescale.unit}/${u.timescale.precision}` : null]));

test('#11116 the issue\'s case: each module\'s delays in its own unit', () => {
  assert.deepEqual(lines('`timescale 1us/1ns\nmodule tb; a u(); initial #2 $display("tb"); endmodule\n`timescale 1ns/100ps\nmodule a; initial #30 $display("a"); endmodule'), ['30000 a', '2000000 tb']);
});

test('#11116 a module before the first `timescale has none (1 ns), one after it and after another module has it', () => {
  assert.deepEqual(lines('module tb; a u(); b v(); initial #2 $display("tb"); endmodule\n`timescale 10ns/1ns\nmodule a; initial #3 $display("a"); endmodule\nmodule b; initial #4 $display("b"); endmodule'), ['2000 tb', '30000 a', '40000 b']);
});

test('#11116 an `include\'s holds in it and after it; a module of it before its own keeps the one of the file that includes it; a package', async () => {
  const { parse } = await import('../packages/silinx-hdl/src/verilog/parser.js');
  const include = name => ({ 'i.vh': 'module i1; endmodule\n`timescale 1ps/1ps\nmodule i2; endmodule\n' })[name] ?? null;
  const r = parse('module m0; endmodule\n`timescale 1us/1ns\npackage p; endpackage\nmodule m1; endmodule\n`include "i.vh"\nmodule m2; endmodule\n`timescale 1ns/1ps\nmodule m3; endmodule', 't.sv', { include });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(scales(r), { m0: null, p: '1000000/1000', m1: '1000000/1000', i1: '1000000/1000', i2: '1/1', m2: '1/1', m3: '1000/1' });
});

test('#11116 a `timescale in a branch not taken does not count; a bad one is an error and changes nothing', () => {
  assert.deepEqual(lines('`timescale 1ns/1ps\n`ifdef NO\n`timescale 1us/1us\n`endif\nmodule tb; initial #5 $display("tb"); endmodule'), ['5000 tb']);
  assert.deepEqual(compile([{ path: 't.v', lang: 'verilog', text: '`timescale 1xs/1ps\nmodule tb; endmodule' }]).errors.map(e => e.message), ['bad `timescale']);
});
