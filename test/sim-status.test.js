// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The state of a test bench's last run (#11307, core/sim-status.js): the files it uses (its hierarchy's, those included,
// the data files it reads, its DPI's C), out of date when one changed, went or came; its words; a device's files; the
// kept file read back, anything else in it none. In VHDL and in Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../core/sim-status.js';
import { BENCH_RUN, simKey, simBenchLines } from '../core/sim-hierarchy.js';
import { partPins } from '../core/circuit-parts.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

const V = [
  { path: 'a/src/g.v', lang: 'verilog', text: '`include "d.vh"\nmodule g(input a, output y); assign y = ~a; endmodule\n' },
  { path: 'a/src/d.vh', lang: 'verilog', text: '`define D 1\n' },
  { path: 'a/src/other.v', lang: 'verilog', text: 'module other(input a); endmodule\n' },
  { path: 'a/sim/tb.v', lang: 'verilog', text: 'module tb; reg [7:0] m [0:1]; reg a = 0; wire y; g uut(a, y); initial $readmemh("m.hex", m); endmodule\n' }];
const VHD = [
  { path: 'a/src/g.vhd', lang: 'vhdl', text: 'library ieee; use ieee.std_logic_1164.all;\nuse work.p.all;\nentity g is port(a : in std_logic; y : out std_logic); end;\narchitecture r of g is begin y <= not a; end;\n' },
  { path: 'a/src/p.vhd', lang: 'vhdl', text: 'package p is constant N : integer := 1; end package;\n' },
  { path: 'a/src/other.vhd', lang: 'vhdl', text: 'entity other is end;\narchitecture r of other is begin end;\n' },
  { path: 'a/sim/tb.vhd', lang: 'vhdl', text: 'library ieee; use ieee.std_logic_1164.all;\nentity tb is end;\narchitecture t of tb is signal a, y : std_logic := \'0\'; begin uut: entity work.g port map(a, y); end;\n' }];

test('#11307 the sources a test bench uses: its hierarchy\'s, included and packages, no other; its own file though it does not compile', () => {
  assert.deepEqual(M.usedSources(compile(V), 'tb', V, 'a/sim/tb.v'), ['a/sim/tb.v', 'a/src/d.vh', 'a/src/g.v']);
  assert.deepEqual(M.usedSources(compile(VHD), 'tb', VHD, 'a/sim/tb.vhd'), ['a/sim/tb.vhd', 'a/src/g.vhd', 'a/src/p.vhd']);
  const bad = [{ path: 'sim/bad.v', lang: 'verilog', text: 'module bad; wire ' }];
  assert.deepEqual(M.usedSources(compile(bad), 'nothere', bad, 'sim/bad.v'), ['sim/bad.v']);
});

test('#11307 the data files a run reads: by the path, by the name alone, one there is not', () => {
  const files = new Map([['a/src/m.hex', '0a\n0b\n'], ['a/src/unread.hex', 'ff\n']]);
  const w = M.watchReads(files), d = elaborate(compile(V), 'tb');
  new Simulator(d, { files: w.files }).run(1000);
  assert.deepEqual([...w.reads], ['a/src/m.hex']);
  const none = M.watchReads(new Map());
  assert.equal(none.files.get('x.mem'), undefined);
  assert.deepEqual([...none.reads], ['x.mem']);
  assert.deepEqual([[...w.files.keys()].length, w.files.get('a/src/m.hex')], [2, '0a\n0b\n']);
  assert.deepEqual(M.dpiFiles(['import "DPI-C" function int f();'], ['c/f.c', 'c/f.h', 'build/x.c', 'a.v']), ['c/f.c', 'c/f.h']);
  assert.deepEqual(M.dpiFiles(['module tb; endmodule'], ['c/f.c']), []);
});

test('#11307 out of date: a source or a data file changed, gone or new; not another file; its state and what its tip says', () => {
  const texts = { 'a.v': '1', 'b.v': '2', 'm.hex': '3' }, textOf = p => texts[p];
  const run = M.madeRun({ failed: false, at: 1e6, finished: false, sources: M.hashes(['a.v', 'b.v'], textOf), data: M.hashes(['m.hex', 'no.hex'], textOf) });
  const now = (o, used = ['a.v', 'b.v']) => M.changedSince(run, { used, textOf: p => ({ ...texts, ...o })[p] });
  assert.equal(now({ 'c.v': 'any' }), null);
  assert.equal(now({ 'b.v': '2 ' }), 'b.v');
  assert.equal(now({}, ['a.v']), 'b.v');
  assert.equal(now({}, ['a.v', 'b.v', 'c.v']), 'c.v');
  assert.equal(now({ 'm.hex': undefined }), 'm.hex');
  assert.equal(now({ 'no.hex': '' }), 'no.hex');
  assert.deepEqual([M.runState(run), M.runState(run, 'b.v')], ['ok', 'stale']);
  assert.equal(M.simTip(run), 'Done: no errors up to 1 us, not finished');
  assert.equal(M.simTip(run, 'b.v'), 'Out of date: b.v changed since its last run');
  assert.equal(M.simTip(M.madeRun({ at: 160e3, finished: true })), 'Done: finished at 160 ns, no errors');
  assert.equal(M.simTip(M.madeRun({ failed: true, at: 0 })), 'Failed (run to 0 ns)');
  assert.equal(M.simTip(M.madeRun({ failed: true })), 'Failed: it did not start');
  assert.equal(M.simTip(M.madeRun({ at: 100e9 })), 'Done: no errors up to 100 ms, not finished');
});

