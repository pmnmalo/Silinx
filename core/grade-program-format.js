// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Automatic grading (#7894): the part of an exercise (core/grade-format.js) that grades a microcontroller's program in
// place of a module. `program` stands for `top` and `ports`:
//   program: { board: 'arduino-uno', baud: 9600 }    the board it runs on, any processor board; the baud of its serial
//                                                    port (9600 by default), where it has one (not MicroPython's console)
//   program: { board: 'pico', runtime: 'circuitpython' }   a Pico's Python firmware (#9996): MicroPython's when none is
//                                                    given; with CircuitPython's its programs are in Python alone
// and its tests are of two kinds: `check` (its files) and `run`, the program run on its board for `ms`, its pins and its
// serial port driven and read by the grader, in the bench's stimulus file's words (core/bench-stimulus.js):
//   controls: [{ control: 'D2', value: 0 | 1 | 'z' (or on: true), at_ms }]   a header pin held at a level, or floating
//   type:     [{ text, at_ms }]                                              a text sent to its serial port
//   expect:   [{ pin: 'D13', value: 0 | 1 | 'z', at_ms }                     a pin's level then
//            | { text, at_ms }]                                              what its serial port has sent by then
// A time is `at_ms`, or the stimulus file's `at_ns`: 0 when a control or a text has none, the run's end when an
// expectation has none. An expected text is found among what was received, its case kept, or a "/regex/flags" matches
// it. The Exercise document writes a list's entries a line each (entryLines, readEntries). Isomorphic.
import { MCU_BOARDS, mcuBoard, nodeMcuBoard, benchFileOf, readBenchModel } from './bench-doc.js';
import { RUNTIME_NAMES } from './rp2040-firmware.js';
import { usbSerialOf } from './bench-usb-serial.js';
import { BUILDS, mcuKind, compiles, runsPython } from './device-classes.js';

// (a kind whose program Silinx makes, by a compiler or as MicroPython)
const made = (kind) => runsPython(kind) || compiles(kind, 'c');
/** The boards whose programs are graded. */
export const GRADE_BOARDS = MCU_BOARDS.filter(b => made(mcuKind(b.arch, b.chip)) && !BUILDS[b.build]?.ungraded).map(b => b.id);
/** The languages of a program (allow.languages): a sketch's .ino is C or C++, whichever is allowed. */
export const PROGRAM_LANGUAGES = ['cpp', 'c', 'asm', 'micropython'];
// (the processors whose assembly Silinx assembles: an Arduino's and a PIC24's)
const ASSEMBLED = ['avr', 'pic24'];
/** The languages of a board's programs: its own (MCU_BOARDS' langs), then its assembly. */
export const boardLanguages = (board) => { const b = mcuBoard(board); return b ? [...b.langs, ...(ASSEMBLED.includes(b.arch) ? ['asm'] : [])] : []; };
/** A program's Python firmware's name (`program`: an exercise's, or a bench's node): CircuitPython, else MicroPython (#9996). */
export const runtimeName = program => RUNTIME_NAMES[program?.runtime] ?? RUNTIME_NAMES.micropython;
/** The languages of an exercise's program (or a bench's node's): its board's, or Python alone on CircuitPython's firmware. */
export const programLanguages = program => (program?.runtime === 'circuitpython' ? ['micropython'] : boardLanguages(program?.board));
/** The drawings whose code a processor takes (allow.drawings; core/drawing-code.js cpuDrawingRefusal). */
export const PROGRAM_DRAWINGS = ['asm', 'fsm', 'tt', 'pn'];
/** A program's kinds of test, and the guided labs' checks its check tests may have (the others read HDL). */
export const PROGRAM_KINDS = ['run', 'check'];
export const PROGRAM_CHECKS = ['project', 'file'];
/** The longest run (ms): Simulate Bench's (core/bench-alone.js SIMULATE_MS_MAX). */
const RUN_MS_MAX = 10000;
/** A program's exercise's own limits when it gives none: its build takes seconds. */
export const PROGRAM_LIMITS = Object.freeze({ seconds: 60, memoryMb: 1024 });
const BAUD = 9600;

