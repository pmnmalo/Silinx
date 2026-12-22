// The project's HDL as Try it's chips and Check Circuit read it (#8219's phase 1, core/drawn-sources.js): its drawings with
// no HDL file theirs made in memory. Proved equal to the files' path: every drawing of the examples that has its HDL file
// made in memory to the same text and run as a live model with the same outputs over the same random stimuli; every
// drawing of the test designs (which have no file) made and run. (The Circuit examples' benches, which have no HDL since
// #8219's phase 3, are run by test/circuit-examples.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawnSources, sourcesWithDrawn } from '../core/drawn-sources.js';
import { compile } from '../core/compile.js';
import { readStamp } from '../core/hdl-cache.js';
import { diskStore, run } from './chip-equality.mjs';
import { primitiveSources } from '../core/unisim.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DRAWING = /\.(sch|asm|fsm|tt|bool|pn|circ)\.json$/;

// an in-memory store: `files` { path: text }, its silinx.json `pj`
function memStore(pj, files) {
  const readFile = async (_, f) => { if (!(f in files)) throw new Error(`${f}: no such file`); return files[f]; };
  return {
    readProject: async () => pj, fileTree: async () => Object.keys(files), readFile,
    readSources: async () => (pj.files || []).map((f) => (f.path in files ? { ...f, text: files[f.path] } : { ...f, text: '', missing: true })),
  };
}
// the HDL file's text without its silinx-sync line (core/hdl-cache.js)
const unstamped = (t) => String(t).split('\n').filter((l) => !/silinx-sync/.test(l)).join('\n').trim();

const PROJECTS = [...fs.readdirSync(path.join(ROOT, 'examples')).map((n) => `examples/${n}`), ...fs.readdirSync(path.join(ROOT, 'test-designs')).map((n) => `test-designs/${n}`)]
  .filter((d) => fs.existsSync(path.join(ROOT, d, 'silinx.json')));

test('#8219 the examples\' drawings: their HDL made in memory is their file\'s, run with the same outputs', async () => {
  let seen = 0;
  for (const d of PROJECTS.filter((p) => p.startsWith('examples/'))) {
    const dir = path.join(ROOT, d);
    const with_ = diskStore(dir);
    // (the drawings that have their HDL file, that file left out of the project: theirs made in memory)
    const linked = (await with_.fileTree()).filter((f) => DRAWING.test(f) && f !== 'bench/bench.circ.json').map((f) => [f, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).generatedFile]).filter(([, g]) => g);
    if (!linked.length) continue;
    const gen = new Set(linked.map(([, g]) => g));
    const without = diskStore(dir, (pj) => ({ ...pj, files: pj.files.filter((f) => !gen.has(f.path)) }));
    assert.deepEqual(await drawnSources(with_, 'x'), [], `${d}: a drawing with its file has no HDL made`);
    const drawn = await drawnSources(without, 'x');
    assert.deepEqual(drawn.map((s) => s.path).sort(), linked.map(([f]) => f).sort(), d);
    const libFiles = compile((await with_.readSources()).filter((s) => !s.missing));
    const libDrawn = compile(await sourcesWithDrawn(without, 'x'));
    for (const s of drawn) {
      const file = fs.readFileSync(path.join(dir, linked.find(([f]) => f === s.path)[1]), 'utf8');
      assert.ok(readStamp(file) !== undefined);
      assert.equal(unstamped(s.text), unstamped(file), `${s.path}: its text the file's`);
      assert.deepEqual(run(libDrawn, s.module, seen + 1), run(libFiles, s.module, seen + 1), `${s.path}: the same outputs`);
      seen++;
    }
  }
  assert.equal(seen, 10, 'the examples\' drawings with an HDL file (the FPGA examples\'; a bench\'s have none, #8219)');
});

test('#8219 the test designs\' drawings (no HDL file): made in memory and run', async () => {
  const made = [];
  for (const d of PROJECTS.filter((p) => p.startsWith('test-designs/'))) {
    const P = diskStore(path.join(ROOT, d));
    const drawn = await drawnSources(P, 'x');
    if (!drawn.length) continue;
    const srcs = await sourcesWithDrawn(P, 'x'), lib = compile([...primitiveSources(srcs), ...srcs]);   // (their primitives: a flip-flop's FD)
    for (const s of drawn) { assert.ok(run(lib, s.module, 7, 16).length, s.path); made.push(s.path.replace(/^src\//, '')); }
  }
  assert.deepEqual(made.sort(), ['arith.sch.json', 'bus_join.sch.json', 'bus_taps.sch.json', 'det1011.fsm.json', 'flipflops.sch.json', 'full_adder.sch.json', 'gates_inverted.sch.json', 'half_adder.sch.json', 'johnson16.fsm.json', 'mux_dec.sch.json', 'vending.fsm.json'].sort());
});

test('#8219 drawnSources: what has its HDL elsewhere, what cannot, what is not a module, none', async () => {
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'test-designs/det1011/src/det1011.fsm.json'), 'utf8'));
  const fsm = (name, extra = {}) => JSON.stringify({ ...base, name, ...extra });
  const pj = { name: 'p', files: [{ path: 'src/kept.vhd', lang: 'vhdl', role: 'design' }, { path: 'src/own.vhd', lang: 'vhdl', role: 'design' }], excluded: ['src/out.fsm.json'] };
  const files = {
    'src/kept.fsm.json': fsm('kept', { generatedFile: 'src/kept.vhd' }), 'src/kept.vhd': 'entity kept is end; architecture a of kept is begin end;',
    'src/lost.fsm.json': fsm('lost', { generatedFile: 'src/lost.vhd' }),   // (its file gone, #231)
    'src/free.fsm.json': fsm('free'),
    'src/own.fsm.json': fsm('own'), 'src/own.vhd': 'entity own is end; architecture a of own is begin end;',   // (an HDL file's module, #230)
    'src/bad.fsm.json': fsm('bad', { transitions: [{ id: 't1', from: 's1', to: 'nowhere', cond: 'x' }] }),   // (with errors)
    'src/out.fsm.json': fsm('out'),   // (excluded)
    'src/broken.fsm.json': '{',
    'bench.circ.json': JSON.stringify({ name: 'bench', parts: [], wires: [] }),   // (the bench's own document, #6834)
  };
  const r = await drawnSources(memStore(pj, files), 'p');
  assert.deepEqual(r.map((s) => [s.path, s.module, s.lang, s.role, s.drawn]), [['src/lost.fsm.json', 'lost', 'vhdl', 'design', true], ['src/free.fsm.json', 'free', 'vhdl', 'design', true]]);
  assert.match(r[1].text, /entity free is/);
  // (with its HDL sources: theirs first, the drawings' after)
  assert.deepEqual((await sourcesWithDrawn(memStore(pj, files), 'p')).map((s) => s.path), ['src/kept.vhd', 'src/own.vhd', 'src/lost.fsm.json', 'src/free.fsm.json']);
  // (no drawing: none, its sources not read)
  assert.deepEqual(await drawnSources(memStore({ files: [] }, { 'src/a.vhd': '' }), 'p'), []);
});

