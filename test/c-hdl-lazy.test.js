// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The C to HDL compiler of Silinx HLS loaded on first use (#10589, core/c-hdl-lazy.js): out of the page's start-up; before it is loaded a C
// source gives its error, never an empty HDL without one; a load that fails says why and is tried again; the HDL is the one of
// core/c-hdl.js; and every caller that may make a C source's HDL loads it first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { bootSize, why } from '../scripts/boot-size.mjs';
import { viewHdl } from '../core/view-hdl.js';
import { cHdlError, hdlReady, loadCHdl, needsCHdl } from '../core/c-hdl-lazy.js';
import { viewProblem } from '../core/design-link.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const KEY = Symbol.for('silinx.cHdl'), C = 'int add3(int a, int b) { return a + b + 3; }\n';
const cold = () => { delete globalThis[KEY]; };
const WAIT = 'the C to HDL compiler is not loaded yet: await loadCHdl() before viewHdl';

test('#10589 the compiler and what only it needs load on first use, not at start-up', async () => {
  const r = await bootSize();
  for (const late of ['core/c-hdl.js', 'core/c-hdl-ready.js', 'core/c-schedule.js', 'core/c-margin.js', 'core/c-dataflow.js', 'core/c-fsmd.js', 'core/hls-fft-hdl.js', 'core/c-interp-count.js']) {
    assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  }
  assert.ok(why(r.graph, 'core/c-hdl-lazy.js'));
});

test('#10589 a C source before the compiler is loaded: its error, said as not loaded, no HDL; then the HDL of core/c-hdl.js, in both languages', async () => {
  cold();
  const off = viewHdl('src/add3.c', C);
  assert.deepEqual([off.text, off.module, off.notLoaded, off.errors, off.diagnostics.map((d) => [d.file, d.line, d.severity, d.message])], ['', null, true, [`src/add3.c: ${WAIT}`], [['src/add3.c', 1, 'error', WAIT]]]);
  assert.equal(viewHdl('tb/dpi.c', '#include "svdpi.h"\n'), null);   // (the simulation's: no HDL of it, loaded or not)
  assert.deepEqual([needsCHdl('src/add3.c'), needsCHdl(['a.vhd', 'b.CPP']), needsCHdl(['a.vhd', 'a.circ.json', 'c.sch.json']), needsCHdl([])], [true, true, false, false]);
  // (the module of a link, asked before: nothing of it kept)
  const pj = { name: 'p', files: [], top: null }, files = { 'src/add3.c': C };
  assert.ok(viewProblem(pj, files, { top: 'add3' }));
  await loadCHdl();
  assert.equal(viewProblem(pj, files, { top: 'add3' }), null);
  assert.equal(needsCHdl('src/add3.c'), false);
  const { cToHdl } = await import('../core/c-hdl.js');
  for (const lang of ['vhdl', 'verilog']) {
    const r = viewHdl('src/add3.c', C, { lang });
    assert.deepEqual([r.text, r.module, r.errors, r.diagnostics, r.notLoaded], [cToHdl(C, { file: 'src/add3.c', lang }).hdl, 'add3', [], [], undefined]);
  }
});

test('#10589 hdlReady: the page\'s compilation loads it for a project with a C source, for no other', async () => {
  const run = (texts) => execFileSync(process.execPath, ['--input-type=module', '-e', `const L = await import(${JSON.stringify(new URL('../core/c-hdl-lazy.js', import.meta.url).href)});
    await L.hdlReady({ name: 'p' }, ${JSON.stringify(texts)}); console.log(!!L.cHdlCompiler());`], { encoding: 'utf8' }).trim();
  assert.deepEqual([run({ 'src/a.fsm.json': '{}' }), run(null), run({ 'src/a.fsm.json': '{}', 'src/add3.c': C })], ['false', 'false', 'true']);
  await hdlReady({ name: 'p' }, undefined);
});

