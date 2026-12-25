// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8225): the microcontroller boards' chips under Show inside (core/board-chip-mcu.js): blinky-arduino on the Uno and on
// the Nano, each one's ATmega328P in its package (the Uno's PDIP-28, the Nano's and the Pro Mini's TQFP-32, the Pro Mini's turned 45 degrees; the Mega's ATmega2560, TQFP-100, and the Leonardo's ATmega32U4, TQFP-44, the Pro Micro's QFN-44, turned too, #10121) over its drawing's, the ESP32 boards'
// blinky on theirs, each one's module's pads, the Pico's its RP2040's QFN-56 (the Pico 2s' their RP2350A's QFN-60, on the Pico's bench), the STM32 boards' their
// LQFP, the LaunchPads' their MSP430, the Explorer 16/32's its
// PIC24; the board's fixed wiring (a
// wire from each pin to its header's pin, its LED L, its reset button, its crystal, its USB serial chip, its supply),
// horizontal and vertical lines; a double click on the chip opens the program (blinky.ino, main.py). In Portuguese too: the same
// drawing. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// blinky-arduino on each board: its chip, its wires, its points, two of its wires' tips
const BOARDS = [['arduino-uno', 'blinky-arduino', 'ATMEGA328P PDIP28', 33, 32, ['PB5 → D13', 'PB5 → L']], ['arduino-nano', 'blinky-arduino', 'ATMEGA328P TQFP32', 31, 30, ['ADC6 → A6', 'PC6 → RST button']],
  ['arduino-pro-mini', 'blinky-arduino', 'ATMEGA328P TQFP32', 32, 31, ['PB5 → LED', 'PD1 → JP1 TXO']],
  ['arduino-pro-mini-3v3', 'blinky-arduino', 'ATMEGA328P TQFP32', 32, 31, ['PB5 → LED', 'PD1 → JP1 TXO']],
  ['arduino-mega', 'blinky-arduino', 'ATMEGA2560 TQFP100', 83, 82, ['PB7 → L', 'PA0 → D22']],
  ['arduino-leonardo', 'blinky-arduino', 'ATMEGA32U4 TQFP44', 41, 37, ['PC7 → L', 'D- → USB D-']],
  ['pro-micro', 'blinky-arduino', 'ATMEGA32U4 QFN44', 32, 28, ['PB0 → RX', 'D- → USB D-']],
  ['pro-micro-3v3', 'blinky-arduino', 'ATMEGA32U4 QFN44', 32, 28, ['PB0 → RX', 'D- → USB D-']],
  ['esp32-devkitc', 'blinky-esp32', 'ESP32-WROOM-32 module', 40, 40, ['SENSOR_VP → GPIO36', 'IO0 → BOOT button']], ['esp32-c3-devkitm', 'blinky-esp32c3', 'ESP32-C3-MINI-1 module', 24, 24, ['IO8 → RGB', 'RXD0 → GPIO20']],
  ['pico', 'blinky-pico', 'RP2040 QFN56', 47, 46, ['GPIO25 → LED', 'QSPI_SS → BOOTSEL']],
  ['pico2', 'blinky-pico', 'RP2350A QFN60', 51, 47, ['GPIO25 → LED', 'VREG_VIN → 3V3']], ['pico2-w', 'blinky-pico', 'RP2350A QFN60', 51, 47, ['GPIO23 → WL_ON', 'SWDIO → SWDIO']],
  ['nucleo-f401re', 'blinky-nucleo', 'STM32F401RE LQFP64', 66, 65, ['PA5 → LD2', 'PC13 → B1']], ['nucleo-f446re', 'blinky-nucleof446', 'STM32F446RE LQFP64', 66, 65, ['PA5 → LD2', 'PC13 → B1']], ['bluepill', 'blinky-bluepill', 'STM32F103C8 LQFP48', 48, 46, ['PC13 → LED', 'PD0 → XTAL IN']], ['blackpill', 'blinky-blackpill', 'STM32F411CE UFQFPN48', 48, 46, ['PC13 → C13', 'PA0 → KEY']],
  ['msp-exp430g2et', 'blinky-g2et', 'MSP430G2553 PDIP20', 33, 33, ['P1.0 → D1', 'P1.3 → S1']], ['msp-exp430fr2433', 'blinky-fr2433', 'MSP430FR2433 VQFN24', 31, 31, ['P2.7 → S2', 'P2.1 → Q1 XIN']],
  ['explorer-1632', 'blinky-pic24', 'PIC24FJ1024GB610 TQFP100', 119, 116, ['RA0 → D3', 'RG15 → P8']],
  ['esp32-s3-devkitc', 'blinky-esp32s3', 'ESP32-S3-WROOM-1 module', 47, 47, ['IO38 → RGB', 'IO19 → USB D-']],
  ['esp32-devkit-v1', 'blinky-devkitv1', 'ESP32-WROOM-32 module', 34, 34, ['IO2 → LED', 'IO0 → BOOT button']],
  ['xiao-esp32c3', 'blinky-xiaoc3', 'ESP32-C3FH4 QFN32', 20, 17, ['GPIO9 → BOOT button', 'MTMS → GPIO4']],
  ['xiao-esp32s3', 'blinky-xiaos3', 'ESP32-S3R8 QFN56', 21, 18, ['GPIO21 → LED', 'U0TXD → GPIO43']],
  ['esp32c3-supermini', 'blinky-supermini', 'ESP32-C3FN4 QFN32', 25, 22, ['GPIO8 → LED', 'U0TXD → GPIO21']],
  ['nano-esp32', 'blinky-nanoesp32', 'NORA-W106-10B module', 42, 42, ['GPIO48 → L', 'GPIO43 → GPIO43']],
  ['d1-mini', 'blinky-d1mini', 'ESP8266EX QFN32', 30, 27, ['GPIO2 → LED', 'TOUT → A0']],
  ['nodemcu-v1', 'blinky-nodemcu', 'ESP-12E module', 28, 28, ['GPIO16 → LED1', 'ADC → A0']],
  ['nano-33-ble', 'blinky-nano33ble', 'NINA-B306 module', 43, 42, ['P0.13 → L', 'P1.12 → P44']]];

