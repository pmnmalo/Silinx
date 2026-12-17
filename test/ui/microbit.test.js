// UI: a BBC micro:bit v2 (#6646). New Project's Board Type micro:bit, its one board, its summary; Finish: its single device project
// opened, its starter main.py, the console's line. Its Try it draws it (its edge's pins, its display, buttons A and B,
// its note) and runs its MicroPython: the heart lit on its display; button A held drives P5 to 0, the program shows A; let
// go, the heart again. Its sensors' controls (phase 2): the accelerometer tilts it left, the touch logo held; its colours.
// The Circuit editor's part on its breakout, its pins on the drawing's, its Part info. Its sound level, speaker and radio
// (phase 3). On the bench's Try it since #8503 and #8536: its display, buttons and touch logo on its drawing, its sensors'
// controls in its box of the Try it panel. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, writeWs, makeProject } from './harness.js';
import { tryDeviceOnBench, boardArtOf, clickOnBoard } from './try-device.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ED = '.doc:not([hidden]) .circuit-editor';
// a board part's pins with no pin of its drawing under them (circuit-board-look's: a circle or a square smaller than a
// pitch, its middle within a pixel of the pin's)
const unmatched = (page, id) => page.eval((ed, pid) => {
  const g = document.querySelector(`${ed} [data-id=${pid}]`);
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;
  const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [...g.querySelectorAll('.circ-pin')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED, id);
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
// the display's LEDs lit, as rows of 0 and 1, on the bench's drawing (#8366: its display's LEDs, row by row)
const benchDisplay = (page, art) => page.eval((a) => Array.from({ length: 5 }, (_, y) => Array.from({ length: 5 }, (_, x) => (document.querySelector(`${a} .circ-bd-led[data-part=display][data-k="${y * 5 + x}"]`).classList.contains('circ-bd-on') ? 1 : 0)).join('')).join(':'), art);
const HEART = '01010:11111:11111:01110:00100', A = '01100:10010:11110:10010:10010';

uiTest('#6646 New Project: the micro:bit\'s Board Type, its board, its summary; its single device project opened, its starter', E, async (page) => {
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
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, (window.Silinx.project.onBench ?? []).map((d) => d.kind).join()]), ['microbit-v2', 'mcu']);   // (format 6, #7925: a processor board's single device read from its bench, its profile System's)
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /main\.py/.test(t.textContent)), [], { what: 'its main.py open' });
  assert.ok((await page.consoleText()).includes('Single device project \'MbB\' made for the BBC micro:bit v2: its firmware microbit/main.py, which beats a heart on its display.'));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6646 #8051 #8503 Try it: the micro:bit drawn on the bench, its heart beating on its display, button A pressed on P5; Portuguese', E, async (page) => {
  // (the project New Project made, its program the heart, and A while button A is pressed)
  await writeWs(env, 'MbB', 'microbit/main.py', 'from microbit import *\nwhile True:\n    if button_a.is_pressed():\n        display.show("A")\n    else:\n        display.show(Image.HEART)\n    sleep(20)\n');
  await page.openProject('MbB');
  // (its Try it, on the bench's drawing, #8372, #8503: its display and buttons A and B its places, #8366, its pins the
  // circuit's at their levels, #8514; the old view's board note none there)
  await tryDeviceOnBench(page, 'microbit');
  const art = await boardArtOf(page, 'microbit');
  const drawn = await page.eval((a) => { const e = document.querySelector(a); return [e.closest('[data-id]').querySelectorAll('circle.circ-pin').length, e.querySelectorAll('.circ-bd-led[data-part=display]').length, [...e.querySelectorAll('[data-input=bd-btn]')].map(x => x.dataset.part)]; }, art);
  assert.deepEqual(drawn, [21, 25, ['A', 'B', 'LOGO']]);   // (its edge connector's 21 pins, its display's 25 LEDs; its touch logo, #8536)
  await page.waitFor((a) => document.querySelector(`${a} .circ-bd-led[data-part=display][data-k="1"]`).classList.contains('circ-bd-on'), [art], { what: 'the heart lit', timeout: 120000 });
  assert.equal(await benchDisplay(page, art), HEART);
  // (button A held: P5 at 0, the program's A; LED20, of A's top and not the heart's)
  const release = await clickOnBoard(page, art, 'A', { hold: true });
  await page.waitFor((a) => document.querySelector(`${a} .circ-bd-led[data-part=display][data-k="2"]`).classList.contains('circ-bd-on'), [art], { what: 'A shown', timeout: 60000 });
  assert.equal(await page.eval((a) => [...document.querySelector(a).closest('[data-id]').querySelectorAll('circle.circ-pin')].find((c) => c.querySelector('title')?.textContent.includes('(P5)'))?.classList.contains('lv0'), art), true);
  assert.equal(await benchDisplay(page, art), A);
  await release();
  await page.waitFor((a) => document.querySelector(`${a} .circ-bd-led[data-part=display][data-k="3"]`).classList.contains('circ-bd-on'), [art], { what: 'the heart again', timeout: 60000 });
  assert.equal(await benchDisplay(page, art), HEART);
  await page.waitFor((a) => !document.querySelector(`${a} [data-part=A] .circ-bd-pressed`), [art], { what: 'A let go' });
  await page.click('.doc:not([hidden]) .circ-simbar .sysemu-run');
  // in Portuguese: its Try it bar
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('.doc:not([hidden]) .circ-simbar .sysemu-run')?.textContent === '▶ Executar', [], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING): Emulate/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (#8536) the bench's Try it: its micro:bit's box in the Try it panel (its sensors' controls), a sensor's slider set as a
// person drags it, a display's LED (by its column x and row y) lit on the drawing, the bar's Run / Pause
const MB = '.doc:not([hidden]) .try-panel .sysemu-mcu[data-node=microbit]', RUN = '.doc:not([hidden]) .circ-simbar .sysemu-run';
const slide = (page, name, value) => page.eval((b, n, v) => { const s = document.querySelector(`${b} [data-sense=${n}]`); s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); }, MB, name, String(value));
const led = (x, y) => `.circ-bd-led[data-part=display][data-k="${y * 5 + x}"]`;
const text = (page, sel) => page.eval((b, x) => document.querySelector(`${b} ${x}`)?.textContent ?? null, MB, sel);
async function tryMicrobit(page) {
  await page.openProject('MbB');
  await tryDeviceOnBench(page, 'microbit');
  await page.waitFor((b) => !!document.querySelector(`${b} .sys-mb-sensors`), [MB], { what: 'its box and its sensors', timeout: 120000 });
  return boardArtOf(page, 'microbit');
}
const pause = async (page) => { if (await page.eval((r) => document.querySelector(r)?.textContent === '⏸ Pause', RUN)) await page.click(RUN); };