test('#11307 the files a device of the bench uses: an FPGA\'s module\'s and its constraints, a program\'s folder and the Library\'s; the bench\'s, its stimulus', () => {
  const files = ['bench.circ.json', 'b.stim.json', 'f/src/g.v', 'f/src/d.fsm.json', 'f/constraints/f.ucf', 'f/sim/tb.v', 'u/main.c', 'u/sim/x.txt', 'lib/util.c', 'lib/src/h.v', 'build/u.hex', 'u/build/u.hex'];
  const f = { id: 'f', module: 'g' }, u = { id: 'u' }, used = (place, m) => (place === 'f' ? ['f/src/g.v'] : [`src/${m}.v`]);
  assert.deepEqual(M.systemFiles({ nodes: [f], files, used, extra: ['bench.circ.json', 'gone.json'] }), ['bench.circ.json', 'f/constraints/f.ucf', 'f/src/g.v']);
  assert.deepEqual(M.systemFiles({ nodes: [u, f], files, used, extra: ['bench.circ.json', 'b.stim.json'] }), ['b.stim.json', 'bench.circ.json', 'f/constraints/f.ucf', 'f/src/g.v', 'lib/util.c', 'u/main.c']);
  // (the bench's chips' modules when its circuit runs: every device)
  assert.deepEqual([[f], [f, u]].map(nodes => M.systemFiles({ nodes, all: [f, u], files, used, chips: ['chip'] }).includes('src/chip.v')), [false, true]);
  assert.deepEqual(M.benchModules('{"parts":[{"type":"module:chip"},{"type":"74xx00"},{"type":"module:chip"}]}'), ['chip']);
  assert.deepEqual([M.benchModules('{'), M.benchModules(undefined)], [[], []]);
});

test('#11307 a bench\'s file: a move, a rerouted wire or cable, a colour, a description change nothing; a connection, a setting, a cable\'s end do', () => {
  const doc = { format: 'silinx-circuit', name: 'b', parts: [{ id: 'S1', type: 'clock', x: 0, y: 0, hz: 2, label: 'a' }, { id: 'D1', type: 'led', x: 20, y: 0, label: 'q' }, { id: 'D3', type: 'led', x: 0, y: 20 }], wires: [], cables: [{ id: 'c1', a: 'u.Serial', b: 'f.uart' }] };
  const pins = p => partPins(p).map(q => [q.x, q.y]);
  // (a wire from the clock to the LED, by their pins' places, by way of `via`)
  const wired = (d, via = [], k = 0) => ({ ...d, wires: [{ id: 'w1', points: [pins(d.parts[0])[0], ...via, pins(d.parts[1])[k]], color: 'blue' }] });
  const h = d => M.hashes(['bench.circ.json'], () => JSON.stringify(d))['bench.circ.json'], was = h(wired(doc));
  const part = (i, o) => ({ ...doc, parts: doc.parts.map((p, k) => (k === i ? { ...p, ...o } : p)) });
  const same = { moved: wired(part(1, { x: 40, y: 9 })), turned: wired(part(1, { rot: 1 })), rerouted: wired(doc, [[5, 9], [9, 9]]), 'a colour': wired(part(1, { color: 'green' })), 'a description': { ...wired(doc), description: 'x' },
    'its wire\'s colour': { ...wired(doc), wires: wired(doc).wires.map(w => ({ ...w, id: 'w7', color: 'red' })) }, 'a cable rerouted': { ...wired(doc), cables: [{ ...doc.cables[0], bend: [3, 4] }] },
    'a breadboard': { ...wired(doc), parts: [...doc.parts, { id: 'BB1', type: 'breadboard-half', x: 100, y: 100 }] } };
  for (const [what, d] of Object.entries(same)) assert.equal(h(d), was, what);
  const other = { 'no wire': doc, 'another pin': wired(doc, [], 1), 'a setting': wired(part(0, { hz: 3 })), 'a label': wired(part(1, { label: 'z' })), 'a part more': { ...wired(doc), parts: [...doc.parts, { id: 'D2', type: 'led', x: 60, y: 0 }] },
    'a cable gone': { ...wired(doc), cables: [] }, 'its end': { ...wired(doc), cables: [{ ...doc.cables[0], b: 'g.uart' }] } };
  for (const [what, d] of Object.entries(other)) assert.notEqual(h(d), was, what);
  // (one not read: its text)
  assert.equal(M.circuitReads('{'), '{');
});

test('#11307 the kept file: read back; damaged, another\'s or a run of no state: none; the keys; the MCP\'s lines', () => {
  const runs = { [simKey('a', 'tb')]: M.madeRun({ at: 5, sources: { 'a.v': M.textHash('x') } }), [simKey('a')]: M.madeRun({ at: 5, nodes: ['a'] }), [BENCH_RUN]: M.madeRun({ failed: true, nodes: ['a', 'u'] }) };
  assert.deepEqual(Object.keys(runs), ['a/tb', 'a', '(bench)']);
  assert.deepEqual(M.readSimStatus(M.simStatusText(runs)), runs);
  for (const t of ['', '{', 'null', '[]', '{"runs":[1]}', '{"runs":{"a/tb":{"state":"running"},"b/tb":null}}']) assert.deepEqual(M.readSimStatus(t), {}, t);
  assert.notEqual(M.textHash('ab'), M.textHash('ba'));
  assert.deepEqual([M.textHash(null), M.textHash('') === null], [null, false]);
  assert.deepEqual(simBenchLines([{ name: 'tb', uut: null, children: [], device: 'a', state: 'done' }, { name: 'tb', uut: null, children: [], device: 'b' }]), ['a:', '  tb (test bench) [done]', 'b:', '  tb (test bench)']);
});
