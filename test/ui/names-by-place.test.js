// UI (#9242): a module's name is unique in its place: New Source makes a `counter` in a board that has none while the other
// has one, and refuses it, in the wizard, where it is taken, naming the place; Rename's window the same; Move to ▸ from the
// row of one of two of a name moves that one. In Portuguese too. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const mod = (name, n = 1) => `module ${name}(input clk, output q);\n  reg [${n - 1}:0] n = 0;\n  always @(posedge clk) n <= n + 1'b1;\n  assign q = n[${n - 1}];\nendmodule\n`;

async function open(page, name, files) {
  await makeProject(env, { name, template: 'uart-two-fpga' });
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `/api/projects/${name}/file?path=bench.circ.json`, undefined, { text: true }));
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label });
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'fa', 0), part('N2', 'fb', 400)], wires: [] }, null, 2), ...files })) await env.server.api('PUT', `/api/projects/${name}/file?path=${encodeURIComponent(f)}`, text);
  await page.openProject(name);
  await page.waitFor(() => window.Silinx.modules.some((m) => m.name === 'counter'), [], { what: 'the modules' });
}
const tagged = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)\b/.test(l));
const taken = (page, name, path) => page.eval(async (n, p) => {
  const [{ moduleElsewhere }, { takenMessage }, { t }] = await Promise.all([import('/js/wizards.js'), import('/core/module-names.js'), import('/js/i18n.js')]);
  const m = moduleElsewhere(n, p);
  return m ? t(takenMessage(n, m, p)) : null;
}, name, path);
const menu = (page, file) => page.eval(async (f) => { const m = await import('/js/design-menus.js'); m.moduleContextMenu(new MouseEvent('contextmenu', { clientX: 60, clientY: 200 }), 'counter', f); }, file);

uiTest('#9242 a name another board has is free, its own board\'s and the Library\'s refused in the window, the place named, in Portuguese too', E, async (page) => {
  await open(page, 'NamesByPlace', { 'fa/counter.v': mod('counter'), 'fb/ticks.v': mod('ticks'), 'lib/common.v': mod('common') });
  assert.equal(await taken(page, 'counter', 'fb/counter.v'), null);
  assert.equal(await taken(page, 'counter', 'fa/other.v'), "A module named 'counter' already exists in fa. Choose another name.");
  const type = (x) => page.eval((v) => { const i = [...document.querySelectorAll('.dlg-overlay')].pop().querySelector('input[type=text]'); i.value = v; i.dispatchEvent(new Event('input')); }, x);
  const why = () => page.eval(() => [...[...document.querySelectorAll('.dlg-overlay')].pop().querySelectorAll('.hint')].pop().textContent);
  // Rename's window: fa's counter to the Library's name refused there, then to fb's, free
  await menu(page, 'fa/counter.v');
  await page.click('body > .menu-popup .mi', { text: 'Rename…' });
  await page.waitDialog('Rename');
  await type('common');
  await page.dialogButton('Rename');
  assert.equal(await why(), "'common' is a Library module (lib/common.v): a device's or the bench's module cannot have its name. Choose another name.");
  await type('ticks');
  await page.dialogButton('Rename');
  await page.waitNoDialog();
  await page.waitConsole(/^Rename: module 'counter' renamed to 'ticks'/m);
  assert.deepEqual([await readWs(env, 'NamesByPlace', 'fa/ticks.v'), await readWs(env, 'NamesByPlace', 'fb/ticks.v')], [mod('ticks'), mod('ticks')]);
  assert.deepEqual(await tagged(page), []);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  assert.equal(await taken(page, 'ticks', 'fa/x.v'), "Já existe um módulo chamado 'ticks' em fa. Escolha outro nome.");
  // (both boards have one now: either is named)
  assert.match(await taken(page, 'ticks', 'lib/x.v'), /^Já existe um módulo chamado 'ticks' em f[ab]: o nome de um módulo da Biblioteca é de todos os dispositivos\. Escolha outro nome\.$/);
});

uiTest('#9242 Move to ▸ Bench from the row of one of two counters moves that board\'s; the other stays', E, async (page) => {
  await open(page, 'MoveOneOfTwo', { 'fa/counter.v': mod('counter', 1), 'fb/counter.v': mod('counter', 2) });
  await page.eval(async () => { const m = await import('/js/library-moves-ui.js'); await m.moveModuleCmd('counter', 'bench', 'fb'); });
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'src/counter.v'), [], { what: 'the module on the bench' });
  assert.deepEqual([await readWs(env, 'MoveOneOfTwo', 'src/counter.v'), await readWs(env, 'MoveOneOfTwo', 'fa/counter.v')], [mod('counter', 2), mod('counter', 1)]);
  assert.deepEqual(await tagged(page), []);
});

