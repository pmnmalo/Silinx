// UI (#7803): a microcontroller's drawing dragged out of its device's row in the Design pane, as Move to ▸ moves it
// (uart-fpga-pic24: an Explorer 16/32's state diagram, its C made in pic/): its row draggable; dragged onto the bench's
// row, moved to the bench (its C removed, no HDL file made, a module of the bench having none, #8219; no chip: it had no
// HDL); back onto pic's row, its C made again; onto the FPGA's row, its VHDL there; to the bench by Move to ▸, its VHDL
// removed, and back (#8219); its row's menu with Move to ▸ and Move to Library, as an FPGA's module's.
// In Portuguese: the submenu and the console's lines; from the bench to the Library (its VHDL made there), to the FPGA, its
// VHDL changed outside Silinx, to the bench: removed, kept in a version, its one WARNING. No errors.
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
// ctl's row, once it is draggable (a row drawn again is so a moment later, #10319): its key, draggable, the node it is under
const ctlRow = (page) => page.waitFor(() => {
  const r = document.querySelector('#hier .row[data-module="ctl"]');
  return r?.draggable && { key: r.dataset.key, draggable: r.draggable, under: r.closest('ul')?.previousElementSibling?.dataset.key ?? null };
}, [], { what: 'ctl\'s row' });
// the module's row's Move to ▸ `place` (a module of a device dropped on the bench's row is a chip of it, not moved: #8219's
// moves by the menu)
async function moveTo(page, mod, item, place) {
  await page.treeRow('#hier', mod, { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.eval((t) => [...document.querySelectorAll('body > .menu-popup > .mi')].find((x) => x.querySelector('.lbl')?.textContent.trim() === t).dispatchEvent(new MouseEvent('mouseenter')), item);
  await page.waitForSelector('body > .menu-popup > .menu-popup.sub');
  await page.click('body > .menu-popup > .menu-popup.sub .mi', { text: place });
}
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
  // onto the bench's row: moved there (no chip: no HDL of it yet), its C removed, no HDL file (#8219)
  await drag(page, 'ctl', BENCH);
  await page.waitConsole(/^Move to the bench: ctl \(pic\/ctl\.fsm\.json → src\/ctl\.fsm\.json\); pic\/ctl\.c removed\.$/m);
  assert.equal(await page.eval(() => document.querySelector('body > .menu-popup')), null);
  assert.ok(has('src/ctl.fsm.json') && !has('src/ctl.vhd') && !has('pic/ctl.c') && !has('pic/ctl.fsm.json'));
  // back onto pic's row: its C again
  await page.waitFor(() => document.querySelector('#hier .row[data-module="ctl"]')?.dataset.key !== 'cpu:pic/ctl.fsm.json', [], { what: 'its row moved' });
  await drag(page, 'ctl', PIC);
  await page.waitConsole(/^Move to pic: ctl \(src\/ctl\.fsm\.json → pic\/ctl\.fsm\.json\); pic\/ctl\.c generated from pic\/ctl\.fsm\.json\.$/m);
  assert.ok(has('pic/ctl.fsm.json') && has('pic/ctl.c') && !has('src/ctl.vhd') && !has('pic/ctl.vhd'));
  // onto the FPGA's row: its VHDL there
  await page.waitFor(() => document.querySelector('#hier .row[data-module="ctl"]')?.dataset.key === 'cpu:pic/ctl.fsm.json', [], { what: 'its row under pic again' });
  await drag(page, 'ctl', FPGA);
  await page.waitConsole(/^Move to fpga: ctl \(pic\/ctl\.fsm\.json → fpga\/ctl\.fsm\.json\); pic\/ctl\.c removed; fpga\/ctl\.vhd generated from fpga\/ctl\.fsm\.json\.$/m);
  assert.ok(has('fpga/ctl.fsm.json') && has('fpga/ctl.vhd') && !has('pic/ctl.c'));
  // (#8219) onto the bench's row from the FPGA: its HDL file removed, the bench having none; back onto the FPGA's, made again
  await page.waitFor(() => document.querySelector('#hier .row[data-module="ctl"]')?.dataset.key?.startsWith('m:'), [], { what: 'its module\'s row in fpga' });
  await moveTo(page, 'ctl', 'Move to', 'Bench');
  await page.waitConsole(/^Move to the bench: ctl \(fpga\/ctl\.fsm\.json → src\/ctl\.fsm\.json\); fpga\/ctl\.vhd removed: the bench has no HDL\.$/m);
  assert.ok(has('src/ctl.fsm.json') && !has('src/ctl.vhd') && !has('fpga/ctl.vhd') && !has('fpga/ctl.fsm.json'));
  await page.waitFor(() => !document.querySelector('#hier .row[data-module="ctl"]')?.dataset.key?.startsWith('m:fpga'), [], { what: 'its row on the bench' });
  await drag(page, 'ctl', FPGA);
  await page.waitConsole(/^Move to fpga: ctl \(src\/ctl\.fsm\.json → fpga\/ctl\.fsm\.json\); fpga\/ctl\.vhd generated from fpga\/ctl\.fsm\.json\.$/m);
  assert.ok(has('fpga/ctl.fsm.json') && has('fpga/ctl.vhd'));
  // back into pic by its row's Move to ▸ (an FPGA's module's menu now), then its C row's menu: Move to ▸ and Move to Library
  await page.waitFor(() => document.querySelector('#hier .row[data-module="ctl"]')?.dataset.key?.startsWith('m:'), [], { what: 'its module\'s row in fpga' });
  await drag(page, 'ctl', PIC);
  await page.waitConsole(/^Move to pic: ctl \(fpga\/ctl\.vhd → pic\/ctl\.vhd, fpga\/ctl\.fsm\.json → pic\/ctl\.fsm\.json\); pic\/ctl\.fsm\.json: its device's language is C: its file is now pic\/ctl\.c \(pic\/ctl\.vhd removed\)\.$/m);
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
    await page.waitConsole(/^Mover para a bancada: ctl \(pic\/ctl\.fsm\.json → src\/ctl\.fsm\.json\); pic\/ctl\.c removido\.$/m);
    // (#8219) to the Library from the bench: its HDL made there; to the FPGA; its HDL changed outside Silinx, then to the
    // bench: removed, kept in a version, a WARNING
    await page.waitFor(() => document.querySelector('#hier .row[data-module="ctl"]') && !document.querySelector('#hier .row[data-module="ctl"]').dataset.key.startsWith('cpu:'), [], { what: 'its row on the bench' });
    await page.treeRow('#hier', 'ctl', { right: true, exact: true });
    await page.waitForSelector('body > .menu-popup');
    await page.click('body > .menu-popup .mi', { text: 'Mover para a Biblioteca' });
    await page.waitConsole(/^Mover para a Biblioteca: ctl \(src\/ctl\.fsm\.json → lib\/ctl\.fsm\.json\); lib\/ctl\.vhd gerado a partir de lib\/ctl\.fsm\.json\.$/m);
    assert.ok(has('lib/ctl.fsm.json') && has('lib/ctl.vhd'));
    await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]'), [], { what: 'the Library\'s row' });
    await moveTo(page, 'ctl', 'Mover para', 'fpga');
    await page.waitConsole(/^Mover para fpga: ctl \(lib\/ctl\.vhd → fpga\/ctl\.vhd, lib\/ctl\.fsm\.json → fpga\/ctl\.fsm\.json\)/m);
    const at = path.join(env.server.workspace, NAME, 'fpga/ctl.vhd');
    fs.writeFileSync(at, `${fs.readFileSync(at, 'utf8')}-- a line of the user's\n`);
    await page.waitFor(() => document.querySelector('#hier .row[data-module="ctl"]')?.dataset.key?.startsWith('m:'), [], { what: 'its module\'s row in fpga' });
    await moveTo(page, 'ctl', 'Mover para', 'Bancada');
    await page.waitConsole(/^Mover para a bancada: ctl \(fpga\/ctl\.fsm\.json → src\/ctl\.fsm\.json\); fpga\/ctl\.vhd removido: a bancada não tem HDL\.$/m);
    await page.waitConsole(/^WARNING: fpga\/ctl\.vhd foi alterado fora do Silinx ou não tem linha silinx-sync: removido, a bancada não tendo HDL \(#8219\); o seu texto está guardado na versão \d+ \("fpga\/ctl\.vhd alterado fora do Silinx"\)\.$/m);
  } finally {
    await lang(page, 'en');
  }
  // (the one WARNING: the HDL file changed outside Silinx, #8219)
  const said = (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.deepEqual(said, ['WARNING: fpga/ctl.vhd was changed outside Silinx or has no silinx-sync line: removed, the bench having no HDL (#8219); its text is kept in version 1 ("fpga/ctl.vhd changed outside Silinx").']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