test('#10589 a load that fails, as with no network: the cause said by the source, tried again by the next call', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-chdl-')), flag = path.join(tmp, 'offline');
  fs.writeFileSync(flag, '');
  const hook = `import fs from 'node:fs'; export const resolve = (s, c, n) => { if (/c-hdl-ready\\.js$/.test(s) && fs.existsSync(${JSON.stringify(flag)})) throw new Error('no network'); return n(s, c); };`;
  const at = (f) => JSON.stringify(new URL(`../${f}`, import.meta.url).href);
  const code = `import { register } from 'node:module'; import fs from 'node:fs';
    register('data:text/javascript,' + encodeURIComponent(${JSON.stringify(hook)}));
    const { viewHdl } = await import(${at('core/view-hdl.js')}), { loadCHdl } = await import(${at('core/c-hdl-lazy.js')}), out = [];
    const { exportCSources } = await import(${at('core/xise.js')}), pj = { name: 'p', files: [], preferredLanguage: 'vhdl' };
    for (let k = 0; k < 2; k++) { await loadCHdl(); const r = viewHdl('a.c', ${JSON.stringify(C)}); out.push([r.module, r.errors, exportCSources(pj, { 'a.c': ${JSON.stringify(C)} }).warnings]); if (!k) fs.rmSync(${JSON.stringify(flag)}); }
    console.log(JSON.stringify(out));`;
  let o;
  try { o = JSON.parse(execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', code], { encoding: 'utf8' })); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const cause = 'a.c: the C to HDL compiler could not be loaded (no network): check the connection and reload the page';
  assert.deepEqual(o, [[null, [cause], [`a.c: not exported, its HDL could not be made (${cause})`]], ['add3', [], []]]);
  assert.equal(cHdlError(), WAIT);   // (this process's: none failed)
});

// Each file that calls a synchronous function a C source's HDL may be made in: one that loads the compiler, or needs none, with why.
const CALLS = /\b(viewHdl|viewProblem|linkModules|exportCSources|drawingCode|checkCFile|compileProject)\(/;
const NO_NEED = {
  'core/view-hdl.js': 'synchronous: its callers', 'core/design-link.js': 'synchronous: its callers', 'core/xise.js': 'synchronous: its callers', 'core/drawing-code.js': 'synchronous: its callers',
  'core/drawing-sync.js': 'drawings only', 'core/drawn-sources.js': 'drawings only', 'core/grade-design.js': 'drawings only', 'core/example-levels.js': 'schematics only', 'web/js/drawings.js': 'drawings, and circuitsReady()',
  'web/js/processes.js': 'core/c-syntax.js, which brings it', 'server/mcp-check-file.js': 'core/c-syntax.js, which brings it',
};
// The functions of those synchronous modules: a module that takes one from there, or hands it on (`export * from`, server/xise.js), is a caller too.
const MAKES = { 'core/view-hdl.js': ['viewHdl'], 'core/design-link.js': ['viewProblem', 'linkModules', 'benchNames'], 'core/xise.js': ['exportCSources'], 'core/drawing-code.js': ['drawingCode'] };
const FROM = /^(?:import|export)\s+(\*|\{[^}]*\})[^;'"]*?from\s+'(\.[^']+)'/gm;
/** Does the module `f` of the text `text` import or export one of them? */
const takes = (f, text) => [...text.matchAll(FROM)].some(([, names, at]) => (MAKES[path.posix.join(path.posix.dirname(f), at)] ?? []).some((n) => names === '*' || names.split(/[^\w$]+/).includes(n)));
test('#10998 a module that hands on a function a C source\'s HDL is made in is one of its callers', () => {
  const at = (text, f = 'server/a.js') => takes(f, text);
  assert.deepEqual([at("export * from '../core/xise.js';"), at("export { exportXise, exportCSources as c } from '../core/xise.js';"), at("import {\n  importXise,\n  exportCSources,\n} from '../core/xise.js';"), at("export * from './view-hdl.js';", 'core/b.js')], [true, true, true, true]);
  assert.deepEqual([at("import { exportXise, importXise } from '../core/xise.js';"), at("import { benchNames } from './mcp-devices.js';"), at("// export * from '../core/xise.js';")], [false, false, false]);
});

test('#10589 every caller of what makes a C source\'s HDL loads the compiler, or says why not', () => {
  // (every folder of sources, at any depth: the packages' research scripts, the open flow's checks, too)
  const under = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (/^(node_modules|build|dist|vendor)$/.test(e.name) ? [] : under(`${d}/${e.name}`)) : /\.m?js$/.test(e.name) ? [`${d}/${e.name}`] : []));
  const files = ['core', 'web', 'server', 'scripts', 'packages', 'bin', 'examples'].filter((d) => fs.existsSync(path.join(ROOT, d))).flatMap(under);
  assert.ok(files.includes('packages/silinx-fpga/research/s3e-route/open-flow.mjs'));
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const callers = files.filter((f) => takes(f, read(f)) || read(f).split('\n').some((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && CALLS.test(l.replace(/\s\/\/ .*$/, '').replace(/'[^']*'/g, "''"))));
  const loads = (f) => /await (loadCHdl|circuitsReady)\(|import (\(')?'?[./]*(core\/)?c-hdl-ready\.js'|import\('[./]*core\/c-hdl-ready\.js'\)/.test(read(f));
  assert.ok(callers.includes('server/xise.js'));
  assert.deepEqual(callers.filter((f) => !loads(f) && !NO_NEED[f]), []);
  assert.deepEqual(Object.keys(NO_NEED).filter((f) => !callers.includes(f)), [], 'no longer a caller: out of the list');
});
