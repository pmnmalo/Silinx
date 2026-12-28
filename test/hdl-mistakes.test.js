// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Mistakes in HDL answered with what is wrong, never with a JavaScript error (#11414, found by the robustness audit, #11260):
// a built-in function called without an argument it needs, in VHDL and in Verilog; a character that is no std_logic value in a
// constant; a number wider than the limit; a port in a package; the range of a slice, which is legal; a power worked out at its
// result's width, against BigInt's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../packages/silinx-hdl/src/values.js';

const vhdl = (body, decl = '') => `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity t is end t;
architecture a of t is
  signal s : std_logic_vector(7 downto 0) := x"A5"; signal u : unsigned(7 downto 0) := x"0F"; signal n : integer := 0; signal b : boolean;
  ${decl}
begin
  ${body}
end a;
`;
const said = (lang, text) => {
  const lib = compile([{ path: lang === 'vhdl' ? 't.vhd' : 't.v', lang, text }]);
  if (lib.errors.length) return lib.errors.map(e => `${e.line}: ${e.message}`);
  return elaborate(lib, 't').diags.filter(d => d.severity === 'error').map(d => `${d.line}: ${d.message}`);
};
const thrown = (lang, text) => { try { return said(lang, text); } catch (e) { return [`thrown: ${e.message}`]; } };

test('#11414 VHDL: a built-in function without an argument it needs, at its line', () => {
  for (const f of ['to_unsigned', 'to_signed', 'resize', 'shift_left', 'shift_right', 'rotate_left', 'rotate_right', 'std_match', 'minimum', 'maximum'])
    for (const args of ['u', 'u, open']) assert.deepEqual(thrown('vhdl', vhdl(`u <= ${f}(${args});`)), [`9: missing argument 2 in call to '${f}'`], `${f}(${args})`);
  // (with both: nothing said)
  for (const f of ['to_unsigned(3, 8)', 'resize(u, 8)', 'shift_left(u, 1)', 'rotate_right(u, 2)', 'maximum(u, u)']) assert.deepEqual(thrown('vhdl', vhdl(`u <= ${f};`)), [], f);
});

test('#11414 Verilog: a system function without an argument it needs, at its line', () => {
  const at = f => thrown('verilog', `module t;\n  reg [7:0] a = 5;\n  integer n;\n  initial n = ${f};\nendmodule\n`);
  for (const f of ['$signed', '$unsigned', '$clog2', '$bits', '$countones', '$onehot', '$isunknown', '$itor', '$rtoi', '$size', '$left', '$high', '$realtobits', '$bitstoreal'])
    assert.deepEqual(at(`${f}()`), [`4: missing argument 1 in call to '${f}'`]);
  assert.deepEqual(at('$countbits(a)'), ["4: missing argument 2 in call to '$countbits'"]);
  for (const f of ['$signed(a)', '$clog2(a)', "$countbits(a, 1'b1)", '$size(a)']) assert.deepEqual(at(f), [], f);
});

test('#11414 VHDL: a mistake in the body of a function or a procedure is told, called with a constant first and a signal after', () => {
  const f = 'function f(x : integer) return integer is begin return nosuch; end f; signal m : integer := 0;';
  const p = body => `process is variable k : integer := 0; procedure q(x : integer) is begin nosuch := x; end q; begin ${body} wait; end process;`;
  for (const [body, decl] of [['n <= f(1); m <= f(n);', f], ['m <= f(n); n <= f(1);', f], [p('q(1); q(k); q(2);'), ''], [p('q(k); q(1);'), '']]) {
    const e = thrown('vhdl', vhdl(body, decl));
    assert.ok(e.length > 0 && e.every(m => /^\d+: .*'nosuch'/.test(m)), `${body}: ${e}`);
  }
  // (and one with no mistake, both ways)
  assert.deepEqual(thrown('vhdl', vhdl('n <= f(1); m <= f(n);', f.replace('nosuch', 'x + 1'))), []);
});