const inside = (page) => page.eval((ed) => {
  const g = document.querySelector(`${ed} .circ-board-chip[data-mcu]`);
  if (!g) return null;
  const wires = [...g.querySelectorAll('.circ-chip-wire')];
  return { chip: g.dataset.chip, wires: wires.length, points: g.querySelectorAll('.circ-chip-point').length, tips: wires.map((w) => w.querySelector('title').textContent),
    square: wires.every((w) => { const p = w.getAttribute('points').split(' ').map((s) => s.split(',').map(Number)); return p.every((q, i) => !i || q[0] === p[i - 1][0] || q[1] === p[i - 1][1]); }) };
}, ED);

async function openInside(page, name, board, template = 'blinky-arduino') {
  // (a Nano: the Uno's bench, its board's part a Nano, as Change… makes it; a Pico 2: the Pico's)
  await makeProject(env, { name, template });
  const from = { 'arduino-nano': 'arduino-uno', 'arduino-pro-mini': 'arduino-uno', 'arduino-pro-mini-3v3': 'arduino-uno', 'arduino-mega': 'arduino-uno', 'arduino-leonardo': 'arduino-uno', 'pro-micro': 'arduino-uno', 'pro-micro-3v3': 'arduino-uno', pico2: 'pico', 'pico2-w': 'pico' }[board];
  if (from) {
    const at = `/api/projects/${encodeURIComponent(name)}/file?path=bench.circ.json`, text = await env.server.api('GET', at);
    await env.server.api('PUT', at, (typeof text === 'string' ? text : JSON.stringify(text)).replace(new RegExp(`"type": *"${from}"`, 'g'), `"type": "${board}"`));
  }
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  if (!await page.eval((ed) => document.querySelector(`${ed} .circ-inside input`).checked, ED)) await page.click(`${ED} .circ-inside input`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-board-chip[data-mcu] .circ-chip-wire`), [ED], { what: 'the chip drawn', timeout: 30000 });
}

uiTest('#8225 the microcontroller boards under Show inside: each one\'s chip, the board\'s fixed wiring; a double click opens the program', E, async (page) => {
  for (const [board, template, chip, wires, points, tips] of BOARDS) {
    await openInside(page, `MC-${board}`, board, template);
    const s = await inside(page);
    assert.deepEqual([s.chip, s.wires, s.points, tips.every((t) => s.tips.includes(t)), s.square], [chip, wires, points, true, true], board);
  }
  // (the S3's chip: its program, its main.py)
  await page.dblclick(`${ED} .circ-board-chip-body`);
  await page.waitFor(() => /main\.py$/.test(window.Silinx.active?.path ?? ''), [], { what: 'the program open' });
  // (the Nano's: its sketch)
  await openInside(page, 'MC-nano2', 'arduino-nano');
  await page.dblclick(`${ED} .circ-board-chip-body`);
  await page.waitFor(() => /blinky\.ino$/.test(window.Silinx.active?.path ?? ''), [], { what: 'the sketch open' });
  assert.deepEqual(await bad(page), []);
}, { timeout: 300000 });

uiTest('#8225 the Arduinos\' chips in Portuguese: the same drawing', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openInside(page, 'MC-pt', 'arduino-uno');
  const s = await inside(page);
  assert.deepEqual([s.chip, s.wires, s.points], ['ATMEGA328P PDIP28', 33, 32]);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-inside span`).textContent, ED), 'Mostrar o interior');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });
