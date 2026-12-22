// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of an STM32 (#7081, #6576 for the Cortex-M boards; a PIC24's: core/try-c-pic24.js): a function of an
// STM32 node's .c (its top-level definitions of scalar parameters and result: core/try-c.js cFunctions) called with its
// arguments by a caller generated in place of the program's main() (stm32Harness; the node's own C compiled with
// -Dmain=__silinx_user_main, not run), the program built as Build builds the node by clang (core/stm32-clang.js: in the
// page's worker, or in Node for the MCP), Silinx's start-up code run as on the board. The program runs on the emulated
// STM32 (silinx-cortexm, core/bench-sim-stm32.js) to the function's entry, then to its return (LR's return address):
// its result (AAPCS, soft float: r0, r1:r0 for a double), the global variables it changed (by their C names, the ELF's
// objects in the SRAM), the board's pins it changed, its cycles from its entry to its return. The code editor's Try it
// (web/js/try-routine-ui.js) and the MCP's try_it say the same lines (core/try-c.js cLines). A Raspberry Pi Pico's C
// function's (#9231, core/try-c-rp2040.js) is built (buildArmTry) and read (tryArmFunction) here too. Isomorphic module.
import { cFunctions, cLines, TYPES } from './try-c.js';
import { mcuBoard } from './bench-doc.js';
import { elfSymbols } from './elf-dwarf.js';
import { stm32Program } from './stm32-compile.js';
import { stm32ClangBuild } from './stm32-clang.js';

/** The most cycles the program runs, to the function's entry and then to its return. */
export const TRY_STM32_CYCLES = 5e6;
// the caller's file, beside the node's sources (its messages said by this name)
const TRY_STM32_HARNESS = '__silinx_try.c';
// the SRAM's base, every STM32's
const SRAM_BASE = 0x20000000;
// a Cortex-M's scalar types whose sizes are not the AVR's (TYPES'): an int's 4 bytes, a double's 8
const ARM_TYPES = { int: [4, true], 'signed int': [4, true], 'unsigned int': [4, false], unsigned: [4, false], double: [8, true, true] };
const typeOf = t => ARM_TYPES[t] ?? TYPES[t];

/** Whether the board `board` is an STM32's. */
export const isStm32Board = board => mcuBoard(board)?.build === 'stm32';

/** The caller of the function `f` (cFunctions') with the arguments `args`, in place of the program's main(). */
export function stm32Harness(f, args) {
  const lit = (p, v) => (typeOf(p.type)[2] ? `(${p.type})(${v})` : `(${p.type})(${Math.trunc(v)}LL)`);
  const call = `${f.name}(${f.params.map((p, i) => lit(p, args[i])).join(', ')})`;
  return ['// Silinx\'s Try it (#7081): the function called by the start-up code\'s main(), the program\'s own not run',
    '#include <stdint.h>', '#include <stdbool.h>', f.proto,
    `int main(void) { ${f.ret === 'void' ? `${call};` : `volatile ${f.ret} __silinx_r = ${call}; (void) __silinx_r;`} for (;;) ; }`, ''].join('\n');
}

/**
 * The node `node`'s program (`sources`: its project paths, nodeStm32's; `read(path)` a source's text) built by clang with
 * the caller `harness` in place of its main(): `run(tool, args, tree)` clang's or ld.lld's step (stm32ClangBuild's
 * runner). { ok, elf, log (its ERROR and WARNING lines) } or { ok: false, log }.
 */
export const buildStm32Try = (node, { part, sources }, read, run, harness) =>
  buildArmTry(node, all => stm32Program(part, all, { dir: node.id, name: node.id }), sources, read, run, harness);

/** As buildStm32Try, of the program `program(sources)` makes (stm32Program's, rp2040Program's) with the caller's file. */
export async function buildArmTry(node, program, sources, read, run, harness) {
  const h = `${node.id}/${TRY_STM32_HARNESS}`;
  const prog = program([...sources.filter(f => f !== h), h]);
  if (prog.error) return { ok: false, log: `ERROR: ${prog.error}` };
  const texts = Object.fromEntries(await Promise.all(prog.sources.filter(f => f !== h).map(async f => [f, await read(f)])));
  texts[h] = harness;
  // (the node's own C: its main() renamed, the caller's the program's)
  const own = (tool, args) => tool === 'clang' && args.some(a => /^src\/.*\.c$/.test(a) && a !== `src/${TRY_STM32_HARNESS}`);
  const r = await stm32ClangBuild(prog, texts, (tool, args, tree) => run(tool, own(tool, args) ? [...args, '-Dmain=__silinx_user_main'] : args, tree));
  const log = [...r.errors, ...r.warnings].join('\n');
  return r.elf && !r.errors.length ? { ok: true, elf: r.elf, log } : { ok: false, log };
}

// a result's value from r0 and r1's bytes (little-endian), as its type says
function resultOf(type, bytes) {
  const [n, signed, float] = typeOf(type);
  if (!n) return null;
  const v = new DataView(Uint8Array.from(bytes).buffer);
  if (float) return n === 8 ? v.getFloat64(0, true) : v.getFloat32(0, true);
  const u = bytes.slice(0, n).reduce((a, x, i) => a + x * 2 ** (8 * i), 0);
  return signed && u >= 2 ** (8 * n - 1) ? u - 2 ** (8 * n) : u;
}

