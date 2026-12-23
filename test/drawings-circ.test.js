// The digital circuits' module (web/js/drawings-circ.js, split out of drawings.js, #10079), mounted alone: the page's modules it
// imports stubbed, the core's the real ones. A circuit's row's menu, one already open, one that cannot be read, the parts
// made again only when a circuit is open; and drawings.js still exports what moved. A circuit edited and saved: test/ui.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

/** The module with `stubs` ({ 'app.js': { … } }) for the page's modules: a name missing there is undefined. */
async function mounted(stubs) {
  const { outputFiles } = await build({
    entryPoints: [at('web/js/drawings-circ.js')], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
    plugins: [{ name: 'page', setup(b) {
      b.onResolve({ filter: /^\/core\// }, (a) => ({ path: pathToFileURL(at(a.path.slice(1))).href, external: true }));
      b.onResolve({ filter: /^\.\// }, (a) => ({ path: a.path.slice(2), namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: `module.exports = globalThis.circStubs[${JSON.stringify(a.path)}] ?? {};`, loader: 'js' }));
    } }],
  });
  globalThis.circStubs = stubs;
  try { return await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}#${Math.random()}`); } finally { delete globalThis.circStubs; }
}

test('drawings-circ.js: a circuit\'s row\'s menu, its commands in order', async () => {
  let shown = null;
  const did = [];
  const m = await mounted({
    'ui.js': { popupMenu: (items, x, y) => { shown = { items, x, y }; }, removeItems: () => [{ label: 'Remove…' }] },
    'design.js': { topMenuItem: (top, run, file) => ({ label: `Top ${top} ${file}`, action: run }) },
    'rename.js': { renameDialog: (f) => did.push(`rename ${f}`) },
    'drawings.js': { drawnTop: () => 'lab', setViewAsTop: (f) => did.push(`top ${f}`), drawingCommands: (f) => [{ label: `Commands ${f}` }], clashItem: () => null },
  });
  m.circuitContextMenu({ clientX: 3, clientY: 4 }, 'src/lab.circ.json');
  assert.deepEqual(shown.items.map((i) => i.label), ['Open', 'Top lab src/lab.circ.json', 'Rename…', 'Duplicate…', 'Remove…', 'Commands src/lab.circ.json']);
  assert.deepEqual([shown.x, shown.y], [3, 4]);
  shown.items[1].action(); shown.items[2].action();
  assert.deepEqual(did, ['top src/lab.circ.json', 'rename src/lab.circ.json']);
});

test('drawings-circ.js: a circuit already open is shown; one that cannot be read is said, no document opened', async () => {
  const open = { id: 'circ:a.circ.json' }, did = [];
  const m = await mounted({
    'app.js': { S: { project: { name: 'P' } }, findDoc: (id) => (id === open.id ? open : null), activateDoc: (d) => did.push(d.id), openDoc: () => did.push('opened') },
    'api.js': { api: { readFile: async () => '{ not JSON' } },
    'console.js': { logError: (text) => did.push(text) },
    'state-design.js': { designState: {} },
  });
  await m.openCircuit('a.circ.json');
  assert.deepEqual(did.splice(0), ['circ:a.circ.json']);
  await m.openCircuit('b.circ.json');
  assert.equal(did.length, 1);
  assert.match(did[0], /^cannot open b\.circ\.json: ./);
});

test('drawings-circ.js: the parts made again for the open circuits only', async () => {
  const docs = [{}];
  const m = await mounted({ 'state-docs.js': { docsState: { docs } }, 'state-design.js': { designState: {} } });
  let drawn = 0;
  m.refreshModuleParts();
  docs.push({ circuitEditor: { partsChanged: () => { drawn++; } } }, { circuitEditor: {} });
  m.refreshModuleParts();
  assert.equal(drawn, 1);
});

test('drawings.js still exports what moved, and what the module takes from it', () => {
  const read = (f) => fs.readFileSync(at(`web/js/${f}`), 'utf8');
  const code = read('drawings.js'), taken = /^import \{([^}]*)\} from '\.\/drawings\.js';/m.exec(read('drawings-circ.js'))[1].split(',').map((s) => s.trim());
  const again = [...code.matchAll(/^export \{([^}]*)\};/gm)].flatMap((x) => x[1].split(',').map((s) => s.trim()));
  for (const n of ['circuitContextMenu', 'openCircuit', 'refreshModuleParts']) assert.ok(again.includes(n), n);
  for (const n of taken) assert.match(code, new RegExp(`^export (?:async )?(?:function|const) ${n}\\b`, 'm'), n);
});