/** A board's name with its article: an Arduino Uno, a Raspberry Pi Pico. */
export const withArticle = name => `${/^(A|E|MSP)/.test(name) ? 'an' : 'a'} ${name}`;

/** The baud of a program's serial port. */
export const baudOf = program => program?.baud ?? BAUD;
/** An entry's time in ns, or null when it has none. */
export const entryNs = e => (e.at_ms !== undefined ? e.at_ms * 1e6 : e.at_ns ?? null);

/** What a program's or a bench's exercise has not, said where a module's is asked of it (its ports, its reference, its vectors' outputs). */
export const noModule = ex => `the exercise grades a ${ex.bench !== undefined ? 'bench' : 'program'}: it has no ports, no vectors and no reference design`;

/** The processor boards of a project's bench (`files`: its texts by path): { mcus: [node], bench } or { error }. */
export function benchMcus(files) {
  const paths = [...files.keys()], bench = benchFileOf(paths);
  if (!bench) return { mcus: [], bench: null };
  const r = readBenchModel(files.get(bench), { path: bench, circuits: Object.fromEntries(paths.filter(p => /\.circ\.json$/i.test(p)).map(p => [p, files.get(p)])) });
  return r.error ? { error: `${bench}: ${r.error}` } : { mcus: r.system.nodes.filter(n => mcuBoard(n.board)), bench };
}

/** Why a microcontroller's chip is none an exercise grades, or null (#10068): one of its board's socket's others. */
export function gradedChipError(n) {
  const b = nodeMcuBoard(n), own = mcuBoard(n.board)?.mcu;
  return !b || b.mcu === own ? null : `${n.id} has a ${b.mcu} in the ${b.name}'s socket: an exercise grades the board's ${own} alone`;
}

/** The program a new exercise of a project grades: { node, board, runtime (CircuitPython's alone) }, { error } (its microcontrollers are not one on a board
 *  graded), or null (it has none: its top module is graded). */
export function projectProgram(files) {
  const r = benchMcus(files);
  if (r.error) return r;
  if (!r.mcus.length) return null;
  const [n] = r.mcus;
  if (r.mcus.length === 1 && !GRADE_BOARDS.includes(n.board)) return { error: `an exercise builds the program it grades, and Silinx has no compiler for the ${mcuBoard(n.board).name}` };
  if (r.mcus.length === 1 && gradedChipError(n)) return { error: gradedChipError(n) };
  if (r.mcus.length === 1) return { node: n.id, board: n.board, ...(n.runtime === 'circuitpython' && n.lang !== 'c' && { runtime: n.runtime }) };
  return { error: `an exercise grades the program of one processor board, and the project's bench has ${r.mcus.map(m => `${m.id} (${mcuBoard(m.board).name})`).join(', ')}` };
}

/** Why `program` is none ([] when it can be graded). */
export function programProblems(program) {
  if (!program || typeof program !== 'object' || Array.isArray(program)) return ['"program": { "board" }'];
  const out = [];
  if (!GRADE_BOARDS.includes(program.board)) out.push(`"program.board": one of ${GRADE_BOARDS.join(', ')}`);
  if (program.baud !== undefined && !(Number.isInteger(program.baud) && program.baud >= 300 && program.baud <= 2000000)) out.push('"program.baud": a whole number from 300 to 2000000');
  if (program.baud !== undefined && GRADE_BOARDS.includes(program.board) && !usbUart(program.board)) out.push(`"program.baud": the ${mcuBoard(program.board).name}'s serial port has none (it is its USB's)`);
  if (program.runtime !== undefined && GRADE_BOARDS.includes(program.board)) {
    const b = mcuBoard(program.board);
    if (!b.runtimes) out.push(`"program.runtime": the ${b.name} has no firmware to choose`);
    else if (!b.runtimes.includes(program.runtime)) out.push(`"program.runtime": one of ${b.runtimes.join(', ')}`);
  }
  return out;
}