// (#6646's phase 2) its sensors in its Try it: the accelerometer's slider tilts it (its gesture said, the program's
// arrow), its touch logo held; the board's colours its theme's variables; Portuguese. On the bench's Try it (#8536): its
// sensors' controls in its box of the Try it panel, its touch logo on its drawing
uiTest('#6646 #8051 #8536 Try it: its sensors\' controls in its box (the accelerometer tilts it left, its gesture; the touch logo held on the drawing), its colours; Portuguese', E, async (page) => {
  await writeWs(env, 'MbB', 'microbit/main.py', 'from microbit import *\nwhile True:\n    if accelerometer.current_gesture() == "left":\n        display.show(Image.ARROW_W)\n    elif pin_logo.is_touched():\n        display.show(Image.YES)\n    else:\n        display.show(Image.HEART)\n    sleep(20)\n');
  const art = await tryMicrobit(page);
  // (its PCB the theme's black, its rings the gold: the drawing's colours CSS variables)
  assert.deepEqual(await page.eval((a) => { const svg = document.querySelector(`${a} svg`); const f = (sel) => getComputedStyle(svg.querySelector(sel)).fill; return [f('path'), f('circle')]; }, art), ['rgb(22, 22, 22)', 'rgb(201, 165, 74)']);
  assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .sys-mb-sensors [data-sense]`)].map((e) => [e.dataset.sense, e.value ?? '']), MB), [['ACCEL_X', '0'], ['ACCEL_Y', '0'], ['ACCEL_Z', '-1024'], ['SHAKE', ''], ['MAG_X', '0'], ['MAG_Y', '27000'], ['MAG_Z', '-35000'], ['LIGHT', '0'], ['SOUND', '0'], ['TEMP', '20']]);
  assert.equal(await page.eval((b) => document.querySelector(`${b} h4`).textContent, MB), 'microbit');
  await page.waitFor((b, a, l) => document.querySelector(`${b} .sys-mb-gesture`).textContent === 'face up' && document.querySelector(`${a} ${l}`).classList.contains('circ-bd-on'), [MB, art, led(1, 0)], { what: 'face up, the heart', timeout: 120000 });
  // (its box styled in the Try it panel, #8539: its controls a grid, a label's width, the gesture bold)
  assert.deepEqual(await page.eval((b) => [getComputedStyle(document.querySelector(`${b} .sys-mb-sensors`)).display, getComputedStyle(document.querySelector(`${b} .sys-mb-row > span:first-child`)).minWidth, getComputedStyle(document.querySelector(`${b} .sys-mb-gesture`)).fontWeight], MB), ['grid', '150px', '700']);
  // (x to -1000 mg: left, the program's arrow)
  await slide(page, 'ACCEL_X', -1000);
  await page.waitFor((b) => document.querySelector(`${b} .sys-mb-gesture`).textContent === 'left', [MB], { what: 'left', timeout: 60000 });
  await page.waitFor((a, on, off) => document.querySelector(`${a} ${on}`).classList.contains('circ-bd-on') && !document.querySelector(`${a} ${off}`).classList.contains('circ-bd-on'), [art, led(0, 2), led(1, 0)], { what: 'the arrow', timeout: 60000 });
  assert.equal(await benchDisplay(page, art), '00100:01000:11111:01000:00100');
  await slide(page, 'ACCEL_X', 0);
  // (the logo held on the drawing: YES; drawn touched)
  const release = await clickOnBoard(page, art, 'LOGO', { hold: true });
  await page.waitFor((a, on, off) => document.querySelector(`${a} ${on}`).classList.contains('circ-bd-on') && !document.querySelector(`${a} ${off}`).classList.contains('circ-bd-on'), [art, led(4, 1), led(1, 0)], { what: 'YES', timeout: 60000 });
  assert.equal(await benchDisplay(page, art), '00000:00001:00010:10100:01000');
  assert.equal(await page.eval((a) => !!document.querySelector(`${a} [data-part=LOGO] .circ-mb-touched`), art), true, 'drawn touched');
  await release();
  await page.waitFor((a, l) => document.querySelector(`${a} ${l}`).classList.contains('circ-bd-on'), [art, led(1, 0)], { what: 'the heart again', timeout: 60000 });
  await pause(page);
  await page.screenshot(`${env.shotDir}/microbit-emulate.png`);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-shake`)?.textContent === 'Abanar', [MB], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .sys-mb-row > span:first-child`)].map((e) => e.textContent), MB), ['Acelerómetro x, mg', 'Acelerómetro y, mg', 'Acelerómetro z, mg', 'Gesto:', 'Bússola x, nT', 'Bússola y, nT', 'Bússola z, nT', 'Rumo:', 'Nível de luz', 'Nível de som', 'Temperatura, °C', 'Altifalante:', 'Rádio:']);
    assert.equal(await page.eval((a) => document.querySelector(`${a} [data-part=LOGO] title`).textContent, art), 'Logótipo tátil (tocado enquanto premido)');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (#6646's phase 2) the Circuit editor's part: the board on its edge connector's breakout, each pin of the part on a pin
// of the drawing; its colours; its Part info in both languages
uiTest('#6646 Circuit editor: the micro:bit on its breakout, its pins on the drawing\'s, its colours, its Part info; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'MbCirc', top: '', files: { 'bench.circ.json': JSON.stringify({ ...newCircuit('mb'), parts: [{ id: 'MB1', type: 'microbit-v2', x: 2, y: 2 }], wires: [] }, null, 2) } });
  await page.openProject('MbCirc');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-id=MB1] .circ-board-art`), [ED], { what: 'the micro:bit drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.deepEqual(await unmatched(page, 'MB1'), []);
  assert.equal(await page.eval((ed) => getComputedStyle(document.querySelector(`${ed} [data-id=MB1] .circ-board-art path`)).fill, ED), 'rgb(22, 22, 22)');
  await page.screenshot(`${env.shotDir}/microbit-circuit.png`);
  const at = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=MB1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.3 }; }, ED);
  await page.click(at);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'MB1 selected' });
  const note = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent, ED);
  assert.match(await note(), /^Its edge connector's pins as a breakout has them, 0\.1 inch apart/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((ed) => /^Os pinos do seu conector de bordo/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// (#6646's phase 3) its microphone's slider, its speaker and its radio said in its box of the Try it panel (#8536); Portuguese
