// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor node's memory report (#6542, #6541's phase 1): Implement's Build of an Arduino, a PIC24, a Pico (2) or an ESP32
// says what its program takes of the device's memories, as an FPGA's build says its utilisation: the flash (an AVR's
// bytes, a PIC24's program words) and the RAM its build knows (avr-gcc's and arduino-cli's static data, XC16's linker
// map), against the device's sizes; a MicroPython or CircuitPython node's files against its firmware's file system (its
// objects live in MicroPython's heap at run time: not known before it runs). A memory past its size, and an AVR's static
// data past three quarters of its RAM (arduino-cli's "Low memory available"), are warned. The console's lines
// (memoryLines) and the report's text (memoryReportText, View Memory Report's, the MCP's get_report memory) are the same
// report's. Isomorphic module, no DOM.
import { mcuBoard, nodeMcuBoard } from './bench-doc.js';

// (the memories of each processor board's device are its row's, `memory`, core/boards-mcu.js: #6051, #11096)
// (CircuitPython's CIRCUITPY drive on a Pico, 1 MiB; on a Pico 2 the same, at the same place, #7038: as its firmware formats it)
const CIRCUITPY = 1024 * 1024;
// (another chip in a board's socket, #10068: DS40044G's first page, DS30487D's, DS41190G's, DS40039F's, DS39598F's, DS41202F's)
const PIC = (words, ram) => ({ flash: { size: words, unit: 'program words' }, ram: { size: ram, unit: 'bytes' } });
const CHIP_MEMORIES = { PIC16F627A: PIC(1024, 224), PIC16F648A: PIC(4096, 256), PIC16F88: PIC(4096, 368), PIC16F819: PIC(2048, 256), PIC16F818: PIC(1024, 128), PIC12F675: PIC(1024, 64), PIC12F629: PIC(1024, 64), PIC16F676: PIC(1024, 64), PIC16F630: PIC(1024, 64), PIC16F684: PIC(2048, 128) };

/** The memories of the node `node`'s device: { flash: { size, unit } | null, ram: { size, unit }, fs: { size, unit,
 *  firmware } | null }, or null (no processor board). */
export function memorySizes(node) {
  const b = nodeMcuBoard(node), m = CHIP_MEMORIES[b?.mcu] ?? b?.memory;
  if (!m) return null;
  if (!m.fs) return { flash: m.flash ?? null, ram: m.ram, fs: null };
  // (a Pico's C program, #9231: its flash its own, the board's 2 MB, no file system)
  if (node.lang === 'c' && mcuBoard(node.board)?.build === 'rp2040') return { flash: { size: 2 * 1024 * 1024, unit: 'bytes' }, ram: m.ram, fs: null };
  // (an ESP32-C3's C program, #9232: all of it in the SRAM, the last 64 KB its stack's: core/esp32c3-compile.js)
  if (node.lang === 'c' && mcuBoard(node.board)?.chip === 'esp32c3') return { flash: null, ram: { size: 320 * 1024, unit: 'bytes' }, fs: null };
  const circuit = node.runtime === 'circuitpython';
  return { flash: null, ram: m.ram, fs: { size: circuit ? CIRCUITPY : m.fs, unit: 'bytes', firmware: circuit ? 'CircuitPython\'s CIRCUITPY drive' : 'MicroPython\'s file system' } };
}

const row = (name, used, { size, unit }, note = null) => ({ name, used, size, unit, ...(note ? { note } : {}) });

/**
 * The memory report of a firmware built for the node `node` (an Arduino's, a PIC24's): `flash` its program's size (an
 * AVR's bytes, a PIC24's words), `ram` its static data's bytes (null: its build does not say), `by` what built it (an
 * assembler: its RAM is what it uses, not known); `locals`: its RAM has its functions' variables too (a PIC16's, #10325,
 * which has no stack of data). { node, board, mcu, rows, warnings }.
 */
export function firmwareMemory(node, { flash, ram = null, assembly = false, locals = false }) {
  const s = memorySizes(node), b = nodeMcuBoard(node);
  // (a program all in the RAM, an ESP32-C3's C, #9232: no flash of its own)
  if (!s.flash) {
    const all = [row('RAM', ram, s.ram, 'its code and its static data (its global variables)')];
    return { node: node.id, board: b.name, mcu: b.mcu, rows: all, warnings: memoryWarnings(node, all, b) };
  }
  const rows = [row('Flash', flash, s.flash),
    row('RAM', ram, s.ram, ram == null ? (assembly ? 'an assembly program\'s is what it uses at run time' : 'not reported by its build') : locals ? 'its variables, its functions\' own among them' : 'its static data (its global variables)')];
  return { node: node.id, board: b.name, mcu: b.mcu, rows, warnings: memoryWarnings(node, rows, b) };
}

