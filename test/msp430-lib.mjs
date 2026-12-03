// Test helper (not a test file): the MSP430 emulator's tests' harness (#6648, test/msp430-*.test.js): a program
// assembled by the package's assembler into a device (the G2553 or the FR2433), its reset vector set to it, run, and
// read back.

import { Msp430, assemble } from '../packages/silinx-msp430/src/index.js';

export const G2553 = 'MSP430G2553', FR2433 = 'MSP430FR2433';
export const DEVICES = [G2553, FR2433];
/** Each device's code address, its stack's top and its watchdog's control register. */
export const ORG = { [G2553]: 0xc000, [FR2433]: 0xc400 };
export const STACK = { [G2553]: 0x0400, [FR2433]: 0x3000 };
export const RAM = { [G2553]: 0x0200, [FR2433]: 0x2000 };
export const WDTCTL = { [G2553]: 0x0120, [FR2433]: 0x01cc };

/** A device with the program (assembly lines) at its code address, its reset vector there, SP its stack's top
 *  (with init, the program's first instructions: the watchdog held, SP set; else none, the registers as set). */
export function cpuWith(device, text, { vectors = '', init = false } = {}) {
  const x = device === FR2433;
  const src = `\t.org 0x${ORG[device].toString(16)}\n__start:\n${init ? `\tmov.w #0x5A80, &0x${WDTCTL[device].toString(16)}\n\tmov.w #0x${STACK[device].toString(16)}, SP\n` : ''}${text}\n\t.org 0xFFFE\n\t.word __start\n${vectors}`;
  const { bytes, symbols } = assemble(src, { x });
  const cpu = new Msp430(device);
  cpu.load(bytes);
  if (!init) cpu.r[1] = STACK[device];
  return { cpu, symbols };
}

/** Steps n instructions (or interrupts): the cycles of each. */
export function steps(cpu, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(cpu.step());
  return out;
}

/** Runs until the CPU is off (LPM) or a limit of cycles: the cycles taken. */
export function runToSleep(cpu, limit = 100000) {
  const start = cpu.cycles;
  while (!cpu.sleeping && cpu.cycles - start < limit) cpu.step();
  return cpu.cycles - start;
}

/** The SR's flags as a string, upper case set (V N Z C). */
export const flags = (cpu) => ['V', 'N', 'Z', 'C'].map((f, i) => (cpu.r[2] & [0x100, 4, 2, 1][i] ? f : f.toLowerCase())).join('');

/** One instruction (an assembly line) executed at the device's code address with the registers given ({ 4: v, SR: v,
 *  'mem 0x0200': word }): { cpu, cycles }. */
export function exec1(device, line, regs = {}) {
  const { cpu } = cpuWith(device, `\t${line}\n\tjmp $`);
  for (const [k, v] of Object.entries(regs)) {
    if (k === 'SR') cpu.r[2] = v;
    else if (k.startsWith('mem ')) cpu.bus.write16(parseInt(k.slice(4)), v);
    else if (k.startsWith('byte ')) cpu.bus.write8(parseInt(k.slice(5)), v);
    else cpu.r[+k] = v;
  }
  const cycles = cpu.step();
  return { cpu, cycles };
}

/** A small deterministic generator (mulberry32) for the tests' operands. */
export function random(seed = 1) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
