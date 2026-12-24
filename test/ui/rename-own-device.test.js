// UI (#9242): two boards of a bench each with a module `counter`: Rename… of one's row in the Design pane renames that
// board's alone (its file, its instance), the other's as it was; Undo and Redo take the same files; in Portuguese too, with
// the warning of a Library module that uses the name. No other warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const counter = (n) => `module counter(input clk, output q);\n  reg [${n - 1}:0] n = 0;\n  always @(posedge clk) n <= n + 1'b1;\n  assign q = n[${n - 1}];\nendmodule\n`;
const top = (name) => `module ${name}(input clk, output led);\n  counter u (.clk(clk), .q(led));\nendmodule\n`;
const FILES = { 'fa/counter.v': counter(1), 'fa/top.v': top('top'), 'fb/counter.v': counter(2), 'fb/top.v': top('top') };

async function open(page, name, more = {}) {
  await makeProject(env, { name, template: 'uart-two-fpga' });
  const read = async (p) => env.server.api('GET', `/api/projects/${name}/file?path=${encodeURIComponent(p)}`, undefined, { text: true });
  const { cables: _, ...own } = JSON.parse(await read('bench.circ.json'));
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label, module: 'top' });
  const files = { 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'fa', 0), part('N2', 'fb', 400)], wires: [] }, null, 2), ...FILES, ...more };
  for (const [f, text] of Object.entries(files)) await env.server.api('PUT', `/api/projects/${name}/file?path=${encodeURIComponent(f)}`, text);
  await page.openProject(name);
  await page.waitFor(() => window.Silinx.modules.some((m) => m.name === 'counter'), [], { what: 'the modules' });
}
const now = async (name, files) => Object.fromEntries(await Promise.all(files.map(async (f) => [f, await readWs(env, name, f)])));
const tagged = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)\b/.test(l));
// Rename… of the row of `file`'s counter (its own menu), to `to`
async function rename(page, file, to, words) {
  await page.eval(async (f) => { const m = await import('/js/design-menus.js'); m.moduleContextMenu(new MouseEvent('contextmenu', { clientX: 60, clientY: 200 }), 'counter', f); }, file);
  await page.click('body > .menu-popup .mi', { text: words.item });
  await page.waitDialog(words.title);
  assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg-overlay')].pop().querySelector('input[type=text]').value), 'counter');
  await page.eval((x) => { const i = [...document.querySelectorAll('.dlg-overlay')].pop().querySelector('input[type=text]'); i.value = x; i.dispatchEvent(new Event('input')); }, to);
  await page.dialogButton(words.title);
  await page.waitNoDialog();
}

for (const [dev, other] of [['fa', 'fb'], ['fb', 'fa']]) {
  uiTest(`#9242 a counter in two boards, ${dev}'s renamed on its row: its file and its instance alone; Undo and Redo the same files`, E, async (page) => {
    const name = `RenameOwn_${dev}`, others = [`${other}/counter.v`, `${other}/top.v`];
    await open(page, name);
    await rename(page, `${dev}/counter.v`, 'ticks', { item: 'Rename…', title: 'Rename' });
    await page.waitConsole(/^Rename: module 'counter' renamed to 'ticks'/m);
    const renamed = { [`${dev}/ticks.v`]: FILES[`${dev}/counter.v`].replace('counter', 'ticks'), [`${dev}/top.v`]: top('top').replace('counter', 'ticks') };
    assert.deepEqual(await now(name, Object.keys(renamed)), renamed);
    assert.deepEqual(await now(name, others), { [others[0]]: FILES[others[0]], [others[1]]: FILES[others[1]] });
    await page.menu('Edit', 'Undo Rename');
    await page.waitFor((f) => window.Silinx.project.files.some((x) => x.path === f), [`${dev}/counter.v`], { what: 'the name back' });
    assert.deepEqual(await now(name, Object.keys(FILES)), FILES);
    await page.menu('Edit', 'Redo Rename');
    await page.waitFor((f) => window.Silinx.project.files.some((x) => x.path === f), [`${dev}/ticks.v`], { what: 'the name again' });
    assert.deepEqual(await now(name, [...Object.keys(renamed), ...others]), { ...renamed, [others[0]]: FILES[others[0]], [others[1]]: FILES[others[1]] });
    assert.deepEqual(await tagged(page), []);
  });
}

uiTest('#9242 a Library module that uses a name each board has its own of: left as it is, said, in Portuguese', E, async (page) => {
  const name = 'RenameOwnPt', wrap = top('wrap');
  await open(page, name, { 'lib/wrap.v': wrap });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await rename(page, 'fa/counter.v', 'ticks', { item: 'Mudar o Nome…', title: 'Mudar o Nome' });
  await page.waitConsole(/lib\/wrap\.v instancia counter, que vários dispositivos têm, cada um o seu: fica como está\./);
  assert.equal(await readWs(env, name, 'lib/wrap.v'), wrap);
});
