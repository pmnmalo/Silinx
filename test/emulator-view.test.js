// core/emulator-view.js (#6812): the Board Emulator's signals by their name from the top, the scope's choices (each
// one-bit signal, each bit of a vector, its bit in the value by its range's direction, VHDL's led(0), Verilog's led[0]);
// a module's view in the project's description: checked, changed in part, an empty one dropped, resolved against the
// design (names no longer in it); core/scope.js waveTrace's bit of a vector.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, elaborate } from '../core/compile.js';
import { signalName, watchChoices, scopeChoices, emulatorViewError, withEmulatorView, emulatorViewOf, resolveEmulatorView } from '../core/emulator-view.js';
import { waveTrace } from '../core/scope.js';
import { generateCircuit } from '../core/circuit-hdl.js';

// the breadboard example's circuit (breadboard-circuit's bench, #8041), its VHDL as the editor generates it
const BENCH_MODEL = JSON.parse(fs.readFileSync(new URL('../examples/breadboard-circuit/bench/bench.circ.json', import.meta.url), 'utf8'));
const BREADBOARD = elaborate(compile([{ path: 'bench.vhd', text: generateCircuit(BENCH_MODEL, 'vhdl', { source: 'bench.circ.json' }).code }]), 'bench');
const VHDL = elaborate(compile([{ path: 'v.vhd', text: `library ieee; use ieee.std_logic_1164.all;
entity v is port (a : in std_logic_vector(0 to 2); y : out std_logic_vector(3 downto 2)); end v;
architecture rtl of v is begin y <= a(0) & a(2); end rtl;` }]), 'v');
const VERILOG = elaborate(compile([{ path: 'w.v', text: 'module w(input [0:1] a, output [1:0] y, output z); assign y = a; assign z = a[0]; endmodule' }]), 'w');
const names = (d) => scopeChoices(d).map((c) => `${c.name}:${c.bit}`);

test('signals by their name from the top: the Watch\'s, its whole path kept', () => {
  assert.equal(signalName({ path: 'bench.u_u1.q' }, 'bench'), 'u_u1.q');
  assert.equal(signalName({ path: 'other.q' }, 'bench'), 'other.q');
  assert.equal(signalName({ name: 'x' }, 'top'), 'x');
  const w = watchChoices(BREADBOARD);
  assert.deepEqual(w.slice(0, 5).map((c) => c.name), ['clk', 'btn', 'sw', 'led', 'n1']);
  assert.deepEqual(w.find((c) => c.name === 'u_u1.q').full, 'bench.u_u1.q');
  assert.equal(w.length, BREADBOARD.signals.filter((s) => !Array.isArray(s.init) && s.t?.kind !== 'str').length);
});

test('the scope\'s choices: one-bit signals, each bit of a vector by its range (downto, to), VHDL ( ) and Verilog [ ]', () => {
  const bb = scopeChoices(BREADBOARD);
  assert.deepEqual(bb.slice(0, 11).map((c) => `${c.name}:${c.bit}`), ['clk:0', 'btn:0', 'sw:0', 'led(7):7', 'led(6):6', 'led(5):5', 'led(4):4', 'led(3):3', 'led(2):2', 'led(1):1', 'led(0):0']);
  assert.equal(bb.find((c) => c.name === 'led(0)').full, 'bench.led(0)');
  // (an ascending range: its leftmost element the value's top bit)
  assert.deepEqual(names(VHDL), ['a(0):2', 'a(1):1', 'a(2):0', 'y(3):1', 'y(2):0']);
  assert.deepEqual(names(VERILOG), ['a[0]:1', 'a[1]:0', 'y[1]:1', 'y[0]:0', 'z:0']);
});

test('a waveform\'s bit of a vector as the scope\'s trace (waveTrace\'s bit)', () => {
  const V = (v, x = 0n) => ({ v, x });
  const wave = { t: [0, 1000, 2000], v: [V(0b01n), V(0b10n), V(0b01n, 0b01n)] };
  assert.deepEqual(waveTrace(wave, 0, 3.3, 0).v, [3.3, 0, NaN]);
  assert.deepEqual(waveTrace(wave, 0, 3.3, 1).v, [0, 3.3, 0]);
  assert.deepEqual(waveTrace(wave, 0).v, waveTrace(wave, 0, 3.3, 0).v);
});

