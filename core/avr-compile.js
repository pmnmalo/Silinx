// Silinx - an Arduino node's program compiled (#5503, roadmap #4695's phase 5, docs/SPECIFICATION.md): what the local server's
// Compile Firmware needs besides arduino-cli itself (server/avr-compile.js): the node's sketch (its folder's C and C++,
// a hand-written sketch or the one a drawing generates, core/drawing-code.js), its board's FQBN, the .hex it makes, and
// the compiler's messages as the console says them, by the project's file and line. Isomorphic ES module, no DOM.
import { MCU_BOARDS, boardKind, boardLangError, mcuBoard } from './bench-doc.js';
import { relInNode, builtFirmwarePath, missingProgram } from './bench-layout.js';
import { compiles } from './device-classes.js';
import { avrAssemble, avrMessage, avrNames } from './avr-asm.js';

/** The boards arduino-cli compiles for (a sketch), and Silinx's AVR assembler assembles for (an .asm, #5933): their Fully Qualified
 *  Board Name (the Arduino AVR core's, arduino:avr), their rows' `fqbn` (core/boards-mcu.js). */
export const AVR_FQBN = Object.fromEntries(MCU_BOARDS.filter((b) => b.fqbn).map((b) => [b.id, b.fqbn]));
/** What arduino-cli is told of a board whose FQBN is another's, at another clock (#10430): its row's `cliProperties`. */
export const AVR_PROPERTIES = Object.fromEntries(MCU_BOARDS.filter((b) => b.cliProperties).map((b) => [b.id, b.cliProperties]));
/** The Arduino core arduino-cli needs (`arduino-cli core install arduino:avr`). */
export const AVR_CORE = 'arduino:avr';
// a sketch's files, as the Arduino IDE builds them (its .ino joined into one, the others compiled and linked with it)
const SOURCE = /\.(ino|c|cc|cpp|cxx|h|hh|hpp|S)$/;

/** Why the node `node` (a System's) has no firmware compiled by Silinx (an Arduino's by arduino-cli, a PIC24's by XC16, an
 *  STM32's by arm-none-eabi-gcc, an MSP430's by msp430-elf-gcc, a Pico's C by clang-arm), or null. */
export function firmwareRefusal(node) {
  if (node?.kind !== 'mcu') return `${node?.id}: a firmware is compiled for a microcontroller (this one is ${node?.kind})`;
  const b = mcuBoard(node.board);
  // (MicroPython on a board that does not run it, an Arduino's: its language is what is wrong, #9619)
  const no = node.lang === 'micropython' ? boardLangError(b, node.lang) : null;
  if (no) return `${node.id}: ${no}: set its Base language in its Properties`;
  // (an Arduino's: arduino-cli's boards alone)
  if (!compiles(boardKind(b), node.lang) || (b.arch === 'avr' && !AVR_FQBN[node.board])) return `${node.id}: no compiler for its board ${node.board}`;
  return null;
}

/** The node's sources (the project's paths in its folder, `files` the project's), sorted; its build folder's left out. */
export const firmwareSources = (files, id) => files.filter(f => SOURCE.test(f) && relInNode(f, id) != null && !/^build\//.test(relInNode(f, id))).sort();

// the .asm of the node's folder, but its build/'s
const assemblies = (files, id) => files.filter(f => /\.asm$/i.test(f) && relInNode(f, id) != null && !/^build\//.test(relInNode(f, id))).sort();

/**
 * The node's sketch: { name (its main .ino's, the sketch folder's name), sources, hex (the .hex it makes: its node's
 * firmware when that is a .hex, else <id>/build/<name>.hex, #7787) } or { error }. Its main .ino: the one named as its
 * firmware, else the first; none, an error (arduino-cli compiles a sketch); the one set not there, an error too (`missing`, #11753).
 */
export function nodeSketch(node, files) {
  const sources = firmwareSources(files, node.id);
  const inos = sources.filter(f => /\.ino$/.test(f));
  if (!inos.length) return { error: `${node.id}: no sketch in its folder ${node.id}/ (an .ino: write one, its program, calling its drawings' <module>_init() and <module>_tick())` };
  // (its top an .asm that is there, a new project's starter: the sketch beside it is its program, as below)
  const missing = missingProgram(node, [...inos, ...assemblies(files, node.id)]);
  if (missing) return { error: missing, missing: true };
  const base = f => f.split('/').pop().replace(/\.\w+$/, '');
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  const main = inos.find(f => fw && base(f) === base(fw)) || inos[0];
  const name = base(main);
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name)) return { error: `${main}: a sketch's name is letters, digits, _ . and - (arduino-cli's)` };
  return { name, main, sources, hex: fw || builtFirmwarePath(node.id, name) };
}

