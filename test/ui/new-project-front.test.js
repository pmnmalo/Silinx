// UI (#9965): a document the user opens while New Project is still at work stays in front, the new project's first document
// (its bench, its program) opened behind it; the bench in front when none was opened. An FPGA board's example and a
// processor board's. A document closed is not kept for having been in front. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, chromeOnly } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// File ▸ New Project… to its end (its toast): `open` what the user opens as the project opens, its
// first document not opened yet: a file ({ file }), closed ({ close }) and opened again ({ again }), or iMPACT, then a tab
// clicked ({ tab })
async function make(page, name, { type = null, template, board = null, open = null } = {}) {
  await page.eval((o) => {
    if (o) addEventListener('silinx:project-opened', async () => {
      if (o.file) await window.SilinxApp.openFile(o.file); else await window.SilinxApp.openImpact();
      if (o.close) await window.SilinxApp.closeDoc(window.Silinx.docs.find((d) => d.path === o.file));
      if (o.again) await window.SilinxApp.openFile(o.file);
      if (o.tab) document.querySelector(`#left-tabs .tab[data-page="${o.tab}"]`).click();
    }, { once: true });
  }, open);
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  if (type) await page.fill('.dlg-overlay .board-type', type);   // (its Board Type: a processor's)
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', template, { index: 0 });
  if (board) await page.fill('.dlg-overlay .wiz-main select', board, { index: 1 });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main select').value), template);
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitFor((n) => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes(`Project ${n} created`)), [name], { what: `${name} made`, timeout: 30000 });
  await page.eval(() => new Promise((r) => setTimeout(r, 0)));
  return page.eval(() => ({ front: window.Silinx.active?.id, shown: [...document.querySelectorAll('.doc:not([hidden])')].length, docs: window.Silinx.docs.map((d) => d.id).sort(), page: document.getElementById('left').dataset.page }));
}
const clean = async (page) => assert.doesNotMatch(await page.consoleText(), /^\s*(ERROR|WARNING)/m);

uiTest('#9965 New Project from an example: iMPACT opened meanwhile stays in front, its page too, the bench behind it; none opened, the bench', E, async (page) => {
  const r = await make(page, 'FrontImpact', { template: 'blinky-fpga', board: 'basys3', open: {} });
  assert.deepEqual(r, { front: 'impact', shown: 1, docs: ['circ:bench.circ.json', 'impact'], page: 'impl' });
  assert.deepEqual(await make(page, 'FrontBench', { template: 'blinky-fpga', board: 'basys3' }), { front: 'circ:bench.circ.json', shown: 1, docs: ['circ:bench.circ.json'], page: 'design' });
  await clean(page);
});

uiTest('#9965 an iMPACT opened and a tab clicked meanwhile: both stay in front', E, async (page) => {
  const r = await make(page, 'FrontTab', { template: 'blinky-fpga', board: 'basys3', open: { tab: 'files' } });
  assert.deepEqual([r.front, r.page], ['impact', 'files']);
  await clean(page);
});

uiTest('#9965 a processor board\'s example: a source opened meanwhile stays in front, its program and its bench behind it; none opened, the bench', E, async (page) => {
  const r = await make(page, 'FrontUno', { type: 'avr', template: 'blinky-arduino', open: { file: 'silinx.json' } });
  assert.equal(r.front, 'file:silinx.json');
  assert.ok(r.docs.includes('circ:bench.circ.json') && r.docs.length === 3, r.docs.join(' '));   // (its program too)
  assert.equal((await make(page, 'FrontUno2', { type: 'avr', template: 'blinky-arduino' })).front, 'circ:bench.circ.json');
  await clean(page);
});

uiTest('#10101 a source opened and closed meanwhile: the bench in front; opened again, it is', E, async (page) => {
  const o = { file: 'silinx.json', close: true };
  assert.deepEqual(await make(page, 'FrontShut', { template: 'blinky-fpga', board: 'basys3', open: o }), { front: 'circ:bench.circ.json', shown: 1, docs: ['circ:bench.circ.json'], page: 'design' });
  const r = await make(page, 'FrontAgain', { template: 'blinky-fpga', board: 'basys3', open: { ...o, again: true } });
  assert.deepEqual([r.front, r.docs], ['file:silinx.json', ['circ:bench.circ.json', 'file:silinx.json']]);
  await clean(page);
});

// (the last document brought to the front was kept whole once closed, its editor and its nodes: the side panels' test of
// #4365 and the memory's ISim)
uiTest('#10101 a document in front, closed: collected, not kept as the one the user chose', E, async (page) => {
  await make(page, 'FrontClosed', { template: 'blinky-fpga', board: 'basys3' });
  await page.eval(async () => {
    const A = window.SilinxApp;
    await A.closeDoc(window.Silinx.active);
    await A.openFile('basys3/src/speed_ctrl.asm.json');
    const d = window.Silinx.active;
    window.__closed = [new WeakRef(d), new WeakRef(d.el)];
    await A.closeDoc(d);
  });
  await new Promise((r) => setTimeout(r, 500));   // (the editor's own timers and frames, which hold it until they fire)
  for (let i = 0; i < 3; i++) await page.send('HeapProfiler.collectGarbage');
  assert.deepEqual(await page.eval(() => window.__closed.map((r) => r.deref() === undefined)), [true, true], 'the document, its element');
  await clean(page);
}, { skip: chromeOnly });
