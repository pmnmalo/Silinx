// Test helper (not a test file): MPLAB X's simulator as the dsPIC33EP512MU810's oracle (#10949), as the PIC24's (#5483):
// test/pic24-trace-lib.mjs's traces (tracer) with this chip's emulator and registers, and Silinx's own test programs
// (test/fixtures/dspic33-mplab/src/*.s), assembled here by the package's assembler: xc16-as's words, no compiler needed.
//   - program: one by its name, its .hex, its watched SFRs, its steps to its `done`
//   - the rest: tracer's (formatTrace, parseTrace, silinxRow, compareTrace, mdbCommands, mdbReads, parseMdbLog)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeHex } from '../packages/silinx-pic24/src/index.js';
import { DSP_SFR, DspicNode, MU810, dspAssemble } from '../packages/silinx-pic24/src/dspic/index.js';
import { tracer } from './pic24-trace-lib.mjs';

export const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'dspic33-mplab');

const { INTCON1, INTCON2, INTCON3, INTCON4, INTTREG, IFS0, IEC0, IPC0 } = MU810.ints;
// the registers the programs name (DS70616G tables 4-1, 4-4, 4-5; ADC2's two as its register map prints them and at
// ADC1's offsets, which program `sfrs` compares)
const NAMES = {
  ...DSP_SFR, SPLIM: 0x20, DSRPAG: 0x32, DSWPAG: 0x34, CORCON: 0x44, DISICNT: 0x52, TBLPAG: 0x54,
  INTCON1, INTCON2, INTCON3, INTCON4, INTTREG, IFS0, IEC0, IPC0, TMR1: 0x100, PR1: 0x102, T1CON: 0x104,
  AD2CON1: 0x360, AD2CSSL: 0x370, AD2CON4: 0x372, AD2CSSL_MAP: 0x270, AD2CON4_MAP: 0x272,
};
/** The accumulators' SFRs, `watch acc` in a program. */
const ACC = ['ACCAL', 'ACCAH', 'ACCAU', 'ACCBL', 'ACCBH', 'ACCBU'];

/** A watched SFR's address; an unknown name, an error. */
export function address(name) {
  if (!Object.hasOwn(NAMES, name)) throw new Error(`no SFR ${name}`);
  return NAMES[name];
}

// the vectors a program fills by a label of its own (DS70616G table 7-1)
const VECTORS = { __AddressError: 0x06, __StackError: 0x0a, __MathError: 0x0c, __SoftTrap: 0x10, __T1Interrupt: 0x1a };
// the configuration words that are not the erased ones: the watchdog the software's (FWDT), the JTAG port off (FICD)
const CONFIG = [[0x7f, 0xf8000a], [0xdf, 0xf8000e]];
const END = ':00000001FF\n', MAX_STEPS = 2000;

/** A program's source assembled: { hex, watch, labels }. `watch` lines name the SFRs its rows have too; `main` its
 *  entry, W15 as the reset has it. */
export function build(source, file = 'program') {
  const watch = [], lines = source.split(/\r?\n/).map((l) => {
    const m = /^\s*watch\s+([^;]*)/.exec(l);
    if (!m) return l;
    watch.push(...m[1].trim().split(/\s+/).flatMap((n) => (n === 'acc' ? ACC : [n])));
    return '';
  });
  watch.forEach(address);
  const { words, labels } = dspAssemble(['goto main', '.org 0x200', ...lines], { symbols: NAMES, file });
  for (const [name, at] of Object.entries(VECTORS)) if (name in labels) words[at / 2] = labels[name];
  return { hex: [writeHex(words), ...CONFIG.map(([v, at]) => writeHex([v], at))].map((h) => h.replace(END, '')).join('') + END, watch, labels };
}

/** A test program: { name, hex, watch, labels, steps (the emulator's to its `done`, and two more) }. */
export function program(name) {
  const p = build(fs.readFileSync(path.join(DIR, 'src', `${name}.s`), 'utf8'), `${name}.s`), { cpu } = new DspicNode({ hex: p.hex });
  let steps = 0;
  for (; cpu.pc !== p.labels.done; steps++) {
    if (steps === MAX_STEPS) throw new Error(`${name}: no done in ${MAX_STEPS} steps (at 0x${cpu.pc.toString(16)})`);
    cpu.step();
  }
  return { name, ...p, steps: steps + 2 };
}
export const programNames = () => fs.readdirSync(path.join(DIR, 'src')).map((f) => f.replace(/\.s$/, '')).sort();

export const { formatTrace, parseTrace, silinxRow, compareTrace, differences, mdbReads, mdbCommands, parseMdbLog } =
  tracer({ device: 'dsPIC33EP512MU810', title: 'silinx-pic24/dspic\'s reference trace (#10949)', Node: DspicNode, address });
