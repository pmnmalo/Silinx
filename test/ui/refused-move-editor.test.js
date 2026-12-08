// UI (#7885, found after #7863): a module refused where it is moved stays in front in its editor. The schematic in the
// FPGA's folder opened first, three more tabs after it (uart.vhd, debounce.vhd, the PIC24's lcd_uart.asm), the schematic
// brought to the front by its tab; dragged with the mouse onto the PIC24's row (core/source-guard.js refuses it), then
// its row's Move to ▸ pic: each time the console's exact line, the schematic still in front, the tabs where they were.
// Before, closing it to move it brought the last tab forward, and that tab was taken for the one in front
// (web/js/rename.js closeTouched). The Silinx interface's Tasks layout (its only one, #6331).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { newDoc } from '../../core/schdoc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NAME = 'RefusedMove';
const SCH = 'fpga/schematic.sch.json';
const PIC = '#hier .row[data-key^="node:"][data-key$=":pic"]';
const LINE = /^ERROR: Move to pic: pic\/schematic\.sch\.json: a schematic is not a source of a PIC24: it takes \.c, \.h, \.s, \.asm, \.hex, state diagrams, ASM charts, Petri nets and truth tables$/gm;
const tabs = (page) => page.eval(() => window.Silinx.docs.map((d) => d.path));
const lines = async (page) => (await page.consoleText()).match(LINE)?.length ?? 0;

// a row dragged with the mouse and dropped onto another, HTML5's drag and drop: the drag Chrome starts intercepted, dropped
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

// the refusal's line said once more (`n` in all), then the schematic still in front, its tab where it was
async function stillInFront(page, n, order) {
  for (const t0 = Date.now(); await lines(page) < n;) {
    if (Date.now() - t0 > 10000) assert.fail(`the refusal's line ${n}: ${await page.consoleText()}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  await page.waitFor(() => !document.querySelector('.dlg-overlay'), [], { what: 'no dialog' });
  await new Promise((r) => setTimeout(r, 500));   // (a later activation, as the old code's, had its time)
  assert.equal(await page.eval(() => window.Silinx.active?.path ?? null), SCH, 'the schematic still in front');
  assert.equal(await page.eval(() => document.querySelector('#doc-tabs .tab.active')?.textContent.includes('schematic')), true, 'its tab the active one');
  assert.deepEqual(await tabs(page), order, 'the tabs where they were');
  assert.equal(await lines(page), n);
}

uiTest('#7885 regression: the FPGA\'s schematic in front, its tab the first, refused by the PIC24 (dragged, Move to ▸): still in front, the console\'s exact line', E, async (page) => {
  await makeProject(env, { name: NAME, template: 'uart-fpga-pic24', files: { [SCH]: JSON.stringify(newDoc('schematic', 'vhdl'), null, 1) } });
  await page.openProject(NAME);
  await page.leftTab('design');
  // the schematic opened first, then the others (the last one in front), then the schematic's tab clicked
  for (const [label, path] of [['schematic', SCH], ['uart', 'fpga/uart.vhd'], ['button : debounce', 'fpga/debounce.vhd'], ['lcd_uart.asm', 'pic/lcd_uart.asm']]) {
    await page.treeRow('#hier', label, { dbl: true, exact: true });
    await page.waitFor((p) => window.Silinx.active?.path === p, [path], { what: `${path} open` });
  }
  await page.click('#doc-tabs .tab', { text: 'schematic' });
  await page.waitFor((p) => window.Silinx.active?.path === p, [SCH], { what: 'the schematic in front' });
  const order = await tabs(page);
  assert.equal(order.indexOf(SCH) < order.length - 1, true, `tabs after the schematic's: ${order.join(', ')}`);
  // dragged onto the PIC24's row
  await dragDrop(page, '#hier .row[data-module="schematic"]', PIC);
  await stillInFront(page, 1, order);
  // its row's Move to ▸ pic
  await page.treeRow('#hier', 'schematic', { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.hover(await page.point('body > .menu-popup > .mi', { text: 'Move to' }));
  await page.waitForSelector('body > .menu-popup > .menu-popup.sub');
  await page.click('body > .menu-popup > .menu-popup.sub .mi', { text: 'pic' });
  await stillInFront(page, 2, order);
  // no other message: the two refusals alone
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)).map((l) => l.replace(LINE, 'REFUSED')), ['REFUSED', 'REFUSED']);
}, { skip: chromeOnly });