// gcc's `file:line:col: error: text` (a column or not); a note, its context ("In function …") and the source quoted are not
// the console's
const DIAG = /^(.+?):(\d+)(?::(\d+))?:\s*(fatal error|error|warning):\s*(.*)$/;

/**
 * The compiler's output (its stdout and stderr, `text`) as the console's lines: `ERROR: <file>:<line>:<col>: <text>`
 * and `WARNING: …`, its files the project's (`fileOf` maps a path the compiler wrote to the project's, or null: as it
 * is), once each; the linker's errors (no file) as ERROR lines. { errors, warnings }.
 */
export function compilerMessages(text, fileOf = () => null) {
  const errors = [], warnings = [], seen = new Set();
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trimEnd();
    const m = DIAG.exec(line);
    let out = null, err = false;
    if (m) {
      const file = fileOf(m[1]) || m[1].split(/[\\/]/).pop();
      err = m[4] !== 'warning';
      out = `${err ? 'ERROR' : 'WARNING'}: ${file}:${m[2]}${m[3] ? `:${m[3]}` : ''}: ${m[5]}`;
    } else if (/undefined reference to|multiple definition of/.test(line)) {
      err = true;
      out = `ERROR: ${line.replace(/^.*?:\s*(?=(undefined reference|multiple definition))/, '')}`;
    } else if (/^Sketch too big|^Not enough memory|^collect2: error:/.test(line)) { err = true; out = `ERROR: ${line}`; }
    if (!out || seen.has(out)) continue;
    seen.add(out);
    (err ? errors : warnings).push(out);
  }
  return { errors, warnings };
}

/** The compiler's path of a sketch file (`p`, in its sketch folder `dir`, a copy of the node's folder) as the
 *  project's: `<id>/<its path in the folder>`; arduino-cli's .ino.cpp its .ino; else null. */
export function sketchFileOf(p, dir, id) {
  const f = String(p).replace(/\\/g, '/'), d = String(dir).replace(/\\/g, '/').replace(/\/$/, '') + '/';
  const i = f.indexOf(d);
  if (i < 0) return null;
  return `${id}/${f.slice(i + d.length).replace(/\.ino\.cpp$/, '.ino')}`;
}

/**
 * The node's assembly program (#5933): { main (its .asm: the one named as its firmware, else the first), hex (the .hex it
 * makes: its node's firmware when that is a .hex, else <id>/build/<name>.hex, #7787) } when its folder has an .asm and no sketch
 * (an .ino, which arduino-cli compiles), else null; { error, missing } when the one set as its top is not there (#11753).
 */
export function nodeAssembly(node, files) {
  const mine = files.filter(f => relInNode(f, node.id) != null && !/^build\//.test(relInNode(f, node.id)));
  if (mine.some(f => /\.ino$/.test(f))) return null;
  const asms = assemblies(files, node.id);
  if (!asms.length) return null;
  const missing = missingProgram(node, asms);
  if (missing) return { error: missing, missing: true };
  const base = f => f.split('/').pop().replace(/\.\w+$/, '');
  const fw = /\.hex$/i.test(node.firmware || '') ? node.firmware : null;
  const main = asms.find(f => fw && base(f) === base(fw)) || asms[0];
  return { main, hex: fw || builtFirmwarePath(node.id, base(main)) };
}

/**
 * The node's .asm (`asm`: nodeAssembly's, its text `text`) assembled by Silinx's AVR assembler, in the browser and on the
 * server alike: { ok, hex (its Intel HEX text, or null), size (the flash's bytes), lines (the console's: what it does, its
 * ERROR and WARNING lines by file and line, the firmware made), errors, warnings (their counts) }; its memory report
 * its callers' (core/mcu-memory.js withMemory: this module is the page's start's, #6542).
 */
export async function assembleNode(node, asm, text) {
  const r = avrAssemble(text, { file: asm.main, names: await avrNames(mcuBoard(node.board)?.mcu) });
  const lines = [`${node.id}: its program ${asm.main} for ${node.board}, by Silinx's AVR assembler.`,
    ...r.errors.map(e => `ERROR: ${avrMessage(e)}`), ...r.warnings.map(w => `WARNING: ${avrMessage(w)}`)];
  const counts = `${r.errors.length} error(s), ${r.warnings.length} warning(s)`;
  if (r.errors.length) return { ok: false, hex: null, size: 0, lines, errors: r.errors.length, warnings: r.warnings.length, error: `${node.id}: its program did not assemble (${counts})` };
  if (!r.size) return { ok: false, hex: null, size: 0, lines, errors: 1, warnings: r.warnings.length, error: `${node.id}: ${asm.main} has no instruction` };
  lines.push(`${node.id}: its firmware ${asm.hex}, ${r.size * 2} bytes of the flash.`);
  return { ok: true, hex: r.hex, size: r.size * 2, lines, errors: 0, warnings: r.warnings.length };
}