test('#11414 VHDL: a return with no value in a function, with one in a procedure', () => {
  const f = 'function f(x : integer) return integer is begin return; end f; signal m : integer := 0;';
  for (const body of ['n <= f(1);', 'n <= f(m);']) assert.deepEqual(thrown('vhdl', vhdl(body, f)), ["7: a return of function 'f' has no value"], body);
  const q = v => `process is procedure q(x : integer) is begin return${v}; end q; begin q(1); wait; end process;`;
  assert.deepEqual(thrown('vhdl', vhdl(q(' 1'))), ["9: procedure 'q' returns no value"]);
  assert.deepEqual(thrown('vhdl', vhdl(q(''))), []);
});

test('#11414 an attribute without its argument; a Verilog value alone, r[0];', () => {
  for (const at of ['image', 'value', 'pos', 'val', 'succ', 'pred', 'leftof', 'rightof'])
    assert.deepEqual(thrown('vhdl', vhdl(`n <= integer'${at};`)), [`9: missing argument 1 in call to 'integer'${at}'`]);
  assert.deepEqual(thrown('vhdl', vhdl("n <= integer'succ(3);")), []);
  const lib = text => compile([{ path: 't.v', lang: 'verilog', text }]);
  for (const s of ['r[0];', 'r[3:0];']) {
    const l = lib(`module t;\n  reg [7:0] r;\n  initial begin\n    ${s}\n    r = 1;\n  end\nendmodule\n`);
    assert.deepEqual(l.errors.map(e => `${e.line}: ${e.message}`), ['4: expected a call']);
    assert.deepEqual(elaborate(l, 't').diags, []);   // (the rest of the module still elaborates)
  }
});

test("#11414 a character that is no std_logic value in a constant is said so", () => {
  assert.deepEqual(thrown('vhdl', vhdl('', "signal w : std_logic_vector(3 downto 0) := (others => '2');")), ["7: '2' is not a std_logic value"]);
  assert.deepEqual(thrown('vhdl', vhdl('', "signal w : std_logic_vector(3 downto 0) := (0 => 'a', others => '0');")), ["7: 'a' is not a std_logic value"]);
  assert.deepEqual(thrown('vhdl', vhdl('', "signal w : std_logic_vector(3 downto 0) := (0 => 'H', others => '-');")), []);
});

test('#11414 a number wider than the limit, a port in a package: an error at its place, the rest of the file read', () => {
  assert.deepEqual(thrown('verilog', "module t;\n  wire [7:0] a = 1000000000'd1;\n  wire b = ;\nendmodule\n").map(m => m.slice(0, 80)),
    ['2: the number is 1000000000 bits wide, more than the limit of 16777216 bits', "3: unexpected ';' in expression"]);
  assert.deepEqual(thrown('verilog', "module t;\n  wire [7:0] a = 16777216'd1;\nendmodule\n"), []);
  assert.deepEqual(thrown('verilog', 'package p;\n  input clk;\n  parameter N = 3;\nendpackage\nmodule t;\nendmodule\n'), ['2: a package has no ports: they are declared in a module']);
});

test("#11414 the range of a slice: a loop over it runs over its bits", () => {
  const d = elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: vhdl("process variable k : integer := 0; begin for i in s(6 downto 4)'range loop k := k + i; end loop; n <= k; wait; end process;") }]), 't');
  assert.deepEqual(d.diags, []);
  const sim = new Simulator(d);
  sim.start(); sim.run(1000);
  assert.equal(V.toNum(d.signals.find(x => x.name.split('.').pop() === 'n').val), 15);
});

test('#11414 a power, at its result\'s width: the same as BigInt\'s whole one, and a huge exponent at once', () => {
  let seed = 1;
  const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 2000; i++) {
    const w = 1 + rnd(70), s = rnd(2) === 1, e = rnd(60), a = V.mk(w, BigInt.asUintN(w, BigInt(rnd(2147483646)) * BigInt(rnd(2147483646))), 0n, s);
    assert.equal(V.pow(a, V.fromInt(e), w, s).v, BigInt.asUintN(w, V.toBig(a) ** BigInt(e)), `${V.toBig(a)} ** ${e}, ${w} bits`);
  }
  const t0 = performance.now();
  assert.equal(V.pow(V.fromInt(2), V.fromInt(2 ** 30), 32, true).v, 0n);
  assert.equal(V.pow(V.fromInt(3), V.fromInt(2147483647), 32, true).v, 2863311531n);
  assert.ok(performance.now() - t0 < 1000);
});
