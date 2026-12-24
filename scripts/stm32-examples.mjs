#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The STM32 boards' six examples (#6647's phase 6): each examples/<name>-nucleo, -nucleof446 (#10122), -bluepill and -blackpill (#10122), the
// Pico's examples' designs in C on the Pico's shield (LD0..LD7, BTN0..BTN3 with their pull-downs, SW0..SW3, the LCD
// 16x2) wired to the board's pins. Their programs (scripts/stm32-examples/<name>.c, the same main.c on every board) call
// the shield's functions (shield.h, shield.c: SysTick's milliseconds with the core asleep between them, the LCD's
// HD44780 in 4-bit mode, the buttons' presses, the serial port by its interrupt); board.c holds each board's pins,
// USART and clock (its internal oscillator: 16 MHz, the Blue Pill's 8 MHz). Each example: its silinx.json, its bench (the board's part
// and the shield, each wire from a pin of its part down to a lane of its own below the shield, along it, and up to the
// other pin, as the ESP32 boards' benches, scripts/esp32-examples.mjs), its node's folder (nucleo/, bluepill/, blackpill/) with its
// C and its firmware, the .hex @silinx/clang-arm builds (core/stm32-device-build.js, as the browser edition builds it),
// none shipped: built into <id>/build/ when it first runs or by its Build (#7787).
// node scripts/stm32-examples.mjs writes them; test/processor-examples-stm32.test.js checks the files are what it makes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { partPins, partDef } from '../core/circuit-parts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'scripts/stm32-examples');
/** The examples made, in the FPGA examples' order. */
export const NAMES = ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'];
const LCD_PINS = ['RS', 'E', 'D4', 'D5', 'D6', 'D7'];