// a circuit holding a circuit holding a module (as test/ui/circuit-nested.test.js): the bench's circuits have no HDL file, so
// each one's chip a part only once the one it holds is made; made a round each, the modules' parts set (#8219)
test('#8219 drawnSources: a circuit of circuits, each made in memory with its chip of the one it holds', async () => {
  const { moduleBenchModel } = await import('../core/circuit-module-bench.js');
  const { normalizeCircuit } = await import('../core/circuit.js');
  const port = (name, dir) => ({ name, dir, width: 1 });
  const PORTS = [port('a', 'in'), port('b', 'in'), port('y', 'out'), port('z', 'out')];
  const G = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity g is port (a, b : in std_logic; y, z : out std_logic); end g;\narchitecture r of g is begin y <= not a; z <= a and b; end r;\n';
  const holder = (name, inner) => JSON.stringify(normalizeCircuit({ ...moduleBenchModel({ name: inner, ports: PORTS }).model, name }));
  const files = { 'src/g.vhd': G, 'src/leaf.circ.json': holder('leaf', 'g'), 'src/mid.circ.json': holder('mid', 'leaf') };
  const got = await drawnSources(memStore({ name: 'n', files: [{ path: 'src/g.vhd', lang: 'vhdl', role: 'design' }] }, files), 'n');
  assert.deepEqual(got.map((s) => [s.path, s.module]), [['src/leaf.circ.json', 'leaf'], ['src/mid.circ.json', 'mid']]);
  const inst = (m, of) => new RegExp(`:\\s*(entity\\s+work\\.)?${of}\\b`, 'i').test(got.find((s) => s.module === m).text);
  assert.deepEqual([inst('leaf', 'g'), inst('mid', 'leaf')], [true, true]);
  compile([{ path: 'src/g.vhd', lang: 'vhdl', text: G }, ...got]);   // (compiled together, no error)
});

test('#9695 drawnSources: a chain of six circuits, whatever their files\' order, each made; a cycle, a failing one and those on them left out', async () => {
  const { moduleBenchModel } = await import('../core/circuit-module-bench.js');
  const { normalizeCircuit } = await import('../core/circuit.js');
  const port = (name, dir) => ({ name, dir, width: 1 });
  const PORTS = [port('a', 'in'), port('b', 'in'), port('y', 'out'), port('z', 'out')];
  const G = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity g is port (a, b : in std_logic; y, z : out std_logic); end g;\narchitecture r of g is begin y <= not a; z <= a and b; end r;\n';
  const holder = (name, inner) => JSON.stringify(normalizeCircuit({ ...moduleBenchModel({ name: inner, ports: PORTS }).model, name }));
  const make = async (pairs) => {
    const files = { 'src/g.vhd': G, ...Object.fromEntries(pairs.map(([n, of]) => [`src/${n}.circ.json`, holder(n, of)])) };
    const got = await drawnSources(memStore({ name: 'n', files: [{ path: 'src/g.vhd', lang: 'vhdl', role: 'design' }] }, files), 'n');
    const lib = compile([{ path: 'src/g.vhd', lang: 'vhdl', text: G }, ...got]);
    for (const s of got) assert.ok(lib.modules.has(s.module), s.module);
    return got.map((s) => s.module);
  };
  const chain = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].map((n, i, all) => [n, i ? all[i - 1] : 'g']);
  assert.deepEqual(await make(chain), ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
  assert.deepEqual(await make([...chain].reverse()), ['c6', 'c5', 'c4', 'c3', 'c2', 'c1']);
  // (p and q hold each other, r holds p; m holds a module the project has not, n holds m)
  assert.deepEqual(await make([...chain, ['p', 'q'], ['q', 'p'], ['r', 'p'], ['m', 'gone'], ['n', 'm']]), ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
});
