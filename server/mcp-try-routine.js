// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's try_routine (#6577, #6592, #6603, #6652, #7081, #7082, #7288, #6541's phase 3): a processor's assembly routine,
// a C function of an Arduino's sketch, of a PIC24's, an STM32's or an MSP430's program, or a MicroPython function, tried as
// the code editor's Try it does (core/try-routine.js tryRoutine, core/try-c.js tryCFunction, core/try-c-pic24.js through
// server/xc16-try.js, core/try-c-stm32.js through server/stm32-try.js (clang in WebAssembly), an MSP430's through
// server/msp430-try.js (msp430-elf-gcc in WebAssembly),
// core/try-python.js tryPythonFunction: the same functions; a sketch built by the local server's avr-gcc,
// server/avr-gcc.js; a PIC24's C by XC16; a .py run on its node here, as the MCP's simulate runs it): its file's node's
// board, its routine by its label and its input registers, or its function and its arguments; its lines and what it
// changed.
import { toolError, projectText, PROJECT, STR } from './mcp-util.js';
import { mcuBoard } from '../core/system-doc.js';
import { isPic24 } from '../core/xc16-compile.js';
import { isStm32, isMsp430 } from '../core/system-plan.js';
import { relInNode } from '../core/system-layout.js';
import { tryRoutine, TRY_CYCLES } from '../core/try-routine.js';
import { TRY_PY_MS } from '../core/try-python.js';

// the file the node `id`'s Try it calls a routine or a function of (core/node-try.js nodeTry, the bench's node Try it,
// #6651): its program; an FPGA's or a circuit's Try it is its drawing's, simulate_drawing's (said)
async function nodeFile(name, id) {
  const { projectSystemOf } = await import('./system-plan.js');
  const P = await import('./projects.js');
  const { nodeTry, tryDrawingFiles } = await import('../core/node-try.js');
  let model;
  try { ({ model } = await projectSystemOf(name)); } catch (e) { throw toolError(e.message); }
  const n = model.nodes.find(x => x.id === id);
  if (!n) throw toolError(`node: no node '${id}' in the project '${name}' (${model.nodes.map(x => x.id).join(', ') || 'none'})`);
  const files = await P.fileTree(name), texts = {};
  for (const f of tryDrawingFiles(files, n)) texts[f] = await P.readFile(name, f).catch(() => '');
  const t = nodeTry(n, files, texts);
  if (t.error) throw toolError(t.error);
  if (t.how === 'drawing') throw toolError(`node ${id}: its Try it is its drawing's live simulation: simulate_drawing file ${t.file}`);
  return t.file;
}

// the processor node whose folder holds `file` (the project's System's), or the tool's error
async function nodeOf(name, file) {
  const { projectSystemOf } = await import('./system-plan.js');
  let model;
  try { ({ model } = await projectSystemOf(name)); } catch (e) { throw toolError(e.message); }
  const n = model.nodes.find(x => mcuBoard(x.board) && relInNode(file, x.id) != null);
  if (!n) throw toolError(`file: ${file} is in no processor node's folder of the project '${name}'`);
  return n;
}

