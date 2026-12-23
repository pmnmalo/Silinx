// The ATmega328P's watchdog (#9393, core/bench-sim-avr-watchdog.js) against its datasheet (Atmel-7810, Watchdog Timer, MCUSR,
// WDTCSR), each case a program of Silinx's assembler run on the emulator: the ten time-outs to the cycle, the timed
// sequence, the three modes, `wdr`, the wake-up from every sleep mode, what a reset does (its length, the pins, the
// registers, the SRAM, the EEPROM, the USART, a debugger); WDRF on a chip on its own, MCUSR and the watchdog as the Uno's and
// the Nano's bootloader leaves them on a board; a reset for ever said once; the Uno beside a terminal; a sketch of avr/wdt.h
// built by Arduino's avr-gcc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { avrAssemble } from '../core/avr-asm.js';
import { AVR_GCC } from '../core/avr-gcc-pin.js';
import { AvrNode, CYCLE_PS, loadAvr8js } from '../core/bench-sim-avr.js';
import { BOOT_CYCLES, RESET_CYCLES, watchdogCycles } from '../core/bench-sim-avr-watchdog.js';
import { createNode } from '../core/bench-kinds.js';
import { SystemSim } from '../core/bench-sim.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';

await loadAvr8js();

// (what a board says, its bootloader run first; and a chip on its own)
const said = (ms) => ['warning', `the watchdog reset the program (no wdr within ${ms} ms): it starts again, the watchdog off and MCUSR 0, as the board's bootloader leaves them (said once)`];
const chipSaid = (ms) => ['warning', `the watchdog reset the program (no wdr within ${ms} ms): it starts again, the watchdog on at 16 ms until it clears WDRF and turns it off (said once)`];
const messages = (n) => n.messages().map((m) => [m.kind, m.text]);
const assemble = (src) => {
  const a = avrAssemble(src, { file: 'p.asm' });
  assert.deepEqual([a.errors, a.warnings], [[], []]);
  return a;
};
const node = (src, o = {}) => new AvrNode({ ...o, firmware: { name: 'p.hex', data: assemble(src).hex } });
const chip = (src) => node(src, { bootloader: false });
const cycles = (n) => n * CYCLE_PS;
const edges = (n, pin, until) => n.advanceTo(cycles(until)).filter((c) => c.pin === pin).map((c) => [c.t / CYCLE_PS, c.value]);
const reg = (n, a) => n.cpu.readData(a);
const WDTCSR = 0x60, MCUSR = 0x54;
const MS = 16000;   // (cycles)

// an Arduino and its serial terminal
function bench(uno, term) {
  const sim = new SystemSim();
  sim.addNode('uno', uno);
  sim.addNode('term', term);
  sim.link({ from: 'uno.D1', to: 'term.rx', kind: 'uart', baud: 9600 });
  sim.link({ from: 'term.tx', to: 'uno.D0', kind: 'uart', baud: 9600 });
  return sim;
}

// WDTCSR given a value by the timed sequence; the program from 0x40, the watchdog's routine `isr`
const set = (v) => `ldi r16, 0x18\n ldi r17, ${v}\n sts WDTCSR, r16\n sts WDTCSR, r17`;
const prog = (main, isr = 'sbi PIND, 7\n reti') => `rjmp main\n.org WDTaddr\n rjmp isr\n.org 0x40\nisr: ${isr}\nmain: ${main}`;
const wdp = (n) => (n & 8) << 2 | n & 7;

test('#9393 the ten time-outs: 2K to 1024K cycles of 128 kHz, 16 ms to 8.192 s; the interrupt at each multiple, to the cycle', () => {
  assert.deepEqual(Array.from({ length: 10 }, (_, k) => watchdogCycles(wdp(k)) / MS), [16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192]);
  assert.equal(watchdogCycles(0x27), watchdogCycles(0x21), 'reserved: the longest');
  for (let k = 0; k < 10; k++) {
    // idle between the interrupts, so that each is taken at once: D7 toggled by its routine
    const n = node(prog(`sbi DDRD, 7\n ldi r18, 1\n out SMCR, r18\n sei\n ${set(0x40 | wdp(k))}\nl: sleep\n rjmp l`));
    const on = 1 + 2 + 1 + 1 + 1 + 1 + 1 + 2 + 2;   // (rjmp, sbi, ldi, out, sei, ldi, ldi, sts: the second sts from here at most)
    const T = watchdogCycles(wdp(k)), at = edges(n, 'D7', on + 2 * T + 100).filter(([t]) => t > 100).map(([t]) => t);
    assert.equal(at.length, 2, `WDP ${k}`);
    assert.equal(at[1] - at[0], T, `WDP ${k}: its period`);
    assert.ok(at[0] - T > 0 && at[0] - T < on + 20, `WDP ${k}: its first at ${at[0] - T} past the time-out`);
    assert.deepEqual(messages(n), []);
  }
});

