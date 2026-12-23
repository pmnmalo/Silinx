// The MSP430 LaunchPads' examples (#6648's phase 6, core/examples.js PROCESSOR_EXAMPLES.msp430): the STM32 boards'
// programs in C (scripts/stm32-examples/<name>.c) on the ESP32-C3's shield (LD0..LD7 and the LCD 16x2 on two 74HC595s,
// BTN0..BTN3, SW0..SW3, scripts/msp430-examples.mjs), on the MSP-EXP430G2ET and the MSP-EXP430FR2433, the same main.c on
// both, each LaunchPad's clock, inputs and UART in its board.c. Their files are what the generator makes, their firmware
// the .hex msp430-elf-gcc builds (no warning); each made with the MCP server, checked (no warning) and run as the Board
// Emulator runs it (simulate with the shield's controls): its LEDs, its LCD, its USB serial terminal and its warnings
// asserted, the STM32 boards' (test/processor-examples-stm32.test.js: the same programs; stopwatch's last time shown a
// loop earlier, its LCD through the 74HC595s); uart's echo by its
// stimulus file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './server-helpers.js';
import { PROCESSOR_EXAMPLES, exampleBoardOf } from '../core/examples.js';
import { oneDevice } from '../core/project-devices.js';
import { readBenchModel } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { msp430Examples, exampleHex, mainC, BOARDS, NAMES } from '../scripts/msp430-examples.mjs';
import { gcc, ok, lines, SYS, EX_SYS, made, msp430BoardTests } from './processor-examples-msp430-lib.mjs';
// (the MSP-EXP430G2ET's runs here, the MSP-EXP430FR2433's in test/processor-examples-msp430-2.test.js: #9257, each file
// within a test file's 15 minutes; the helpers in test/processor-examples-msp430-lib.mjs)

test('#6648 the MSP430 examples: single device projects of the LaunchPad with its shield (the System\'s two nodes), its C; as scripts/msp430-examples.mjs makes them; checked, no warning', async () => {
  assert.deepEqual(PROCESSOR_EXAMPLES.msp430, ['g2et', 'fr2433'].flatMap(b => NAMES.map(n => `${n}-${b}`)));
  for (const [file, text] of Object.entries(msp430Examples())) assert.equal(fs.readFileSync(path.join(ROOT, file), 'utf8'), text, file);
  for (const ex of PROCESSOR_EXAMPLES.msp430) {
    const k = ex.slice(ex.lastIndexOf('-') + 1), dir = path.join(ROOT, 'examples', ex);
    assert.equal(exampleBoardOf(ex), BOARDS[k].board, ex);
    const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
    assert.deepEqual([pj.name, oneDevice(pj), pj.board, pj.top], [ex, true, BOARDS[k].board, ''], ex);
    const sys = readBenchModel(fs.readFileSync(path.join(dir, EX_SYS), 'utf8'), { path: SYS }).system;
    assert.deepEqual(sys.nodes.map(x => [x.id, x.kind, x.board ?? x.circuit, x.firmware ?? null]), [[k, 'mcu', BOARDS[k].board, `${k}/build/${k}.hex`], ['bench', 'circuit', SYS, null]], ex);
    const m = normalizeCircuit(JSON.parse(fs.readFileSync(path.join(dir, EX_SYS), 'utf8')));
    assert.deepEqual(m.parts.map(p => p.id), [BOARDS[k].id, ...[...Array(8).keys()].map(i => `LD${i}`), ...[0, 1, 2, 3].flatMap(i => [`BTN${i}`, `RB${i}`]), 'SW0', 'SW1', 'SW2', 'SW3', 'LCD1', 'U1', 'U2'], ex);
    // (its firmware: msp430-elf-gcc's build of its C, no warning; its memory, the G2553's 512 bytes of RAM too)
    const n = ex.slice(0, ex.lastIndexOf('-'));
    const built = await exampleHex(n, k, gcc);
    assert.ok(!fs.existsSync(path.join(dir, k, `${k}.hex`)) && !fs.existsSync(path.join(dir, k, 'build')), `${ex}: no .hex shipped (#7787)`);
    assert.deepEqual(built.lines.filter(l => /^(ERROR|WARNING)/.test(l)), [], ex);
    const name = await made(ex);
    const c = await ok('check_drawing', { project: name, file: SYS });
    assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`Bench ${n}_${k}: 1 device, 0 cables`, [], []], ex);
  }
  // (the main.c: the STM32 boards', TI's msp430.h for Silinx's stm32.h; stopwatch's laps in 16 bits)
  assert.equal(mainC('clock').split('\n').find(l => l.startsWith('#include')), '#include <msp430.h>');
  assert.match(mainC('stopwatch'), /static uint16_t laps\[99\];/);
  // (the shield's inputs on each board; the 74HC595s on P2.0..P2.2 on both)
  assert.deepEqual([BOARDS.g2et.btns, BOARDS.fr2433.sws], [['P1_4', 'P1_5', 'P1_6', 'P1_7'], ['P1_6', 'P1_7', 'P2_4', 'P2_5']]);
});

// (the tools' names here: scripts/related-tests.mjs chooses this file by them, #8675, #10022)
msp430BoardTests('g2et', { create: a => ok('new_project_from_example', a), tryIt: a => ok('try_it', a), simulate: a => ok('simulate', a) });
