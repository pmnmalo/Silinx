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

// the memories of each processor board's device (#6051: by its board, no architecture named): its flash (an AVR's bytes
// under Arduino's bootloader, as arduino-cli counts them; the PIC24FJ1024GB610's program words to its last page,
// packages/silinx-pic24/src/device.js FLASH_WORDS), its RAM (bytes; `stack`: the static data warned past three quarters
// of it, arduino-cli's "Low memory available"); a Python board's RAM (its chip's: MicroPython's heap a part of it) and its
// MicroPython firmware's file system (the Pico's 1408 KiB, the Pico W's 848 KiB, the Pico 2's 3 MiB of its 4 MiB flash,
// #6644, the ESP32's 2 MiB partition)
const AVR = (flash, ram = 2048) => ({ flash: { size: flash, unit: 'bytes' }, ram: { size: ram, unit: 'bytes' }, stack: true });
const MEMORIES = {
  'arduino-uno': AVR(32256), 'arduino-nano': AVR(30720), 'arduino-mega': AVR(253952, 8192), 'arduino-leonardo': AVR(28672, 2560), 'arduino-pro-mini': AVR(30720), 'arduino-pro-mini-3v3': AVR(30720), 'pro-micro': AVR(28672, 2560), 'pro-micro-3v3': AVR(28672, 2560),
  // (the PIC16F877A's 8192 program words, 368 bytes of RAM, DS39582C's first page, #5506)
  picdem2plus: { flash: { size: 8192, unit: 'program words' }, ram: { size: 368, unit: 'bytes' } },
  // (the PIC16F628A's, DS40044G's first page, #10068)
  picdem4: { flash: { size: 2048, unit: 'program words' }, ram: { size: 224, unit: 'bytes' } },
  // (the dsPIC33EP512MU810's, DS70616G figure 4-1: 0x000000 to 0x0557FE, 52 Kbytes of RAM, #5506)
  'explorer-1632-dspic33': { flash: { size: 175104, unit: 'program words' }, ram: { size: 53248, unit: 'bytes' } },
  // (the PIC32MX360F512L's, DS61143H table 1: its 512 KB of program flash, its boot flash's 12 KB not counted, 32 KB of RAM, #5506)
  'explorer-1632-pic32': { flash: { size: 512 * 1024, unit: 'bytes' }, ram: { size: 32 * 1024, unit: 'bytes' } },
  'explorer-1632': { flash: { size: 352256, unit: 'program words' }, ram: { size: 32768, unit: 'bytes' } },
  pico: { ram: { size: 264 * 1024, unit: 'bytes' }, fs: 1408 * 1024 }, 'pico-w': { ram: { size: 264 * 1024, unit: 'bytes' }, fs: 848 * 1024 },
  pico2: { ram: { size: 520 * 1024, unit: 'bytes' }, fs: 3 * 1024 * 1024 },
  // (its MicroPython's, RPI_PICO2_W since v1.25.0: its 4 MiB flash less 1.5 MiB, #7038)
  'pico2-w': { ram: { size: 520 * 1024, unit: 'bytes' }, fs: 2560 * 1024 },
  'esp32-devkitc': { ram: { size: 520 * 1024, unit: 'bytes' }, fs: 2 * 1024 * 1024 },
  'esp32-devkit-v1': { ram: { size: 520 * 1024, unit: 'bytes' }, fs: 2 * 1024 * 1024 },   // (the same module's, #10123)
  // (the ESP32-C3's 400 KiB and the ESP32-S3's 512 KiB; MicroPython's file system its flash past 2 MiB, #6645: the C3's
  // 4 MiB, the S3-DevKitC-1-N8's 8 MiB)
  'esp32-c3-devkitm': { ram: { size: 400 * 1024, unit: 'bytes' }, fs: 2 * 1024 * 1024 },
  'esp32-s3-devkitc': { ram: { size: 512 * 1024, unit: 'bytes' }, fs: 6 * 1024 * 1024 },
  // (#10123: the ESP32-C3's, its 4 MiB of flash as the DevKitM-1's, by Seeed's wiki)
  'xiao-esp32c3': { ram: { size: 400 * 1024, unit: 'bytes' }, fs: 2 * 1024 * 1024 },
  // (its S3's own 512 KiB, its 8 MiB of PSRAM not counted; its 8 MiB of flash as the DevKitC-1's)
  'xiao-esp32s3': { ram: { size: 512 * 1024, unit: 'bytes' }, fs: 6 * 1024 * 1024 },
  // (the ESP32-C3 SuperMini's, its ESP32-C3FN4's 4 MiB, by Nologo's page)
  'esp32c3-supermini': { ram: { size: 400 * 1024, unit: 'bytes' }, fs: 2 * 1024 * 1024 },
  // (an Arduino Nano ESP32's: its MicroPython's partition table's file system, 9600 KiB of its 16 MiB; its 8 MiB of PSRAM not counted)
  'nano-esp32': { ram: { size: 512 * 1024, unit: 'bytes' }, fs: 9600 * 1024 },
  // (the ESP8266, #10123: its data RAM's 80 KiB, its MicroPython's linker script's; its 4 MiB of flash past 1 MiB, less the
  // SDK's last 20 KiB)
  'd1-mini': { ram: { size: 80 * 1024, unit: 'bytes' }, fs: 3 * 1024 * 1024 - 20 * 1024 },
  'nodemcu-v1': { ram: { size: 80 * 1024, unit: 'bytes' }, fs: 3 * 1024 * 1024 - 20 * 1024 },
  // (a micro:bit v2's nRF52833: 128 KiB; its MicroPython's file system its firmware's, 20 KiB: core/microbit-firmware.js
  // MICROBIT_FS_BYTES, #6646's phase 4)
  'microbit-v2': { ram: { size: 128 * 1024, unit: 'bytes' }, fs: 20 * 1024 },
  // (a Nano 33 BLE's nRF52840, #10124: 256 KiB; its MicroPython's file system 64 KiB, its linker script's, v1.29.0's
  // ports/nrf/boards/memory.ld)
  'nano-33-ble': { ram: { size: 256 * 1024, unit: 'bytes' }, fs: 64 * 1024 },
  // (the STM32 boards, #6647: their parts' flash and SRAM, the stack's 1 KB at the SRAM's top among its static data's)
  'nucleo-f401re': { flash: { size: 512 * 1024, unit: 'bytes' }, ram: { size: 96 * 1024, unit: 'bytes' } },
  'nucleo-f446re': { flash: { size: 512 * 1024, unit: 'bytes' }, ram: { size: 128 * 1024, unit: 'bytes' } },
  blackpill: { flash: { size: 512 * 1024, unit: 'bytes' }, ram: { size: 128 * 1024, unit: 'bytes' } },
  bluepill: { flash: { size: 64 * 1024, unit: 'bytes' }, ram: { size: 20 * 1024, unit: 'bytes' } },
  // (the MSP430 LaunchPads, #6648: the G2553's 16 KB of flash and 512 B of RAM; the FR2433's 15.5 KB of FRAM (its
  // program's, the vectors' included) and 4 KB of RAM; the stack at the RAM's top among the static data's)
  // (the RA4M1's 256 KB but the bootloader's 16, #10124: core/ra4m1-compile.js RA4M1_START; its 32 KB of SRAM)
  'uno-r4-minima': { flash: { size: 240 * 1024, unit: 'bytes' }, ram: { size: 32 * 1024, unit: 'bytes' } },
  'uno-r4-wifi': { flash: { size: 240 * 1024, unit: 'bytes' }, ram: { size: 32 * 1024, unit: 'bytes' } },
  'msp-exp430g2et': { flash: { size: 16 * 1024, unit: 'bytes' }, ram: { size: 512, unit: 'bytes' } },
  'msp-exp430fr2433': { flash: { size: 15 * 1024 + 512, unit: 'bytes' }, ram: { size: 4 * 1024, unit: 'bytes' } },
};
// (CircuitPython's CIRCUITPY drive on a Pico, 1 MiB; on a Pico 2 the same, at the same place, #7038: as its firmware formats it)
const CIRCUITPY = 1024 * 1024;
// (another chip in a board's socket, #10068: DS40044G's first page, DS30487D's, DS41190G's, DS40039F's, DS39598F's, DS41202F's)
const PIC = (words, ram) => ({ flash: { size: words, unit: 'program words' }, ram: { size: ram, unit: 'bytes' } });
const CHIP_MEMORIES = { PIC16F627A: PIC(1024, 224), PIC16F648A: PIC(4096, 256), PIC16F88: PIC(4096, 368), PIC16F819: PIC(2048, 256), PIC16F818: PIC(1024, 128), PIC12F675: PIC(1024, 64), PIC12F629: PIC(1024, 64), PIC16F676: PIC(1024, 64), PIC16F630: PIC(1024, 64), PIC16F684: PIC(2048, 128) };

/** The memories of the node `node`'s device: { flash: { size, unit } | null, ram: { size, unit }, fs: { size, unit,
 *  firmware } | null }, or null (no processor board). */
export function memorySizes(node) {
  const b = nodeMcuBoard(node), m = CHIP_MEMORIES[b?.mcu] ?? MEMORIES[b?.id];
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
  if (MEMORIES[b.id].stack && ram.used != null && ram.used <= ram.size && ram.used > 0.75 * ram.size) {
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

/** The data memory's bytes XC16's linker map says ("Total data memory used (bytes): 0x… (1234)"), or null. */
export const xc16Ram = map => { const m = /Total data memory used \(bytes\):\s*(?:0x[0-9a-f]+\s*)?\(?(\d+)\)?/i.exec(String(map || '')); return m ? Number(m[1]) : null; };
