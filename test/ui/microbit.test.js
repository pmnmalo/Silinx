// UI: a BBC micro:bit v2 (#6646). New Project's Board Type micro:bit, its one board, its summary; Finish: its single device project
// opened, its starter main.py, the console's line. Its Try it draws it (its edge's pins, its display, buttons A and B,
// its note) and runs its MicroPython: the heart lit on its display; button A held drives P5 to 0, the program shows A; let
// go, the heart again. Its sensors' controls (phase 2): the accelerometer tilts it left, the touch logo held; its colours.
// The Circuit editor's part on its breakout, its pins on the drawing's, its Part info. Its sound level, speaker and radio
// (phase 3). Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, writeWs, makeProject } from './harness.js';
import { tryDevice, tryDeviceOnBench, boardArtOf, clickOnBoard } from './try-device.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const EMU = '.doc:not([hidden]) .sys-emu', BOARD = `${EMU} [data-node=microbit]`, ED = '.doc:not([hidden]) .circuit-editor';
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
// the display's LEDs lit, as rows of 0 and 1
const display = page => page.eval((b) => Array.from({ length: 5 }, (_, y) => Array.from({ length: 5 }, (_, x) => (document.querySelector(`${b} [data-led=LED${x}${y}]`).classList.contains('on') ? 1 : 0)).join('')).join(':'), BOARD);
// the same on the bench's drawing (#8366: its display's LEDs, row by row)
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
  assert.deepEqual(drawn, [21, 25, ['A', 'B']]);   // (its edge connector's 21 pins, its display's 25 LEDs)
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