/** A serial text's test: { test(received), re (its regular expression, null for a plain text) }, or null for a "/regex/flags" that is none. */
export function textPattern(text) {
  const m = /^\/(.+)\/([a-z]*)$/s.exec(text);
  if (!m) return { test: s => s.includes(text), re: null };
  try { const re = new RegExp(m[1], m[2].replace(/[gy]/g, '')); return { test: s => re.test(s), re }; } catch { return null; }
}

/** A board's pin named as the board names it ('d13': 'D13'), or null. */
export const boardPin = (board, name) => mcuBoard(board)?.pins.find(p => p.toLowerCase() === String(name ?? '').toLowerCase()) ?? null;
/** The board's USB serial port behind a UART of its processor ({ uart, tx, rx }), or null: MicroPython's console is its own. */
export const usbUart = board => usbSerialOf({ links: [] }, { id: 'board', board });
/** Whether the board's serial port has a baud: behind a UART, not MicroPython's console. */
export const hasBaud = board => !!usbUart(board);
const serialPins = board => { const u = usbUart(board); return u ? [u.tx, u.rx] : []; };
export const isLevel = v => v === 0 || v === 1 || v === 'z';

const LISTS = {
  controls: { keys: ['control', 'value', 'on'], check(e, board) {
    const pin = boardPin(board, e.control);
    if (!pin) return `"control": no pin '${e.control ?? ''}' of the ${mcuBoard(board).name}`;
    if (serialPins(board).includes(pin)) return `"control": ${pin} is its serial port's (type a text)`;
    if ((e.on === undefined) === (e.value === undefined)) return '"value": 0, 1 or "z" (or "on": true or false)';
    return e.on !== undefined ? (typeof e.on === 'boolean' ? null : '"on": true or false') : isLevel(e.value) ? null : '"value": 0, 1 or "z"';
  } },
  type: { keys: ['text'], check: e => (typeof e.text === 'string' && e.text ? null : '"text": the text sent') },
  expect: { keys: ['pin', 'value', 'text'], check(e, board) {
    if ((e.pin === undefined) === (e.text === undefined)) return 'a "pin" and its "value", or a "text"';
    if (e.text !== undefined) {
      if (typeof e.text !== 'string' || !e.text || e.value !== undefined) return '"text": the text received';
      return textPattern(e.text) ? null : `"text": '${e.text}' is not a regular expression`;
    }
    if (!boardPin(board, e.pin)) return `"pin": no pin '${e.pin}' of the ${mcuBoard(board).name}`;
    return isLevel(e.value) ? null : '"value": 0, 1 or "z"';
  } },
};

// (a Pico's program in C sends nothing by its USB: its console is MicroPython's; an ESP32-C3's has its UART0 there, #9232,
// and a Leonardo's its chip's own USB, #10121)
const noSerial = (program, allow) => !usbUart(program.board) && !mcuBoard(program.board)?.cConsole && !mcuBoard(program.board)?.usbCdc
  && (allow?.languages ?? programLanguages(program)).some(l => l !== 'micropython');

/** The problems of a run test `t` of the exercise's `program` (its board one of GRADE_BOARDS), `allow` the exercise's. */
export function runProblems(t, program, allow = null) {
  const out = [];
  if (noSerial(program, allow) && [t.type, t.expect].some(l => Array.isArray(l) && l.some(e => e?.text !== undefined))) out.push(`a "text" needs "allow": { "languages": ["micropython"] }: the ${mcuBoard(program.board).name}'s program in C has no USB serial port`);
  return [...out, ...entriesProblems(t, LISTS, program.board, '{ "pin", "value", "at_ms" } or { "text", "at_ms" }')];
}

/** The problems of a run test `t`'s time, warnings and lists, each entry's by `lists` ({ name: { keys, check(entry, arg) } });
 *  `shape` what an expectation is, said when there is none. */
