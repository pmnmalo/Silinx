// The project's HDL as Try it's chips and Check Circuit read it (#8219's phase 1, core/drawn-sources.js): its drawings with
// no HDL file theirs made in memory. Proved equal to the files' path: every drawing of the examples that has its HDL file
// made in memory to the same text and run as a live model with the same outputs over the same random stimuli; every
// drawing of the test designs (which have no file) made and run; the Circuit examples' benches checked and run by Try it
// with their modules' HDL files removed, the same LEDs at every step as with them, no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratchEnv } from './server-helpers.js';
import { drawnSources, sourcesWithDrawn } from '../core/drawn-sources.js';
import { compile, elaborate } from '../core/compile.js';
import { liveModel } from '../core/circuit-live-model.js';
import { readStamp } from '../core/hdl-cache.js';
import { primitiveSources } from '../core/unisim.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DRAWING = /\.(sch|asm|fsm|tt|bool|pn|circ)\.json$/;

// a project folder of the repository as the project store reads it (read only)
function diskStore(dir, edit = (pj) => pj) {
  const walk = (d, rel = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), `${rel}${e.name}/`) : [`${rel}${e.name}`]));
  const files = walk(dir);
  const pj = edit(JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')));
  const readFile = async (_, f) => { if (!files.includes(f)) throw new Error(`${f}: no such file`); return fs.readFileSync(path.join(dir, f), 'utf8'); };
  return {
    readProject: async () => pj, fileTree: async () => files, readFile,
    readSources: async () => Promise.all((pj.files || []).map(async (f) => { try { return { ...f, text: await readFile(null, f.path) }; } catch { return { ...f, text: '', missing: true }; } })),
  };
}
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

// a seeded generator (the stimuli the same at every run)
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
// the module `name`'s input bits as a live model names them (`port` or `port[i]`)
function inputBits(lib, name) {
  const d = elaborate(lib, name);
  return d.top.ports.filter((p) => p.dir === 'in').flatMap((p) => {
    const t = p.sig.t, n = String(p.name).toLowerCase();
    if (t.scalar || t.w === 1) return [n];
    return Array.from({ length: t.w }, (_, k) => `${n}[${t.desc ? t.left - k : t.left + k}]`);
  });
}
// the outputs of `steps` random input vectors (a seed's), each step's
function run(lib, name, seed, steps = 64) {
  const m = liveModel(lib, name);
  assert.equal(m.reason, undefined, `${name}: ${m.reason}`);
  const bits = inputBits(lib, name), r = rng(seed), out = [];
  for (let i = 0; i < steps; i++) out.push(m.run(Object.fromEntries(bits.map((b) => [b, r() < 0.5 ? '0' : '1']))));
  return out;
}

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
  assert.equal(seen, 20, 'the examples\' drawings with an HDL file');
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

// ---- the Circuit examples' benches with their modules' HDL files removed (what #8219 will make them): checked and run as
// with them
let tmp;
before(async () => { tmp = await scratchEnv('silinx-drawn-sources-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const PS = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n?\[End of untrusted[\s\S]*$/, ''), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r.text; };

// the bench's inputs (Try it's step lines name them)
const INPUTS = {
  'traffic-circuit': ['clk', 'rst', 'tick', 'req', 'night'],
  'lock-circuit': ['clk', 'rst', 'sw[0]', 'sw[1]', 'sw[2]', 'sw[3]', 'enter', 'clear', 'tick'],
};
for (const [ex, inputs] of Object.entries(INPUTS)) {
  test(`#8219 ${ex}'s bench with no HDL file of its modules: checked and run as with them`, async () => {
    // (a reset, then 20 clock cycles, the other inputs random at each)
    const r = rng(ex.length), cycles = [{ rst: 1 }, { clk: 1 }, { clk: 0 }, { rst: 0 }];
    for (let i = 0; i < 20; i++) cycles.push({ ...Object.fromEntries(inputs.filter((k) => k !== 'clk' && k !== 'rst').map((k) => [k, r() < 0.5 ? 0 : 1])), clk: 1 }, { clk: 0 });
    const runs = [];
    for (const strip of [false, true]) {
      const name = `${ex.replace('-', '_')}${strip ? '_x' : ''}`;
      await ok('new_project_from_example', { example: ex, name });
      if (strip) {
        const pj = await PS.readProject(name), gen = pj.files.filter((f) => /^src\/.*\.vhd$/.test(f.path));
        assert.ok(gen.length >= 3);
        for (const f of gen) await PS.deleteFile(name, f.path);
        await PS.writeProject(name, { ...pj, files: pj.files.filter((f) => !gen.includes(f)) });
        assert.deepEqual((await PS.fileTree(name)).filter((f) => /\.vhd$/.test(f)), [`sim/${ex === 'lock-circuit' ? 'tb_safe' : 'tb_crossing'}.vhd`]);
      }
      assert.equal(await ok('check_drawing', { project: name, file: 'bench.circ.json' }), 'Process "Check Circuit" of bench.circ.json completed successfully.');
      const s = await ok('try_it', { project: name, file: 'bench.circ.json', cycles });
      assert.doesNotMatch(s, /WARNING|ERROR/);
      runs.push(s.split('\n').filter((l) => /^step \d+:/.test(l)));
    }
    assert.equal(runs[0].length, 44);
    assert.ok(new Set(runs[0].map((l) => l.replace(/^.*LEDs/, ''))).size > 1, `the LEDs change: ${runs[0].slice(0, 3).join('\n')}`);
    assert.deepEqual(runs[1], runs[0]);
  });
}