// (a command run as the menus run it: one Undo step)
uiTest('#9242 Undo of a move with a twin in another board: that board\'s module back in its place, the twin and the bench as they were; Move to Library refused, nothing moved', E, async (page) => {
  await open(page, 'UndoMoveTwin', { 'fa/counter.v': mod('counter', 1), 'fb/counter.v': mod('counter', 2) });
  const files = ['fa/counter.v', 'fb/counter.v', 'src/counter.v', 'lib/counter.v', 'bench.circ.json'];
  const now = async () => Object.fromEntries(await Promise.all(files.map(async (f) => [f, await env.server.api('GET', `/api/projects/UndoMoveTwin/file?path=${encodeURIComponent(f)}`, undefined, { text: true }).catch(() => null)])));
  const paths = () => page.eval(() => window.Silinx.project.files.map((f) => f.path).filter((p) => /counter/.test(p)).sort());
  const had = await now();
  assert.deepEqual([had['fa/counter.v'], had['fb/counter.v'], had['src/counter.v'], had['lib/counter.v']], [mod('counter', 1), mod('counter', 2), null, null]);
  await page.eval(async () => { const m = await import('/js/library-moves-ui.js'); await window.SilinxApp.history.run('Move to the bench', () => m.moveModuleCmd('counter', 'bench', 'fb')); });
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'src/counter.v'), [], { what: 'the module on the bench' });
  assert.deepEqual(await paths(), ['fa/counter.v', 'src/counter.v']);
  await page.menu('Edit', 'Undo Move to the bench');
  await page.waitConsole(/^Undo: Move to the bench\.$/m);
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'fb/counter.v'), [], { what: 'the module back' });
  assert.deepEqual(await now(), had);
  assert.deepEqual(await paths(), ['fa/counter.v', 'fb/counter.v']);
  assert.deepEqual(await tagged(page), []);
  // (a Library module's name is every place's: the other board's takes it)
  await page.eval(async () => { const m = await import('/js/library-moves-ui.js'); await m.moveToLibraryCmd('counter', 'fb'); });
  await page.waitConsole(/^ERROR: Move to Library: .*counter.*\bfa\b/m);
  assert.deepEqual(await now(), had);
});

uiTest('#9242 the rows of two of a name: a device\'s and the bench\'s unmarked, the second\'s menu with its top and its moves, the module moved its own', E, async (page) => {
  await open(page, 'TwinRows', { 'fa/counter.v': mod('counter', 1), 'fb/counter.v': mod('counter', 2), 'src/counter.v': mod('counter', 3) });
  // (each place's row its own module's, none a second one, #11301)
  const rows = await page.waitFor(() => { const r = [...document.querySelectorAll('#hier .row[data-module="counter"]')]; return r.length === 3 && r.map((x) => [x.dataset.key, x.source.file]); }, [], { what: 'the three rows' });
  assert.deepEqual(rows.map(([, f]) => f).sort(), ['fa/counter.v', 'fb/counter.v', 'src/counter.v']);
  assert.equal(await page.eval(() => document.querySelectorAll('#hier .row[data-key^="dup:"]').length), 0);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => r.textContent).filter((x) => /redefined/.test(x))), []);
  const [key] = rows.find(([, f]) => f === 'fa/counter.v'), dev = 'fa', n = 1;
  const i = await page.eval((k) => [...document.querySelectorAll('#hier .row')].findIndex((r) => r.dataset.key === k), key);
  await page.click('#hier .row', { index: i, button: 'right' });
  const items = await page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((x) => x.textContent.trim()); return m.length ? m : null; }, [], { what: 'the menu' });
  for (const x of ['Set as Top Module', 'Rename…', 'Move to Library']) assert.ok(items.some((t) => t.startsWith(x)), `${x}: ${items}`);
  await page.click('body > .menu-popup .mi', { text: 'Set as Top Module' });
  await page.waitFor((d) => { const t = window.Silinx.viewTexts?.['bench.circ.json']; return !!t && JSON.parse(t).parts.find((p) => p.label === d)?.module === 'counter'; }, [dev], { what: `${dev}'s top` });
  const parts = JSON.parse(await readWs(env, 'TwinRows', 'bench.circ.json')).parts;
  assert.deepEqual(parts.map((p) => p.module ?? null), dev === 'fa' ? ['counter', null] : [null, 'counter']);
  assert.equal(await readWs(env, 'TwinRows', `${dev}/counter.v`), mod('counter', n));
  assert.deepEqual(await tagged(page), []);
});

uiTest('#9242 Undo of a delete whose name another writer took since: the file back, the other kept, the clash marked; nothing lost', E, async (page) => {
  await open(page, 'UndoTaken', { 'fa/counter.v': mod('counter', 1), 'fa/keep.v': mod('keep') });
  await page.eval(async () => { const m = await import('/js/design.js'); window.gone = window.SilinxApp.history.run('Remove', () => m.removeModule('fa/counter.v', 'delete')); });
  await page.waitFor(() => document.querySelector('.dlg-overlay') || !window.Silinx.modules.some((m) => m.name === 'counter'), [], { what: 'the question' });
  if (await page.dialogCount()) await page.dialogButton('Remove and Delete File');
  await page.waitFor(() => !window.Silinx.modules.some((m) => m.name === 'counter'), [], { what: 'the module gone' });
  // (since: once the command has ended, its reload too; what is written while it runs is held to be its own)
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
  await env.server.api('PUT', `/api/projects/UndoTaken/file?path=${encodeURIComponent('fa/other.v')}`, mod('counter', 2));
  await page.menu('Edit', 'Undo Remove');
  await page.waitFor(() => window.Silinx.modules.some((m) => m.name === 'counter'), [], { what: 'the module back' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((r) => /redefined in (counter|other)\.v/.test(r.textContent)), [], { what: 'the clash marked' });
  assert.deepEqual([await readWs(env, 'UndoTaken', 'fa/counter.v'), await readWs(env, 'UndoTaken', 'fa/other.v')], [mod('counter', 1), mod('counter', 2)]);
});
