#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MSP430 LaunchPads' six examples (#6648's phase 6): each examples/<name>-g2et and examples/<name>-fr2433, the STM32
// boards' examples (scripts/stm32-examples.mjs: the FPGA examples' designs in C) on the shield of the ESP32-C3's
// (scripts/esp32-examples.mjs: the G2553 has 16 port pins, the FR2433 19): LD0..LD7 and the LCD 16x2 on two 74HC595s in
// a chain (three pins, P2.0..P2.2), BTN0..BTN3 with their pull-downs and SW0..SW3 on eight. Their main.c is the STM32
// boards' own (scripts/stm32-examples/<name>.c: TI's msp430.h for Silinx's stm32.h; stopwatch's laps in 16 bits, the
// G2553's 512 bytes of RAM); the shield's functions (shield.h, shield.c: Timer0_A's milliseconds with the CPU in LPM0
// between them, the 74HC595s, the LCD's HD44780 in 4-bit mode, the buttons' presses, the serial port by its interrupt)
// are the MSP430's; board.c holds each LaunchPad's clock (8 MHz), inputs and UART. Each example: its silinx.json, its
// bench (the board's part and the shield, each wire from a pin of its part down to a lane of its own below the shield,
// along it, and up to the other pin), its node's folder (g2et/, fr2433/) with its C and its firmware, the .hex
// msp430-elf-gcc builds (core/msp430-device-build.js, as the browser edition builds it), none shipped: built into <id>/build/
// when it first runs or by its Build (#7787).
// node scripts/msp430-examples.mjs writes them; test/processor-examples-msp430.test.js checks the files are what it makes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { partPins, partDef } from '../core/circuit-parts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'scripts/msp430-examples');
/** The examples made, in the FPGA examples' order. */
export const NAMES = ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'];
const LCD_PINS = ['RS', 'E', 'D4', 'D5', 'D6', 'D7'];

/** The boards: their part, their node (its folder), their USB serial port's UART, their clock, the shield's inputs
 *  (the 74HC595s' SER, SRCLK and RCLK on P2.0..P2.2 on both). */
export const BOARDS = {
  g2et: { board: 'msp-exp430g2et', id: 'LP1', uart: 'UCA0', hz: 8000000, btns: ['P1_4', 'P1_5', 'P1_6', 'P1_7'], sws: ['P2_3', 'P2_4', 'P2_5', 'P1_0'] },
  fr2433: { board: 'msp-exp430fr2433', id: 'LP2', uart: 'UCA0', hz: 7995392, btns: ['P1_0', 'P1_1', 'P1_2', 'P1_3'], sws: ['P1_6', 'P1_7', 'P2_4', 'P2_5'] },
};
const SHIELD_PINS = { ser: 'P2_0', srclk: 'P2_1', rclk: 'P2_2', supply: '3V3' };

