// silinx-pic24/pic16-cc's public API (#10325): a C compiler for the mid-range PICs, its preprocessor, its code and its .hex, with
// no assembler or linker apart. Integers, arrays, pointers and structs; what it does not support is an error on its line.
//
//   const r = compile({ files: { 'main.c': '…' } });   // r.ok, r.errors, r.hex

import * as chips from '../device.js';
import { readConfig } from '../config.js';
import { writeHex } from '../hex.js';
import { assemble } from './asm.js';
import { generate, interruptsOff, readingCode, scratchOf } from './gen.js';
import { lowerFunction } from './lower.js';
import { keeping, separate } from './interrupt.js';
import { withoutCopies } from './copies.js';
import { callOrder, place } from './memory.js';
import { firstBytes, reached } from './objects.js';
import { Library } from './library.js';
import { chipNames } from './names.js';
import { Parser } from './parse.js';
import { preprocess } from './pre.js';
import { READ, Runtime } from './runtime.js';
import { CompileError, Report, isTooDeep } from './report.js';
import { ofEeprom, ofFields, ofFunction, ofInterrupt } from './warnings.js';
import { debugOf } from './debug.js';
import { configurationWords } from './config-word.js';

/** The chips it compiles for. */
export const CHIPS = ['PIC16F877A', 'PIC16F627A', 'PIC16F628A', 'PIC16F648A', 'PIC16F88', 'PIC12F629', 'PIC12F675', 'PIC16F630', 'PIC16F676', 'PIC16F818', 'PIC16F819', 'PIC16F684'];

/**
 * A program compiled: files, its sources and its headers (name → text; each .c is compiled); chip, one of CHIPS; apart: each
 * function's variables in a memory of their own (to find a fault: they share it otherwise). { ok, errors and warnings
 * ([{ file, line, text }]), hex (null with an error), config (the configuration word), config2 (the PIC16F88's second one, or null), eeprom (its data EEPROM's
 * first bytes), words and ram (what it takes of the
 * program and of the data memory), listing (its instructions, with their lines), code ([{ addr, word, text, at }]),
 * variables ({ name: { addr, size } }, the program's), debug (debug.js: a debugger's lines, routines and data) }.
 */
export function compile({ files, chip = 'PIC16F877A', apart = false }) {
  if (!CHIPS.includes(chip)) throw new Error(`pic16-cc: no chip '${chip}' (${CHIPS.join(', ')})`);
  const report = new Report(), device = chips[chip];
  let made = null;
  try { made = build(files, device, report, apart); } catch (e) {
    if (isTooDeep(e)) report.error(report.where(), 'this is nested too deep');
    else if (e instanceof CompileError) report.error(e.at, e.message);
    else throw e;
  }
  const { errors, warnings } = report, ok = errors.length === 0;
  return { ok, errors, warnings, hex: null, config: null, config2: null, eeprom: [], words: 0, ram: 0, listing: '', code: [], variables: {}, debug: { lines: [], routines: [], data: [], locals: [] }, ...(ok ? made : {}) };
}