export function entriesProblems(t, lists, arg, shape) {
  const out = [];
  const msOk = typeof t.ms === 'number' && t.ms > 0 && t.ms <= RUN_MS_MAX;
  if (!msOk) out.push(`"ms": the run's time, more than 0 and at most ${RUN_MS_MAX} ms`);
  if (t.warnings !== undefined && typeof t.warnings !== 'boolean') out.push('"warnings": true or false');
  for (const [name, { keys, check }] of Object.entries(lists)) {
    if (t[name] === undefined) continue;
    if (!Array.isArray(t[name])) { out.push(`"${name}": a list`); continue; }
    t[name].forEach((e, i) => {
      const bad = m => out.push(`${name} ${i + 1}: ${m}`);
      if (!e || typeof e !== 'object' || Array.isArray(e)) { bad('an object'); return; }
      const other = Object.keys(e).find(k => ![...keys, 'at_ms', 'at_ns'].includes(k));
      if (other) { bad(`no "${other}" (${[...keys, 'at_ms', 'at_ns'].join(', ')})`); return; }
      const why = check(e, arg);
      if (why) bad(why);
      const at = e.at_ms ?? e.at_ns;
      if (e.at_ms !== undefined && e.at_ns !== undefined) bad('"at_ms" or "at_ns", not both');
      else if (at !== undefined && !(typeof at === 'number' && at >= 0 && (!msOk || entryNs(e) <= t.ms * 1e6))) bad('its time: from 0 to the run\'s time');
    });
  }
  if (!Array.isArray(t.expect) || !t.expect.length) out.push(`"expect": what the run must show, a list of ${shape}`);
  return out;
}

// ---------------------------------------------------------------- the Exercise document's lines
/** A list of a run test as lines, one entry each: its time (ms; none: '-'), then `D2 1` or a text as JSON writes it; on a
 *  bench (core/grade-bench-format.js) with where it is: `uno.D2 1`, `pc "ON"`. */
export const entryLines = list => (Array.isArray(list) ? list : []).map((e) => {
  const ns = entryNs(e), at = ns == null ? '-' : String(ns / 1e6);
  return `${at} ${e.text !== undefined ? `${e.terminal !== undefined ? `${e.terminal} ` : ''}${JSON.stringify(e.text)}` : `${e.node !== undefined ? `${e.node}.` : ''}${e.control ?? e.pin} ${e.value ?? (e.on ? 1 : 0)}`}`;
}).join('\n');

/** The entries of the lines `text` of the list `name` (controls, type, expect): { entries, problems }. `bench`: a bench's,
 *  each with where it is; a control's value any number (a sensor's). */
export function readEntries(name, text, { bench = false } = {}) {
  const entries = [], problems = [], pin = bench ? '<device>.<pin>' : '<pin>', said = bench ? '<terminal> "<text>"' : '"<text>"';
  const PIN = !bench ? /^(\w+)\s+([01zZ])$/ : name === 'controls' ? /^(\w+)\.([\w:]+)\s+([zZ]|-?\d+(?:\.\d+)?)$/ : /^(\w+)\.(\w+)\s+([01zZ])$/;
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const bad = () => problems.push(`${name} line ${i + 1}: '${line}' is not ${name === 'type' ? `<ms> ${said}` : name === 'controls' ? `<ms> ${pin} <0, 1 or z>` : `<ms> ${pin} <0, 1 or z>, nor <ms> ${said}`}`);
    const m = /^(-|\d+(?:\.\d+)?)\s+(.+)$/.exec(line);
    if (!m) { bad(); return; }
    const at = m[1] === '-' ? {} : { at_ms: Number(m[1]) };
    const s = (bench ? /^([\w.]+)\s+(".*)$/s : /^()(".*)$/s).exec(m[2]);
    if (s && name !== 'controls') {
      try { entries.push({ ...(bench && { terminal: s[1] }), text: JSON.parse(s[2]), ...at }); } catch { bad(); }
      return;
    }
    const p = PIN.exec(m[2]);
    if (!p || name === 'type') { bad(); return; }
    const v = p.at(-1);
    entries.push({ ...(bench && { node: p[1] }), [name === 'controls' ? 'control' : 'pin']: p.at(-2), value: /z/i.test(v) ? 'z' : Number(v), ...at });
  });
  return { entries, problems };
}
