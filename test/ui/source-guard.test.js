// UI (#7863): the kinds of source a device takes, guarded in the interface (core/source-guard.js): a schematic dragged
// with the mouse onto a PIC24's row refused (the regression: it was moved into pic/), a PIC24's program renamed to a
// .vhd in the Files view refused, both said in the console with the kinds the PIC24 takes, the files as they were; a
// project opened with a .vhd in pic/ said in the console, left as it is. In Portuguese: the same lines.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { newDoc } from '../../core/schdoc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NAME = 'SourceGuard';
const has = (f) => fs.existsSync(path.join(env.server.workspace, NAME, f));
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const PIC = '#hier .row[data-key^="node:"][data-key$=":pic"]';
const TAKES = 'it takes .c, .h, .s, .asm, .hex, state diagrams, ASM charts, Petri nets and truth tables';
const RECEBE = 'recebe .c, .h, .s, .asm, .hex, diagramas de estados, fluxogramas ASM, redes de Petri e tabelas de verdade';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// a row dragged with the mouse and dropped onto another, HTML5's drag and drop: the button pressed on `from` and moved,
// the drag Chrome starts intercepted (its data, the page's dragstart's), dragged over `to` and dropped there, released
async function dragDrop(page, from, to, steps = 12) {
  const a = await page.point(from), b = await page.point(to);
  await page.send('Input.setInterceptDrags', { enabled: true });
  try {
    const started = page.waitEvent('Input.dragIntercepted');
    await page.mouse('mouseMoved', a.x, a.y);
    await page.mouse('mousePressed', a.x, a.y);
    for (let i = 1; i <= steps; i++) await page.mouse('mouseMoved', a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps, { buttons: 1, button: 'left' });
    const { data } = await started;
    for (const type of ['dragEnter', 'dragOver', 'drop']) await page.send('Input.dispatchDragEvent', { type, x: b.x, y: b.y, data });
    await page.mouse('mouseReleased', b.x, b.y);
  } finally { await page.send('Input.setInterceptDrags', { enabled: false }); }
}

// the Files view's Rename… of `from`, typed `to`
async function rename(page, from, to, [title, ok] = ['Rename', 'Rename']) {
  const i = await page.waitFor((t) => { const r = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.cells[0]?.textContent === t); return r >= 0 ? r + 1 : 0; }, [from], { what: from }) - 1;
  await page.rightClick('#files-page tr', { index: i });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: (await page.eval(async () => (await import('/js/i18n.js')).t('Rename…'))) });
  await page.waitDialog(title);
  // (its File: field the last: a file of no module has no Module: field)
  const n = await page.eval(() => document.querySelectorAll('.dlg-overlay input[type=text]').length);
  await page.fill('.dlg-overlay input[type=text]', to, { index: n - 1 });
  await page.dialogButton(ok);
  await page.waitNoDialog();
}

uiTest('#7863 a schematic dragged onto a PIC24 refused, a .vhd renamed into it refused, one there said on opening; Portuguese', E, async (page) => {
  await makeProject(env, { name: NAME, template: 'uart-fpga-pic24', files: { 'fpga/blk.sch.json': JSON.stringify(newDoc('blk', 'vhdl'), null, 1), 'pic/stray.vhd': 'entity stray is end;\n' } });
  await page.openProject(NAME);
  // the file the PIC24 does not take: said once the project is open, left as it is
  await page.waitConsole(new RegExp(`^WARNING: Open Project: pic/stray\\.vhd: a \\.vhd file is not a source of a PIC24: ${esc(TAKES)} \\(left as it is: move it, or remove it from the project\\)$`, 'm'));
  assert.ok(has('pic/stray.vhd'));
  await page.leftTab('design');
  await page.waitForSelector('#hier .row[data-module="blk"]');
  // dragged with the mouse onto pic's row: refused, the schematic where it was
  await dragDrop(page, '#hier .row[data-module="blk"]', PIC);
  const refused = `pic/blk.sch.json: a schematic is not a source of a PIC24: ${TAKES}`;
  await page.waitConsole(new RegExp(`^ERROR: Move to pic: ${esc(refused)}$`, 'm'));
  assert.ok(has('fpga/blk.sch.json') && !has('pic/blk.sch.json'));
  // renamed to a .vhd in the Files view: refused, its file as it was
  await page.leftTab('files');
  await rename(page, 'pic/lcd_uart.asm', 'pic/lcd_uart.vhd');
  await page.waitConsole(new RegExp(`^ERROR: Rename: pic/lcd_uart\\.vhd: a \\.vhd file is not a source of a PIC24: ${esc(TAKES)}$`, 'm'));
  assert.ok(has('pic/lcd_uart.asm') && !has('pic/lcd_uart.vhd'));
  try {
    await lang(page, 'pt');
    await rename(page, 'pic/lcd_uart.asm', 'pic/lcd_uart.v', ['Mudar o Nome', 'Mudar o Nome']);
    await page.waitConsole(new RegExp(`^ERROR: Mudar o Nome: pic/lcd_uart\\.v: um ficheiro \\.v não é uma fonte de um PIC24: ${esc(RECEBE)}$`, 'm'));
    await page.leftTab('design');
    await page.waitForSelector('#hier .row[data-module="blk"]');
    await dragDrop(page, '#hier .row[data-module="blk"]', PIC);
    await page.waitConsole(new RegExp(`^ERROR: Mover para pic: pic/blk\\.sch\\.json: um esquemático não é uma fonte de um PIC24: ${esc(RECEBE)}$`, 'm'));
  } finally {
    await lang(page, 'en');
  }
  assert.ok(has('fpga/blk.sch.json') && has('pic/lcd_uart.asm'));
  // nothing else said: the refusals and the warning alone
  const said = (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)\b/.test(l));
  assert.equal(said.length, 4, said.join('\n'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { skip: chromeOnly });   // (the mouse's drag and drop: Chrome's Input.setInterceptDrags)