function build(files, device, report, apart) {
  const sources = Object.keys(files).filter((n) => /\.c$/i.test(n)).sort(), names = chipNames(device), shared = { names: new Map(), structs: new Map(), strings: new Map(), library: new Library(names), called: new Map(), eeprom: [] };
  if (!sources.length) throw new CompileError(null, 'there is no .c file to compile');
  const functions = [], configs = [];
  for (const file of sources) {
    const pre = preprocess(files, file, report);
    configs.push(...pre.configs);
    if (report.errors.length) continue;   // (a source cut short is not read as C)
    const unit = new Parser(pre, { names, shared, report, file });
    functions.push(...unit.read());
  }
  const configuration = configurationWords(device, names.settings, configs, report);
  if (report.errors.length) return null;
  const library = shared.library.all(shared.names.get('putch'));
  const lowered = new Map([[READ, { name: READ.name, code: [], calls: new Map() }]]), runtime = new Runtime(names);
  for (const f of functions) {
    report.where = () => f.at;
    try { lowered.set(f, lowerFunction(f, runtime)); } catch (e) { if (!(e instanceof CompileError)) throw e; report.error(e.at, e.message); }
  }
  for (const f of library) lowered.set(f, lowerFunction(f, runtime));
  for (const f of runtime.made.values()) lowered.set(f, lowerFunction(f, runtime));
  linked(functions, shared, lowered, report);
  if (report.errors.length) return null;
  const main = shared.names.get('main'), isr = shared.interrupt ?? null;
  for (const f of functions) for (const w of ofFunction(f, lowered.get(f))) report.warning(w.at, w.text);
  if (isr) {
    for (const w of ofEeprom(main, isr, lowered)) report.warning(w.at, w.text);
    separate(main, isr, lowered);
  }
  const { order, its } = callOrder(main, isr, lowered), codes = (list) => list.map((f) => lowered.get(f).code);
  if (isr) {
    const both = [codes([...its]), codes(order.filter((f) => !its.has(f) || f === READ))];
    for (const w of [...ofInterrupt(...both), ...ofFields(...both)]) report.warning(w.at, w.text);
  }
  for (const f of order) { const x = lowered.get(f); lowered.set(f, { ...x, code: withoutCopies(x.code, f) }); }
  const code = order.map((f) => ({ name: f.name, fn: f, code: f === READ ? readingCode(device) : generate(lowered.get(f), device) }));
  let kept = [];
  for (const f of code) {
    if (f.fn === main) f.code = restarting(f.code, isr);
    if (f.fn === isr) ({ code: f.code, kept } = keeping(isr, f.code, code.filter((x) => its.has(x.fn)).map((x) => x.code), device));
  }
  const { ram, globals, tables } = place(device, order, lowered, { its, kept, apart, codes: code.map((f) => f.code) });
  const { words, size, code: list, listing } = assemble(device, code, startUp(globals, device, configuration[0]), { tables, isr });
  const { eeprom } = shared;
  return { hex: writeHex({ 0: words, [chips.CONFIG_ADDR]: configuration, ...(eeprom.length ? { [chips.EEPROM_BASE]: eeprom } : {}) }), config: configuration[0], config2: configuration[1] ?? null, eeprom, words: size, ram, listing, code: list,
    variables: Object.fromEntries(globals.map((o) => [o.name, { addr: o.addr, size: o.size }])), debug: debugOf(list, code, globals, lowered) };
}

// every name that is used has its object, and main is there
function linked(functions, { interrupt: isr, names, called }, lowered, report) {
  const main = functions.find((f) => f.name === 'main');
  if (!main || main.static) report.error(main?.at ?? null, 'there is no function main: void main(void)');
  for (const { calls } of lowered.values()) for (const [f, at] of calls) {
    if (!f.defined) report.error(at, `${f.name} is declared and not defined: is its .c in the project?`);
    if (f === isr) report.error(at, `${f.name} is the interrupt's function: the program does not call it`);
  }
  for (const [{ header }, t] of called) if (names.get(t.t)?.defined) report.error(names.get(t.t).at, `${t.t} is a function of <${header}>, and ${t.file} calls that one: this one needs another name`);
  if (isr && !isr.defined) report.error(isr.named, `${isr.name} is declared and not defined: is its .c in the project?`);
  for (const { obj, at } of reached([...lowered.values()].map((x) => x.code))) if (obj.sym?.global && !obj.sym.defined) report.error(at, `${obj.name} is extern and no file defines it`);
}

// what is done before main: every variable its first value (the memory after a power-on holds anything)
function startUp(globals, device, config) {
  const list = calibrating(device, config);
  let loops = 0;
  for (const o of globals) {
    const bytes = firstBytes(o);
    for (let off = 0; off < o.size;) {
      const f = { obj: o, off }, k = bytes[off];
      let zeros = 0;
      while (bytes[off + zeros] === 0) zeros++;
      if (zeros > 8) {   // (a loop is shorter)
        const top = `zeros ${++loops}`, count = { sfr: scratchOf(device)[0] }, fsr = { sfr: chips.REG.FSR };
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

// the internal oscillator, where the configuration word chooses it, given the value that the factory left in the program memory's last
// word, a RETLW (DS41190G section 9.2.5)
const calibrating = (device, config) => (!device.calibrated || readConfig(config, device).oscillator !== 'INTOSC' ? []
  : [{ op: 'CALL', to: device.flashWords - 1 }, { op: 'MOVWF', f: { sfr: device.names.OSCCAL } }]);

// main's end is a jump to address 0, its page and its bank a reset's; its interrupts too: off
const restarting = (code, isr) => code.flatMap((i, n) => (i.op !== 'RETURN' ? [i] : [...(isr ? interruptsOff(`restart ${n}`, i.at) : []),
  { op: 'CLRF', f: { sfr: chips.REG.STATUS }, at: i.at }, { op: 'CLRF', f: { sfr: chips.REG.PCLATH }, at: i.at }, { op: 'GOTO', zero: true, to: 0, at: i.at }]));
