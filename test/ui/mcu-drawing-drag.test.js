// UI (#7803): a microcontroller's drawing dragged out of its device's row in the Design pane, as Move to ▸ moves it
// (uart-fpga-pic24: an Explorer 16/32's state diagram, its C made in pic/): its row draggable; dragged onto the bench's
// row, moved to the bench (its C removed, its VHDL made in src/; no chip: it had no HDL); back onto pic's row, its C
// again; onto the FPGA's row, its VHDL there; its row's menu with Move to ▸ and Move to Library, as an FPGA's module's.
// In Portuguese: the submenu and the console's line. No warnings, no errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NAME = 'McuDrag';
const ROOT = path.join(import.meta.dirname, '..', '..');
const has = (f) => fs.existsSync(path.join(env.server.workspace, NAME, f));
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const items = (page, sel = 'body > .menu-popup') => page.eval((s) => [...document.querySelectorAll(`${s} > .mi .lbl`)].map((x) => x.textContent.trim()), sel);
// the module's row dragged onto the row whose key matches `key` (a CSS attribute test)
const drag = (page, mod, key) => page.eval((m, k) => {
  const dt = new DataTransfer(), src = document.querySelector(`#hier .row[data-module="${m}"]`), dst = document.querySelector(`#hier .row${k}`);
  src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
}, mod, key);
// ctl's row: its key, draggable, the node it is under
const ctlRow = (page) => page.waitFor(() => {
  const r = document.querySelector('#hier .row[data-module="ctl"]');
  return r && { key: r.dataset.key, draggable: r.draggable, under: r.closest('ul')?.previousElementSibling?.dataset.key ?? null };
}, [], { what: 'ctl\'s row' });
const BENCH = '[data-key="project"]', PIC = '[data-key^="node:"][data-key$=":pic"]', FPGA = '[data-key^="node:"][data-key$=":fpga"]';

uiTest('#7803 a PIC24 board\'s state diagram dragged to the bench, back, to the FPGA; its row\'s Move to ▸; Portuguese', E, async (page) => {
  const fsm = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8'));
  delete fsm.generatedFile;
  await makeProject(env, { name: NAME, template: 'uart-fpga-pic24', files: { 'pic/ctl.fsm.json': JSON.stringify({ ...fsm, name: 'ctl' }, null, 2) } });
  await page.openProject(NAME);
  await page.leftTab('design');
  await page.waitFor(() => (window.Silinx.fileTree || []).includes('pic/ctl.c'), [], { what: 'its C made', timeout: 30000 });
  // its row under pic's, a module's: draggable
  const r = await ctlRow(page);
  assert.deepEqual([r.key, r.draggable, /:pic$/.test(r.under)], ['cpu:pic/ctl.fsm.json', true, true]);
  // onto the bench's row: moved there (no chip: no HDL of it yet), its C removed, its VHDL made
  await drag(page, 'ctl', BENCH);
  await page.waitConsole(/^Move to the bench: ctl \(pic\/ctl\.fsm\.json → src\/ctl\.fsm\.json\); pic\/ctl\.c removed; src\/ctl\.vhd generated from src\/ctl\.fsm\.json\.$/m);
  assert.equal(await page.eval(() => document.querySelector('body > .menu-popup')), null);
  assert.ok(has('src/ctl.fsm.json') && has('src/ctl.vhd') && !has('pic/ctl.c') && !has('pic/ctl.fsm.json'));
  // back onto pic's row: its C again
  await page.waitFor(() => document.querySelector('#hier .row[data-module="ctl"]')?.dataset.key !== 'cpu:pic/ctl.fsm.json', [], { what: 'its row moved' });
  await drag(page, 'ctl', PIC);
  await page.waitConsole(/^Move to pic: ctl \(src\/ctl\.vhd → pic\/ctl\.vhd, src\/ctl\.fsm\.json → pic\/ctl\.fsm\.json\); pic\/ctl\.fsm\.json: its node's language is C: its file is now pic\/ctl\.c \(pic\/ctl\.vhd removed\)\.$/m);
  assert.ok(has('pic/ctl.fsm.json') && has('pic/ctl.c') && !has('src/ctl.vhd') && !has('pic/ctl.vhd'));
  // onto the FPGA's row: its VHDL there
  await page.waitFor(() => document.querySelector('#hier .row[data-module="ctl"]')?.dataset.key === 'cpu:pic/ctl.fsm.json', [], { what: 'its row under pic again' });
  await drag(page, 'ctl', FPGA);
  await page.waitConsole(/^Move to fpga: ctl \(pic\/ctl\.fsm\.json → fpga\/ctl\.fsm\.json\); pic\/ctl\.c removed; fpga\/ctl\.vhd generated from fpga\/ctl\.fsm\.json\.$/m);
  assert.ok(has('fpga/ctl.fsm.json') && has('fpga/ctl.vhd') && !has('pic/ctl.c'));
  // back into pic by its row's Move to ▸ (an FPGA's module's menu now), then its C row's menu: Move to ▸ and Move to Library
  await page.waitFor(() => document.querySelector('#hier .row[data-module="ctl"]')?.dataset.key?.startsWith('m:'), [], { what: 'its module\'s row in fpga' });
  await drag(page, 'ctl', PIC);
  await page.waitConsole(/^Move to pic: ctl \(fpga\/ctl\.vhd → pic\/ctl\.vhd, fpga\/ctl\.fsm\.json → pic\/ctl\.fsm\.json\); pic\/ctl\.fsm\.json: its node's language is C: its file is now pic\/ctl\.c \(pic\/ctl\.vhd removed\)\.$/m);
  await page.waitFor(() => document.querySelector('#hier .row[data-module="ctl"]')?.dataset.key === 'cpu:pic/ctl.fsm.json', [], { what: 'its row under pic again' });
  const menu = async (sub) => {
    await page.treeRow('#hier', 'ctl', { right: true, exact: true });
    await page.waitForSelector('body > .menu-popup');
    const top = await items(page);
    await page.eval((t) => [...document.querySelectorAll('body > .menu-popup > .mi')].find((x) => x.querySelector('.lbl')?.textContent.trim() === t).dispatchEvent(new MouseEvent('mouseenter')), sub);
    await page.waitForSelector('body > .menu-popup > .menu-popup.sub');
    return { top, places: await items(page, 'body > .menu-popup > .menu-popup.sub') };
  };
  const m = await menu('Move to');
  assert.ok(m.top.includes('Move to') && m.top.includes('Move to Library'), m.top.join(', '));
  assert.deepEqual(m.places, ['fpga', 'Bench']);
  await page.closeMenus();
  // in Portuguese: the submenu, and a drag's line
  try {
    await lang(page, 'pt');
    const p = await menu('Mover para');
    assert.ok(p.top.includes('Mover para a Biblioteca'), p.top.join(', '));
    assert.deepEqual(p.places, ['fpga', 'Bancada']);
    await page.closeMenus();
    await drag(page, 'ctl', BENCH);
    await page.waitConsole(/^Mover para a bancada: ctl \(pic\/ctl\.fsm\.json → src\/ctl\.fsm\.json\); pic\/ctl\.c removido; src\/ctl\.vhd gerado a partir de src\/ctl\.fsm\.json\.$/m);
  } finally {
    await lang(page, 'en');
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