/** The memory report of a Python node's program: `files` its files on the board's file system ([{ path, bytes }]). */
export function pythonMemory(node, files) {
  const s = memorySizes(node), b = mcuBoard(node.board);
  const used = files.reduce((n, f) => n + f.bytes, 0);
  const rows = [row('File system', used, s.fs, `${files.length} file(s) on ${s.fs.firmware}`),
    row('RAM', null, s.ram, `its objects live in ${node.runtime === 'circuitpython' ? 'CircuitPython' : 'MicroPython'}'s heap at run time`)];
  return { node: node.id, board: b.name, mcu: b.mcu, rows, warnings: memoryWarnings(node, rows, b) };
}

const pct = (used, size) => Math.round((100 * used) / size);

// the report's warnings: a memory past its size; an AVR's static data past three quarters of its RAM
function memoryWarnings(node, rows, b) {
  const out = [];
  for (const r of rows) {
    if (r.used == null || r.used <= r.size) continue;
    out.push(r.name === 'File system'
      ? `WARNING: ${node.id}: its files take ${r.used} bytes, more than the ${r.size} of ${memorySizes(node).fs.firmware} on the ${b.name}`
      : `WARNING: ${node.id}: its program takes ${r.used} ${r.unit} of ${r.name === 'Flash' ? 'flash' : 'RAM'}, more than the ${r.size} the ${b.mcu} has (${b.name})`);
  }
  const ram = rows.find(r => r.name === 'RAM');
  if (b.memory.stack && ram.used != null && ram.used <= ram.size && ram.used > 0.75 * ram.size) {
    out.push(`WARNING: ${node.id}: its static data take ${pct(ram.used, ram.size)}% of the RAM (${ram.used} of ${ram.size} bytes): little is left for the stack and the local variables`);
  }
  return out;
}

// a row of the report as a line: "Flash: 924 of 32256 bytes (3%)", "RAM: not known (2048 bytes): why"
const memoryRowLine = r => (r.used == null
  ? `${r.name}: not known (${r.size} ${r.unit})${r.note ? `: ${r.note}` : ''}`
  : `${r.name}: ${r.used} of ${r.size} ${r.unit} (${pct(r.used, r.size)}%)${r.note ? `, ${r.note}` : ''}`);

/** The report's lines in the build's console: its title, a line a memory, then its warnings. */
export const memoryLines = rep => [`Memory of ${rep.node} (${rep.mcu}, ${rep.board}):`, ...rep.rows.map(r => `  ${memoryRowLine(r)}`), ...rep.warnings];

/** A build's result `r` ({ ok, lines, warnings }) with its memory report `memory`: its lines after the build's, its
 *  warnings counted (an AVR's assembly's, core/avr-compile.js assembleNode's, made here: #6542). */
export const withMemory = (r, memory) => ({ ...r, lines: [...r.lines, ...memoryLines(memory)], warnings: r.warnings + memory.warnings.length, memory });

/** The report as a text (View Memory Report's, get_report memory's). */
export function memoryReportText(rep) {
  return [`Memory Report: ${rep.node}`, `Device: ${rep.mcu} (${rep.board})`, '',
    ...rep.rows.map(memoryRowLine), '', ...(rep.warnings.length ? rep.warnings : ['No warnings.']), ''].join('\n');
}

/** Where a node's build keeps its report (its project's build folder; the browser edition's too). */
export const memoryReportPath = id => `build/nodes/${id}/memory.txt`;

/** The static data's bytes arduino-cli's compile says ("Global variables use 9 bytes …"), or null. */
export const arduinoRam = text => { const m = /Global variables use (\d+) bytes/.exec(String(text || '')); return m ? Number(m[1]) : null; };

/** The data memory's bytes XC16's linker map says (`Total "data" memory used (bytes): 0x… (1234) 1%`, #11729), or null. */
export const xc16Ram = map => { const m = /Total "?data"? memory used \(bytes\):\s*(?:0x[0-9a-f]+\s*)?\(?(\d+)\)?/i.exec(String(map || '')); return m ? Number(m[1]) : null; };
