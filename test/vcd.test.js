// A VCD read back (core/vcd.js, #4699): its timescale, its signals by their scopes' path, their changes (bits, x and z,
// vectors); the simulator's VCD of a design simulated (toVCD) read back as its waves; what is not a VCD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readVcd } from '../core/vcd.js';
import { simulate } from '../core/compile.js';
import { toVCD } from '../core/simulator.js';
import * as V from '../core/values.js';

test('a VCD: its scopes, its signals and their changes, an id shared by two signals', () => {
  const r = readVcd(['$date today $end', '$version x $end', '$timescale 1 ns $end', '$comment two words $end',
    '$scope module top $end', '$var wire 1 ! clk $end', '$var reg 4 " q [3:0] $end', '$scope module sub $end', '$var wire 1 ! c $end',
    '$upscope $end', '$upscope $end', '$enddefinitions $end', '$dumpvars', '0!', 'b0 "', '$end', '#5', '1!', '#10', '0!', 'b1010 "', 'x!', '#15', 'z!', ''].join('\n'));
  assert.equal(r.timescale, '1ns');
  assert.deepEqual([...r.signals.keys()], ['top.clk', 'top.q', 'top.sub.c']);
  assert.deepEqual(r.signals.get('top.clk'), { width: 1, type: 'wire', changes: [0, 0, 5, 1, 10, 0, 10, null, 15, null] });
  assert.deepEqual(r.signals.get('top.q'), { width: 4, type: 'reg', changes: [0, '0', 10, '1010'] });
  assert.deepEqual(r.signals.get('top.sub.c').changes, r.signals.get('top.clk').changes, 'the same id: the same changes');
});

test('the simulator\'s VCD read back: the waves it wrote', () => {
  const sig = (name, w, t, v) => ({ name, t: { kind: 'logic', w }, net: 'wire', wave: { t, v } });
  const a = sig('a', 1, [0, 10, 30], [V.mk(1, 0n), V.mk(1, 1n), V.allX(1)]);
  const b = sig('b', 3, [0, 20], [V.mk(3, 5n), V.mk(3, 2n)]);
  const design = { top: { name: 'tb', ports: [{ name: 'a', sig: a }], signals: [b], children: [] }, signals: [a, b] };
  const r = readVcd(toVCD(design, null, { signals: design.signals }));
  assert.equal(r.timescale, '1ps');
  assert.deepEqual(r.signals.get('tb.a'), { width: 1, type: 'wire', changes: [0, 0, 10, 1, 30, null] });
  assert.deepEqual(r.signals.get('tb.b'), { width: 3, type: 'wire', changes: [0, '101', 20, '10'] });
});

// a value written short extended to w digits as a reader does (IEEE 1800-2017 21.7.2): with 0 when its first digit is 0 or 1, else with it
const extended = (s, w) => s.padStart(w, /^[01]/.test(s) ? '0' : s[0]);

test('#11110 every 4-digit value of 0, 1, x and z read back, extended on the left as the standard says, is the one written; its other leading zeros left out', () => {
  const D = ['0', '1', 'x', 'z'], all = D.flatMap(a => D.flatMap(b => D.flatMap(c => D.map(d => a + b + c + d))));
  const value = s => V.mk(4, BigInt(`0b${s.replace(/x/g, '0').replace(/z/g, '1')}`), BigInt(`0b${s.replace(/1/g, '0').replace(/[xz]/g, '1')}`));
  const sig = { name: 'a', t: { kind: 'logic', w: 4 }, net: 'wire', wave: { t: all.map((_, k) => k), v: all.map(value) } };
  const { changes } = readVcd(toVCD({ top: { name: 'tb', ports: [], signals: [sig], children: [] }, signals: [sig] }, null)).signals.get('tb.a');
  const read = changes.filter((_, k) => k % 2), of = s => read[all.indexOf(s)];
  assert.deepEqual(read.map(s => extended(s, 4)), all);
  assert.deepEqual(['00xx', '0z01', '0011', '0000', '000x', 'x011', '1000'].map(of), ['0xx', '0z01', '11', '0', '0x', 'x011', '1000']);
});

test('not a VCD', () => {
  assert.throws(() => readVcd('hello'), /^Error: not a VCD: 'hello' before \$enddefinitions$/);
  assert.throws(() => readVcd('$timescale 1ps $end'), /^Error: not a VCD: no \$enddefinitions$/);
  assert.throws(() => readVcd('$enddefinitions $end #x'), /^Error: not a VCD time: '#x'$/);
  assert.throws(() => readVcd('$enddefinitions $end ?!'), /^Error: not a VCD value: '\?!'$/);
  assert.deepEqual([...readVcd('$enddefinitions $end').signals], []);
});

const wavesOf = (path, text) => {
  const r = simulate([{ path, lang: path.endsWith('.vhd') ? 'vhdl' : 'verilog', text }], 't', { until: 1e6 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(d => d.message), []);
  const text2 = toVCD(r.design, r.sim);
  return { text: text2, signals: readVcd(text2).signals };
};

test('#11974 a real is written as one, with its own value, in VHDL and in Verilog', () => {
  const vhdl = wavesOf('t.vhd', `entity t is end; architecture a of t is signal r : real := 1.5; signal n : integer := 3; begin
process begin wait for 1 ns; r <= 0.1; n <= 4; wait for 1 ns; r <= -2.5e-3; wait; end process; end;`);
  assert.match(vhdl.text, /^\$var real 64 ! r \$end$/m);
  assert.deepEqual(vhdl.signals.get('t.r'), { width: 64, type: 'real', changes: [0, '1.5', 1000, '0.1', 2000, '-0.0025'] });
  assert.equal(vhdl.signals.get('t.n').type, 'integer');
  const verilog = wavesOf('t.v', '`timescale 1ps/1ps\nmodule t; real r = 1.5; reg [3:0] q = 2; initial begin #1 r = 0.1; q = 3; #1 r = 1.0 / 0.0; end endmodule');
  assert.deepEqual(verilog.signals.get('t.r').changes, [0, '1.5', 1, '0.1', 2, 'inf']);
  assert.deepEqual(verilog.signals.get('t.q'), { width: 4, type: 'reg', changes: [0, '10', 1, '11'] });
});

test('#11974 a Verilog event is written as one, a 1 at each time it is triggered', () => {
  const { signals } = wavesOf('t.v', '`timescale 1ps/1ps\nmodule t; event e, f; initial begin #1 -> e; #2 -> e; -> f; #1 -> e; end endmodule');
  assert.deepEqual(signals.get('t.e'), { width: 1, type: 'event', changes: [1, 1, 3, 1, 4, 1] });
  assert.deepEqual(signals.get('t.f').changes, [3, 1]);
});

test('#11974 a string is read back; the arrays and the records not written are named', () => {
  const { text, signals } = wavesOf('t.vhd', `entity t is end; architecture a of t is type m is array (0 to 1) of bit_vector(3 downto 0); type rc is record a, b : bit; end record;
signal s : string(1 to 2) := "ab"; signal x : m; signal c : rc; begin process begin wait for 1 ns; s <= "c "; wait; end process; end;`);
  assert.deepEqual(signals.get('t.s'), { width: 1, type: 'string', changes: [0, '"ab"', 1000, '"c\\x20"'] });
  assert.match(text, /^\$comment Not written, arrays or records: x, c \$end$/m);
  assert.deepEqual([...signals.keys()], ['t.s']);
});
