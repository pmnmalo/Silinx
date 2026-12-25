// UI: the boards as a circuit's parts (#5215): the Parts panel's Boards (the Arduino Uno and Nano, the Basys2 and Nexys2),
// a Nano placed from it across the breadboard's channel, drawn with its pins' names (as the System Emulator draws it, #5366); its 5V and GND wired to the rails:
// Check says nothing of it; Try it: its 5V at 1, its GND at 0, its D2 open (its program is a System's); its Part info
// (its pins' roles); Portuguese. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const at = (page, x, y) => page.eval((ed, gx, gy) => {
  const m = document.querySelector(`${ed} .circ-world`).getScreenCTM();
  return { x: m.a * gx * 20 + m.e, y: m.d * gy * 20 + m.f };
}, ED, x, y);
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
async function draw(page, n, ...pts) {
  await page.click(`${ED} .circ-tool`, { text: 'Wire' });
  for (const [x, y] of pts) await page.click(await at(page, x, y));
  await page.waitFor((k) => window.Silinx.active.circuitEditor.getModel().wires.length === k, [n], { what: `${n} wires` });
}

uiTest('#5215 Circuit editor: a Nano placed from the Parts panel\'s Boards powers the breadboard; Check, Try it, Part info; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircBoards', top: '', files: { 'bench.circ.json': JSON.stringify(newCircuit('nb'), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircBoards');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="arduino-nano"]`), [ED], { what: 'the Boards' });
  const group = (g) => page.eval((ed, t) => [...document.querySelectorAll(`${ed} .circ-lib-part[data-group="${t}"]`)].map((b) => [b.dataset.part, b.title]), ED, g);
  assert.deepEqual(await group('Boards'), [['arduino-uno', 'Arduino Uno: click it, then the drawing (Esc: done)'], ['arduino-nano', 'Arduino Nano: click it, then the drawing (Esc: done)'], ['arduino-pro-mini', 'Arduino Pro Mini: click it, then the drawing (Esc: done)'], ['arduino-pro-mini-3v3', 'Arduino Pro Mini 3.3 V: click it, then the drawing (Esc: done)'], ['arduino-mega', 'Arduino Mega 2560: click it, then the drawing (Esc: done)'], ['arduino-leonardo', 'Arduino Leonardo: click it, then the drawing (Esc: done)'], ['pro-micro', 'SparkFun Pro Micro: click it, then the drawing (Esc: done)'], ['pro-micro-3v3', 'SparkFun Pro Micro 3.3 V: click it, then the drawing (Esc: done)'], ['nano-33-ble', 'Arduino Nano 33 BLE Rev2: click it, then the drawing (Esc: done)'], ['uno-r4-minima', 'Arduino Uno R4 Minima: click it, then the drawing (Esc: done)'], ['uno-r4-wifi', 'Arduino Uno R4 WiFi: click it, then the drawing (Esc: done)'], ['esp32-devkitc', 'ESP32 DevKitC: click it, then the drawing (Esc: done)'], ['esp32-devkit-v1', 'ESP32 DevKit V1: click it, then the drawing (Esc: done)'], ['esp32-c3-devkitm', 'ESP32-C3-DevKitM-1: click it, then the drawing (Esc: done)'], ['esp32-s3-devkitc', 'ESP32-S3-DevKitC-1: click it, then the drawing (Esc: done)'], ['xiao-esp32c3', 'XIAO ESP32C3: click it, then the drawing (Esc: done)'], ['xiao-esp32s3', 'XIAO ESP32S3: click it, then the drawing (Esc: done)'], ['esp32c3-supermini', 'ESP32-C3 SuperMini: click it, then the drawing (Esc: done)'], ['nano-esp32', 'Arduino Nano ESP32: click it, then the drawing (Esc: done)'], ['d1-mini', 'LOLIN D1 mini: click it, then the drawing (Esc: done)'], ['nodemcu-v1', 'NodeMCU DevKit v1.0: click it, then the drawing (Esc: done)'], ['pico', 'Raspberry Pi Pico: click it, then the drawing (Esc: done)'], ['pico-w', 'Raspberry Pi Pico W: click it, then the drawing (Esc: done)'], ['pico2', 'Raspberry Pi Pico 2: click it, then the drawing (Esc: done)'], ['pico2-w', 'Raspberry Pi Pico 2 W: click it, then the drawing (Esc: done)'], ['microbit-v2', 'BBC micro:bit v2: click it, then the drawing (Esc: done)'],
    ['bluepill', 'Blue Pill: click it, then the drawing (Esc: done)'], ['blackpill', 'Black Pill: click it, then the drawing (Esc: done)'], ['nucleo-f401re', 'Nucleo-F401RE: click it, then the drawing (Esc: done)'], ['nucleo-f446re', 'Nucleo-F446RE: click it, then the drawing (Esc: done)'],
    ['msp-exp430g2et', 'MSP-EXP430G2ET: click it, then the drawing (Esc: done)'], ['msp-exp430fr2433', 'MSP-EXP430FR2433: click it, then the drawing (Esc: done)'],
    ['explorer-1632', 'Explorer 16/32: click it, then the drawing (Esc: done)'], ['explorer-1632-dspic33', 'Explorer 16/32 (dsPIC33EP512MU810): click it, then the drawing (Esc: done)'], ['explorer-1632-pic32', 'Explorer 16/32 (PIC32MX360F512L): click it, then the drawing (Esc: done)'], ['picdem2plus', 'PICDEM 2 Plus: click it, then the drawing (Esc: done)'], ['picdem4', 'PICDEM 4: click it, then the drawing (Esc: done)'], ['fpga-basys2', 'Digilent Basys2: click it, then the drawing (Esc: done)'], ['fpga-nexys2', 'Digilent Nexys2: click it, then the drawing (Esc: done)'],
    ['fpga-zybo-z7', 'Digilent Zybo Z7: click it, then the drawing (Esc: done)'], ['fpga-basys3', 'Digilent Basys 3: click it, then the drawing (Esc: done)'],
    ['fpga-nexys-a7', 'Digilent Nexys A7: click it, then the drawing (Esc: done)'], ['fpga-arty-z7', 'Digilent Arty Z7: click it, then the drawing (Esc: done)'], ['fpga-pynq-z1', 'Digilent PYNQ-Z1: click it, then the drawing (Esc: done)'], ['fpga-pynq-z2', 'TUL PYNQ-Z2: click it, then the drawing (Esc: done)'], ['fpga-cora-z7', 'Digilent Cora Z7: click it, then the drawing (Esc: done)'],
    ['fpga-arty-a7', 'Digilent Arty A7: click it, then the drawing (Esc: done)'],
    ['fpga-nexys3', 'Digilent Nexys3: click it, then the drawing (Esc: done)'], ['fpga-atlys', 'Digilent Atlys: click it, then the drawing (Esc: done)'],
    ['fpga-s3a-starter', 'Xilinx Spartan-3A Starter Kit: click it, then the drawing (Esc: done)'], ['fpga-s3e-starter', 'Xilinx Spartan-3E Starter Kit: click it, then the drawing (Esc: done)'],
    ['fpga-s3-starter', 'Digilent Spartan-3 Starter Board: click it, then the drawing (Esc: done)'], ['fpga-elbert-v2', 'Numato Elbert V2: click it, then the drawing (Esc: done)'],
    ['fpga-mimas-v2', 'Numato Mimas V2: click it, then the drawing (Esc: done)'], ['fpga-cmod-s6', 'Digilent Cmod S6: click it, then the drawing (Esc: done)'], ['fpga-cmod-a7', 'Digilent Cmod A7: click it, then the drawing (Esc: done)'],
    ['fpga-papilio-one', 'Gadget Factory Papilio One: click it, then the drawing (Esc: done)'],
    ['fpga-icebreaker', '1BitSquared iCEBreaker: click it, then the drawing (Esc: done)'], ['fpga-ulx3s', 'Radiona ULX3S: click it, then the drawing (Esc: done)'],
    ['fpga-step-mxo2', 'STEP-MXO2 V1.1: click it, then the drawing (Esc: done)'], ['fpga-machxo3-sk', 'Lattice MachXO3LF Starter Kit: click it, then the drawing (Esc: done)'],
    ['fpga-crosslink-nx-evn', 'Lattice CrossLink-NX Evaluation Board: click it, then the drawing (Esc: done)'], ['fpga-certus-nx-versa', 'Lattice Certus-NX Versa Evaluation Board: click it, then the drawing (Esc: done)'],   // (#9212)
    ['fpga-tangnano9k', 'Sipeed Tang Nano 9K: click it, then the drawing (Esc: done)'], ['fpga-tangnano20k', 'Sipeed Tang Nano 20K: click it, then the drawing (Esc: done)'], ['fpga-tangnano4k', 'Sipeed Tang Nano 4K: click it, then the drawing (Esc: done)'], ['fpga-tangnano1k', 'Sipeed Tang Nano 1K: click it, then the drawing (Esc: done)'],   // (the Tang Nano 20K, #6641)
    ['fpga-gatemate-evb', 'Cologne Chip GateMate FPGA Evaluation Board: click it, then the drawing (Esc: done)'],
    ['fpga-de10-lite', 'Terasic DE10-Lite: click it, then the drawing (Esc: done)'], ['fpga-de0-cv', 'Terasic DE0-CV: click it, then the drawing (Esc: done)'],
    ['fpga-de0-nano', 'Terasic DE0-Nano: click it, then the drawing (Esc: done)'], ['fpga-upduino', 'tinyVision.ai UPduino v3: click it, then the drawing (Esc: done)'],
    ['fpga-orangecrab', 'GsD OrangeCrab: click it, then the drawing (Esc: done)'], ['fpga-colorlight-i5', 'Colorlight i5: click it, then the drawing (Esc: done)'],
    ['fpga-tangprimer20k', 'Sipeed Tang Primer 20K: click it, then the drawing (Esc: done)'], ['fpga-tangprimer25k', 'Sipeed Tang Primer 25K: click it, then the drawing (Esc: done)'],   // (the Tang Primer Docks, #6902)   // (the OrangeCrab, #6893)   // (the Terasic boards, #6755)
    ['fpga-de1-soc', 'Terasic DE1-SoC: click it, then the drawing (Esc: done)'], ['fpga-de10-nano', 'Terasic DE10-Nano: click it, then the drawing (Esc: done)'],
    ['fpga-de2-115', 'Terasic DE2-115: click it, then the drawing (Esc: done)'],   // (the DE1-SoC, the DE10-Nano and the DE2-115, #6758)
    ['fpga-arty-s7', 'Digilent Arty S7: click it, then the drawing (Esc: done)'], ['fpga-edge-spartan6', 'EDGE Spartan 6: click it, then the drawing (Esc: done)'],
    ['fpga-boolean', 'RealDigital Boolean Board: click it, then the drawing (Esc: done)'], ['fpga-urbana', 'RealDigital Urbana: click it, then the drawing (Esc: done)'], ['fpga-icestick', 'Lattice iCEstick: click it, then the drawing (Esc: done)'],   // (the iCEstick, #8365)   // (RealDigital's, #6883)   // (the Arty S7 and the EDGE Spartan 6, #6750; the Zybo Z7, #6433, #6453; the Digilent 7-series, #6602; the Nexys3 and the Atlys, #6607; the Spartan-3 boards, #6610; the Mimas V2 and the Cmod S6, #6612; the Lattice and Gowin boards, #6617)
    ['fpga-icebreaker-vga', '1BitSquared iCEBreaker + PmodVGA: click it, then the drawing (Esc: done)'], ['fpga-ulx3s-vga', 'Radiona ULX3S + VGA: click it, then the drawing (Esc: done)'],
    ['fpga-step-mxo2-vga', 'STEP-MXO2 V1.1 + VGA: click it, then the drawing (Esc: done)'], ['fpga-machxo3-sk-vga', 'Lattice MachXO3LF Starter Kit + VGA: click it, then the drawing (Esc: done)'],
    ['fpga-tangnano9k-vga', 'Sipeed Tang Nano 9K + VGA: click it, then the drawing (Esc: done)'],
    ['fpga-crosslink-nx-evn-vga', 'Lattice CrossLink-NX Evaluation Board + VGA: click it, then the drawing (Esc: done)'], ['fpga-certus-nx-versa-vga', 'Lattice Certus-NX Versa Evaluation Board + VGA: click it, then the drawing (Esc: done)'],
    ['fpga-gatemate-evb-vga', 'Cologne Chip GateMate FPGA Evaluation Board + VGA: click it, then the drawing (Esc: done)'],
    ['fpga-orangecrab-vga', 'GsD OrangeCrab + VGA: click it, then the drawing (Esc: done)'],
    ['fpga-tangprimer20k-vga', 'Sipeed Tang Primer 20K + VGA: click it, then the drawing (Esc: done)'], ['fpga-tangprimer25k-vga', 'Sipeed Tang Primer 25K + VGA: click it, then the drawing (Esc: done)'], ['fpga-tangnano4k-vga', 'Sipeed Tang Nano 4K + VGA: click it, then the drawing (Esc: done)'], ['fpga-tangnano1k-vga', 'Sipeed Tang Nano 1K + VGA: click it, then the drawing (Esc: done)'],
    ['fpga-upduino-vga', 'tinyVision.ai UPduino v3 + VGA: click it, then the drawing (Esc: done)'], ['fpga-tangnano20k-vga', 'Sipeed Tang Nano 20K + VGA: click it, then the drawing (Esc: done)'],
    ['fpga-papilio-one-vga', 'Gadget Factory Papilio One + VGA: click it, then the drawing (Esc: done)'], ['fpga-icestick-vga', 'Lattice iCEstick + VGA: click it, then the drawing (Esc: done)']]);   // (the + VGA boards, #6753; the UPduino v3, #6638)   // (the Zybo Z7, #6433, #6453; the Digilent 7-series, #6602; the Nexys3 and the Atlys, #6607; the Spartan-3 boards, #6610; the Mimas V2 and the Cmod S6, #6612; the Lattice and Gowin boards, #6617)
  // the Nano: pin 1 (D1) in g1, its top row in c (0.6 inch, across the channel)
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="arduino-nano"]`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-lib-part[data-part="arduino-nano"]`);
  await page.click(await at(page, 0, 8));
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === 'arduino-nano'), [], { what: 'the Nano placed' });
  await page.key('Escape');
  // (named at once by its node, #7998)
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type === 'arduino-nano')?.label, [], { what: 'its label' });
  assert.deepEqual((await model(page)).parts.find((p) => p.type === 'arduino-nano'), { id: 'A1', type: 'arduino-nano', x: 0, y: 8, label: 'nano' });
  const texts = await page.eval((ed) => [...document.querySelectorAll(`${ed} [data-kind=part][data-id=A1] text`)].map((t) => t.textContent), ED);
  // (drawn as the System Emulator draws it, #5366: its pins' names on it, its label under it, #7998)
  assert.deepEqual([texts.slice(0, 3), texts.at(-1)], [['ATmega328P', '16 MHz', 'NANO'], 'nano']);
  assert.deepEqual(['D1', 'D0', 'A7', '5V', 'VIN'].filter((t) => !texts.includes(t)), []);
  // drawn under the wires: the breadboard, the Nano, then the wires
  assert.equal(await page.eval((ed) => { const g = [...document.querySelector(`${ed} .circ-canvas .circ-drawing`).children]; return g.findIndex((e) => e.dataset.id === 'A1') < g.findIndex((e) => e.dataset.kind === 'wire'); }, ED), true);
  // its 5V (pin 27, c4) to the top + rail, its GND (pin 4, g4) from h4 to the top − rail
  await draw(page, 5, [3, 2], [3, -4]);
  await draw(page, 6, [3, 9], [3, -3]);
  await page.click(`${ED} [data-act=select]`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [], { what: 'Check' });
  assert.deepEqual((await lines(page)).filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  // Try it: 5V at 1, GND at 0, D2 open
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it' });
  const level = (n) => page.eval((ed, k) => [...document.querySelectorAll(`${ed} [data-id=A1] .circ-pin`)][k - 1].getAttribute('class'), ED, n);
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} [data-id=A1] .circ-pin`)][26].classList.contains('lv1'), [ED], { what: '5V at 1' });
  assert.deepEqual([await level(27), await level(4), await level(29), await level(5)], ['circ-pin lv1', 'circ-pin lv0', 'circ-pin lv0', 'circ-pin lvz']);
  await page.click(`${ED} .circ-sim-btn`);
  // its Part info: what it is, its pins' roles
  const bodyAt = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=A1] .circ-board-body`).getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; }, ED);
  await page.click(bodyAt);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info`), [ED], { what: 'A1 selected' });
  const info = () => page.eval((ed) => [document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent,
    ...[...document.querySelectorAll(`${ed} .circ-selection .circ-info-pins tr`)].slice(0, 4).map((r) => [...r.cells].map((c) => c.textContent).join(' '))], ED);
  assert.deepEqual(await info(), ["A DIP-30 that straddles a breadboard's channel, its pins the board's (D0…D13, A0…A7; A6 and A7 inputs only): its 5V, 3V3 and GND power the breadboard; its other pins are its program's when the bench is tried (Try it).",
    "1 D1 the board's pin", "2 D0 the board's pin", '3 RST not connected', '4 GND supply GND']);
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => /^Um DIP-30/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await info(), ['Um DIP-30 que fica sobre o canal de uma placa de ensaio, os seus pinos os da placa (D0…D13, A0…A7; A6 e A7 só entradas): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu programa quando a bancada é experimentada (Experimentar).',
    '1 D1 pino da placa', '2 D0 pino da placa', '3 RST não ligado', '4 GND alimentação GND']);
  // (its Boards still offered with the Nano on it, #6906: a second device a multi-device project's; its groups translated)
  assert.equal(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].some((t) => /^Placas \(\d+\)$/.test(t.textContent)), ED), true);
  assert.equal(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].some((t) => /^Placas de ensaio \(\d+\)$/.test(t.textContent)), ED), true);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