/** The program's C globals (the ELF `elf`'s objects of 1 to 4 bytes in the SRAM of `sram` bytes at `base`, an STM32's
 *  unless given): [{ name, addr, size }]. */
export function stm32Globals(elf, sram, base = SRAM_BASE) {
  return elfSymbols(elf).filter(s => s.type === 1 && s.size >= 1 && s.size <= 4 && /^[A-Za-z]/.test(s.name) && s.value >= base && s.value + s.size <= base + sram)
    .map(s => ({ name: s.name, addr: s.value, size: s.size }));
}

/**
 * The function `fn` of the STM32's file `file` (its text `files[file]`; `files` its node's, name → text) of the board
 * `board` called with `args`; `build({ harness })` builds its program (buildStm32Try's, where clang runs): { ok, elf, log }
 * or { ok: false, log }. { name, returned, cycles, result, globals: [{ name, before, after }], pins, warnings (the
 * compiler's), lines } or { error }.
 */
export async function tryStm32Function({ build, board, files, file, fn, args = [], maxCycles = TRY_STM32_CYCLES }) {
  const b = mcuBoard(board);
  if (!isStm32Board(board)) return { error: `an STM32's C function is tried on an STM32's node (not ${board})` };
  return tryArmFunction({ build, files, file, fn, args, call: (elf, entry) => callIn(elf, b, entry, maxCycles) });
}

/** As tryStm32Function, the program run by `call(elf, entry)` (callIn's result). */
export async function tryArmFunction({ build, files, file, fn, args, call }) {
  const fns = cFunctions(files[file] ?? '', file), f = fns.find(x => x.name === fn);
  if (!f) return { error: `no function '${fn}' of scalar parameters in ${file} (its functions: ${fns.map(x => x.name).join(', ') || 'none'})` };
  if (args.length !== f.params.length) return { error: `${fn} takes ${f.params.length} argument(s) (${f.params.map(p => `${p.type} ${p.name}`).join(', ') || 'none'}), not ${args.length}` };
  const r = await build({ harness: stm32Harness(f, args) });
  if (!r.ok) return { error: `its program does not build: ${r.log.trim().split('\n').filter(l => /error/i.test(l)).slice(0, 2).join(' ') || r.log.trim().split('\n').slice(-2).join(' ')}` };
  const sym = elfSymbols(r.elf).find(s => s.type === 2 && s.name === fn);
  if (!sym) return { error: `${fn}: not in its program (inlined or left out by the linker)` };
  const run = await call(r.elf, (sym.value & ~1) >>> 0);
  if (run.error) return run;
  const { r01, ...out } = run, result = run.returned ? resultOf(f.ret, r01) : null;
  const warnings = String(r.log ?? '').split('\n').filter(l => /^WARNING:/.test(l));
  return { name: fn, ...out, result, warnings, lines: cLines(f, args, run, result) };
}

// the program (its ELF `elf`) run on the board's STM32 from its reset to the function's entry (`entry`, its Thumb bit
// clear), then to its return (LR's address then)
async function callIn(elf, b, entry, maxCycles) {
  const { Stm32Board } = await import('./bench-sim-stm32.js');
  const board = new Stm32Board({ part: b.chip, hse: b.hse, firmware: { name: 'try.elf', data: elf } });
  if (board.finished) return { error: board.log[0]?.text ?? 'its program cannot be run' };
  const cpu = board.node.cpu, bus = cpu.bus;
  const stuck = c0 => cpu.lockup || cpu.halted || cpu.cycles - c0 > maxCycles;
  for (const c0 = cpu.cycles; cpu.pc !== entry; cpu.step(64)) if (stuck(c0)) return { error: `its program did not reach the function within ${maxCycles} cycles` };
  const ret = (cpu.r[14] & ~1) >>> 0;
  const globals = stm32Globals(elf, board.sram);
  const val = g => { let x = 0; for (let k = g.size - 1; k >= 0; k--) x = x * 256 + bus.read(g.addr + k, 1); return x; };
  const level = p => { try { return board.value(p); } catch { return undefined; } };
  const pins0 = Object.fromEntries(b.pins.map(p => [p, level(p)]));
  const g0 = globals.map(val);
  const c0 = cpu.cycles;
  while (cpu.pc !== ret && !stuck(c0)) cpu.step(64);
  const pins1 = Object.fromEntries(b.pins.map(p => [p, level(p)]));
  const bytes = w => [0, 8, 16, 24].map(s => (w >>> s) & 0xff);
  return {
    returned: cpu.pc === ret, cycles: cpu.cycles - c0, r01: [...bytes(cpu.r[0]), ...bytes(cpu.r[1])],
    globals: globals.map((g, i) => ({ name: g.name, before: g0[i], after: val(g) })).filter(x => x.before !== x.after),
    pins: Object.keys(pins0).filter(p => pins0[p] !== undefined && pins0[p] !== pins1[p]).map(p => ({ pin: p, before: pins0[p], after: pins1[p] })),
  };
}
