// The VHDL to Verilog translator loaded on first use (#10009, core/translate-lazy.js), as the primitives' libraries are
// (test/unisim-lazy.test.js): a circuit's Verilog holds the library's chips, translated from their VHDL. A call before
// the load says so; each path to it, from a cold start (the translator not loaded, a chip not translated yet), loads it
// itself and gives the chip's module with no error (the generator's load too, not loaded either, #9987; the callers' list:
// test/circuit-hdl-lazy.test.js); not at the page's start-up. The HDL itself: test/circuit-hdl-core.test.js, each core against the whole
// translator's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTranslator, moduleToVerilog, translatorLoaded } from '../core/translate-lazy.js';
import { loadCircuitHdl, needsCircuitHdl } from '../core/circuit-hdl-lazy.js';
import { PARTS } from '../core/circuit-parts.js';
import { circuitSchematic } from '../core/circuit-sch.js';
import { adoptDrawing, setSourceLanguage, staleDrawings, syncDrawing } from '../core/drawing-sync.js';
import { drawnSources } from '../core/drawn-sources.js';
import { prepareSubmission } from '../core/grade.js';
import { prepareBench } from '../core/grade-bench.js';
import { deviceLibraryFiles } from '../core/library-hdl.js';
import { viewHdl } from '../core/view-hdl.js';
import { readSubmission } from '../server/grade.js';
import { viewSources } from '../server/ise.js';
import { bootSize } from '../scripts/boot-size.mjs';
import { msiBench } from './circuit-helpers.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = Symbol.for('silinx.translator');
const CHIPS = Object.entries(PARTS).filter(([, d]) => d.core?.vhdl && !d.core.verilog && /^\d+$/.test(d.type)).map(([t]) => t);

// a cold start: the translator not loaded, and a circuit of a chip no test before has had translated
let next = 0;
function cold(more = {}) {
  delete globalThis[KEY];
  delete globalThis[Symbol.for('silinx.circuitHdl')];   // (nor the generator, loaded with it, #9987)
  assert.equal(translatorLoaded(), false);
  const type = CHIPS[next++];
  assert.ok(type, 'no chip left');
  return { type, model: { ...msiBench(type), name: 'one_chip', lang: 'verilog', ...more } };
}
const holds = (text, type) => assert.match(text, new RegExp(`module \\w*${type}\\w*_core\\b`), type);

// core/design-link.js's function `fn` of `arg`, in a new process
const apart = (fn, arg) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
  `import fs from 'node:fs'; import * as L from ${JSON.stringify(new URL('../core/design-link.js', import.meta.url).href)}; console.log(JSON.stringify(await L.${fn}(JSON.parse(fs.readFileSync(0, 'utf8')))));`],
{ input: JSON.stringify(arg), encoding: 'utf8', maxBuffer: 1 << 24 }));

// a project in memory, as the functions of the drawings read and write it
function store(files, project) {
  const pj = { name: 'p', preferredLanguage: 'verilog', files: [], ...project }, all = new Map(Object.entries(files));
  return { all, P: {
    readProject: async () => structuredClone(pj), fileTree: async () => [...all.keys()],
    readFile: async (_, f) => { if (!all.has(f)) throw new Error(`no ${f}`); return all.get(f); },
    writeFile: async (_, f, t) => { all.set(f, t); }, deleteFile: async (_, f) => { all.delete(f); },
    readSources: async () => pj.files.map((f) => ({ ...f, text: all.get(f.path) })),
  } };
}

