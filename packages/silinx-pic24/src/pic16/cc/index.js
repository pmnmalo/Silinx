// silinx-pic24/pic16-cc's public API (#10325): a C compiler for the mid-range PICs, its preprocessor, its code and its .hex, with
// no assembler or linker apart. Integers of 8 and 16 bits for now; what it does not support is an error on its line.
//
//   const r = compile({ files: { 'main.c': '…' } });   // r.ok, r.errors, r.hex

import * as chips from '../device.js';
import { writeHex } from '../hex.js';
import { assemble } from './asm.js';
import { generate } from './gen.js';
import { lowerFunction } from './lower.js';
import { callOrder, place } from './memory.js';
import { chipNames } from './names.js';
import { Parser } from './parse.js';
import { preprocess } from './pre.js';
import { CompileError, Report } from './report.js';
import { configurationWord } from './config-word.js';

/** The chips it compiles for. */
export const CHIPS = ['PIC16F877A', 'PIC16F627A', 'PIC16F628A', 'PIC16F648A'];

/**
 * A program compiled: files, its sources and its headers (name → text; each .c is compiled); chip, one of CHIPS; apart: each
 * function's variables in a memory of their own (to find a fault: they share it otherwise). { ok, errors and warnings
 * ([{ file, line, text }]), hex (null with an error), config (the configuration word), words and ram (what it takes of the
 * program and of the data memory), listing (its instructions, with their lines), code ([{ addr, word, text, at }]),
 * variables ({ name: { addr, size } }, the program's) }.
 */
export function compile({ files, chip = 'PIC16F877A', apart = false }) {
  if (!CHIPS.includes(chip)) throw new Error(`pic16-cc: no chip '${chip}' (${CHIPS.join(', ')})`);
  const report = new Report(), device = chips[chip];
  let made = null;
  try { made = build(files, device, report, apart); } catch (e) {
    if (!(e instanceof CompileError)) throw e;
    report.error(e.at, e.message);
  }
  const { errors, warnings } = report, ok = errors.length === 0;
  return { ok, errors, warnings, hex: null, config: null, words: 0, ram: 0, listing: '', code: [], variables: {}, ...(ok ? made : {}) };
}

function build(files, device, report, apart) {
  const sources = Object.keys(files).filter((n) => /\.c$/i.test(n)).sort(), names = chipNames(device), shared = { names: new Map() };
  if (!sources.length) throw new CompileError(null, 'there is no .c file to compile');
  const functions = [], configs = [], units = [];
  for (const file of sources) {
    const pre = preprocess(files, file, report);
    configs.push(...pre.configs);
    if (report.errors.length) continue;   // (a source cut short is not read as C)
    const unit = new Parser(pre, { names, shared, report, file });
    functions.push(...unit.read());
    units.push(unit);
  }
  const config = configurationWord(device, names.settings, configs, report);
  if (report.errors.length) return null;
  const lowered = new Map();
  for (const f of functions) {
    try { lowered.set(f, lowerFunction(f)); } catch (e) { if (!(e instanceof CompileError)) throw e; report.error(e.at, e.message); }
  }
  linked(units, functions, lowered, report);
  if (report.errors.length) return null;
  const main = shared.names.get('main');
  const order = callOrder(main, lowered), { ram, globals } = place(device, order, lowered, { apart });
  const code = order.map((f) => ({ name: f.name, fn: f, code: f === main ? restarting(generate(lowered.get(f))) : generate(lowered.get(f)) }));
  const { words, size, code: list, listing } = assemble(device, code, startUp(globals));
  return { hex: writeHex({ 0: words, [chips.CONFIG_ADDR]: [config] }), config, words: size, ram, listing, code: list,
    variables: Object.fromEntries(globals.map((o) => [o.name, { addr: o.addr, size: o.size }])) };
}

// every name that is used has its object, and main is there
function linked(units, functions, lowered, report) {
  const main = functions.find((f) => f.name === 'main');
  if (!main || main.static) report.error(main?.at ?? null, 'there is no function main: void main(void)');
  for (const { calls } of lowered.values()) for (const [f, at] of calls) if (!f.defined) report.error(at, `${f.name} is declared and not defined: is its .c in the project?`);
  for (const { code } of lowered.values()) {
    for (const op of code) for (const x of [op.d, op.a, op.b]) if (x?.obj?.sym?.global && !x.obj.sym.defined) report.error(op.at, `${x.obj.sym.name} is extern and no file defines it`);
  }
}

// what is done before main: every variable its first value (the memory after a power-on holds anything)
function startUp(globals) {
  const list = [];
  for (const o of globals) {
    for (let off = 0; off < o.size; off++) {
      const k = (o.sym.init >> (8 * off)) & 0xff, f = { obj: o, off };
      if (k) list.push({ op: 'MOVLW', k }, { op: 'MOVWF', f }); else list.push({ op: 'CLRF', f });
    }
  }
  return list;
}

// main's end is a jump to address 0, its page and its bank a reset's
const restarting = (code) => code.flatMap((i) => (i.op !== 'RETURN' ? [i] : [
  { op: 'CLRF', f: { sfr: chips.REG.STATUS }, at: i.at }, { op: 'CLRF', f: { sfr: chips.REG.PCLATH }, at: i.at }, { op: 'GOTO', zero: true, to: 0, at: i.at }]));
