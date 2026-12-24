// A schematic, or a module's symbol, still opening when its project is left (#10310): the next project, or the same one opened
// again, whose name is the same, gets neither, and nothing is said. web/js/drawings.js and web/js/symbol-doc.js mounted alone:
// the page's modules they import stubbed, the core's the real ones. The project's modules as they were when asked for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { compile } from '../core/compile.js';
import { newSymbol, symbolText } from '../core/schdoc.js';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

/** The module `file` of web/js with `stubs` ({ 'app.js': { … } }) for the page's modules: a name missing there is undefined. */
async function mounted(file, stubs) {
  const { outputFiles } = await build({
    entryPoints: [at(`web/js/${file}`)], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
    plugins: [{ name: 'page', setup(b) {
      b.onResolve({ filter: /^\/core\// }, (a) => ({ path: pathToFileURL(at(a.path.slice(1))).href, external: true }));
      b.onResolve({ filter: /^\.\// }, (a) => ({ path: a.path.slice(2), namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: `module.exports = globalThis.lateStubs[${JSON.stringify(a.path)}] ?? {};`, loader: 'js' }));
    } }],
  });
  globalThis.lateStubs = stubs;
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}#${Math.random()}`);
}

const V = 'module half(input a, input b, output s);\n  assign s = a ^ b;\nendmodule\n';
const PATH = 'src/half.v';
const project = () => ({ lib: compile([{ path: PATH, lang: 'verilog', text: V }]), sources: [{ path: PATH, lang: 'verilog', text: V, role: 'design' }], symbolFiles: {}, partModules: new Set() });
const EMPTY = { lib: null, sources: [], symbolFiles: {} };   // (web/js/project.js emptyDesign)

/** The page with a project open; its file's read held until go(). */
async function page() {
  const S = { project: { name: 'lab' } }, designState = project(), opened = [], said = [];
  let left = 0, go;
  const read = new Promise((r) => { go = r; });
  const say = (m) => { said.push(m); };
  const module = { name: 'half', file: PATH, ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'b', dir: 'in', width: 1 }, { name: 's', dir: 'out', width: 1 }] };
  const stubs = {
    'app.js': { S, findDoc: () => null, activateDoc: () => {}, openDoc: (d) => { opened.push(d.path); } },
    'api.js': { api: { readFile: async (pj, path) => { await read; return /\.sym\.json$/.test(path) ? symbolText(newSymbol(module)) : '{"symbols":[],"wires":[]}'; } } },
    'console.js': { log: say, logError: say, logWarning: say, uiLog: say, appLog: say },
    'state-design.js': { designState }, 'state-sync.js': { syncState: {} }, 'state-files.js': { filesState: { fileTree: [] } }, 'state-docs.js': { docsState: { docs: [] } }, 'state-panes.js': { panes: {} },
    'project-gate.js': { projectsLeft: () => left },
    'sch-editor.js': { mountSchEditor: () => ({}) }, 'symbol-editor.js': { mountSymbolEditor: () => ({}) },
  };
  const drawings = await mounted('drawings.js', stubs);
  stubs['drawings.js'] = drawings;
  const symbols = await mounted('symbol-doc.js', stubs);
  return { S, designState, opened, said, go, drawings, symbols, leave: (name) => { left++; S.project = { name }; Object.assign(designState, EMPTY); } };
}
const OPENERS = [['a schematic', (p) => p.drawings.openSch('src/half.sch.json')], ['a symbol', (p) => p.symbols.openSymbol('src/half.sym.json')]];

for (const [what, open] of OPENERS) {
  test(`#10310 ${what} opened with its project open: shown, nothing said`, async () => {
    const p = await page(), end = open(p);
    p.go(); await end;
    assert.equal(p.opened.length, 1);
    assert.deepEqual(p.said, []);
  });
  for (const [next, name] of [['the same project opened again', 'lab'], ['another project opened', 'other']]) {
    test(`#10310 ${what} still opening, ${next}: not opened while that one is read, nothing said`, async () => {
      const p = await page(), end = open(p);
      p.leave(name);
      p.go(); await end;
      assert.deepEqual([p.opened, p.said], [[], []]);
    });
    test(`#10310 ${what} still opening, ${next} and read: not opened, nothing said`, async () => {
      const p = await page(), end = open(p);
      p.leave(name); Object.assign(p.designState, project());
      p.go(); await end;
      assert.deepEqual([p.opened, p.said], [[], []]);
    });
  }
  test(`#10310 ${what} asked for while its project is read: not opened, nothing said`, async () => {
    const p = await page();
    p.leave('lab');
    const end = open(p);
    p.go(); await end;
    assert.deepEqual([p.opened, p.said], [[], []]);
  });
}

test('#10310 the project\'s modules are those of the project open when they are asked for', async () => {
  const p = await page(), asked = p.drawings.schModules();
  p.leave('other');
  const mods = await asked;
  assert.deepEqual(Object.keys(mods), ['half']);
  assert.deepEqual(mods.half.ports.map((x) => `${x.dir} ${x.name}`), ['in a', 'in b', 'out s']);
});

test('#10310 #10308 of two devices with a module of one name, a schematic\'s own when asked for, the project left meanwhile', async () => {
  const p = await page(), v = (q) => `module half(input a, output ${q});\n  assign ${q} = a;\nendmodule\n`;
  const sources = ['fa', 'fb'].map((d) => ({ path: `${d}/half.v`, lang: 'verilog', text: v(d === 'fa' ? 'x' : 'y'), role: 'design' }));
  const bench = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', wires: [], parts: ['fa', 'fb'].map((label, i) => ({ id: `N${i}`, type: 'fpga-basys2', x: i * 400, y: 0, label })) });
  Object.assign(p.S.project, { files: [], onBench: ['fa', 'fb'].map((id) => ({ id, kind: 'fpga', board: 'basys2', type: null })) });
  Object.assign(p.designState, { ...project(), lib: compile(sources), sources, viewTexts: { 'bench.circ.json': bench } });
  globalThis.lateStubs['state-files.js'].filesState.fileTree = ['bench.circ.json', ...sources.map((x) => x.path)];
  const asked = ['fa', 'fb'].map((d) => p.drawings.schModules(`${d}/top.sch.json`));
  p.leave('other');
  assert.deepEqual((await Promise.all(asked)).map((m) => m.half.ports.map((x) => x.name)), [['a', 'x'], ['a', 'y']]);
  assert.deepEqual(p.said, []);
});