// a C function of the node's sketch (its folder's files) tried: built by the local server's avr-gcc, a trusted project's
async function tryC(name, n, file, fn, args, maxCycles) {
  const P = await import('./projects.js');
  const { isTrusted, untrustedMessage } = await import('../core/trust.js');
  const pj = await P.readProject(name);
  if (!isTrusted(pj)) throw toolError(untrustedMessage(name, 'avr-gcc', pj));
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

// a C function of a PIC24 node's file tried (#6652): built by XC16 where Compile Firmware finds it, a trusted project's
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
  const { projectSystemOf } = await import('./system-plan.js');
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

export const TRY_TOOLS = [
  {
    name: 'try_routine', title: 'Try it an assembly routine',
    description: 'Try it, as the code editor\'s Try it: a routine of a processor\'s assembly program (an Arduino\'s .asm, a PIC24\'s .s / .asm, an MSP430\'s or an STM32\'s .s) with its input registers, a C function of an Arduino\'s sketch (.ino, .c, .cpp), a PIC24\'s (.c, by XC16 where Compile Firmware finds it), an STM32\'s or an MSP430\'s program (.c, by clang or msp430-elf-gcc here) or a MicroPython function of a Pico\'s, an ESP32\'s or a micro:bit\'s .py with its arguments, called on the emulated CPU (a .py: on its node) until it returns; its result or registers and flags, the memory or globals and the pins it changed, its cycles (a .py: what it printed, its time). node: a bench node\'s program tried (no file needed).',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, file: STR('The program\'s file: an assembly program, a C or C++ source or a MicroPython .py (its node\'s folder\'s); none: its node\'s program.'), node: STR('A node of the bench, tried alone: its program (as the Design pane\'s node row\'s Try it); an FPGA\'s or a circuit\'s Try it is its drawing\'s, simulate_drawing\'s.'), routine: STR('Its label, or the function\'s name.'),
      arguments: { type: 'array', items: { type: ['number', 'string'] }, description: 'A C function\'s arguments (numbers), a MicroPython function\'s (each Python\'s text: "[1, 2]", "\'a\'", or a number).' },
      registers: { type: 'object', description: 'Its input registers: { r24: 200 } (an AVR\'s r0..r31), { W0: 5 } (a PIC24\'s W0..W14), { R12: 5 } (an MSP430\'s R4..R15), { r0: 5 } (an STM32\'s r0..r12).' },
      max_cycles: { type: 'integer', description: `The most cycles it runs (default ${TRY_CYCLES}).` },
      max_ms: { type: 'integer', description: `A MicroPython function's: the most milliseconds of its node's time it runs (default ${TRY_PY_MS}).` },
    }, required: ['project', 'routine'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, file, node, routine, registers = {}, arguments: args = [], max_cycles: maxCycles = TRY_CYCLES, max_ms: maxMs = TRY_PY_MS }) {
      if (!Number.isInteger(maxCycles) || maxCycles < 1 || maxCycles > 1e8) throw toolError('max_cycles: from 1 to 100000000');
      if (!registers || typeof registers !== 'object' || Array.isArray(registers)) throw toolError('registers: { name: value }');
      if (!Number.isInteger(maxMs) || maxMs < 1 || maxMs > 10000) throw toolError('max_ms: from 1 to 10000');
      if (file === undefined && node === undefined) throw toolError('file or node: the program\'s file, or the node whose program is tried');
      file ??= await nodeFile(name, node);
      const py = /\.py$/i.test(file);
      if (!Array.isArray(args) || !args.every(a => Number.isFinite(a) || (py && typeof a === 'string'))) throw toolError(py ? 'arguments: a list of numbers or Python\'s texts' : 'arguments: a list of numbers');
      const n = await nodeOf(name, file);
      if (node !== undefined && n.id !== node) throw toolError(`file: ${file} is node ${n.id}'s, not node ${node}'s`);
      if (py) return tryPy(name, n, file, routine, args, maxMs);
      if (/\.c$/i.test(file) && isPic24(n)) return tryPic24C(name, file, routine, args, maxCycles);
      if (isStm32(n)) return tryStm32(name, file, routine, args, registers, maxCycles);
      if (isMsp430(n)) return tryMsp430(name, file, routine, args, registers, maxCycles);
      if (/\.(ino|c|cpp|cc|cxx)$/i.test(file)) return tryC(name, n, file, routine, args, maxCycles);
      const source = await projectText(name, file, `no file '${file}' in the project '${name}'`);
      const r = await tryRoutine({ board: n.board, source, file, label: routine, regs: registers, maxCycles });
      if (r.error) throw toolError(r.error);
      const { lines, ...data } = r;
      return { text: lines.join('\n'), data: { project: name, file, node: n.id, ...data } };
    },
  },
];
