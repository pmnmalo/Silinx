// UI (#11331): in the Design pane a click on a module's row marks the rows of that module, wherever in the row it is: its
// name, its badge (which opens its file too), its badge's right-click, its [I/O Pins] tag; a module's rows with several devices
// having one of its name, its own device's alone; the arrow that folds a row selects nothing and marks nothing. In Portuguese
// too. The exact warnings: none.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const mod = (name, body) => `module ${name}(input a, output y);\n  ${body}\nendmodule\n`;
const FILES = (d) => ({ [`${d}/src/top.v`]: mod('top', `wire w; inv u0 (.a(a), .y(w)); inv u1 (.a(w), .y(y)); wire z; buff_${d} u2 (.a(a), .y(z));`),
  [`${d}/src/inv.v`]: mod('inv', 'assign y = ~a;'), [`${d}/src/buff_${d}.v`]: mod(`buff_${d}`, 'assign y = a;') });

async function open(page, name) {
  await makeProject(env, { name, template: 'uart-two-fpga' });
  const file = `/api/projects/${name}/file?path=`;
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`, undefined, { text: true }));
  const parts = [['aa', 'fpga-basys3'], ['cc', 'fpga-basys2']].map(([label, type], k) => ({ id: `N${k + 1}`, type, x: k * 400, y: 0, label, module: 'top' }));
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2), ...FILES('aa'), ...FILES('cc') })) await env.server.api('PUT', file + encodeURIComponent(f), text);
  await page.openProject(name);
  await page.waitFor(() => document.querySelectorAll('#hier .row[data-module="inv"]').length === 4 && document.querySelector('#hier .row[draggable="true"]'), [], { what: 'the rows' });
}
// the part `sel` of the first row of the file `f` clicked, as a pointer does, and the rows marked then: the selected row's file, theirs
async function click(page, f, sel, opts = {}) {
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the last command ended' });
  const i = await page.eval((file, s) => [...document.querySelectorAll(`#hier ${s}`)].findIndex((e) => e.closest('.row').source?.file === file), f, `.row ${sel}`);
  assert.ok(i >= 0, `${f} ${sel}`);
  await page.click(`#hier .row ${sel}`, { index: i, ...opts });
  return marks(page);
}
const marks = (page) => page.eval(() => ({ sel: document.querySelector('#hier .row.sel')?.source?.file ?? null, marked: [...document.querySelectorAll('#hier .row.same-mod')].map((r) => r.source?.file) }));

for (const lang of ['en', 'pt']) {
  uiTest(`#11331 a row's badge, its menu and its tag mark its module's rows as its name does (${lang})`, E, async (page) => {
    await open(page, `Marks${lang}`);
    try {
      await page.eval(async (l) => { (await import('/js/i18n.js')).setLanguage(l); await window.SilinxApp.reloadProject(); }, lang);
      await page.leftTab('design');
      const inv = { sel: 'aa/src/inv.v', marked: ['aa/src/inv.v', 'aa/src/inv.v'] };
      const buff = { sel: 'cc/src/buff_cc.v', marked: ['cc/src/buff_cc.v'] };
      assert.deepEqual(await click(page, 'aa/src/inv.v', '> .lbl'), inv);
      // (its badge: its file opened too)
      assert.deepEqual(await click(page, 'cc/src/buff_cc.v', '.badge'), buff);
      await page.waitFor(() => window.Silinx.active?.path === 'cc/src/buff_cc.v', [], { what: 'its file open' });
      assert.deepEqual(await marks(page), buff);   // (the pane drawn again since)
      assert.deepEqual(await click(page, 'aa/src/inv.v', '.badge'), inv);
      // (its badge's right-click: its menu)
      assert.deepEqual(await click(page, 'cc/src/buff_cc.v', '.badge', { button: 'right' }), buff);
      await page.waitForSelector('body > .menu-popup');
      await page.key('Escape');
      // (a top's tag)
      const top = { sel: 'cc/src/top.v', marked: ['cc/src/top.v'] };
      assert.deepEqual(await click(page, 'cc/src/top.v', '.row-tag'), top);
      // (the arrow: neither selected nor marked)
      assert.deepEqual(await click(page, 'aa/src/top.v', '> .twisty'), top);
      assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)\b/.test(l)), []);
    } finally {
      await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    }
  }, { timeout: 90000 });
}
