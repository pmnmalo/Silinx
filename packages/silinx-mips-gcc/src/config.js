// @silinx/mips-gcc (#11103): #pragma config, read by the build itself. GCC knows no such pragma: it would leave it out and
// warn (-Wunknown-pragmas). So the build reads the pragmas of each source as its preprocessor leaves it (those of an #if not
// taken are not there, a header's are), makes the four configuration words of them, which the linker script puts at their
// addresses, and compiles the source with those lines blank, every other line and column where it was.
//
// The settings, their bits and their values' bits are the PIC32MX360F512L's data sheet's (DS61143H, registers 26-1 to 26-4);
// the settings' names are the sheet's, the values' ones XC32's usual style (FPLLMUL = MUL_20, FPBDIV = DIV_1). Not checked
// against a build of XC32's.

const on = (zero, one) => ({ [zero]: 0, [one]: 1 });
/** Values in the order of their bits, from 0. */
const list = (prefix, values) => Object.fromEntries(values.map((v, i) => [`${prefix}${v}`, i]));

/** word -> [its value where a program sets nothing (an erased word, but DEVCFG0's bit 31, which the sheet has written 0),
 *  its settings: [name, low bit, width, { value: bits }]]. A setting with no value's name (USERID) takes a number. */
export const CONFIG = {
  DEVCFG0: [0x7fffffff, [
    ['DEBUG', 0, 2, { ON: 2, OFF: 3 }],
    ['ICESEL', 3, 1, on('ICS_PGx1', 'ICS_PGx2')],
    // (the pages protected from the program flash's start, 4 KB each, in one's complement)
    ['PWP', 12, 8, { OFF: 0xff, ...Object.fromEntries(Array.from({ length: 128 }, (_, i) => [`PWP${4 * (i + 1)}K`, 0xfe - i])) }],
    ['BWP', 24, 1, on('ON', 'OFF')],
    ['CP', 28, 1, on('ON', 'OFF')],
  ]],
  DEVCFG1: [0xffffffff, [
    ['FNOSC', 0, 3, list('', ['FRC', 'FRCPLL', 'PRI', 'PRIPLL', 'SOSC', 'LPRC', 'FRCDIV16', 'FRCDIV'])],
    ['FSOSCEN', 5, 1, on('OFF', 'ON')],
    ['IESO', 7, 1, on('OFF', 'ON')],
    ['POSCMOD', 8, 2, list('', ['EC', 'XT', 'HS', 'OFF'])],
    ['OSCIOFNC', 10, 1, on('OFF', 'ON')],
    ['FPBDIV', 12, 2, list('DIV_', [1, 2, 4, 8])],
    ['FCKSM', 14, 2, { CSECME: 0, CSECMD: 1, CSDCMD: 3 }],
    ['WDTPS', 16, 5, list('PS', Array.from({ length: 21 }, (_, i) => 2 ** i))],
    ['FWDTEN', 23, 1, on('OFF', 'ON')],
  ]],
  DEVCFG2: [0xffffffff, [
    ['FPLLIDIV', 0, 3, list('DIV_', [1, 2, 3, 4, 5, 6, 10, 12])],
    ['FPLLMUL', 4, 3, list('MUL_', [15, 16, 17, 18, 19, 20, 21, 24])],
    ['FPLLODIV', 16, 3, list('DIV_', [1, 2, 4, 8, 16, 32, 64, 256])],
  ]],
  DEVCFG3: [0xffffffff, [['USERID', 0, 16, {}]]],
};
const SETTINGS = new Map(Object.entries(CONFIG).flatMap(([word, [, settings]]) => settings.map(([name, bit, width, values]) => [name, { word, bit, width, values }])));

/**
 * The #pragma config lines of a preprocessed source (cc1 -E's output, its line markers read): [{ file, line, text }],
 * text what follows `config`.
 */