// (#6646's phase 2) its sensors in its Try it: the accelerometer's slider tilts it (its gesture said, the program's
// arrow), its touch logo held; the board's colours its theme's variables; Portuguese
uiTest('#6646 #8051 Try it: its sensors\' controls (the accelerometer tilts it left, its gesture; the touch logo held), its colours; Portuguese', E, async (page) => {
  await writeWs(env, 'MbB', 'microbit/main.py', 'from microbit import *\nwhile True:\n    if accelerometer.current_gesture() == "left":\n        display.show(Image.ARROW_W)\n    elif pin_logo.is_touched():\n        display.show(Image.YES)\n    else:\n        display.show(Image.HEART)\n    sleep(20)\n');
  await page.openProject('MbB');
  await tryDevice(page);
  await page.waitFor((b) => !!document.querySelector(`${b} .sys-mb-sensors`), [BOARD], { what: 'the board and its sensors', timeout: 120000 });
  // (its PCB the theme's black, its rings the gold: the drawing's colours CSS variables)
  assert.deepEqual(await page.eval((b) => { const art = document.querySelector(`${b} .emu-pcb svg`); const f = (sel) => getComputedStyle(art.querySelector(sel)).fill; return [f('path'), f('circle')]; }, BOARD), ['rgb(22, 22, 22)', 'rgb(201, 165, 74)']);
  assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .sys-mb-sensors [data-sense]`)].map((e) => [e.dataset.sense, e.value ?? '']), BOARD), [['ACCEL_X', '0'], ['ACCEL_Y', '0'], ['ACCEL_Z', '-1024'], ['SHAKE', ''], ['MAG_X', '0'], ['MAG_Y', '27000'], ['MAG_Z', '-35000'], ['LIGHT', '0'], ['SOUND', '0'], ['TEMP', '20']]);
  if (await page.eval((e) => document.querySelector(`${e} .sysemu-run`)?.textContent !== '⏸ Pause', EMU)) await page.click(`${EMU} .sysemu-run`);
  await page.waitFor((b) => document.querySelector(`${b} .sys-mb-gesture`).textContent === 'face up' && document.querySelector(`${b} [data-led=LED10]`).classList.contains('on'), [BOARD], { what: 'face up, the heart', timeout: 120000 });
  // (x to -1000 mg: left, the program's arrow)
  await page.eval((b) => { const s = document.querySelector(`${b} [data-sense=ACCEL_X]`); s.value = '-1000'; s.dispatchEvent(new Event('input', { bubbles: true })); }, BOARD);
  await page.waitFor((b) => document.querySelector(`${b} .sys-mb-gesture`).textContent === 'left', [BOARD], { what: 'left', timeout: 60000 });
  await page.waitFor((b) => document.querySelector(`${b} [data-led=LED02]`).classList.contains('on') && !document.querySelector(`${b} [data-led=LED10]`).classList.contains('on'), [BOARD], { what: 'the arrow', timeout: 60000 });
  assert.equal(await display(page), '00100:01000:11111:01000:00100');
  await page.eval((b) => { const s = document.querySelector(`${b} [data-sense=ACCEL_X]`); s.value = '0'; s.dispatchEvent(new Event('input', { bubbles: true })); }, BOARD);
  // (the logo held: YES)
  const box = await page.eval((b) => { const r = document.querySelector(`${b} .sys-mb-logo`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, BOARD);
  await page.mouse('mouseMoved', box.x, box.y);
  await page.mouse('mousePressed', box.x, box.y);
  await page.waitFor((b) => document.querySelector(`${b} [data-led=LED41]`).classList.contains('on') && !document.querySelector(`${b} [data-led=LED10]`).classList.contains('on'), [BOARD], { what: 'YES', timeout: 60000 });
  assert.equal(await display(page), '00000:00001:00010:10100:01000');
  await page.mouse('mouseReleased', box.x, box.y);
  await page.waitFor((b) => document.querySelector(`${b} [data-led=LED10]`).classList.contains('on'), [BOARD], { what: 'the heart again', timeout: 60000 });
  await page.click(`${EMU} .sysemu-run`);
  await page.screenshot(`${env.shotDir}/microbit-emulate.png`);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-shake`)?.textContent === 'Abanar', [BOARD], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .sys-mb-row > span:first-child`)].map((e) => e.textContent), BOARD), ['Acelerómetro x, mg', 'Acelerómetro y, mg', 'Acelerómetro z, mg', 'Gesto:', 'Bússola x, nT', 'Bússola y, nT', 'Bússola z, nT', 'Rumo:', 'Nível de luz', 'Nível de som', 'Temperatura, °C', 'Altifalante:', 'Rádio:']);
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

// (#6646's phase 3) its microphone's slider, its speaker and its radio said under the board; Portuguese
uiTest('#6646 #8051 Try it: the sound level\'s slider makes it loud, the program\'s pitch on its speaker; its radio on, its packet sent; Portuguese', E, async (page) => {
  await writeWs(env, 'MbB', 'microbit/main.py', 'from microbit import *\nimport music, radio\nradio.on()\nradio.send("hi")\nwhile True:\n    if microphone.was_event(SoundEvent.LOUD):\n        music.pitch(440)\n    sleep(20)\n');
  await page.openProject('MbB');
  await tryDevice(page);
  await page.waitFor((b) => !!document.querySelector(`${b} .sys-mb-sensors`), [BOARD], { what: 'the board and its sensors', timeout: 120000 });
  if (await page.eval((e) => document.querySelector(`${e} .sysemu-run`)?.textContent !== '⏸ Pause', EMU)) await page.click(`${EMU} .sysemu-run`);
  await page.waitFor((b) => document.querySelector(`${b} .sys-mb-radio`).textContent === 'channel 7, group 0: 1 sent, 0 received', [BOARD], { what: 'its radio', timeout: 120000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .sys-mb-speaker`).textContent, BOARD), 'no tone');
  await page.eval((b) => { const s = document.querySelector(`${b} [data-sense=SOUND]`); s.value = '200'; s.dispatchEvent(new Event('input', { bubbles: true })); }, BOARD);
  await page.waitFor((b) => document.querySelector(`${b} .sys-mb-speaker`).textContent === '♪ 440 Hz', [BOARD], { what: 'the speaker', timeout: 60000 });
  await page.click(`${EMU} .sysemu-run`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-radio`)?.textContent === 'canal 7, grupo 0: 1 enviados, 0 recebidos', [BOARD], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .sys-mb-row > span:first-child`)].map((e) => e.textContent).slice(-3), BOARD), ['Temperatura, °C', 'Altifalante:', 'Rádio:']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (#7097) its compass's sliders turn it to the east: its heading said under the board, the program's arrow; Portuguese
uiTest('#7097 #8051 Try it: the compass\'s sliders turn it east, its heading said, the program\'s arrow; Portuguese', E, async (page) => {
  await writeWs(env, 'MbB', 'microbit/main.py', 'from microbit import *\nwhile True:\n    h = compass.heading()\n    display.show(Image.ARROW_E if 45 <= h < 135 else Image.ARROW_N)\n    sleep(20)\n');
  await page.openProject('MbB');
  await tryDevice(page);
  await page.waitFor((b) => !!document.querySelector(`${b} .sys-mb-sensors`), [BOARD], { what: 'the board and its sensors', timeout: 120000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .sys-mb-heading`).textContent, BOARD), '0°');
  if (await page.eval((e) => document.querySelector(`${e} .sysemu-run`)?.textContent !== '⏸ Pause', EMU)) await page.click(`${EMU} .sysemu-run`);
  await page.waitFor((b) => document.querySelector(`${b} [data-led=LED02]`).classList.contains('on') && document.querySelector(`${b} [data-led=LED42]`).classList.contains('on'), [BOARD], { what: 'the arrow north', timeout: 120000 });
  assert.equal(await display(page), '00100:01110:10101:00100:00100');
  // (the logo to the east: the north to its left, x -27000 nT, y 0)
  await page.eval((b) => { for (const [k, v] of [['MAG_X', '-27000'], ['MAG_Y', '0']]) { const s = document.querySelector(`${b} [data-sense=${k}]`); s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); } }, BOARD);
  await page.waitFor((b) => document.querySelector(`${b} .sys-mb-heading`).textContent === '90°', [BOARD], { what: '90°', timeout: 60000 });
  await page.waitFor((b) => document.querySelector(`${b} [data-led=LED24]`).classList.contains('on') && !document.querySelector(`${b} [data-led=LED11]`).classList.contains('on'), [BOARD], { what: 'the arrow east', timeout: 60000 });
  assert.equal(await display(page), '00100:00010:11111:00010:00100');
  await page.click(`${EMU} .sysemu-run`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-shake`)?.textContent === 'Abanar', [BOARD], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} [data-sense^=MAG_]`)].map((e) => e.title), BOARD), ['Bússola x, nT', 'Bússola y, nT', 'Bússola z, nT']);
    assert.equal(await page.eval((b) => document.querySelector(`${b} .sys-mb-heading`).previousElementSibling.textContent, BOARD), 'Rumo:');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (#7098) audio's sounds on its speaker: the sound playing said with its tone under the board; Portuguese
uiTest('#7098 #8051 Try it: a built-in sound on its speaker, its name with its tone; Portuguese', E, async (page) => {
  await writeWs(env, 'MbB', 'microbit/main.py', 'from microbit import *\nwhile True:\n    if button_a.was_pressed():\n        audio.play(Sound.SOARING, wait=False)\n    sleep(20)\n');
  await page.openProject('MbB');
  await tryDevice(page);
  await page.waitFor((b) => !!document.querySelector(`${b} .sys-mb-sensors`), [BOARD], { what: 'the board and its sensors', timeout: 120000 });
  if (await page.eval((e) => document.querySelector(`${e} .sysemu-run`)?.textContent !== '⏸ Pause', EMU)) await page.click(`${EMU} .sysemu-run`);
  await page.waitFor((b) => document.querySelector(`${b} .sys-mb-speaker`).textContent === 'no tone', [BOARD], { what: 'no tone', timeout: 120000 });
  // (button A pressed and let go: SOARING, its tone above 4 kHz)
  const box = await page.eval((b) => { const r = document.querySelector(`${b} [data-button=A]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, BOARD);
  await page.mouse('mouseMoved', box.x, box.y);
  await page.mouse('mousePressed', box.x, box.y);
  await page.waitFor((b) => /^♪ \d+ Hz \(Sound\.SOARING\)$/.test(document.querySelector(`${b} .sys-mb-speaker`).textContent), [BOARD], { what: 'SOARING', timeout: 60000 });
  await page.mouse('mouseReleased', box.x, box.y);
  assert.ok(Number(/\d+/.exec(await page.eval((b) => document.querySelector(`${b} .sys-mb-speaker`).textContent, BOARD))[0]) > 4000);
  await page.click(`${EMU} .sysemu-run`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-shake`)?.textContent === 'Abanar', [BOARD], { what: 'Portuguese' });
    assert.match(await page.eval((b) => document.querySelector(`${b} .sys-mb-speaker`).textContent, BOARD), /^♪ \d+ Hz \(Sound\.SOARING\)$/);
    assert.equal(await page.eval((b) => document.querySelector(`${b} .sys-mb-speaker`).previousElementSibling.textContent, BOARD), 'Altifalante:');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