// the shield's parts, `y` their row (below the board): the LEDs, the buttons with their pull-downs, the switches, the
// LCD, and below it the 74HC595s
const shield = (y) => [
  ...[...Array(8).keys()].map((i) => ({ id: `LD${i}`, type: 'led', x: 2 * i, y, rot: 1, color: 'red' })),
  ...[0, 1, 2, 3].flatMap((i) => [{ id: `BTN${i}`, type: 'button', x: 18 + 2 * i, y, rot: 1 }, { id: `RB${i}`, type: 'pull-down', x: 19 + 2 * i, y: y + 5 }]),
  ...[0, 1, 2, 3].map((i) => ({ id: `SW${i}`, type: 'logic-switch', x: 28 + 2 * i, y })),
  { id: 'LCD1', type: 'lcd-1602', x: 0, y: y + 8 },
  { id: 'U1', type: '74595', x: 0, y: y + 30 }, { id: 'U2', type: '74595', x: 10, y: y + 30 },
];
// the joins (B: the board's part), each [from, to, colour]: U1's QA..QF the LCD's RS, E, D4..D7, its QH' into U2, whose
// QA..QH are LD0..LD7
const joins = (b) => [
  [`B.${b.ser}`, 'U1.SER', 'blue'], ['U1.QH\'', 'U2.SER', 'blue'],
  ...['U1', 'U2'].flatMap((u) => [[`B.${b.srclk}`, `${u}.SRCLK`, 'white'], [`B.${b.rclk}`, `${u}.RCLK`, 'white'], [`${u}.VCC`, `B.${b.supply}`, 'red'],
    [`${u}.SRCLR̅`, `B.${b.supply}`, 'red'], [`${u}.OE̅`, 'B.GND', 'black'], [`${u}.GND`, 'B.GND', 'black']]),
  ...['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH'].map((q, i) => [`U2.${q}`, `LD${i}.A`, 'green']),
  ...[...Array(8).keys()].map((i) => [`LD${i}.K`, 'B.GND', 'black']),
  ...b.btns.flatMap((p, i) => [[`B.${p}`, `BTN${i}.1`, 'blue'], [`BTN${i}.2`, `B.${b.supply}`, 'red'], [`RB${i}.out`, `B.${p}`, 'blue']]),
  ...b.sws.map((p, i) => [`B.${p}`, `SW${i}.out`, 'yellow']),
  ['LCD1.VSS', 'B.GND', 'black'], ['LCD1.VDD', `B.${b.supply}`, 'red'], ['LCD1.RW', 'B.GND', 'black'],
  ...['QA', 'QB', 'QC', 'QD', 'QE', 'QF'].map((q, i) => [`U1.${q}`, `LCD1.${LCD_PINS[i]}`, 'orange']),
];

// a pin's place on the grid: a part's (P.name) or the board's (B.name: its first of that name)
function at(parts, ref) {
  const [id, name] = [ref.slice(0, ref.indexOf('.')), ref.slice(ref.indexOf('.') + 1)];
  const p = id === 'B' ? parts[0] : parts.find((x) => x.id === id);
  const q = partPins(p).find((x) => x.name === name);
  if (!q) throw new Error(`no pin ${ref}`);
  return [q.x, q.y];
}

/** The bench of the example `n` on the board `k`, `b` its BOARDS' entry (an Arduino Uno R4's too, scripts/uno-r4-examples.mjs):
 *  `ser`, `srclk` and `rclk` its pins to the 74HC595s, `supply` its pin that powers the shield. */
