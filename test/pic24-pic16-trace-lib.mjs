// Test helper (not a test file): MPLAB X's simulator as the mid-range PICs' oracle: the PIC16F877A's (#5506) and the
// PIC16F628A's (#10878). A chip's programs are test/fixtures/pic16-mplab/src/*.asm or test/fixtures/pic16f628a-mplab/src/*.asm;
// the traces, the comparison and MDB's side test/pic24-byte-trace-lib.mjs's. scripts/pic16-mplab-traces.mjs makes the traces.
// W is in no address of a mid-range PIC's data memory: the programs write it to the file registers a row has.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pic16Mcu, parseHex, writeHex, device } from '../packages/silinx-pic24/src/pic16/index.js';
import { TABLE, op } from './pic24-pic16-lib.mjs';
import { assembler, byteTracer, stepsTo } from './pic24-byte-trace-lib.mjs';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

/** One step of Silinx's: whether it was an interrupt's entry (no instruction run, its PC pushed). */
export function step(mcu) {
  const { cpu } = mcu, { pc, sp } = cpu;
  cpu.step();
  return cpu.pc === device.VECTOR && cpu.sp === ((sp + 1) & 7) && cpu.stack[sp] === pc;
}

/**
 * A chip's oracle: { DIR (its fixtures), address, assemble, program, programNames, load, and byteTracer's }. chip: its
 * device.js row; folder: its fixtures'; title: its traces' first line; shared: the PIC16F877A's programs that it runs too,
 * with the configuration word `config`, not theirs.
 */
function oracle({ chip, folder, title, shared = [], config = null }) {
  const DIR = path.join(FIXTURES, folder), names = { ...chip.names, INDF: 0 };

  /** A watched register's address; an unknown one, or one a read changes, an error. */
  function address(name) {
    if (name === 'RCREG' || name === 'CMCON') throw new Error(`${name} cannot be watched: reading it changes ${name === 'RCREG' ? 'it' : 'what CMIF waits for'}`);
    const a = names[name];
    if (a === undefined || name === 'INDF') throw new Error(`no register ${name}`);
    return a;
  }
  const assemble = assembler({ size: (name) => (TABLE[name] ? 1 : 0), encode: (name, args) => [op(name, ...args)], names, address });

  /** The device with a .hex, after its power-on. */
  function load(hex) {
    const { program: prog, config: word, eeprom } = parseHex(hex, chip);
    return new Pic16Mcu({ device: chip, program: prog, config: word, eeprom });
  }

  /** A test program: { name, hex (its Intel HEX), watch, steps (the emulator's to its `done` loop, and two more), labels }. */
  function program(name) {
    const file = path.join(shared.includes(name) ? path.join(FIXTURES, 'pic16-mplab') : DIR, 'src', `${name}.asm`);
    const { words, config: own, watch, labels } = assemble(fs.readFileSync(file, 'utf8'), `${name}.asm`);
    const blocks = {};   // (a block each run of addresses)
    let from = null, last = null;
    for (const [a, w] of [...words].sort((x, y) => x[0] - y[0])) {
      if (a !== last + 1 || from === null) blocks[from = a] = [];
      blocks[from].push(w);
      last = a;
    }
    if ((config ?? own) !== null) blocks[device.CONFIG_ADDR] = [config ?? own];
    const hex = writeHex(blocks);
    return { name, hex, watch, steps: stepsTo(load(hex), labels.get('done'), name), labels };
  }
  const programNames = () => [...shared, ...fs.readdirSync(path.join(DIR, 'src')).map((f) => f.replace(/\.asm$/, ''))].sort();
  const tracer = byteTracer({ device: chip.name, title, core: ['PCL', 'STATUS', 'FSR', 'PCLATH', 'INTCON'], ram: { from: 0x20, bytes: 16 }, address, load, step });
  return { DIR, address, assemble, program, programNames, load, ...tracer };
}

/** The oracles by their chip's name: scripts/pic16-mplab-traces.mjs's --chip. */
export const ORACLES = {
  PIC16F877A: oracle({ chip: device.PIC16F877A, folder: 'pic16-mplab', title: 'silinx-pic24/pic16\'s reference trace (#5506)' }),
  // (the internal oscillator, RA5 a pin, the watchdog, the brown-out reset and low-voltage programming off)
  PIC16F628A: oracle({ chip: device.PIC16F628A, folder: 'pic16f628a-mplab', title: 'silinx-pic24/pic16\'s reference trace of the PIC16F628A (#10878)', shared: ['alu', 'interrupts', 'timers', 'usart'], config: 0x3f18 }),
};