test('a module\'s view: checked; changed in part; a channel cleared; an empty one dropped; resolved against the design', () => {
  assert.equal(emulatorViewError({ watch: ['led'], scope: { ch1: 'led(0)', ch2: null, tdiv: 1e-6, mode: 'single' } }), null);
  assert.equal(emulatorViewError([]), 'an object { watch, scope }');
  assert.equal(emulatorViewError({ zoom: 2 }), 'zoom: not a setting of the emulator (watch, scope)');
  assert.equal(emulatorViewError({ watch: ['led', ''] }), 'watch: a list of signal names (led, u_u1.q)');
  assert.equal(emulatorViewError({ watch: Array.from({ length: 65 }, (_, i) => `s${i}`) }), 'watch: at most 64 signals');
  assert.equal(emulatorViewError({ scope: { vdiv: 3 } }), 'scope.vdiv: a scale of 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5 V a division');
  assert.equal(emulatorViewError({ scope: { ch2: '' } }), 'scope.ch2: a one-bit signal\'s name (led(0), tick), or null');
  assert.equal(emulatorViewError({ scope: 'x' }), 'scope: an object { ch1, ch2, tdiv, vdiv, vdiv2, on1, on2, pos1, pos2, source, level, edge, mode }');
  let pj = { name: 'p', top: 'bench' };
  pj = withEmulatorView(pj, 'bench', { watch: ['led', 'gone'], scope: { ch1: 'n5', ch2: 'led(9)', source: '2' } });
  assert.deepEqual(pj.emulator, { bench: { watch: ['led', 'gone'], scope: { ch1: 'n5', ch2: 'led(9)', source: 2 } } });
  pj = withEmulatorView(pj, 'bench', { scope: { ch2: null, level: 2 } });
  assert.deepEqual(emulatorViewOf(pj, 'bench'), { watch: ['led', 'gone'], scope: { ch1: 'n5', source: 2, level: 2 } });
  const r = resolveEmulatorView(emulatorViewOf(withEmulatorView(pj, 'bench', { scope: { ch2: 'led(9)' } }), 'bench'), BREADBOARD);
  assert.deepEqual([r.watch.map((c) => c.name), r.ch.map((c) => c?.name ?? null), r.missing], [['led'], ['n5', null], ['gone', 'led(9)']]);
  pj = withEmulatorView(withEmulatorView(pj, 'bench', { watch: [] }), 'bench', { scope: { ch1: null } });
  assert.deepEqual(pj.emulator.bench, { scope: { source: 2, level: 2 } });
  assert.deepEqual(withEmulatorView({ name: 'p', emulator: { m: { watch: ['a'] } } }, 'm', { watch: [] }), { name: 'p' });
  assert.deepEqual(emulatorViewOf({}, 'm'), {});
});

test('#11325 a view kept before a VHDL block\'s signals had its label: found when the name is one signal\'s, else missing', () => {
  const of = (body) => elaborate(compile([{ path: 'b.vhd', text: `library ieee; use ieee.std_logic_1164.all;
entity b is port (c : in std_logic_vector(1 downto 0)); end; architecture a of b is begin ${body} end;` }]), 'b');
  const B = (l) => `${l}: block signal t : std_logic_vector(1 downto 0); begin t <= c; end block;`;
  const at = (d) => { const r = resolveEmulatorView({ watch: ['t', 'c'], scope: { ch1: 't(1)', ch2: 'c(0)' } }, d); return [r.watch.map((x) => x.name), r.ch.map((x) => x && [x.name, x.bit]), r.missing]; };
  assert.deepEqual(at(of(B('b1'))), [['b1.t', 'c'], [['b1.t(1)', 1], ['c(0)', 0]], []]);
  assert.deepEqual(at(of(B('b1') + B('b2'))), [['c'], [null, ['c(0)', 0]], ['t', 't(1)']]);
});
