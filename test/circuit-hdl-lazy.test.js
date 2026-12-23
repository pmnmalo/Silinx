// The circuits' HDL generator loaded on first use (#9987, core/circuit-hdl-lazy.js), with the VHDL to Verilog translator
// (test/translate-lazy.test.js: each path from a cold start, both not loaded). A call before the load says so, never an
// empty HDL alone, nothing of it kept; a load that fails is said, harms no file, and is tried again; a project's own bench
// asks for it only with a circuit in it; no caller without the load (the files listed, a new one refused).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { circuitHdlError, circuitHdlLoaded, generateCircuit, loadCircuitHdl, needsCircuitHdl } from '../core/circuit-hdl-lazy.js';
import { circuitsMade, simBench } from '../core/circuit.js';
import { setModuleParts } from '../core/circuit-parts.js';
import { tryDrawing } from '../core/design-link.js';
import { drawingInLanguage, viewHdl } from '../core/view-hdl.js';
import { msiBench } from './circuit-helpers.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOT_YET = 'the circuits\' HDL generator is not loaded yet: await loadCircuitHdl() before generateCircuit';
function cold() {
  for (const k of ['silinx.circuitHdl', 'silinx.circuitHdlFailed', 'silinx.translator', 'silinx.translatorFailed']) delete globalThis[Symbol.for(k)];
  assert.equal(circuitHdlLoaded(), false);
}
const chip = (more = {}) => ({ ...msiBench('7442'), name: 'one_chip', lang: 'vhdl', ...more });

test('before the load: an error, no HDL, marked notLoaded, in VHDL too; the other drawings made; after: the circuit made, once', async () => {
  cold();
  const c = 'src/c.circ.json', text = JSON.stringify(chip());
  assert.throws(() => generateCircuit(chip(), 'vhdl'), (e) => e.message === NOT_YET && e.notLoaded === true);
  const r = viewHdl(c, text);
  assert.deepEqual([r.text, r.module, r.errors, r.notLoaded], ['', 'one_chip', [`${c}: ${NOT_YET}`], true]);
  const l = drawingInLanguage(c, text, 'verilog');
  assert.deepEqual([l.hdl, l.errors, l.notLoaded], ['', [`${c}: ${NOT_YET}`], true]);
  // (a circuit's own errors said as they are, whether it is loaded or not)
  const wrong = JSON.stringify({ ...chip(), parts: [...chip().parts, chip().parts[0]] });
  const before = viewHdl(c, wrong);
  assert.ok(before.errors.length && !before.notLoaded);
  const fsm = viewHdl('d.fsm.json', JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(ROOT, 'test-designs/det1011/src/det1011.fsm.json'), 'utf8')), generatedFile: undefined }));
  assert.deepEqual([fsm.errors, fsm.text.length > 100], [[], true]);
  assert.deepEqual([needsCircuitHdl(c), needsCircuitHdl(['a.vhd', 'X.CIRC.JSON']), needsCircuitHdl(['a.vhd', 'b.sch.json']), needsCircuitHdl([])], [true, true, false, false]);
  await loadCircuitHdl();
  assert.deepEqual([circuitHdlLoaded(), circuitHdlError(), needsCircuitHdl(c)], [true, null, false]);
  const g = globalThis[Symbol.for('silinx.circuitHdl')];
  await loadCircuitHdl();
  assert.equal(globalThis[Symbol.for('silinx.circuitHdl')], g);
  const made = viewHdl(c, text);
  assert.deepEqual([made.errors, made.notLoaded], [[], undefined]);
  assert.match(made.text, /entity one_chip is/);
  assert.deepEqual(viewHdl(c, wrong), before);
});

test('two copies of the module in one page: one load, both see it', async () => {
  cold();
  const other = await import(`../core/circuit-hdl-lazy.js?copy=${Date.now()}`);
  await other.loadCircuitHdl();
  assert.equal(circuitHdlLoaded() && other.circuitHdlLoaded(), true);
  assert.match(generateCircuit(chip(), 'vhdl').code, /entity one_chip is/);
});

