// UI (#11302): the search box's commands (Ctrl+K) on a bench of several devices: Set / Unset as Top Module, I/O Pin Planning and the
// Design Summary are the selected row's device's, whichever device is last; with none selected, or one that is no FPGA, refused with
// the reason, in Portuguese too; one device alone as before.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const TYPE = { aa: 'fpga-basys3', bb: 'fpga-nexys3', cc: 'fpga-basys2', uno: 'arduino-uno' };
const gate = 'module gate(input a, input b, output y);\n  assign y = a & b;\nendmodule\n';
const top = 'module top(input a, input b, output y);\n  gate u (.a(a), .b(b), .y(y));\nendmodule\n';

async function open(page, name, order, more = {}) {
  await makeProject(env, { name, template: 'uart-two-fpga' });
  const file = `/api/projects/${name}/file?path=`;
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`, undefined, { text: true }));
  const parts = order.map((label, k) => ({ id: `N${k + 1}`, type: TYPE[label], x: k * 400, y: 0, label, ...(label === 'uno' ? {} : { module: 'top' }) }));
  const files = { 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2), ...more };
  for (const d of order) if (d !== 'uno') Object.assign(files, { [`${d}/src/gate.v`]: gate, [`${d}/src/top.v`]: top });
  for (const [f, text] of Object.entries(files)) await env.server.api('PUT', file + encodeURIComponent(f), text);
  await page.openProject(name);
  await page.waitFor((n) => document.querySelectorAll('#hier .row[data-module="top"]').length >= n, [order.filter((d) => d !== 'uno').length], { what: 'the tops\' rows' });
}
// the row of the module `mod` (null: the device's own) under the device `dev`, selected
async function select(page, dev, mod) {
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the last command ended' });
  const { i } = await page.waitFor((d, m) => {
    const rows = [...document.querySelectorAll('#hier .row')], own = rows.find((r) => r.dataset.key?.startsWith('node:') && r.dataset.key.endsWith(`:${d}`));
    const k = m ? rows.findIndex((r) => r.dataset.module === m && own?.closest('li').contains(r)) : rows.indexOf(own);
    return k < 0 ? null : { i: k };
  }, [dev, mod], { what: `${dev}'s row of ${mod}` });
  await page.click('#hier .row', { index: i });
}
// a command of the search box, chosen as a user does
async function command(page, label) {
  await page.eval(() => { import('/js/menus.js').then((m) => m.showPalette()); });
  await page.waitFor(() => document.querySelector('.pal-input'), [], { what: 'the search box' });
  await page.eval((t) => { const i = document.querySelector('.pal-input'); i.value = t; i.dispatchEvent(new Event('input')); }, label);
  const i = await page.waitFor((t) => { const k = [...document.querySelectorAll('.pal-overlay .pal-label')].findIndex((e) => e.textContent.includes(t)); return k < 0 ? null : { k }; }, [label], { what: label });
  await page.click('.pal-overlay .pal-label', { index: i.k });
  await page.waitFor(() => !document.querySelector('.pal-overlay'), [], { what: 'the search box closed' });
}
const tops = async (name) => Object.fromEntries(JSON.parse(await readWs(env, name, 'bench.circ.json')).parts.map((p) => [p.label, p.module ?? null]));
const doc = (page, id) => page.waitFor((x) => !!window.SilinxApp.findDoc(x), [id], { what: id });

