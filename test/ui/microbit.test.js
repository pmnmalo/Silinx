// UI: a BBC micro:bit v2 (#6646). New Project's Board Type micro:bit, its one board, its summary; Finish: its Board project
// opened, its starter main.py, the console's line. Emulate Bench draws it (its edge's pins, its display, buttons A and B,
// its note) and runs its MicroPython: the heart lit on its display; button A held drives P5 to 0, the program shows A; let
// go, the heart again. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, writeWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const EMU = '.doc:not([hidden]) .sys-emu', BOARD = `${EMU} [data-node=microbit]`;
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
// the display's LEDs lit, as rows of 0 and 1
const display = page => page.eval((b) => Array.from({ length: 5 }, (_, y) => Array.from({ length: 5 }, (_, x) => (document.querySelector(`${b} [data-led=LED${x}${y}]`).classList.contains('on') ? 1 : 0)).join('')).join(':'), BOARD);
const HEART = '01010:11111:11111:01110:00100', A = '01100:10010:11110:10010:10010';

uiTest('#6646 New Project: the micro:bit\'s Board Type, its board, its summary; its Board project opened, its starter', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.fill('.dlg-overlay .board-type', 'nrf52');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project', [], { what: 'Create New Project' });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'MbB');
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay pre').textContent), 'Project Navigator will create a new project with the following specifications.\n\n'
    + 'Project:\n  Project Name: MbB\n  Start with:   Single device\n\nBoard:\n  Board:        BBC micro:bit v2\n  Processor:    nRF52833\n\nFirmware:\n  Starter:      microbit/main.py');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'MbB' && [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent).join() === 'MbB,microbit,main.py', [], { what: 'MbB open, its rows' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.profile]), ['microbit-v2', 'embedded']);
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /main\.py/.test(t.textContent)), [], { what: 'its main.py open' });
  assert.ok((await page.consoleText()).includes('Board project \'MbB\' made for the BBC micro:bit v2: its firmware microbit/main.py, which beats a heart on its display.'));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6646 Emulate Bench: the micro:bit drawn, its heart beating on its display, button A pressed on P5; Portuguese', E, async (page) => {
  // (the project New Project made, its program the heart, and A while button A is pressed)
  await writeWs(env, 'MbB', 'microbit/main.py', 'from microbit import *\nwhile True:\n    if button_a.is_pressed():\n        display.show("A")\n    else:\n        display.show(Image.HEART)\n    sleep(20)\n');
  await page.openProject('MbB');
  await page.eval(async () => (await import('/js/system-emulate-ui.js')).emulateSystem());
  await page.waitFor((b) => !!document.querySelector(`${b} .emu-pcb`), [BOARD], { what: 'the board', timeout: 120000 });
  const drawn = await page.eval((b) => { const e = document.querySelector(b); return [e.querySelectorAll('.sys-pin').length, e.querySelectorAll('.sys-mb-led').length, [...e.querySelectorAll('.sys-mb-btn')].map(x => x.dataset.button), e.querySelector('.emu-board-note').textContent]; }, BOARD);
  assert.deepEqual(drawn, [19, 25, ['A', 'B'], 'BBC micro:bit v2 — microbit · nRF52833, MicroPython (behavioural)']);
  if (await page.eval((e) => document.querySelector(`${e} .sysemu-run`)?.textContent !== '⏸ Pause', EMU)) await page.click(`${EMU} .sysemu-run`);
  await page.waitFor((b) => document.querySelector(`${b} [data-led=LED10]`).classList.contains('on'), [BOARD], { what: 'the heart lit', timeout: 120000 });
  assert.equal(await display(page), HEART);
  // (button A held: P5 at 0, the program's A)
  const box = await page.eval((b) => { const r = document.querySelector(`${b} .sys-mb-btn[data-button=A]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, BOARD);
  await page.mouse('mouseMoved', box.x, box.y);
  await page.mouse('mousePressed', box.x, box.y);
  // (LED20, of A's top and not the heart's)
  await page.waitFor((b) => document.querySelector(`${b} [data-led=LED20]`).classList.contains('on'), [BOARD], { what: 'A shown', timeout: 60000 });
  assert.ok(await page.eval((b) => document.querySelector(`${b} .sys-pin[data-pin=P5]`).classList.contains('low'), BOARD));
  assert.equal(await display(page), A);
  await page.mouse('mouseReleased', box.x, box.y);
  await page.waitFor((b) => document.querySelector(`${b} [data-led=LED30]`).classList.contains('on'), [BOARD], { what: 'the heart again', timeout: 60000 });
  assert.equal(await display(page), HEART);
  await page.waitFor((b) => !document.querySelector(`${b} .sys-mb-btn[data-button=A]`).classList.contains('pressed'), [BOARD], { what: 'A let go' });
  await page.click(`${EMU} .sysemu-run`);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-btn[data-button=A]`)?.title === 'Botão A (P5)', [BOARD], { what: 'Portuguese' });
    assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-board-note`).textContent, BOARD), 'BBC micro:bit v2 — microbit · nRF52833, MicroPython (comportamental)');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING): Emulate/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