test('a link\'s drawing asked for before the load: nothing of it kept, found once loaded', async () => {
  // (the module its HDL makes is not its name as typed: only the generator knows it)
  const files = { 'src/c.circ.json': JSON.stringify(chip({ name: 'My chip' })) };
  await loadCircuitHdl();
  const { module } = viewHdl('src/c.circ.json', files['src/c.circ.json']);
  assert.notEqual(module.toLowerCase(), 'my chip');
  cold();
  assert.equal(tryDrawing(files, module), null);
  await loadCircuitHdl();
  assert.equal(tryDrawing(files, module), 'src/c.circ.json');
});

// the generator's file refused while the file `flag` is there, as with no network (a new process)
test('a load that fails: its cause said, a VHDL circuit not said to have errors, no file written, tried again by the next call', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-lazy-')), flag = path.join(tmp, 'offline');
  fs.writeFileSync(flag, '');
  const hook = `import fs from 'node:fs'; export const resolve = (s, c, n) => { if (/circuit-hdl\\.js$/.test(s) && fs.existsSync(${JSON.stringify(flag)})) throw new Error('no network'); return n(s, c); };`;
  const at = (f) => JSON.stringify(new URL(`../${f}`, import.meta.url).href);
  const code = `import { register } from 'node:module'; import fs from 'node:fs';
    register('data:text/javascript,' + encodeURIComponent(${JSON.stringify(hook)}));
    const { viewHdl } = await import(${at('core/view-hdl.js')}), S = await import(${at('core/drawing-sync.js')}), { drawingDiags } = await import(${at('core/drawing-diags.js')});
    const { prepareSubmission } = await import(${at('core/grade.js')}), { deviceLibraryFiles } = await import(${at('core/library-hdl.js')}), G = await import(${at('core/circuit-hdl-lazy.js')});
    const model = JSON.parse(fs.readFileSync(0, 'utf8')), c = 'src/c.circ.json', files = [{ path: 'src/one_chip.vhd', lang: 'vhdl' }];
    const store = (all, list) => { const wrote = []; return { all, wrote, P: { readProject: async () => ({ name: 'p', preferredLanguage: 'vhdl', files: list }), fileTree: async () => [...all.keys()], readFile: async (_, f) => all.get(f),
      writeFile: async (_, f, t) => { wrote.push(f); all.set(f, t); }, deleteFile: async (_, f) => { wrote.push('-' + f); all.delete(f); }, readSources: async () => list.map((f) => ({ ...f, text: all.get(f.path) })) } }; };
    const run = async () => {
      const linked = store(new Map([[c, JSON.stringify({ ...model, generatedFile: 'src/one_chip.vhd' })], ['src/one_chip.vhd', 'entity one_chip is end;\\n']]), files), alone = store(new Map([[c, JSON.stringify(model)]]), []);
      const o = {}, s = await S.syncDrawing(linked.P, 'p', c); o.sync = [s.written, s.notLoaded, s.messages, linked.wrote];
      const a = await S.adoptDrawing(alone.P, 'p', c); o.adopt = [a.written, a.messages, alone.wrote];
      o.stale = (await S.staleDrawings(linked.P, 'p')).map((x) => x.why);
      const r = viewHdl(c, JSON.stringify(model)); o.view = [r.text.length > 0, r.errors, !!r.notLoaded]; o.diag = drawingDiags([{ ...r, path: c }]).map((d) => d.message);
      const lib = { 'lib/c.circ.json': JSON.stringify({ ...model, generatedFile: 'lib/c.vhd' }), 'lib/c.vhd': '' };
      const d = await deviceLibraryFiles({ preferredLanguage: 'vhdl', files: [] }, { id: 'f', kind: 'fpga', board: 'basys2', module: 'one_chip', lang: 'verilog' }, ['lib/c.vhd'], { paths: Object.keys(lib), read: async (f) => lib[f] });
      o.lib = [d.files, d.made.length];
      const g = await prepareSubmission({ top: 'one_chip', ports: [], tests: [] }, { project: { files: [] }, files: new Map([[c, JSON.stringify(model)]]) }, {}); o.grade = [g.verdict, (g.messages || []).join(' ')];
      o.error = G.circuitHdlError(); return o;
    };
    const off = await run(); fs.rmSync(${JSON.stringify(flag)}); const on = await run();
    console.log(JSON.stringify({ off, on }));`;
  let o;
  try { o = JSON.parse(execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', code], { input: JSON.stringify(chip()), encoding: 'utf8', maxBuffer: 1 << 24 })); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const cause = 'the circuits\' HDL generator could not be loaded (no network): check the connection and reload the page', c = 'src/c.circ.json';
  assert.equal(o.off.error, cause);
  assert.deepEqual(o.off.view, [false, [`${c}: ${cause}`], true]);
  assert.deepEqual(o.off.diag, [`its HDL cannot be made: ${cause}.`]);
  assert.deepEqual(o.off.sync, [null, true, [`WARNING: src/one_chip.vhd not updated: ${cause}`], []]);
  assert.deepEqual(o.off.adopt, [null, [`WARNING: ${c} has no HDL file yet: its HDL cannot be made: ${cause}`], []]);
  assert.deepEqual(o.off.stale, [`its HDL cannot be made: ${cause}`]);
  assert.deepEqual(o.off.lib, [['lib/c.vhd'], 0]);   // (built as it is)
  assert.equal(o.off.grade[0], 'GE');   // (the grader's, not a Compile Error of the submission's)
  assert.ok(o.off.grade[1].includes(cause), o.off.grade[1]);
  // the connection back: the same calls, no reload
  assert.deepEqual([o.on.error, o.on.view, o.on.stale, o.on.lib], [null, [true, [], false], [], [['lib/c.v'], 1]]);
  assert.deepEqual([o.on.sync[0], o.on.adopt[0]], ['src/one_chip.vhd', 'src/one_chip.vhd']);
  assert.ok(!/not loaded|could not be loaded/.test(JSON.stringify(o.on)));
});

const BENCH = 'bench.circ.json';
test('circuitsMade: the page\'s own bench asks for the generator only with a circuit in it, a part not known yet counted', () => {
  const single = { name: 'p' }, board = { parts: [{ id: 'B1', type: 'fpga-basys2', x: 0, y: 0 }], wires: [] };
  const made = (text, pj = single) => circuitsMade(pj, { [BENCH]: typeof text === 'string' ? text : JSON.stringify(text), 'src/a.fsm.json': '{}', 'src/m.c': '' });
  assert.deepEqual(made(board), []);
  assert.deepEqual(made({ parts: [], wires: [] }), []);
  assert.deepEqual(made('{ "parts": ['), []);   // (being written: not a circuit yet, nor made)
  // its first part: a switch, an IC
  assert.deepEqual(made({ ...board, parts: [...board.parts, { id: 'S1', type: 'spdt', x: 9, y: 9 }] }), [BENCH]);
  assert.deepEqual(made(chip()), [BENCH]);
  // a chip of a module of the project: known only once its sources are compiled, after the generator is asked for
  setModuleParts([]);
  const own = { ...board, parts: [...board.parts, { id: 'U1', type: 'module:counter', x: 9, y: 9 }] };
  assert.equal(simBench(single, BENCH, JSON.stringify(own)), false);
  assert.deepEqual(made(own), [BENCH]);
  // one with an HDL file; a circuit that is no bench; none
  assert.deepEqual(made({ ...board, generatedFile: 'bench.vhd' }), [BENCH]);
  assert.deepEqual(circuitsMade(single, { 'src/c.circ.json': JSON.stringify(board), 'src/a.vhd': '' }), ['src/c.circ.json']);
  assert.deepEqual([circuitsMade(single, undefined), circuitsMade(null, {})], [[], []]);
});

test('every example\'s bench simulated as a design module is asked for; the boards alone are not', () => {
  const benches = fs.readdirSync(path.join(ROOT, 'examples')).map((d) => path.join(ROOT, 'examples', d, 'bench', BENCH)).filter((f) => fs.existsSync(f));
  assert.ok(benches.length > 60, `${benches.length} benches`);
  let none = 0;
  for (const f of benches) {
    const text = fs.readFileSync(f, 'utf8'), asked = circuitsMade({ name: 'p' }, { [BENCH]: text }).length > 0;
    assert.equal(asked, simBench({ name: 'p' }, BENCH, text), f);
    if (!asked) none++;
  }
  assert.ok(none > 0, 'none of a board alone');
});

// Each file that calls a synchronous function a circuit's Verilog may be made in: one that loads the generator itself, or
// one that needs none, with why. A new caller is added here, once it awaits the load.
const CALLS = /\b(viewHdl|drawingInLanguage|generateCircuit|viewProblem|linkModules|tryDrawing|submissionSources|prepareDesign|projectReference|compileProject|nodeTry)\(/;
const NO_NEED = {
  'core/c-syntax.js': 'C sources only', 'core/xise.js': 'C sources only', 'server/mcp-hls.js': 'C sources only', 'scripts/example-project.mjs': 'C sources only',
  'core/example-levels.js': 'schematics only',
  'core/circuit-sch.js': 'the generator itself, imported',
  'core/circuit-hdl-lazy.js': 'the generator, once loaded', 'core/view-hdl.js': 'synchronous: its callers', 'core/circuit-hdl.js': 'synchronous: its callers', 'core/grade-design.js': 'synchronous: its callers',
  'core/grade-author.js': 'synchronous: its callers', 'core/drawing-code.js': 'synchronous: its callers', 'core/device-try.js': 'synchronous: its callers',
  'web/js/device-menu.js': 'a processor board\'s program, no drawing\'s text given',
  'scripts/xc7-timing-vivado.mjs': 'its own prepareDesign, Vivado\'s', 'scripts/xc7-vivado-compare.mjs': 'its own prepareDesign, Vivado\'s',
  'server/mcp-try-it.js': 'its own tryDrawing, the MCP server\'s: the engine\'s', 'server/mcp-hdl.js': 'the MCP server\'s tryDrawing: the engine\'s', 'server/mcp-simulate-drawing.js': 'the MCP server\'s tryDrawing: the engine\'s',
};
test('every caller of what makes a circuit\'s HDL loads the generator, or says why not', () => {
  const files = ['core', 'web/js', 'server', 'scripts'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => /\.m?js$/.test(f)).map((f) => `${d}/${f}`));
  const callers = files.filter((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').some((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && CALLS.test(l.replace(/\s\/\/ .*$/, ''))));
  const loads = (f) => /await (loadCircuitHdl|circuitsReady)\(/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  assert.deepEqual(callers.filter((f) => !loads(f) && !NO_NEED[f]), []);
  assert.deepEqual(Object.keys(NO_NEED).filter((f) => !callers.includes(f)), [], 'no longer a caller: out of the list');
});


test('the page\'s compilation: each call right after its await of the generator, with the texts it compiles', () => {
  const calls = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'web/js')).filter((x) => x.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(ROOT, 'web/js', f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    for (const m of code.matchAll(/(?<!function )\bcompileProject\(\)/g)) calls.push([f, /await circuitsReady\((viewTexts)?\);\s*(Object\.assign\(designState, \{[^}]*\bviewTexts\b[^}]*\}\);\s*cState\.hls = hls;\s*)?$/.test(code.slice(0, m.index))]);
  }
  assert.ok(calls.length >= 5, `${calls.length} calls`);
  assert.deepEqual(calls.filter(([, ok]) => !ok), []);
});
