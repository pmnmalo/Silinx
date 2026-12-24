#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Arduino Uno R4's six examples (#10124): the STM32 boards' (scripts/stm32-examples.mjs: the FPGA examples' designs in
// C) on the MSP430 LaunchPads' shield (scripts/msp430-examples.mjs: LD0..LD7 and the LCD 16x2 on two 74HC595s in a chain,
// BTN0..BTN3 with their pull-downs, SW0..SW3), its header's 20 pins too few for the LEDs and the LCD's own. Their main.c is
// the STM32 boards' own with Silinx's ra4m1.h; the shield's functions (shield.h, shield.c) and the board's pins, inputs and
// serial port (board.h, board.c) are the Uno R4's. Its serial port is D0 and D1's (SCI2), its USB not simulated. Each example:
// its silinx.json, its bench (the board's part and the shield at 5 V, wired as the LaunchPads') and its node's folder
// (unor4/) with its C; no firmware shipped: built into <id>/build/ when it first runs or by its Build (#7787).
// node scripts/uno-r4-examples.mjs writes them; test/processor-examples-uno-r4.test.js checks the files are what it makes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectJson, shieldBench, stimulus } from './msp430-examples.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'scripts/uno-r4-examples');
/** The examples made, in the FPGA examples' order. */
export const NAMES = ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'];

/** The boards: their part, the shield's pins and the 74HC595s' (each on port 1, its bit). */
export const BOARDS = {
  unor4: { board: 'uno-r4-minima', id: 'A1', uart: 'SCI2', btns: ['D2', 'D3', 'D4', 'D5'], sws: ['D6', 'D7', 'D8', 'D9'], ser: ['D10', 12], srclk: ['D11', 9], rclk: ['D12', 10], led: ['D13', 11] },
};

/** The board's board.h: its core's clock, its outputs on port 1 and board.c's functions. */
const boardH = (b) => `/* board.h: the board's side of the shield (board.c): its core's clock, its pins and its serial port */
#ifndef BOARD_H
#define BOARD_H
#include <stdint.h>

#define BOARD_HZ 48000000UL   /* the core's clock: its internal oscillator, the HOCO */

/* the outputs, all on port 1: the 74HC595s' and the board's own LED, L */
#define BOARD_SER   (1U << ${b.ser[1]})   /* ${b.ser[0]} */
#define BOARD_SRCLK (1U << ${b.srclk[1]})   /* ${b.srclk[0]} */
#define BOARD_RCLK  (1U << ${b.rclk[1]})   /* ${b.rclk[0]} */
#define BOARD_LED   (1U << ${b.led[1]})   /* ${b.led[0]} */

void board_init(void);                        /* the pins and the serial port */
uint32_t board_inputs(void);                  /* BTN0..BTN3 in bits 0..3, SW0..SW3 in bits 4..7, now */
void board_putc(int c);                       /* a character sent */
void board_received(int c);                   /* a character received (shield.c: called by the UART's interrupt) */
#endif
`;

const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');

/** The example `n`'s main.c: the STM32 boards' (scripts/stm32-examples/<n>.c) with Silinx's ra4m1.h, on an Uno R4. */
function mainC(n) {
  let c = fs.readFileSync(path.join(ROOT, 'scripts/stm32-examples', `${n}.c`), 'utf8');
  const swap = (a, b) => { if (!c.includes(a)) throw new Error(`${n}.c: no ${JSON.stringify(a)}`); c = c.replace(a, b); };
  swap('#include "stm32.h"', '#include "ra4m1.h"');
  swap('on an STM32 board with its', 'on an Arduino Uno R4 with its');
  if (n === 'blinky') swap('(Silinx\'s stm32.h;', '(Silinx\'s ra4m1.h;');
  if (n === 'uart') swap(' on its USB serial port at 9600 8N1 (the Nucleo\'s ST-Link\'s virtual COM port, USART2; the Pills\' USB-serial\n * adapter on USART1)', ' on its serial port at 9600 8N1 (SCI2, D1 its TX and D0 its RX: a USB-serial\n * adapter there, not its USB)');
  return c;
}

/** The C sources of the example `n` on the board `k`: { node-folder path: text }. */
export function exampleSources(n, k) {
  return { 'main.c': mainC(n), 'shield.h': read('shield.h'), 'shield.c': read('shield.c'), 'board.h': boardH(BOARDS[k]), 'board.c': read(`board-${BOARDS[k].board}.c`) };
}

const json = (v) => `${JSON.stringify(v, null, 2)}\n`;

/** Every file it makes: { path (from the repository's root): text }. */
export function unoR4Examples() {
  const out = {};
  for (const [k, b] of Object.entries(BOARDS)) {
    for (const n of NAMES) {
      const dir = `examples/${n}-${k}`;
      out[`${dir}/silinx.json`] = json(projectJson(n, k, b.board));
      out[`${dir}/bench/bench.circ.json`] = json(shieldBench(n, k, { ...b, ser: b.ser[0], srclk: b.srclk[0], rclk: b.rclk[0], supply: '5V' }));
      if (n === 'uart') out[`${dir}/uart.stim.json`] = json(stimulus(k));
      for (const [f, text] of Object.entries(exampleSources(n, k))) out[`${dir}/${k}/${f}`] = text;
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = unoR4Examples();
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, f), text);
  }
  console.log(`${Object.keys(files).length} files written`);
}
