// UI (#5366): the circuit's boards drawn as the emulators draw them: the Basys2, Nexys2 and Zybo Z7 (#6433) the Board Emulator's (its
// PCB, its Pmods, its LEDs, switches, buttons and digits where it puts them), the Uno, Nano, ESP32 DevKitC (#5495) and
// Explorer 16/32 (#5484: its Part info in both languages) the System Emulator's;
// each pin of the part (where the wires join it) on a pin of the drawing (a Pmod's, a header's), the board turned too;
// a board selected by a click on its drawing, its outline lit; Fit shows them all; the print's snapshot has the
// drawings (all SVG); Portuguese (the boards' silkscreen is data, not translated). No warnings. Both interfaces. The Uno's
// and the Pico's mounting holes and the Uno's outline (#6275): where their reference drawings have them.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { partsView } from './bench-view.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CIRC = { ...newCircuit('boards'), parts: [{ id: 'A1', type: 'arduino-uno', x: -8, y: 0 }, { id: 'A2', type: 'arduino-nano', x: -8, y: 32 }, { id: 'E1', type: 'esp32-devkitc', x: -6, y: 52 },
  { id: 'F1', type: 'fpga-basys2', x: 32, y: 0 }, { id: 'F2', type: 'fpga-nexys2', x: 98, y: 0 }, { id: 'X1', type: 'explorer-1632', x: 46, y: 110 },
  { id: 'F3', type: 'fpga-zybo-z7', x: 78, y: 110 }], wires: [] };