/** The boards: their part, their node (its folder), their USB serial port's UART, their core's clock, the shield's pins. */
export const BOARDS = {
  nucleo: {
    board: 'nucleo-f401re', id: 'NU1', uart: 'USART2', hz: 16000000,
    leds: ['PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'PC6', 'PC7'], btns: ['PB4', 'PB5', 'PB6', 'PB7'],
    sws: ['PB12', 'PB13', 'PB14', 'PB15'], lcd: ['PB0', 'PB1', 'PC8', 'PC9', 'PC10', 'PC11'],
  },
  // (#10122: the Nucleo-F446RE, its pins the F401RE's: its board.c the F401RE's, its chip's name changed)
  nucleof446: {
    board: 'nucleo-f446re', like: 'nucleo-f401re', id: 'NF1', uart: 'USART2', hz: 16000000,
    leds: ['PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'PC6', 'PC7'], btns: ['PB4', 'PB5', 'PB6', 'PB7'],
    sws: ['PB12', 'PB13', 'PB14', 'PB15'], lcd: ['PB0', 'PB1', 'PC8', 'PC9', 'PC10', 'PC11'],
  },
  bluepill: {
    board: 'bluepill', id: 'BP1', uart: 'USART1', hz: 8000000,
    leds: ['PB8', 'PB9', 'PB10', 'PB11', 'PB12', 'PB13', 'PB14', 'PB15'], btns: ['PA4', 'PA5', 'PA6', 'PA7'],
    sws: ['PA0', 'PA1', 'PA2', 'PA3'], lcd: ['PB0', 'PB1', 'PB5', 'PB6', 'PB7', 'PA8'],
  },
  blackpill: {
    board: 'blackpill', id: 'BK1', uart: 'USART1', hz: 16000000,
    leds: ['PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'PB8', 'PB9', 'PB10'], btns: ['PA4', 'PA5', 'PA6', 'PA7'],
    sws: ['PB12', 'PB13', 'PB14', 'PB15'], lcd: ['PB0', 'PB1', 'PA1', 'PA2', 'PA3', 'PA8'],
  },
};

// the shield's parts, `y` their row (below the board)
const shield = (y) => [
  ...[...Array(8).keys()].map((i) => ({ id: `LD${i}`, type: 'led', x: 2 * i, y, rot: 1, color: 'red' })),
  ...[0, 1, 2, 3].flatMap((i) => [{ id: `BTN${i}`, type: 'button', x: 18 + 2 * i, y, rot: 1 }, { id: `RB${i}`, type: 'pull-down', x: 19 + 2 * i, y: y + 5 }]),
  ...[0, 1, 2, 3].map((i) => ({ id: `SW${i}`, type: 'logic-switch', x: 28 + 2 * i, y })),
  { id: 'LCD1', type: 'lcd-1602', x: 0, y: y + 8 },
];
// the joins (B: the board's part), each [from, to, colour]
const joins = (b) => [
  ...b.leds.map((p, i) => [`B.${p}`, `LD${i}.A`, 'green']),
  ...b.leds.map((_, i) => [`LD${i}.K`, 'B.GND', 'black']),
  ...b.btns.flatMap((p, i) => [[`B.${p}`, `BTN${i}.1`, 'blue'], [`BTN${i}.2`, 'B.3V3', 'red'], [`RB${i}.out`, `B.${p}`, 'blue']]),
  ...b.sws.map((p, i) => [`B.${p}`, `SW${i}.out`, 'yellow']),
  ['LCD1.VSS', 'B.GND', 'black'], ['LCD1.VDD', 'B.3V3', 'red'], ['LCD1.RW', 'B.GND', 'black'],
  ...b.lcd.map((p, i) => [`B.${p}`, `LCD1.${LCD_PINS[i]}`, 'orange']),
];

// a pin's place on the grid: a part's (P.name) or the board's (B.name: its first of that name)
function at(parts, ref) {
  const [id, name] = [ref.slice(0, ref.indexOf('.')), ref.slice(ref.indexOf('.') + 1)];
  const p = id === 'B' ? parts[0] : parts.find((x) => x.id === id);
  const q = partPins(p).find((x) => x.name === name);
  if (!q) throw new Error(`no pin ${ref}`);
  return [q.x, q.y];
}

/** The bench of the example `n` on the board `k` (BOARDS' key). */
function bench(n, k) {
  const b = BOARDS[k], size = partDef(b.board).size;
  const parts = [{ id: b.id, type: b.board, x: 0, y: 0, label: k, firmware: `${k}/build/${k}.hex`, lang: 'c', interfaces: [{ name: b.uart, kind: 'uart', baud: 9600, frame: '8N1' }] },
    ...shield(Math.ceil(size.y1) + 3)];
  // (each wire down from its first pin to a lane of its own, 5 below the lowest part, along it, up to its other pin)
  const lane0 = Math.max(...parts.slice(1).flatMap((p) => partPins(p).map((q) => q.y))) + 5;
  const wires = joins(b).map(([a, z, color], i) => {
    const [[ax, ay], [zx, zy]] = [at(parts, a), at(parts, z)];
    return { id: `w${i + 1}`, points: [[ax, ay], [ax, lane0 + i], [zx, lane0 + i], [zx, zy]], color };
  });
  return { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', system: `${n}_${k}`, parts, wires, vhdlStandard: '2008' };
}

/** The example's silinx.json (uart's: its stimulus, its terminal's typing). */
const projectJson = (n, k) => ({ name: `${n}-${k}`, version: 2, profile: 'embedded', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' },
  board: BOARDS[k].board, top: '', simTop: '', files: [], constraints: null, stimuli: {}, impl: { optMode: 'Speed', optLevel: 1, startupClk: 'JtagClk' }, vhdlStandard: '2008',
  ...(n === 'uart' ? { system: { simulate: { stimulus: 'uart.stim.json', ms: 1200 } } } : {}) });

/** uart's stimulus: "Hi" typed at 100 ms on the board's terminal, BTN0 pressed at 800 ms. */
const stimulus = (k) => ({ format: 'silinx-stimulus', version: 1,
  controls: [{ node: 'bench', control: 'BTN0', on: true, at_ns: 800000000 }, { node: 'bench', control: 'BTN0', on: false, at_ns: 900000000 }],
  type: [{ terminal: `${k}.usb`, text: 'Hi', at_ns: 100000000 }] });

/** The board's board.c: its own, or that of the board it is `like`, its chip's name changed. */
const boardC = (b) => (b.like ? read(`board-${b.like}.c`).replaceAll(b.like.slice(-6).toUpperCase(), b.board.slice(-6).toUpperCase()) : read(`board-${b.board}.c`));
/** The board's board.h: its core's clock and board.c's functions. */
const boardH = (b) => `/* board.h: the board's side of the shield (board.c): its core's clock, its pins and its serial port */
#ifndef BOARD_H
#define BOARD_H
#include <stdint.h>

#define BOARD_HZ ${b.hz}UL   /* the core's clock: its internal oscillator, the HSI */

void board_init(void);                        /* the pins and the serial port */
uint32_t board_buttons(void);                 /* BTN0..BTN3 now: bit i BTNi's */
void board_lcd(int rs, int e, uint32_t d);    /* the LCD's RS, E and D4..D7 (d's bits 0..3) */
void board_putc(int c);                       /* a character sent */
void board_received(int c);                   /* a character received (shield.c: called by the USART's interrupt) */
#endif
`;

const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');

/** The C sources of the example `n` on the board `k`: { node-folder path: text }. */
function exampleSources(n, k) {
  return { 'main.c': read(`${n}.c`), 'shield.h': read('shield.h'), 'shield.c': read('shield.c'), 'board.h': boardH(BOARDS[k]), 'board.c': boardC(BOARDS[k]) };
}

/** Every file it makes but the firmware: { path (from the repository's root): text }. */
export function stm32Examples() {
  const out = {};
  for (const k of Object.keys(BOARDS)) {
    for (const n of NAMES) {
      const dir = `examples/${n}-${k}`;
      out[`${dir}/silinx.json`] = json(projectJson(n, k));
      out[`${dir}/bench/bench.circ.json`] = json(bench(n, k));
      if (n === 'uart') out[`${dir}/uart.stim.json`] = json(stimulus(k));
      for (const [f, text] of Object.entries(exampleSources(n, k))) out[`${dir}/${k}/${f}`] = text;
    }
  }
  return out;
}

/** The firmware of the example `n` on the board `k`, built by clang (`run`: core/stm32-clang.js's runner): its .hex's
 *  text and the build's lines; it throws when the build has an error or a warning. */
export async function exampleHex(n, k, run) {
  const { nodeStm32 } = await import('../core/bench-plan.js');
  const { buildStm32Node } = await import('../core/stm32-device-build.js');
  const src = exampleSources(n, k), node = { id: k, kind: 'mcu', board: BOARDS[k].board, firmware: `${k}/build/${k}.hex` };
  const prog = nodeStm32(node, Object.keys(src).map((f) => `${k}/${f}`));
  const r = await buildStm32Node(node, prog, async (f) => src[f.slice(k.length + 1)], run);
  if (!r.ok || r.warnings) throw new Error(`${n}-${k}: ${r.error ?? 'warnings'}\n${r.lines.join('\n')}`);
  return { hex: r.hex, lines: r.lines };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = stm32Examples();
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, f), text);
  }
  const { clangRun } = await import('../test/stm32-lib.mjs');
  // (each firmware built, its errors and warnings refused; none written: the examples ship no .hex, #7787)
  for (const k of Object.keys(BOARDS)) for (const n of NAMES) await exampleHex(n, k, clangRun);
  console.log(`${Object.keys(files).length} files written, ${Object.keys(BOARDS).length * NAMES.length} firmwares built`);
}