test('#9393 the timed sequence: a change within four cycles of WDCE and WDE; later, or without them, WDP and a set WDE kept', () => {
  const after = (src) => { const n = node(`${src}\ndone: rjmp done`); n.advanceTo(cycles(60)); assert.deepEqual(messages(n), []); return reg(n, WDTCSR); };
  const seq = (nops, open = 0x18) => `ldi r16, ${open}\n ldi r17, 0x0e\n sts WDTCSR, r16\n${' nop\n'.repeat(nops)} sts WDTCSR, r17`;
  assert.deepEqual([0, 1, 2, 3, 4].map((k) => after(seq(k))), [0x0e, 0x0e, 0x0e, 0x08, 0x08], '2, 3 and 4 cycles after it, 5 and 6');
  assert.equal(after(seq(0, 0x10)), 0x08, 'WDCE without WDE opens nothing');
  assert.equal(after('ldi r17, 0x4e\n sts WDTCSR, r17'), 0x48, 'WDE and WDIE set without it, WDP not');
  assert.equal(after(`${set(0x0e)}\n ldi r17, 0\n sts WDTCSR, r17`), 0x0e, 'not turned off without it');
  assert.equal(after(`${set(0x0e)}\n sts WDTCSR, r16\n nop\n nop\n nop\n ldi r17, 0\n sts WDTCSR, r17`), 0x0e, 'nor too late');
  assert.equal(after(`${set(0x0e)}\n ${set(0)}`), 0, 'off with it');
  assert.equal(after(`${set(0x0e)}\n ${set(0x1f)}`), 0x0e, 'WDP not taken with WDCE set again');
  // WDCE read as set for four cycles, then 0
  const n = node('ldi r16, 0x18\n sts WDTCSR, r16\n lds r20, WDTCSR\n nop\n lds r21, WDTCSR\ndone: rjmp done');
  n.advanceTo(cycles(20));
  assert.deepEqual([n.cpu.data[20], n.cpu.data[21]], [0x18, 0x08]);
});

test('#9393 reset mode on a board: a hung program starts again after the reset and the bootloader, MCUSR 0 and the watchdog off', () => {
  assert.equal(BOOT_CYCLES, 26, "Optiboot 4.4's, from the reset to its jump to 0");
  for (const board of ['arduino-uno', 'arduino-nano']) {
    // D7 high at each start; r20 MCUSR, r21 WDTCSR, read first; the watchdog at 64 ms at the first start only (r22 counts them)
    const n = node(`in r20, MCUSR\n lds r21, WDTCSR\n sbi DDRD, 7\n sbi PORTD, 7\n inc r22\n cpi r22, 1\n brne hung\n ${set(0x0a)}\nhung: rjmp hung`, { board });
    n.cpu.data[22] = 0;
    n.advanceTo(cycles(40));
    assert.deepEqual([n.cpu.data[20], n.cpu.data[21], reg(n, WDTCSR)], [0, 0, 0x0a], 'power-on: the bootloader cleared PORF');
    const D7 = edges(n, 'D7', 64 * MS + RESET_CYCLES + 100);
    assert.equal(D7[0][1], null, 'the pin let go');
    assert.equal(D7[1][0], D7[0][0] + RESET_CYCLES + BOOT_CYCLES + 1 + 2, 'then as an output again');
    assert.deepEqual([n.cpu.data[20], n.cpu.data[21], reg(n, MCUSR), reg(n, WDTCSR)], [0, 0, 0, 0]);
    assert.deepEqual(messages(n), [said(64)]);
    // regression: the program does not turn it off, and is not reset again
    assert.deepEqual(edges(n, 'D7', 20 * RESET_CYCLES), []);
    assert.deepEqual([n.cpu.data[22], messages(n)], [2, []]);
  }
});