// each pin of a board's part: the drawing's pin under it (a circle or a square smaller than a pitch, its middle within a
// pixel of the pin's); the pins with none
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
const unmatched = (page, id) => page.eval((ed, pid) => {
  const g = document.querySelector(`${ed} [data-id=${pid}]`);
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;   // (a pin's circle: r 3 of a pitch's 20)
  const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [...g.querySelectorAll('.circ-pin:not(.circ-io-pin)')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED, id);

uiTest('#5366 Circuit editor: the boards drawn as the emulators draw them, their pins on the drawings\' pins; selected, turned, fitted, printed', E, async (page) => {
  await makeProject(env, { name: 'CircBoards', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircBoards');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 7, [ED], { what: 'the boards drawn' });
  await page.click(`${ED} [data-act=fit]`).catch(() => page.eval(() => window.Silinx.active.circuitEditor.fit()));
  await page.screenshot(`${env.shotDir}/circuit-board-look.png`);
  // (its Check: each board joins nothing)
  const said = ['A1 (Arduino Uno)', 'A2 (Arduino Nano)', 'E1 (ESP32 DevKitC)', 'F1 (Digilent Basys2)', 'F2 (Digilent Nexys2)', 'X1 (Explorer 16/32)', 'F3 (Digilent Zybo Z7)'].map((b) => `WARNING: ${b} joins nothing`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /F3 \(Digilent Zybo Z7\) joins nothing/.test(l.textContent)), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), said);
  // the emulators' drawings: their names, an FPGA board's 8 LEDs, 8 switches (and its power switch), 4 buttons, 4 digits;
  // the Explorer 16/32's LEDs D3-D10 and buttons S3-S6 (#8362), the Zybo Z7's RGB LED's three (#8363)
  const look = (id) => page.eval((ed, pid) => {
    const a = document.querySelector(`${ed} [data-id=${pid}] .circ-board-art`);
    const n = (s) => a.querySelectorAll(s).length;
    return [[...a.querySelectorAll('text')].map((t) => t.textContent).find((t) => /^(UNO|NANO|ESP32-DevKitC V4|BASYS 2|NEXYS 2|EXPLORER 16\/32|ZYBO Z7)$/.test(t)), n('rect.circ-bd-led'), n('.circ-bd-sw'), n('.circ-bd-btn'), n(':scope > svg:not(.emu-pcb-art)')];
  }, ED, id);
  assert.deepEqual([await look('A1'), await look('A2'), await look('E1'), await look('F1'), await look('F2'), await look('X1'), await look('F3')], [['UNO', 0, 0, 0, 0], ['NANO', 0, 0, 0, 0], ['ESP32-DevKitC V4', 0, 0, 0, 0], ['BASYS 2', 8, 9, 4, 4], ['NEXYS 2', 8, 9, 4, 4], ['EXPLORER 16/32', 8, 0, 4, 0], ['ZYBO Z7', 7, 5, 4, 0]]);
  // every pin of each where the drawing has it (the Explorer's: J46's and J48's 100 holes; the Zybo Z7's Pmods along its
  // bottom edge and its right edge's JA, #6433)
  for (const id of ['A1', 'A2', 'E1', 'F1', 'F2', 'X1', 'F3']) assert.deepEqual(await unmatched(page, id), [], `${id}: its pins on its drawing's`);
  // the Nexys2's clock socket named as on the board, its FPGA right of it and under JB, its display over its buttons (#10498)
  const mid = await page.eval((ed) => Object.fromEntries([...document.querySelectorAll(`${ed} [data-id=F2] .circ-board-art text`)].map((t) => { const r = t.getBoundingClientRect(); return [t.textContent, [r.left + r.width / 2, r.top + r.height / 2]]; })), ED);
  assert.ok('(U9) IC12' in mid && mid['(U9) IC12'][0] < mid['SPARTAN-3E'][0] && mid.JB[0] > mid['SPARTAN-3E'][0] && mid.JA[0] < mid['SPARTAN-3E'][0], JSON.stringify(mid));
  assert.ok(mid.BTN3[0] > mid.LD0[0] && mid.BTN0[0] > mid['50MHz'][0], JSON.stringify(mid));
  // a click on its drawing selects it, its outline lit
  const on = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.45 }; }, ED);
  await page.click(on);
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=F1]`).classList.contains('circ-sel'), [ED], { what: 'F1 selected' });
  assert.notEqual(await page.eval((ed) => getComputedStyle(document.querySelector(`${ed} [data-id=F1] .circ-board-outline`)).stroke, ED), 'none');
  // turned (R): its drawing with it, its pins still on the drawing's
  await page.key('r');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').rot === 1, [], { what: 'F1 turned' });
  assert.deepEqual(await unmatched(page, 'F1'), [], 'turned: its pins on its drawing\'s');
  await page.menu('Edit', 'Undo');
  await page.waitFor(() => !window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').rot, [], { what: 'undone' });
  // Fit: every board in the canvas
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.deepEqual(await page.eval((ed) => {
    const c = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect();
    return [...document.querySelectorAll(`${ed} .circ-canvas .circ-board-outline`)].filter((o) => { const r = o.getBoundingClientRect(); return r.left < c.left - 1 || r.right > c.right + 1 || r.top < c.top - 1 || r.bottom > c.bottom + 1; }).length;
  }, ED), 0, 'Fit: all of them shown');
  // the print's snapshot: the drawings in it, all SVG
  const snap = await page.eval(async (ed) => {
    const { svgSnapshot } = await import('/js/print.js');
    const svg = document.querySelector(`${ed} .circ-canvas`), world = svg.querySelector('.circ-world');
    return svgSnapshot(svg, world, { l: -400, t: -200, r: 3000, b: 1000 }).svg;
  }, ED);
  assert.deepEqual(['BASYS 2', 'NEXYS 2', 'ZYBO Z7', 'UNO', 'NANO', 'ATmega328P'].filter((t) => !snap.includes(`>${t}<`)), []);
  assert.ok(!/>ARDUINO</.test(snap), 'no maker\'s name on the Uno (#8956)');
  assert.equal(/foreignObject/i.test(snap), false);
  // the Explorer's Part info: its headers' holes, the PIC24's pins
  const xAt = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=X1] .circ-board-body`).getBoundingClientRect(); return { x: r.left + r.width * 0.2, y: r.top + r.height * 0.8 }; }, ED);
  await page.click(xAt);
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=X1]`).classList.contains('circ-sel') && document.querySelector(`${ed} .circ-selection .circ-info`), [ED], { what: 'X1 selected' });
  const xInfo = () => page.eval((ed) => [document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent,
    ...[...document.querySelectorAll(`${ed} .circ-selection .circ-info-pins tr`)].slice(0, 2).map((r) => [...r.cells].map((c) => c.textContent).join(' '))], ED);
  assert.deepEqual(await xInfo(), ["Its I/O pin access headers J46 and J48 (2x25), each hole a pin of the PIM's (P1…P100, as its silkscreen names them) and so of the PIC24FJ1024GB610's (P25 is RB10, P17 RA0…); a few not connected (MCLR, VDDCORE, ENVREG, PGC, PGD, SOSCI, SOSCO, X2OSC, +9V, VDD_PIM): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its program's when the bench is tried (Try it).", "1 P77 the board's pin", "2 P76 the board's pin"]);
  // in Portuguese: the boards' silkscreen as it is; the Explorer's Part info translated
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => /^Os seus conectores/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await xInfo(), ['Os seus conectores de acesso aos pinos J46 e J48 (2x25), cada furo um pino do PIM (P1…P100, como a serigrafia os chama) e assim do PIC24FJ1024GB610 (P25 é RB10, P17 RA0…); alguns sem ligação (MCLR, VDDCORE, ENVREG, PGC, PGD, SOSCI, SOSCO, X2OSC, +9V, VDD_PIM): os seus 5V, 3V3 e GND alimentam a placa de ensaio, a sua E/S a 3,3 V; os outros pinos são do seu programa quando a bancada é experimentada (Experimentar).', '1 P77 pino da placa', '2 P76 pino da placa']);
  await page.waitFor(() => document.documentElement.lang === 'pt' || true, [], { what: 'Portuguese' });
  assert.deepEqual(await look('F1'), ['BASYS 2', 8, 9, 4, 4]);
  assert.equal(await page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=F1] .circ-bd-silk`)].map((t) => t.textContent).slice(0, 2).join(' '), ED), 'LD7 (G1)');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // (no other since; the Design's own Check, in the background, says them too)
  assert.deepEqual((await warnings(page)).map((l) => l.replace('WARNING:Circuit - "bench.circ.json": ', 'WARNING: ')).filter((l) => !said.includes(l)), [], 'no other since');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