test('before the load: said; needsCircuitHdl only for a circuit, until it is loaded; after: the translator, once', async () => {
  const { type, model } = cold();
  assert.throws(() => moduleToVerilog({}), /^Error: the VHDL to Verilog translator is not loaded yet: await loadTranslator\(\) before moduleToVerilog$/);
  await loadCircuitHdl();
  delete globalThis[KEY];   // (the generator alone loaded)
  assert.match(viewHdl('c.circ.json', JSON.stringify(model), { lang: 'verilog' }).errors.join(), /translator is not loaded yet/);
  assert.deepEqual([needsCircuitHdl('src/c.circ.json'), needsCircuitHdl(['a.vhd', 'X.CIRC.JSON']), needsCircuitHdl(['a.vhd', 'b.sch.json']), needsCircuitHdl([])], [true, true, false, false]);
  const t = await loadTranslator();
  assert.equal(await loadTranslator(), t);
  assert.equal(typeof t.moduleToVerilog, 'function');   // (not imported here: scripts/related-tests.mjs would take this test for the translator's)
  assert.deepEqual([translatorLoaded(), needsCircuitHdl('src/c.circ.json')], [true, false]);
  const r = viewHdl('c.circ.json', JSON.stringify(model), { lang: 'verilog' });
  assert.deepEqual(r.errors, []);
  holds(r.text, type);
});

