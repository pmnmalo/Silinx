// silinx-pic24/pic16-cc's public API (#10325): a C compiler for the mid-range PICs, its preprocessor, its code and its .hex, with
// no assembler or linker apart. Integers, arrays, pointers and structs; what it does not support is an error on its line.
//
//   const r = compile({ files: { 'main.c': '…' } });   // r.ok, r.errors, r.hex

import * as chips from '../device.js';
import { writeHex } from '../hex.js';
import { assemble } from './asm.js';
import { SCRATCH, generate, readingCode } from './gen.js';
import { lowerFunction } from './lower.js';
import { callOrder, place } from './memory.js';
import { firstBytes, reached } from './objects.js';
import { chipNames } from './names.js';
import { Parser } from './parse.js';
import { preprocess } from './pre.js';
import { READ, Runtime } from './runtime.js';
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
  const sources = Object.keys(files).filter((n) => /\.c$/i.test(n)).sort(), names = chipNames(device), shared = { names: new Map(), structs: new Map(), strings: new Map() };
  if (!sources.length) throw new CompileError(null, 'there is no .c file to compile');
  const functions = [], configs = [];
  for (const file of sources) {
    const pre = preprocess(files, file, report);
    configs.push(...pre.configs);
    if (report.errors.length) continue;   // (a source cut short is not read as C)
    const unit = new Parser(pre, { names, shared, report, file });
    functions.push(...unit.read());
  }
  const config = configurationWord(device, names.settings, configs, report);
  if (report.errors.length) return null;
  const lowered = new Map([[READ, { name: READ.name, code: [], calls: new Map() }]]), runtime = new Runtime(names);
  for (const f of functions) {
    try { lowered.set(f, lowerFunction(f, runtime)); } catch (e) { if (!(e instanceof CompileError)) throw e; report.error(e.at, e.message); }
  }
  for (const f of runtime.made.values()) lowered.set(f, lowerFunction(f, runtime));
  linked(functions, lowered, report);
  if (report.errors.length) return null;
  const main = shared.names.get('main');
  const order = callOrder(main, lowered), { ram, globals, tables } = place(device, order, lowered, { apart });
  const instructions = (f) => (f === READ ? readingCode() : f === main ? restarting(generate(lowered.get(f))) : generate(lowered.get(f)));
  const code = order.map((f) => ({ name: f.name, fn: f, code: instructions(f) }));
  const { words, size, code: list, listing } = assemble(device, code, startUp(globals), tables);
  return { hex: writeHex({ 0: words, [chips.CONFIG_ADDR]: [config] }), config, words: size, ram, listing, code: list,
    variables: Object.fromEntries(globals.map((o) => [o.name, { addr: o.addr, size: o.size }])) };
}

// every name that is used has its object, and main is there
function linked(functions, lowered, report) {
  const main = functions.find((f) => f.name === 'main');
  if (!main || main.static) report.error(main?.at ?? null, 'there is no function main: void main(void)');
  for (const { calls } of lowered.values()) for (const [f, at] of calls) if (!f.defined) report.error(at, `${f.name} is declared and not defined: is its .c in the project?`);
  for (const { obj, at } of reached([...lowered.values()].map((x) => x.code))) if (obj.sym?.global && !obj.sym.defined) report.error(at, `${obj.name} is extern and no file defines it`);
}

// what is done before main: every variable its first value (the memory after a power-on holds anything)
function startUp(globals) {
  const list = [];
  let loops = 0;
  for (const o of globals) {
    const bytes = firstBytes(o);
    for (let off = 0; off < o.size;) {
      const f = { obj: o, off }, k = bytes[off];
      let zeros = 0;
      while (bytes[off + zeros] === 0) zeros++;
      if (zeros > 8) {   // (a loop is shorter)
        const top = `zeros ${++loops}`, count = { sfr: SCRATCH[0] }, fsr = { sfr: chips.REG.FSR };
        list.push({ op: 'MOVLW', k: { ref: o, off, part: 0 } }, { op: 'MOVWF', f: fsr }, { irp: o }, { op: 'MOVLW', k: zeros }, { op: 'MOVWF', f: count }, { label: top },
          { op: 'CLRF', f: { sfr: 0 } }, { op: 'INCF', f: fsr, d: 'F' }, { op: 'DECFSZ', f: count, d: 'F' }, { op: 'GOTO', l: top });
        off += zeros;
        continue;
      }
      if (k === 0) list.push({ op: 'CLRF', f }); else list.push({ op: 'MOVLW', k }, { op: 'MOVWF', f });
      off++;
    }
  }
  return list;
}

// main's end is a jump to address 0, its page and its bank a reset's
const restarting = (code) => code.flatMap((i) => (i.op !== 'RETURN' ? [i] : [
  { op: 'CLRF', f: { sfr: chips.REG.STATUS }, at: i.at }, { op: 'CLRF', f: { sfr: chips.REG.PCLATH }, at: i.at }, { op: 'GOTO', zero: true, to: 0, at: i.at }]));