uiTest('#6646 #8051 #8536 Try it: the sound level\'s slider makes it loud, the program\'s pitch on its speaker; its radio on, its packet sent; Portuguese', E, async (page) => {
  await writeWs(env, 'MbB', 'microbit/main.py', 'from microbit import *\nimport music, radio\nradio.on()\nradio.send("hi")\nwhile True:\n    if microphone.was_event(SoundEvent.LOUD):\n        music.pitch(440)\n    sleep(20)\n');
  await tryMicrobit(page);
  await page.waitFor((b) => document.querySelector(`${b} .sys-mb-radio`).textContent === 'channel 7, group 0: 1 sent, 0 received', [MB], { what: 'its radio', timeout: 120000 });
  assert.equal(await text(page, '.sys-mb-speaker'), 'no tone');
  await slide(page, 'SOUND', 200);
  await page.waitFor((b) => document.querySelector(`${b} .sys-mb-speaker`).textContent === '♪ 440 Hz', [MB], { what: 'the speaker', timeout: 60000 });
  await pause(page);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-radio`)?.textContent === 'canal 7, grupo 0: 1 enviados, 0 recebidos', [MB], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .sys-mb-row > span:first-child`)].map((e) => e.textContent).slice(-3), MB), ['Temperatura, °C', 'Altifalante:', 'Rádio:']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (#7097) its compass's sliders turn it to the east: its heading said in its box (#8536), the program's arrow; Portuguese
uiTest('#7097 #8051 #8536 Try it: the compass\'s sliders turn it east, its heading said, the program\'s arrow; Portuguese', E, async (page) => {
  await writeWs(env, 'MbB', 'microbit/main.py', 'from microbit import *\nwhile True:\n    h = compass.heading()\n    display.show(Image.ARROW_E if 45 <= h < 135 else Image.ARROW_N)\n    sleep(20)\n');
  const art = await tryMicrobit(page);
  await page.waitFor((a, x, y) => document.querySelector(`${a} ${x}`).classList.contains('circ-bd-on') && document.querySelector(`${a} ${y}`).classList.contains('circ-bd-on'), [art, led(0, 2), led(4, 2)], { what: 'the arrow north', timeout: 120000 });
  assert.equal(await text(page, '.sys-mb-heading'), '0°');
  assert.equal(await benchDisplay(page, art), '00100:01110:10101:00100:00100');
  // (the logo to the east: the north to its left, x -27000 nT, y 0)
  await slide(page, 'MAG_X', -27000);
  await slide(page, 'MAG_Y', 0);
  await page.waitFor((b) => document.querySelector(`${b} .sys-mb-heading`).textContent === '90°', [MB], { what: '90°', timeout: 60000 });
  await page.waitFor((a, on, off) => document.querySelector(`${a} ${on}`).classList.contains('circ-bd-on') && !document.querySelector(`${a} ${off}`).classList.contains('circ-bd-on'), [art, led(2, 4), led(1, 1)], { what: 'the arrow east', timeout: 60000 });
  assert.equal(await benchDisplay(page, art), '00100:00010:11111:00010:00100');
  await pause(page);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-shake`)?.textContent === 'Abanar', [MB], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} [data-sense^=MAG_]`)].map((e) => e.title), MB), ['Bússola x, nT', 'Bússola y, nT', 'Bússola z, nT']);
    assert.equal(await page.eval((b) => document.querySelector(`${b} .sys-mb-heading`).previousElementSibling.textContent, MB), 'Rumo:');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (#7098) audio's sounds on its speaker: the sound playing said with its tone in its box (#8536); Portuguese
uiTest('#7098 #8051 #8536 Try it: a built-in sound on its speaker, its name with its tone; Portuguese', E, async (page) => {
  await writeWs(env, 'MbB', 'microbit/main.py', 'from microbit import *\ndisplay.show(Image.HEART)\nwhile True:\n    if button_a.was_pressed():\n        audio.play(Sound.SOARING, wait=False)\n    sleep(20)\n');
  const art = await tryMicrobit(page);
  // (#8473: its program running, its heart shown, before A is pressed: the speaker says 'no tone' from the panel's first
  // paint, while MicroPython still loads, which on a loaded runner took the SOARING's 60 s)
  await page.waitFor((a) => document.querySelector(`${a} .circ-bd-led[data-part=display][data-k="1"]`).classList.contains('circ-bd-on'), [art], { what: 'the heart lit', timeout: 120000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .sys-mb-speaker`).textContent, MB), 'no tone');
  // (button A pressed on the drawing and let go: SOARING, its tone above 4 kHz)
  const release = await clickOnBoard(page, art, 'A', { hold: true });
  await page.waitFor((b) => /^♪ \d+ Hz \(Sound\.SOARING\)$/.test(document.querySelector(`${b} .sys-mb-speaker`).textContent), [MB], { what: 'SOARING', timeout: 60000 });
  await release();
  assert.ok(Number(/\d+/.exec(await text(page, '.sys-mb-speaker'))[0]) > 4000);
  await pause(page);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-shake`)?.textContent === 'Abanar', [MB], { what: 'Portuguese' });
    assert.match(await text(page, '.sys-mb-speaker'), /^♪ \d+ Hz \(Sound\.SOARING\)$/);
    assert.equal(await page.eval((b) => document.querySelector(`${b} .sys-mb-speaker`).previousElementSibling.textContent, MB), 'Altifalante:');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
