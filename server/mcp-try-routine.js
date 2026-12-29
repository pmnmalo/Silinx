// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor's routine tried on the MCP server (try_it's, #7785; try_routine's before: #6577, #6592, #6603, #6652, #7081, #7082, #7288, #6541's phase 3): a processor's assembly routine,
// a C function of an Arduino's sketch, of a PIC24's, an STM32's, a Raspberry Pi Pico's, an MSP430's or a PIC32's program, or a MicroPython function, tried as
// the code editor's Try it does (core/try-routine.js tryRoutine, core/try-c.js tryCFunction, core/try-c-pic24.js through
// server/xc16-try.js, core/try-c-stm32.js through server/stm32-try.js (clang in WebAssembly), a Pico's through server/rp2040-try.js, an ESP32-C3's through server/esp32c3-try.js, an MSP430's through
// server/msp430-try.js (msp430-elf-gcc in WebAssembly), a PIC32's through server/pic32-try.js (mipsel-elf-gcc in WebAssembly),
// core/try-python.js tryPythonFunction: the same functions; a sketch built by the local server's avr-gcc,
// server/avr-gcc.js; a PIC24's C by XC16; a .py run on its node here, as the MCP's simulate runs it): its file's node's
// board, its routine by its label and its input registers, or its function and its arguments; its lines and what it
// changed.
import { toolError, projectText } from './mcp-util.js';
import { mcuBoard } from '../core/bench-doc.js';
import { isXc16 } from '../core/xc16-compile.js';
import { isRa4m1, isStm32, isMsp430, isPic32, isRp2040C, isEsp32c3C } from '../core/bench-plan.js';
import { relInNode } from '../core/bench-layout.js';
import { tryRoutine, TRY_CYCLES } from '../core/try-routine.js';
import { TRY_PY_MS } from '../core/try-python.js';

// the processor node whose folder holds `file` (the project's System's), or the tool's error
async function nodeOf(name, file) {
  const { projectSystemOf } = await import('./bench-plan.js');
  let model;
  try { ({ model } = await projectSystemOf(name)); } catch (e) { throw toolError(e.message); }
  const n = model.nodes.find(x => mcuBoard(x.board) && relInNode(file, x.id) != null);
  if (!n) throw toolError(`file: ${file} is in no processor's folder of the project '${name}'`);
  return n;
}

// a C function of the node's sketch (its folder's files) tried: built by the local server's avr-gcc, Silinx's in
// WebAssembly, in its sandbox: an untrusted project's too, as its Build and the bench's run build it (#7946, #9167)
async function tryC(name, n, file, fn, args, maxCycles) {
  const P = await import('./projects.js');
  const { nodeSketch } = await import('../core/avr-compile.js');
  const sketch = nodeSketch(n, await P.fileTree(name));
  if (sketch.error) throw toolError(sketch.error);
  const files = {};
  for (const f of sketch.sources) files[relInNode(f, n.id)] = await P.readFile(name, f);
  const { serverAvrGcc } = await import('./avr-gcc.js');
  const { buildTryProgram } = await import('../core/try-c-build.js');
  const { tryCFunction } = await import('../core/try-c.js');
  const gcc = await serverAvrGcc({ log: () => {} });
  const r = await tryCFunction({ build: o => buildTryProgram(gcc, o), board: n.board, files, main: relInNode(sketch.main, n.id), file: relInNode(file, n.id), fn, args, maxCycles });
  if (r.error) throw toolError(r.error);
  const { lines, ...data } = r;
  return { text: lines.join('\n'), data: { project: name, file, node: n.id, ...data } };
}

// a C function of a PIC24 node's file tried (#6652): built by XC16 where Compile Firmware finds it; Microchip's of this
// computer a trusted project's only, Silinx's in WebAssembly any project's (#7946, #9167)
async function tryPic24C(name, file, fn, args, maxCycles) {
  const { tryPic24 } = await import('./xc16-try.js');
  let r;
  try { r = await tryPic24(name, { file, fn, args, maxCycles }); } catch (e) { throw toolError(e.message); }
  if (r.error) throw toolError(r.error);
  const { lines, ...data } = r;
  return { text: [...lines, ...r.warnings].join('\n'), data: { project: name, file, ...data } };
}

// a C function or an assembly routine (#7288) of an STM32 node's file tried (#7081): built by clang in WebAssembly here, as
// the browser's Try it builds it
async function tryStm32(name, file, routine, args, regs, maxCycles) {
  const m = await import('./stm32-try.js');
  let r;
  try { r = /\.c$/i.test(file) ? await m.tryStm32(name, { file, fn: routine, args, maxCycles }) : await m.tryStm32Asm(name, { file, routine, regs, maxCycles }); } catch (e) { throw toolError(e.message); }
  if (r.error) throw toolError(r.error);
  const { lines, ...data } = r;
  return { text: [...lines, ...r.warnings].join('\n'), data: { project: name, file, ...data } };
}