// #6568: the Explorer 16/32's drawing, whose colours are CSS variables, has them in the circuit too (they were the
// System Emulator's alone: its board all black), its board's own colours in light and dark, as the emulator's
uiTest('#6568 the Explorer 16/32 in a circuit: its PCB, its edge, its silkscreen and its LCD the emulator\'s colours, in light and dark', E, async (page) => {
  await makeProject(env, { name: 'CircExplorer', top: '', files: { 'bench.circ.json': JSON.stringify({ ...newCircuit('ex'), parts: [{ id: 'X1', type: 'explorer-1632', x: 0, y: 0 }], wires: [] }, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircExplorer');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=X1] .circ-board-art svg`), [ED], { what: 'the Explorer drawn' });
  // (its PCB: the drawing's first rectangle; its silkscreen's EXPLORER 16/32; a rectangle of each colour of the LCD)
  const colours = () => page.eval((ed) => {
    const a = document.querySelector(`${ed} [data-id=X1] .circ-board-art`), cs = (e) => getComputedStyle(e);
    const pcb = a.querySelector('svg rect'), name = [...a.querySelectorAll('text')].find((t) => t.textContent === 'EXPLORER 16/32');
    const fills = new Set([...a.querySelectorAll('svg rect')].map((r) => cs(r).fill));
    return { pcb: cs(pcb).fill, edge: cs(pcb).stroke, silk: cs(name).fill, lcd: fills.has('rgb(198, 205, 189)'), frame: fills.has('rgb(38, 49, 92)'), black: fills.has('rgb(21, 21, 21)') };
  }, ED);
  const want = { pcb: 'rgb(42, 122, 63)', edge: 'rgb(27, 90, 43)', silk: 'rgb(242, 245, 239)', lcd: true, frame: true, black: true };
  for (const theme of ['light', 'dark']) {
    await page.eval(async (t) => (await import('/js/silinx.js')).setTheme(t), theme);
    assert.deepEqual(await colours(), want, theme);
  }
  await page.eval(async () => (await import('/js/silinx.js')).setTheme('light'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 120000 });

uiTest('#6275 the Uno and the Pico drawn with their mounting holes, the Uno with its outline: inside the board, off its pins', E, async (page) => {
  const circ = { ...newCircuit('holes'), parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }, { id: 'P1', type: 'pico', x: 0, y: 32 }, { id: 'P2', type: 'pico2-w', x: 0, y: 48 }], wires: [] };
  await makeProject(env, { name: 'CircHoles', top: '', files: { 'bench.circ.json': JSON.stringify(circ, null, 2) } });
  await page.openProject('CircHoles');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 3, [ED], { what: 'the boards drawn' });
  // (each hole: its middle in the board's art's units, inside its outline; the nearest pin's middle, a pitch away at least)
  const holes = (id) => page.eval((ed, pid) => {
    const a = document.querySelector(`${ed} [data-id=${pid}] .circ-board-art`);
    const edge = a.querySelector('path[d^="M1 1"], rect[x="1"][y="1"]');
    return { outline: edge.tagName === 'path' ? edge.getAttribute('d') : 'rect', holes: [...a.querySelectorAll('circle.emu-hole')].map((c) => {
      const x = Number(c.getAttribute('cx')), y = Number(c.getAttribute('cy')), p = a.ownerSVGElement?.createSVGPoint?.() ?? new DOMPoint(x, y);
      p.x = x; p.y = y;
      return [x, y, edge.isPointInFill(p)];
    }) };
  }, ED, id);
  const uno = await holes('A1');
  assert.equal(uno.outline, 'M1 1 H457.2 L467 10.8 V91.8 L485 109.8 V342 L467 360 V377 H1 Z');
  assert.deepEqual(uno.holes, [[99, 360, true], [108, 18, true], [468, 324, true], [468, 126, true]]);
  for (const id of ['P1', 'P2']) {
    const pico = await holes(id);
    assert.deepEqual([pico.outline, pico.holes], ['rect', [[18.9, 45.4, true], [463.1, 45.4, true], [18.9, 152.6, true], [463.1, 152.6, true]]], id);
  }
  // (off the pins: no pin of the part within 9 px, a hole's ring and a pin's pad apart)
  const near = await page.eval(async (ed) => {
    const { BOARD_ART, BOARD_PARTS } = await import('/core/circuit-boards.js');
    return ['arduino-uno', 'pico'].map((t) => {
      const a = BOARD_ART[t], pins = BOARD_PARTS.find((p) => p.type === t).pins.map((q) => [a.pin1[0] + q.dx * a.pitch, a.pin1[1] + q.dy * a.pitch]);
      const id = t === 'pico' ? 'P1' : 'A1';
      const hs = [...document.querySelector(`${ed} [data-id=${id}] .circ-board-art`).querySelectorAll('circle.emu-hole')].map((c) => [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))]);
      return Math.min(...hs.flatMap(([x, y]) => pins.map(([px, py]) => Math.hypot(px - x, py - y))));
    });
  }, ED);
  assert.ok(near.every((d) => d >= 20), JSON.stringify(near));
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