export function configPragmas(preprocessed, name = '') {
  const out = [];
  let file = name, line = 1;
  for (const l of preprocessed.split(/\r?\n/)) {
    const mark = /^#(?: |line )\s*(\d+) "((?:[^"\\]|\\.)*)"/.exec(l);
    if (mark) { line = Number(mark[1]); file = mark[2].replace(/\\(.)/g, '$1'); continue; }
    const m = /^\s*#\s*pragma\s+config\b(.*)$/.exec(l);
    if (m) out.push({ file, line, text: m[1].trim() });
    line++;
  }
  return out;
}

const number = (v) => (/^(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+)[uU]?$/.test(v) ? Number(v.replace(/[uU]$/, '')) : null);

/**
 * The configuration words that a program's pragmas set: { words: { DEVCFG0… }, log } from configPragmas' of all its
 * sources. log: an error a line, as the compiler writes them ('main.c:3: error: …'), for a setting or a value that is not
 * the chip's, and one set twice with two values; '' with none.
 */
export function configWords(pragmas) {
  const words = Object.fromEntries(Object.entries(CONFIG).map(([w, [erased]]) => [w, erased])), set = new Map(), log = [];
  // (a header's pragma read in every source that includes it: said once)
  const error = (p, text) => { const l = `${p.file}:${p.line}: error: ${text}`; if (!log.includes(l)) log.push(l); };
  for (const p of pragmas) {
    for (const part of p.text.split(',')) {
      const m = /^\s*(\w+)\s*=\s*(\w+)\s*$/.exec(part);
      if (!m) { error(p, `#pragma config takes SETTING = VALUE, not '${part.trim()}'`); continue; }
      const [, name, value] = m, s = SETTINGS.get(name);
      if (!s) { error(p, `#pragma config: this chip has no setting '${name}' (${[...SETTINGS.keys()].join(', ')})`); continue; }
      const names = Object.keys(s.values), max = 2 ** s.width - 1;
      const bits = Object.hasOwn(s.values, value) ? s.values[value] : names.length ? null : number(value);
      if (bits === null || bits > max) {
        // (PWP's 129 values: the first ones and the last)
        const few = names.length > 24 ? [...names.slice(0, 3), '…', names.at(-1)] : names;
        error(p, `#pragma config: '${value}' is no value of ${name} (${names.length ? few.join(', ') : `a number from 0 to ${max}`})`);
        continue;
      }
      const before = set.get(name);
      if (before && before.bits !== bits) { error(p, `#pragma config: ${name} is ${before.value} at ${before.file}:${before.line} already`); continue; }
      if (!before) set.set(name, { bits, value, file: p.file, line: p.line });
      words[s.word] = ((words[s.word] & ~(max << s.bit)) | (bits << s.bit)) >>> 0;
    }
  }
  return { words, log: log.join('\n') };
}

/**
 * A source with its #pragma config lines blank: their lines (a line ended by \ goes on in the next one) and columns kept, a
 * comment that begins on one and ends after it too, those in a comment or a string left as they are.
 */
export function withoutConfig(text) {
  // comments, strings and characters are passed over whole; then a directive, up to its line's end or a comment ((?![^]):
  // the text's end, where $ is every line's)
  const token = /\/\*[^]*?(?:\*\/|(?![^]))|\/\/(?:\\\r?\n|[^\n])*|"(?:\\[^]|[^"\\\n])*"|'(?:\\[^]|[^'\\\n])*'|(?<=^[ \t]*)#[ \t]*pragma[ \t]+config\b(?:\\\r?\n|\/(?![*/])|[^\n/])*/gm;
  return text.replace(token, (t) => (t.startsWith('#') ? t.replace(/[^\r\n]/g, ' ') : t));
}

/** The linker's options that give the linker script the words (its __DEVCFGn). */
export const configOptions = (words) => Object.entries(words).map(([w, v]) => `--defsym=__${w}=0x${v.toString(16).padStart(8, '0')}`);
