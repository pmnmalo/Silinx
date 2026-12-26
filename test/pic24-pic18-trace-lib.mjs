// Test helper (not a test file): MPLAB X's simulator as the PIC18F452's oracle (#10878), as the mid-range's
// (test/pic24-pic16-trace-lib.mjs): Silinx's own programs (test/fixtures/pic18-mplab/src/*.asm) assembled here, the traces,
// the comparison and MDB's side test/pic24-byte-trace-lib.mjs's. scripts/pic18-mplab-traces.mjs makes the traces.
//
// In a program an operand in the data memory is its whole address or a register's name: 0x000 to 0x07F and the special
// function registers go through the access bank; with `banked` after it, its low byte goes through BSR's bank.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pic18Mcu, parseHex, writeHex, wordBytes, device } from '../packages/silinx-pic24/src/pic18/index.js';
import { TABLE, configWith, op } from './pic24-pic18-lib.mjs';
import { assembler, byteTracer, stepsTo } from './pic24-byte-trace-lib.mjs';

export const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'pic18-mplab');
const NAMES = device.PIC18F452.names, ACCESS = 0x80, SFRS = 0xf80;

// the registers a read changes, or that change what another one gives (the timers' low bytes latch their high ones)
const UNWATCHABLE = /^(RCREG|SSPBUF|TMR[013]L|(INDF|POSTINC|POSTDEC|PREINC|PLUSW)\d)$/;
/** A watched register's address; an unknown one, or one a read changes, an error. */
export function address(name) {
  if (UNWATCHABLE.test(name)) throw new Error(`${name} cannot be watched: reading it changes it, or another`);
  if (NAMES[name] === undefined) throw new Error(`no register ${name}`);
  return NAMES[name];
}

const BRANCHES = new Set(['BC', 'BN', 'BNC', 'BNN', 'BNOV', 'BNZ', 'BOV', 'BZ', 'BRA', 'RCALL']);
function encode(name, args, at) {
  const [first, ...rest] = args;
  if (BRANCHES.has(name)) {
    const n = (first - (at + 2)) / 2, far = name === 'BRA' || name === 'RCALL' ? 1024 : 128;
    if (!Number.isInteger(n) || n < -far || n >= far) throw new Error(`${name}: 0x${first.toString(16)} is out of its reach`);
    return op(name, n);
  }
  if (!TABLE[name].includes('ffff ffff') || name === 'MOVFF') return op(name, ...args);
  // f, then d or b where it has one, then the access bit
  const fields = /[db]/.test(TABLE[name]) ? 1 : 0, banked = rest[fields] === BANKED;
  if (rest.length < fields) throw new Error(`${name}: an operand is missing`);
  if (!banked && first >= ACCESS && first < SFRS) throw new Error(`${name}: 0x${first.toString(16)} is not in the access bank (banked)`);
  return op(name, first & 0xff, ...rest.slice(0, fields), banked ? 1 : 0);
}
const BANKED = -1;
export const assemble = assembler({ size: (name) => (Object.hasOwn(TABLE, name) ? TABLE[name].split(',').length : 0), encode, names: { ...NAMES, banked: BANKED }, address, unit: 2 });

/** The device with a .hex, after its power-on. */
export function load(hex) {
  const { program: prog, config, ids, eeprom } = parseHex(hex);
  return new Pic18Mcu({ program: prog, config, ids, eeprom });
}

/** One step of Silinx's: whether it was an interrupt's entry (no instruction run, its PC pushed). A write to the program
 *  memory, which halts the device, is done in the step that begins it. */
export function step(mcu) {
  const { cpu } = mcu, { pc } = cpu, sp = cpu.mem[NAMES.STKPTR] & 31;
  cpu.step();
  while (cpu.halted) cpu.step();
  return (cpu.pc === device.VECTOR_HIGH || cpu.pc === device.VECTOR_LOW) && (cpu.mem[NAMES.STKPTR] & 31) === sp + 1 && cpu.stack[sp + 1] === pc;
}

/** A test program: { name, hex (its Intel HEX; HS, the watchdog and low-voltage programming off), watch, steps (the
 *  emulator's to its `done` loop, and two more), labels }. */
export function program(name) {
  const { words, watch, labels } = assemble(fs.readFileSync(path.join(DIR, 'src', `${name}.asm`), 'utf8'), `${name}.asm`);
  const blocks = {};   // (a block each run of addresses)
  let from = null, last = null;
  for (const [a, w] of [...words].sort((x, y) => x[0] - y[0])) {
    if (a !== last + 2 || from === null) blocks[from = a] = [];
    blocks[from].push(...wordBytes([w]));
    last = a;
  }
  const hex = writeHex({ ...blocks, [device.CONFIG_BASE]: configWith() });
  return { name, hex, watch, steps: stepsTo(load(hex), labels.get('done'), name), labels };
}
export const programNames = () => fs.readdirSync(path.join(DIR, 'src')).map((f) => f.replace(/\.asm$/, '')).sort();

const CORE_REGISTERS = ['PCL', 'STATUS', 'WREG', 'BSR', 'FSR0L', 'FSR0H', 'FSR1L', 'FSR1H', 'FSR2L', 'FSR2H', 'PRODL', 'PRODH', 'STKPTR', 'INTCON'];
export const { CORE, silinxRow, formatTrace, parseTrace, compareTrace, differences, mdbReads, mdbCommands, parseMdbLog } = byteTracer({
  device: 'PIC18F452', title: 'silinx-pic24/pic18\'s reference trace (#10878)', core: CORE_REGISTERS, ram: { from: 0, bytes: 16 }, address, load, step,
  secondWord: (cpu, at) => cpu.prog[at >> 1] >> 12 === 0xf,
});