test('#9393 a program that turns the watchdog on at each start and hangs: reset for ever on a board too, said once', () => {
  const n = node(`sbi DDRD, 7\n ${set(0x08)}\nh: rjmp h`);
  const at = edges(n, 'D7', 5 * (RESET_CYCLES + 17 * MS)).filter(([, v]) => v === null).map(([t]) => t);
  // (sbi, two ldi: the count from the first sts, as at every start)
  assert.ok(at.length >= 4 && at.every((t, i) => !i || t - at[i - 1] === RESET_CYCLES + BOOT_CYCLES + at[0]), String(at));
  assert.deepEqual(messages(n), [said(16)]);
});

test('#9393 a chip on its own on the bench has no bootloader, a board has: the node each makes', () => {
  const firmware = { x: { name: 'p.hex', data: assemble('in r20, MCUSR\nh: rjmp h').hex } };
  const mcusr = (o) => { const { node: n } = createNode({ id: 'x', kind: 'mcu', board: 'arduino-uno', ...o }, { firmware }); n.advanceTo(cycles(10)); return [n.engine.bootloader, n.engine.cpu.data[20]]; };
  assert.deepEqual([mcusr({}), mcusr({ board: 'arduino-nano' }), mcusr({ chip: 'atmega328p-pdip28' })], [[true, 0], [true, 0], [false, 1]]);
});

test('#9393 reset mode on a chip on its own: the reset at its cycle, its length, WDRF, the watchdog on at 16 ms', () => {
  // D7 high at each start; r20 what MCUSR says, r21 WDTCSR, read first
  const n = chip(`in r20, MCUSR\n lds r21, WDTCSR\n sbi DDRD, 7\n sbi PORTD, 7\n sbrc r20, 3\n rjmp hung\n ${set(0x0a)}\nhung: rjmp hung`);
  n.advanceTo(cycles(40));
  assert.deepEqual([n.cpu.data[20], n.cpu.data[21], reg(n, WDTCSR)], [1, 0, 0x0a], 'power-on: PORF');
  const at = 1 + 2 + 2 + 2 + 2 + 1 + 1;   // (sbrc skips the rjmp; the count from the first sts, which sets WDE)
  const D7 = edges(n, 'D7', 64 * MS + RESET_CYCLES + 100);
  assert.equal(RESET_CYCLES, 1040399, '65.02 ms');
  assert.deepEqual(D7[0], [at + 64 * MS, null], 'the pin let go at the time-out');
  assert.equal(D7[1][0], D7[0][0] + RESET_CYCLES + 1 + 2, 'then as an output again');
  assert.deepEqual([n.cpu.data[20], n.cpu.data[21]], [0x09, 0x08], 'WDRF, PORF kept; WDE set, WDP 0');
  assert.deepEqual(messages(n), [chipSaid(64)]);
  // WDRF not cleared: reset again at 16 ms from the start, for ever, not said again
  const more = edges(n, 'D7', 20 * (RESET_CYCLES + 16 * MS)).filter(([, v]) => v === null).map(([t]) => t);
  assert.equal(more[0], D7[0][0] + RESET_CYCLES + 16 * MS);
  assert.ok(more.length > 15 && more.every((t, i) => !i || t - more[i - 1] === RESET_CYCLES + 16 * MS));
  assert.deepEqual(messages(n), []);
});

test('#9393 wdr keeps the program running; WDP made shorter without it expires at its next multiple; off, then on: from 0', () => {
  const fed = node(`${set(0x08)}\nl: wdr\n ldi r18, 0\nw: dec r18\n brne w\n rjmp l`);
  fed.advanceTo(cycles(200 * MS));
  assert.deepEqual([messages(fed), reg(fed, MCUSR)], [[], 0]);
  // 20 ms into a 64 ms time-out, 16 ms chosen: expires at 32 ms
  const wait = (ms) => `ldi r24, ${ms * 4000 & 0xff}\n ldi r25, ${ms * 4000 >> 8}\nw${ms}: sbiw r24, 1\n brne w${ms}`;
  const run = (mid) => { const n = node(`sbi DDRD, 7\n ${set(0x0a)}\n ${wait(15)}\n ${wait(5)}\n ${mid}\nh: rjmp h`); return edges(n, 'D7', 100 * MS).filter(([, v]) => v === null)[0][0] / MS; };
  assert.equal(Math.floor(run(set(0x08))), 32);
  assert.equal(Math.floor(run(`wdr\n ${set(0x08)}`)), 36);
  assert.equal(Math.floor(run(`${set(0)}\n ${set(0x08)}`)), 36);
  // off: no reset
  const off = node(`${set(0x08)}\n ${set(0)}\nh: rjmp h`);
  off.advanceTo(cycles(100 * MS));
  assert.deepEqual([messages(off), reg(off, WDTCSR)], [[], 0]);
});