export function shieldBench(n, k, b) {
  const size = partDef(b.board).size;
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
export const projectJson = (n, k, board = BOARDS[k].board) => ({ name: `${n}-${k}`, version: 2, profile: 'embedded', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' },
  board, top: '', simTop: '', files: [], constraints: null, stimuli: {}, impl: { optMode: 'Speed', optLevel: 1, startupClk: 'JtagClk' }, vhdlStandard: '2008',
  ...(n === 'uart' ? { system: { simulate: { stimulus: 'uart.stim.json', ms: 1200 } } } : {}) });

/** uart's stimulus: "Hi" typed at 100 ms on the board's terminal, BTN0 pressed at 800 ms. */
export const stimulus = (k) => ({ format: 'silinx-stimulus', version: 1,
  controls: [{ node: 'bench', control: 'BTN0', on: true, at_ns: 800000000 }, { node: 'bench', control: 'BTN0', on: false, at_ns: 900000000 }],
  type: [{ terminal: `${k}.usb`, text: 'Hi', at_ns: 100000000 }] });

/** The board's board.h: its clock and board.c's functions. */
const boardH = (b) => `/* board.h: the LaunchPad's side of the shield (board.c): its clock, its inputs and its serial port */
#ifndef BOARD_H
#define BOARD_H
#include <stdint.h>

#define BOARD_HZ ${b.hz}UL   /* MCLK and SMCLK: the DCO */

void board_init(void);                        /* the watchdog held, the clock, the inputs, the serial port */
uint16_t board_inputs(void);                  /* BTN0..BTN3 in bits 0..3, SW0..SW3 in bits 4..7, now */
void board_putc(int c);                       /* a character sent */
void board_received(int c);                   /* a character received (shield.c: called by the UART's interrupt) */
#endif
`;

const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');

/** The example `n`'s main.c: the STM32 boards' (scripts/stm32-examples/<n>.c) with TI's msp430.h, on a LaunchPad. */
export function mainC(n) {
  let c = fs.readFileSync(path.join(ROOT, 'scripts/stm32-examples', `${n}.c`), 'utf8');
  const swap = (a, b) => { if (!c.includes(a)) throw new Error(`${n}.c: no ${JSON.stringify(a)}`); c = c.replace(a, b); };
  swap('#include "stm32.h"', '#include <msp430.h>');
  swap('on an STM32 board with its', 'on an MSP430 LaunchPad with its');
  if (n === 'blinky') swap('(Silinx\'s stm32.h;', '(TI\'s msp430.h;');
  if (n === 'uart') swap('(the Nucleo\'s ST-Link\'s virtual COM port, USART2; the Pills\' USB-serial\n * adapter on USART1)', '(the eZ-FET\'s backchannel UART, the\n * LaunchPad\'s UCA0)');
  if (n === 'stopwatch') swap('static uint32_t laps[99];', 'static uint16_t laps[99];   /* (16 bits: the G2553\'s 512 bytes of RAM) */');
  return c;
}

/** The C sources of the example `n` on the board `k`: { node-folder path: text }. */
function exampleSources(n, k) {
  return { 'main.c': mainC(n), 'shield.h': read('shield.h'), 'shield.c': read('shield.c'), 'board.h': boardH(BOARDS[k]), 'board.c': read(`board-${BOARDS[k].board}.c`) };
}

/** Every file it makes but the firmware: { path (from the repository's root): text }. */
export function msp430Examples() {
  const out = {};
  for (const k of Object.keys(BOARDS)) {
    for (const n of NAMES) {
      const dir = `examples/${n}-${k}`;
      out[`${dir}/silinx.json`] = json(projectJson(n, k));
      out[`${dir}/bench/bench.circ.json`] = json(shieldBench(n, k, { ...SHIELD_PINS, ...BOARDS[k] }));
      if (n === 'uart') out[`${dir}/uart.stim.json`] = json(stimulus(k));
      for (const [f, text] of Object.entries(exampleSources(n, k))) out[`${dir}/${k}/${f}`] = text;
    }
  }
  return out;
}

/** The firmware of the example `n` on the board `k`, built by msp430-elf-gcc (`gcc`: the package's createMsp430Gcc): its
 *  .hex's text (its lines' ends LF, as the repository keeps it: msp430-elf-objcopy writes CRLF) and the build's lines;
 *  it throws when the build has an error or a warning. */
export async function exampleHex(n, k, gcc) {
  const { nodeMsp430 } = await import('../core/bench-plan.js');
  const { buildMsp430Node } = await import('../core/msp430-device-build.js');
  const src = exampleSources(n, k), node = { id: k, kind: 'mcu', board: BOARDS[k].board, firmware: `${k}/build/${k}.hex` };
  const prog = nodeMsp430(node, Object.keys(src).map((f) => `${k}/${f}`));
  const r = await buildMsp430Node(gcc, node, prog, async (f) => src[f.slice(k.length + 1)]);
  if (!r.ok || r.warnings) throw new Error(`${n}-${k}: ${r.error ?? 'warnings'}\n${r.lines.join('\n')}`);
  return { hex: r.hex.replace(/\r\n/g, '\n'), lines: r.lines };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = msp430Examples();
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, f), text);
  }
  // (the pinned @silinx/msp430-gcc, fetched once into the tests' folder)
  const { MSP430_GCC } = await import('../core/msp430-gcc-pin.js');
  process.env.SILINX_MSP430_GCC_DIR ??= path.join((await import('node:os')).tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
  const gcc = await (await import('../server/msp430-gcc.js')).serverMsp430Gcc();
  // (each firmware built, its errors and warnings refused; none written: the examples ship no .hex, #7787)
  for (const k of Object.keys(BOARDS)) for (const n of NAMES) await exampleHex(n, k, gcc);
  console.log(`${Object.keys(files).length} files written, ${Object.keys(BOARDS).length * NAMES.length} firmwares built`);
}