for (const order of [['aa', 'bb', 'cc'], ['cc', 'bb', 'aa']]) {
  const name = `Box${order.join('')}`;
  uiTest(`#11302 (${order.join(', ')}): Set and Unset as Top Module, I/O Pin Planning and the Design Summary of the search box are the selected row's device's`, E, async (page) => {
    await open(page, name, order);
    const was = { aa: 'top', bb: 'top', cc: 'top' };
    for (const d of ['aa', 'cc']) {
      await select(page, d, 'gate');
      await command(page, 'Set as Top Module');
      await page.waitConsole(new RegExp(`'gate' is now ${d}'s top module`));
      was[d] = 'gate';
      assert.deepEqual(await tops(name), was);
    }
    await select(page, 'aa', 'gate');
    await command(page, 'Unset as Top Module');
    await page.waitConsole(/'gate' is no longer aa's top module/);
    was.aa = null;
    assert.deepEqual(await tops(name), was);
    for (const mod of ['top', null]) {
      await select(page, 'bb', mod);
      await command(page, 'I/O Pin Planning');
      await doc(page, 'pins:bb');
      await command(page, 'Design Summary');
      await doc(page, 'summary:bb');
      assert.deepEqual(await page.eval(async () => { const A = window.SilinxApp, own = ['pins', 'summary'].filter((x) => A.findDoc(x)); for (const x of ['pins:bb', 'summary:bb']) await A.closeDoc(A.findDoc(x)); return own; }), []);
    }
    await select(page, 'aa', 'gate');
    await command(page, 'Design Summary');
    await page.waitConsole(/ERROR: Design Summary: aa: no top module \(Set as Top Module on one of its modules\)/);
  }, { timeout: 240000 });
}

uiTest('#11302 an FPGA beside an Arduino: a device that is no FPGA, or none selected, refused with the reason, in Portuguese too; the bench\'s own module of a device\'s name is not the device\'s', E, async (page) => {
  await open(page, 'BoxUno', ['cc', 'uno'], { 'src/gate.v': gate });
  const had = await readWs(env, 'BoxUno', 'bench.circ.json');
  for (const [title, sel, said] of [['I/O Pin Planning', 'uno', /ERROR: I\/O Pin Planning: uno is not an FPGA/], ['Design Summary', 'uno', /ERROR: Design Summary: uno is not an FPGA/],
    ['I/O Pin Planning', null, /WARNING: I\/O Pin Planning: Select a device, or a module of one, in the Design pane first\./], ['Design Summary', null, /WARNING: Design Summary: Select a device, or a module of one, in the Design pane first\./]]) {
    if (sel) await select(page, sel, null);
    else await page.click('#hier .row[data-key="project"]');
    await command(page, title);
    await page.waitConsole(said);
  }
  assert.deepEqual(await page.eval(() => ['pins', 'pins:cc', 'pins:uno', 'summary:cc', 'summary:uno'].filter((x) => window.SilinxApp.findDoc(x))), []);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitConsole(/uno não é uma FPGA/);
  await page.waitConsole(/Selecione primeiro um dispositivo, ou um módulo de um, no painel Projeto\./);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // (the bench's own gate, the FPGA having one: moved into it or refused, never cc's taken in silence)
  await page.eval(() => [...document.querySelectorAll('#hier .row[data-module="gate"]')].find((r) => r.source?.file === 'src/gate.v').click());
  await command(page, 'Set as Top Module');
  await page.waitFor(() => document.querySelector('.dlg-overlay') || /Set as Top Module/.test(document.body.textContent), [], { what: 'its answer' });
  if (await page.eval(() => !!document.querySelector('.dlg-overlay'))) await page.dialogButton('Cancel');
  assert.equal(await readWs(env, 'BoxUno', 'bench.circ.json'), had);
}, { timeout: 240000 });

uiTest('#11302 one FPGA alone: the search box\'s commands as before', E, async (page) => {
  await makeProject(env, { name: 'BoxOne', template: 'pong-fpga' });
  await page.openProject('BoxOne');
  await page.waitFor(() => document.querySelector('#hier .row[data-module="sevenseg"]'), [], { what: 'its rows' });
  await command(page, 'I/O Pin Planning');
  await doc(page, 'pins');
  await command(page, 'Design Summary');
  await doc(page, 'summary');
  await page.click('#left-tabs .tab[data-page="design"]');
  await page.click('#hier .row[data-module="sevenseg"]');
  await command(page, 'Set as Top Module');
  await page.waitFor(() => window.SilinxApp.S.project.top === 'sevenseg', [], { what: 'the top' });
}, { timeout: 120000 });