test('#9393 interrupt and reset mode: the routine\'s call clears WDIE, the next time-out resets; with the interrupts off, the second one', () => {
  const src = (sei) => prog(`sbi DDRD, 7\n ${sei}\n ${set(0x48)}\nh: rjmp h`, 'lds r22, WDTCSR\n inc r23\n reti');
  const n = node(src('sei'));
  n.advanceTo(cycles(17 * MS));
  assert.deepEqual([n.cpu.data[22], n.cpu.data[23], messages(n)], [0x08, 1, []], 'WDIF and WDIE cleared');
  assert.equal(Math.floor(edges(n, 'D7', 40 * MS)[0][0] / MS), 32);
  assert.deepEqual(messages(n), [said(16)]);
  const off = node(src('cli'));
  off.advanceTo(cycles(17 * MS));
  assert.deepEqual([reg(off, WDTCSR), off.cpu.data[23], messages(off)], [0xc8, 0, []], 'WDIF set, not taken');
  assert.equal(Math.floor(edges(off, 'D7', 40 * MS)[0][0] / MS), 32);
  // interrupt mode: WDIE stays; WDIF cleared by a 1 written, taken once SEI comes if not
  const it = node(prog(`${set(0x40)}\nw: lds r16, WDTCSR\n sbrs r16, 7\n rjmp w\n ldi r16, 0xc0\n sts WDTCSR, r16\n lds r21, WDTCSR\n sei\n nop\n mov r20, r23\nv: rjmp v`, 'inc r23\n lds r22, WDTCSR\n reti'));
  it.advanceTo(cycles(20 * MS));
  assert.deepEqual([it.cpu.data[21], it.cpu.data[20]], [0x40, 0]);
  it.advanceTo(cycles(36 * MS));
  assert.deepEqual([it.cpu.data[23], it.cpu.data[22], messages(it)], [1, 0x40, []]);
});

test('#9393 regression: its interrupt wakes the CPU from every sleep mode, after the mode\'s start-up; its reset ends a sleep', () => {
  for (const [sm, start] of [[0, 0], [1, 0], [2, 16384], [3, 16384], [6, 6], [7, 6]]) {
    const n = node(prog(`sbi DDRB, 5\n ldi r18, ${sm << 1 | 1}\n out SMCR, r18\n sei\n ${set(0x41)}\n sleep\n sbi PORTB, 5\nh: rjmp h`, 'inc r23\n reti'));
    const at = edges(n, 'D13', 33 * MS + start).filter(([, v]) => v === 1)[0]?.[0] - 32 * MS;
    assert.ok(at > start && at < start + 40, `mode ${sm}: awake at ${at}`);
    assert.deepEqual([n.cpu.data[23], messages(n)], [1, []]);
    const r = chip(`in r20, MCUSR\n sbi DDRB, 5\n sbrc r20, 3\nh: rjmp h\n ldi r18, ${sm << 1 | 1}\n out SMCR, r18\n sei\n ${set(0x08)}\n sleep\n sbi PORTB, 5\n rjmp h`);
    r.advanceTo(cycles(17 * MS + RESET_CYCLES));
    assert.deepEqual([r.cpu.data[20], r.sleep.asleep, r.value('D13'), messages(r)], [0x09, false, 0, [chipSaid(16)]], `mode ${sm}`);
  }
});