// the load failing, as with no network (a new process, whose import of the translator is refused): nothing rejects; the
// circuit's Verilog says the cause and `notLoaded`, never "has errors"; its HDL file is left as it is; its VHDL is made
test('a load that fails: its cause said, no error of the circuit\'s, its HDL file kept, a circuit in VHDL made', () => {
  const type = CHIPS[next++], model = { ...msiBench(type), name: 'one_chip', lang: 'verilog' };
  const hook = `export const resolve = (s, c, n) => { if (/translate-to-verilog\\.js$/.test(s)) throw new Error('no network'); return n(s, c); };`;
  const at = (f) => JSON.stringify(new URL(`../${f}`, import.meta.url).href);
  const code = `import { register } from 'node:module'; import fs from 'node:fs';
    register('data:text/javascript,' + encodeURIComponent(${JSON.stringify(hook)}));
    const L = await import(${at('core/translate-lazy.js')}), { viewHdl } = await import(${at('core/view-hdl.js')}), { syncDrawing, staleDrawings } = await import(${at('core/drawing-sync.js')});
    const { prepareSubmission } = await import(${at('core/grade.js')}), { drawingDiags } = await import(${at('core/drawing-diags.js')});
    const model = JSON.parse(fs.readFileSync(0, 'utf8')), c = 'src/c.circ.json', out = {};
    const G = await import(${at('core/circuit-hdl-lazy.js')}); await G.loadCircuitHdl();
    out.load = await L.loadTranslator(); out.cause = L.translatorError(); out.needs = G.needsCircuitHdl(c);
    const r = viewHdl(c, JSON.stringify(model), { lang: 'verilog' });
    out.view = [r.text, r.module, r.errors, r.notLoaded]; out.diag = drawingDiags([{ ...r, path: c }]).map((d) => d.message);
    out.vhdl = viewHdl(c, JSON.stringify({ ...model, lang: 'vhdl' }), { lang: 'vhdl' }).errors;
    const linked = { ...model, generatedFile: 'src/one_chip.v' }, all = new Map([[c, JSON.stringify(linked)], ['src/one_chip.v', 'module one_chip; endmodule\\n']]);
    const P = { readProject: async () => ({ name: 'p', preferredLanguage: 'verilog', files: [{ path: 'src/one_chip.v', lang: 'verilog' }] }), fileTree: async () => [...all.keys()], readFile: async (_, f) => all.get(f),
      writeFile: async (_, f, t) => { all.set(f, t); }, deleteFile: async (_, f) => { all.delete(f); }, readSources: async () => [{ path: 'src/one_chip.v', lang: 'verilog', text: all.get('src/one_chip.v') }] };
    const s = await syncDrawing(P, 'p', c); out.sync = [s.written, s.notLoaded, s.messages]; out.kept = all.get('src/one_chip.v');
    out.stale = (await staleDrawings(P, 'p')).map((x) => x.why);
    const g = await prepareSubmission({ top: 'one_chip', ports: [], tests: [] }, { project: { preferredLanguage: 'verilog', files: [] }, files: new Map([[c, JSON.stringify(model)]]) }, {});
    out.grade = [g.verdict, g.messages];
    console.log(JSON.stringify(out));`;
  const o = JSON.parse(execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', code], { input: JSON.stringify(model), encoding: 'utf8', maxBuffer: 1 << 24 }));
  const cause = 'the VHDL to Verilog translator could not be loaded (no network): check the connection and reload the page';
  assert.deepEqual([o.load, o.cause, o.needs], [null, cause, true]);
  assert.deepEqual(o.view, ['', 'one_chip', [`src/c.circ.json: ${cause}`], true]);
  assert.deepEqual(o.diag, [`its HDL cannot be made: ${cause}.`]);
  assert.deepEqual(o.vhdl, []);
  assert.deepEqual(o.sync, [null, true, [`WARNING: src/one_chip.v not updated: ${cause}`]]);
  assert.equal(o.kept, 'module one_chip; endmodule\n');
  assert.deepEqual(o.stale, [`its HDL cannot be made: ${cause}`]);
  assert.equal(o.grade[0], 'GE');   // (the grader's, not a Compile Error of the submission's)
  assert.match(o.grade[1].join('\n'), /translator could not be loaded \(no network\)/);
});

test('two copies of the module in one page: one load, both see it', async () => {
  cold();
  const other = await import(`../core/translate-lazy.js?copy=${Date.now()}`);
  assert.equal(other.translatorLoaded(), false);
  assert.equal(await other.loadTranslator(), await loadTranslator());
  assert.equal(translatorLoaded() && other.translatorLoaded(), true);
});

test('a project with no circuit: its drawings\' HDL made, the translator not loaded', async () => {
  cold();
  const fsm = fs.readFileSync(path.join(ROOT, 'test-designs/det1011/src/det1011.fsm.json'), 'utf8');
  const { P } = store({ 'src/d.fsm.json': JSON.stringify({ ...JSON.parse(fsm), generatedFile: undefined }) });
  const r = await drawnSources(P, 'p');
  assert.deepEqual(r.map((s) => s.errors ?? []).flat(), []);
  assert.equal(r.length, 1);
  assert.equal(translatorLoaded(), false);
});

test('from a cold start, each path to a circuit\'s Verilog: the chip\'s module, no error', async (t) => {
  const linked = (model) => JSON.stringify({ ...model, generatedFile: 'src/c.v' });
  const LIST = { files: [{ path: 'src/c.v', lang: 'verilog', role: 'design' }] };
  await t.test('the project\'s drawings with no HDL file (core/drawn-sources.js)', async () => {
    const { type, model } = cold(), { P } = store({ 'src/c.circ.json': JSON.stringify(model) });
    const r = await drawnSources(P, 'p');
    assert.equal(r.length, 1);
    holds(r[0].text, type);
  });
  await t.test('the server\'s flows (server/ise.js viewSources)', async () => {
    const { type, model } = cold(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-lazy-'));
    try {
      fs.mkdirSync(path.join(dir, 'src'));
      fs.writeFileSync(path.join(dir, 'src/c.circ.json'), JSON.stringify(model));
      const r = await viewSources({ files: [], preferredLanguage: 'verilog' }, dir, []);
      assert.deepEqual(r.map((v) => v.errors), [[]]);
      holds(r[0].text, type);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  await t.test('its HDL file made again (syncDrawing), found not stale (staleDrawings)', async () => {
    const { type, model } = cold(), { P, all } = store({ 'src/c.circ.json': linked(model), 'src/c.v': '' }, LIST);
    const r = await syncDrawing(P, 'p', 'src/c.circ.json');
    assert.deepEqual([r.written, r.stale], ['src/c.v', null]);
    holds(all.get('src/c.v'), type);
    const b = cold(), s = store({ 'src/c.circ.json': linked(b.model), 'src/c.v': '' }, LIST);
    assert.deepEqual(await staleDrawings(s.P, 'p'), []);
    assert.equal(translatorLoaded(), true);
  });
  await t.test('its HDL file made for the first time (adoptDrawing)', async () => {
    const { type, model } = cold(), { P, all } = store({ 'src/c.circ.json': JSON.stringify(model) });
    const r = await adoptDrawing(P, 'p', 'src/c.circ.json');
    assert.ok(r?.written, JSON.stringify(r));
    holds(all.get(r.written), type);
  });
  await t.test('its language changed from VHDL (setSourceLanguage)', async () => {
    const { type, model } = cold({ lang: 'vhdl' }), { P, all } = store({ 'src/c.circ.json': JSON.stringify({ ...model, generatedFile: 'src/c.vhd' }), 'src/c.vhd': '' }, { files: [{ path: 'src/c.vhd', lang: 'vhdl', role: 'design' }] });
    P.updateProject = async (_, change) => change;
    await setSourceLanguage(P, 'p', 'src/c.circ.json', 'verilog');
    assert.equal(JSON.parse(all.get('src/c.circ.json')).lang, 'verilog');
    holds(all.get('src/c.v'), type);
  });
  await t.test('a Library circuit in a Verilog device\'s language (core/library-hdl.js)', async () => {
    const { type, model } = cold({ lang: 'vhdl' }), files = { 'lib/c.circ.json': JSON.stringify({ ...model, generatedFile: 'lib/c.vhd' }), 'lib/c.vhd': '' };
    const r = await deviceLibraryFiles({ preferredLanguage: 'vhdl', files: [] }, { id: 'f', kind: 'fpga', board: 'basys2', module: 'one_chip', lang: 'verilog' }, ['lib/c.vhd'], { paths: Object.keys(files), read: async (f) => files[f] });
    assert.deepEqual(r.files, ['lib/c.v'], r.lines.join('\n'));
    holds(r.made[0].text, type);
  });
  await t.test('its schematic (core/circuit-sch.js)', async () => {
    const { model } = cold(), r = await circuitSchematic(model);
    assert.deepEqual(r.errors ?? [], []);
    assert.equal(translatorLoaded(), true);
  });
  await t.test('a link: its HDL file left out, and made again as it is opened (encodeDesign, decodeDesign)', async () => {
    const { type, model } = cold(), { P, all } = store({ 'src/c.circ.json': linked(model), 'src/c.v': '' }, LIST);
    await syncDrawing(P, 'p', 'src/c.circ.json');
    // (each in a process of its own: here the chip is translated already, its text kept)
    const entries = [{ path: 'silinx.json', data: JSON.stringify({ name: 'p', ...LIST }) }, ...[...all].map(([p, data]) => ({ path: p, data }))];
    const { design, left } = apart('encodeDesign', entries);
    assert.deepEqual(left, ['src/c.v']);
    const back = apart('decodeDesign', design);
    assert.deepEqual(back.warnings, []);
    const text = back.entries.find((e) => e.path === 'src/c.v').data;
    assert.equal(text, all.get('src/c.v'));
    holds(text, type);
  });
  await t.test('a submission graded (core/grade.js prepareSubmission)', async () => {
    const { type, model } = cold();
    const r = await prepareSubmission({ top: 'one_chip', ports: [], tests: [] }, { project: { preferredLanguage: 'verilog', files: [] }, files: new Map([['src/c.circ.json', JSON.stringify(model)]]) }, {});
    assert.ok(!r.messages.some((m) => /not loaded/.test(m)), r.messages.join('\n'));
    holds(r.sources[0].text, type);
  });
  await t.test('a bench graded, its FPGA\'s folder with a circuit (core/grade-bench.js prepareBench)', async () => {
    const sub = await readSubmission(path.join(ROOT, 'examples/uart-avr')), { type, model } = cold();
    const files = new Map([...sub.files, ['fpga/one_chip.circ.json', JSON.stringify(model)]]);
    const r = await prepareBench({ bench: { circuit: JSON.parse(files.get('bench/bench.circ.json')) }, tests: [] }, { ...sub, files }, {});
    // (every design compiled, else a Compile Error; then Yosys, not given here)
    assert.deepEqual([r.verdict, r.messages], ['GE', ['the FPGAs of a bench run where Yosys is']], type);
    assert.equal(translatorLoaded(), true);
  });
});

test('the translator is not in the page\'s start-up: its loader only', async () => {
  const closure = [...(await bootSize()).graph.keys()];
  assert.deepEqual(closure.filter((f) => /^core\/translate-(to-|verilog|lazy)/.test(f)), ['core/translate-lazy.js']);
});