// a C function of a Raspberry Pi Pico's program (#9231) or an ESP32-C3's (#9232) tried, as an STM32's; its assembly's
// routines not yet
async function tryPicoC(name, n, file, fn, args, maxCycles) {
  let r;
  try { r = await (isEsp32c3C(n) ? (await import('./esp32c3-try.js')).tryEsp32c3 : (await import('./rp2040-try.js')).tryRp2040)(name, { file, fn, args, maxCycles }); } catch (e) { throw toolError(e.message); }
  if (r.error) throw toolError(r.error);
  const { lines, ...data } = r;
  return { text: [...lines, ...r.warnings].join('\n'), data: { project: name, file, ...data } };
}

// a PIC32's C function tried (#11103): built by GNU GCC in WebAssembly here, as the browser's Try it builds it
async function tryPic32C(name, file, fn, args, maxCycles) {
  let r;
  try { r = await (await import('./pic32-try.js')).tryPic32(name, { file, fn, args, maxCycles }); } catch (e) { throw toolError(e.message); }
  if (r.error) throw toolError(r.error);
  const { lines, ...data } = r;
  return { text: [...lines, ...r.warnings].join('\n'), data: { project: name, file, ...data } };
}

// an MSP430's C function or assembly routine tried (#7082): built by msp430-elf-gcc in WebAssembly here, as the browser's
// Try it builds it
async function tryMsp430(name, file, routine, args, regs, maxCycles) {
  const m = await import('./msp430-try.js');
  let r;
  try { r = /\.c$/i.test(file) ? await m.tryMsp430(name, { file, fn: routine, args, maxCycles }) : await m.tryMsp430Asm(name, { file, routine, regs, maxCycles }); } catch (e) { throw toolError(e.message); }
  if (r.error) throw toolError(r.error);
  const { lines, ...data } = r;
  return { text: [...lines, ...r.warnings].join('\n'), data: { project: name, file, ...data } };
}

// a MicroPython function of the node's file tried: its node alone run here (an ESP32's MicroPython in a Worker, a Pico's
// rp2040js, a micro:bit's the ESP32's engine, #6576), its folder's files on its file system
async function tryPy(name, n, file, fn, args, ms) {
  const P = await import('./projects.js');
  const { projectSystemOf } = await import('./bench-plan.js');
  await import('./rp2040-firmware.js');   // (a Pico's firmware, the local server's copy, #5494)
  await import('./esp32-spawn.js');   // (an ESP32's MicroPython in a Node Worker, #5495)
  const { tryPythonFunction, runHere } = await import('../core/try-python.js');
  const files = {};
  for (const f of (await P.fileTree(name)).filter(p => relInNode(p, n.id) != null && !/\/$/.test(p))) files[f] = await P.readFile(name, f).catch(() => '');
  const { model } = await projectSystemOf(name);
  const r = await tryPythonFunction({ run: runHere, sys: model, node: n, files, file, fn, args: args.map(String), ms });
  if (r.error) throw toolError(r.error);
  const { lines, ...data } = r;
  return { text: lines.join('\n'), data: { project: name, file, node: n.id, ...data }, untrusted: 'what its program printed and its values\' text' };
}

/** A routine or a function of a processor's program `file` of the project `name` tried (try_it's `file` with its `routine`,
 *  server/mcp-try-it.js, #7785; try_routine's before), as the code editor's Try it calls it; the tool's result. */
export async function tryProgram(name, { file, routine, registers = {}, arguments: args = [], max_cycles: maxCycles = TRY_CYCLES, max_ms: maxMs = TRY_PY_MS }) {
  if (!Number.isInteger(maxCycles) || maxCycles < 1 || maxCycles > 1e8) throw toolError('max_cycles: from 1 to 100000000');
  if (!registers || typeof registers !== 'object' || Array.isArray(registers)) throw toolError('registers: { name: value }');
  if (!Number.isInteger(maxMs) || maxMs < 1 || maxMs > 10000) throw toolError('max_ms: from 1 to 10000');
  const py = /\.py$/i.test(file);
  if (!Array.isArray(args) || !args.every(a => Number.isFinite(a) || (py && typeof a === 'string'))) throw toolError(py ? 'arguments: a list of numbers or Python\'s texts' : 'arguments: a list of numbers');
  const n = await nodeOf(name, file);
  if (py) return tryPy(name, n, file, routine, args, maxMs);
  if (isRp2040C(n) || isEsp32c3C(n)) return tryPicoC(name, n, file, routine, args, maxCycles);
  if (/\.c$/i.test(file) && isPic32(n)) return tryPic32C(name, file, routine, args, maxCycles);
  if (/\.c$/i.test(file) && isXc16(n)) return tryPic24C(name, file, routine, args, maxCycles);
  if (isStm32(n) || isRa4m1(n)) return tryStm32(name, file, routine, args, registers, maxCycles);
  if (isMsp430(n)) return tryMsp430(name, file, routine, args, registers, maxCycles);
  if (/\.(ino|c|cpp|cc|cxx)$/i.test(file)) return tryC(name, n, file, routine, args, maxCycles);
  const source = await projectText(name, file, `no file '${file}' in the project '${name}'`);
  const r = await tryRoutine({ board: n.board, source, file, label: routine, regs: registers, maxCycles });
  if (r.error) throw toolError(r.error);
  const { lines, ...data } = r;
  return { text: lines.join('\n'), data: { project: name, file, node: n.id, ...data } };
}