test('#9393 a reset: the I/O registers and the peripherals as at the start, the inputs\' levels, r0..r31, the SRAM and the EEPROM kept', () => {
  // first start: a pull-up, a PWM on D6, the USART, SRAM and EEPROM written, hung; second: what is left read
  const n = chip(`in r20, MCUSR\n sbrc r20, 3\n rjmp again
 sbi PORTD, 4\n sbi DDRD, 6\n ldi r16, 0x83\n out TCCR0A, r16\n ldi r16, 1\n out TCCR0B, r16\n ldi r16, 100\n out OCR0A, r16
 ldi r16, 103\n sts UBRR0L, r16\n ldi r16, 0x18\n sts UCSR0B, r16
 ldi r16, 0x5a\n sts 0x200, r16\n mov r5, r16\n out EEDR, r16\n sbi EECR, 2\n sbi EECR, 1
 ${set(0x08)}\nh: rjmp h
again: lds r21, 0x200\n in r22, PIND\n in r24, SPL\n in r25, SPH\n sbi EECR, 0\n in r23, EEDR\n ldi r16, 0\n out MCUSR, r16\n ${set(0)}\n in r19, MCUSR\n rjmp h`);
  n.setPin('D2', 1); n.setPin('D0', 1); n.setPin('D12', 1);
  n.advanceTo(cycles(10 * MS));
  assert.deepEqual([n.value('D4'), n.pulled('D4'), n.value('D1')], [1, true, 1]);
  const out = n.advanceTo(cycles(17 * MS)), last = (p) => out.filter((c) => c.pin === p).at(-1).value;
  assert.deepEqual([last('D4'), last('D6'), last('D1'), n.value('D4'), n.usarts[0].usart.txEnable], [null, null, null, null, false]);
  assert.deepEqual([0x24, 0x25, 0x2a, 0x2b, 0x44, 0x45, 0x47, 0xc1, 0xc4].map((a) => n.cpu.data[a]), Array(9).fill(0));
  assert.deepEqual([n.cpu.data[0xc0], n.cpu.data[0xc2]], [0x20, 0x06], 'UCSR0A\'s and UCSR0C\'s initial values');
  assert.deepEqual(n.advanceTo(cycles(17 * MS + RESET_CYCLES)), [], 'no PWM after it');
  assert.deepEqual([5, 21, 22, 23, 24, 25].map((r) => n.cpu.data[r]), [0x5a, 0x5a, 0x05, 0x5a, 0xff, 0x08]);
  assert.deepEqual([n.cpu.data[19], reg(n, WDTCSR)], [0, 0], 'WDRF cleared, the watchdog then turned off');
  n.advanceTo(cycles(200 * MS + RESET_CYCLES));
  assert.deepEqual([messages(n), reg(n, MCUSR)], [[chipSaid(16)], 0], 'reset once');
});

test('#9393 on a chip on its own WDE stays set while WDRF is: the watchdog not turned off before WDRF is cleared; MCUSR\'s flags not set by a 1', () => {
  const n = chip(`in r20, MCUSR\n sbrs r20, 3\n rjmp first\n ${set(0)}\n lds r21, WDTCSR\n ldi r16, 0xf7\n out MCUSR, r16\n in r22, MCUSR\n ${set(0)}\n lds r23, WDTCSR\nh: rjmp h
first: ldi r16, 0xff\n out MCUSR, r16\n in r24, MCUSR\n ${set(0x08)}\n rjmp h`);
  n.advanceTo(cycles(17 * MS + RESET_CYCLES));
  assert.deepEqual([21, 22, 23, 24].map((r) => n.cpu.data[r]), [0x08, 0x01, 0, 0x01]);
  assert.deepEqual(messages(n), [chipSaid(16)]);
});

test('#9393 in a bench: the terminal running on, the program\'s bytes before and after the reset; the Nano the same', () => {
  const src = `ldi r16, 103\n sts UBRR0L, r16\n ldi r16, 0x08\n sts UCSR0B, r16\n lds r20, 0x200\n ldi r16, 0x41\n add r16, r20\n sts UDR0, r16\n ldi r16, 1\n sts 0x200, r16
 sbrc r20, 0\n rjmp h\n ${set(0x08)}\nh: rjmp h`;
  const run = (board) => {
    const uno = node(src, { board }), term = new TerminalNode({ baud: 9600 });
    const sim = bench(uno, term);
    sim.run(cycles(200 * MS));
    return [String.fromCharCode(...term.received.map((b) => b.byte)), sim.now, sim.messages('warning'), sim.messages('error')];
  };
  for (const board of ['arduino-uno', 'arduino-nano']) assert.deepEqual(run(board), ['AB', cycles(200 * MS), [`uno: ${said(16)[1]}`], []], board);
});

test('#9393 a byte the reset cuts: its line let go, high for the terminal; the bytes sent again from each start, the message once', () => {
  const uno = node(`ldi r16, 103\n sts UBRR0L, r16\n ldi r16, 0x08\n sts UCSR0B, r16\n ${set(0x08)}\n ldi r18, 0x30
l: lds r16, UCSR0A\n sbrs r16, 5\n rjmp l\n sts UDR0, r18\n inc r18\n rjmp l`), term = new TerminalNode({ baud: 9600 });
  const sim = bench(uno, term);
  sim.run(3 * cycles(16 * MS + RESET_CYCLES + BOOT_CYCLES));
  // (15 whole bytes in 16 ms, the 16th's start bit seen)
  assert.equal(String.fromCharCode(...term.received.map((b) => b.byte)), '0123456789:;<=>\xff'.repeat(3));
  assert.deepEqual([sim.messages('warning'), sim.messages('error')], [[`uno: ${said(16)[1]}`], []]);
});

test('#9393 the debugger: its call stack empty after a reset, a breakpoint at the program\'s start hit again', () => {
  const a = assemble(`start: rjmp main\n.org 0x40\nmain: ${set(0x08)}\n rcall hang\nhang: rjmp hang`);
  const n = new AvrNode({ firmware: { name: 'p.hex', data: a.hex, breaks: [{ addr: 0, file: 'p.asm', line: 1 }] } });
  n.advanceTo(cycles(10));
  assert.equal(n.takeBreak()?.pc, 0);
  n.resume();
  n.advanceTo(cycles(10 * MS));
  assert.equal(n.dbg.frames.length, 1);
  n.advanceTo(cycles(16 * MS + RESET_CYCLES + 1000));
  const hit = n.takeBreak();
  assert.ok(hit?.pc === 0 && hit.t > cycles(16 * MS + RESET_CYCLES) && hit.t < cycles(16 * MS + RESET_CYCLES + 100));
  assert.equal(n.dbg.frames.length, 0);
});

test('#9393 its message in Portuguese, as the console says it', async () => {
  const was = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => 'pt', setItem() {} }, configurable: true });
  try {
    const { t, lateDictionaries } = await import('../web/js/i18n.js');
    await lateDictionaries;
    assert.equal(t(`Simulate Bench: uno: ${chipSaid(2048)[1]}`), 'Simular a Bancada: uno: o watchdog reiniciou o programa (nenhum wdr em 2048 ms): começa de novo, com o watchdog ligado a 16 ms até limpar WDRF e o desligar (dito uma vez)');
    assert.equal(t(`Simulate Bench: uno: ${said(64)[1]}`), 'Simular a Bancada: uno: o watchdog reiniciou o programa (nenhum wdr em 64 ms): começa de novo, com o watchdog desligado e MCUSR a 0, como o bootloader da placa os deixa (dito uma vez)');
  } finally { Object.defineProperty(globalThis, 'localStorage', { value: was, configurable: true }); }
});

test('#9393 a sketch of avr/wdt.h built by Arduino\'s avr-gcc: wdt_enable, a hang, MCUSR read (0 on the Uno, WDRF on the chip); the interrupt waking it from power-down', { timeout: 300000 }, async () => {
  process.env.SILINX_AVR_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);
  const { serverAvrGcc } = await import('../server/avr-gcc.js');
  const gcc = await serverAvrGcc();
  const main = `#include <avr/wdt.h>
#include <avr/sleep.h>
volatile byte woken = 0;
byte again __attribute__((section(".noinit")));   // (kept by a reset)
ISR(WDT_vect) { woken++; }
void setup() {
  byte why = MCUSR;
  MCUSR = 0;
  wdt_disable();
  Serial.begin(9600);
  Serial.print(why);
  if (again != 0x5a) {
    again = 0x5a;
    Serial.print(" on ");
    Serial.flush();
    wdt_enable(WDTO_30MS);
    for (byte i = 0; i < 5; i++) { delay(20); wdt_reset(); }
    Serial.print("hang ");
    for (;;) {}
  }
  Serial.print(" again ");
  Serial.flush();
  cli();
  wdt_reset();
  WDTCSR = _BV(WDCE) | _BV(WDE);
  WDTCSR = _BV(WDIE) | _BV(WDP1);
  sei();
  set_sleep_mode(SLEEP_MODE_PWR_DOWN);
  for (byte i = 0; i < 3; i++) sleep_mode();
  wdt_disable();
  Serial.print(woken);
}
void loop() {}
`;
  const r = await gcc.buildSketch({ files: { 'dog.ino': main }, main: 'dog.ino', board: 'arduino-uno' });
  assert.ok(r.ok, r.log);
  assert.doesNotMatch(r.log, /warning|error/);
  const run = (bootloader) => {
    const uno = new AvrNode({ bootloader, firmware: { name: 'dog.hex', data: r.hex } }), term = new TerminalNode({ baud: 9600 });
    const sim = bench(uno, term);
    sim.run(1e12);
    return [String.fromCharCode(...term.received.map((b) => b.byte)), sim.messages('warning'), sim.messages('error')];
  };
  assert.deepEqual(run(true), ['0 on hang 0 again 3', [`uno: ${said(32)[1]}`], []]);
  assert.deepEqual(run(false), ['1 on hang 8 again 3', [`uno: ${chipSaid(32)[1]}`], []]);
});
