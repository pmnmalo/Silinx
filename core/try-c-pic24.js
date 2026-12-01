// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of a PIC24 (#6652, #6541's phase 3 for XC16's C; an Arduino's: core/try-c.js): a function of a
// PIC24 node's .c (its top-level definitions of scalar parameters and result, as an Arduino's: core/try-c.js cFunctions)
// called with its arguments by a caller generated in place of the program's main() (pic24Harness; the node's own C
// compiled with -Dmain=__silinx_user_main, not run: core/xc16-compile.js xc16TryCommands), the program built by XC16
// where it runs (the local server's or the ISE machine's: server/xc16-try.js), XC16's start-up code run as on the board.
// The program runs on the emulated PIC24 (silinx-pic24, as core/try-routine.js's routines) to the function's entry, then
// to its return (its return address, the CALL's, from its stack): its result (XC16's registers: W0, W1:W0), the global
// variables it changed (by their C names, the ELF's symbols of its data sections), the board's pins it changed, its
// cycles from its entry to its return. The code editor's Try it (web/js/try-routine-ui.js) and the MCP's try_routine say
// the same lines (core/try-c.js cLines). Isomorphic module, no DOM.
import { cFunctions, cLines, TYPES } from './try-c.js';
import { mcuBoard } from './system-doc.js';
import { isPic24 } from './xc16-compile.js';
import { elfSections, elfSymbols } from './elf-dwarf.js';

/** The most cycles the program runs, to the function's entry and then to its return. */
export const TRY_PIC24_CYCLES = 5e6;
/** The caller's file, beside the node's sources (its messages said by this name). */
export const TRY_HARNESS = '__silinx_try.c';
// the data memory (its SFRs below 0x800, its RAM to 0x87FF): a global's address
const RAM = [0x800, 0x87ff];
// a section of data memory (XC16's .bss, .nbss, .data, .ndata, .pbss…), not of program memory
const DATA_SECTION = /^\.[a-z]?(bss|data)\b/;

/** The caller of the function `f` (cFunctions') with the arguments `args`, in place of the program's main(). */
export function pic24Harness(f, args) {
  const lit = (p, v) => (TYPES[p.type][2] ? `(${p.type})(${v})` : `(${p.type})(${Math.trunc(v)}L)`);
  const call = `${f.name}(${f.params.map((p, i) => lit(p, args[i])).join(', ')})`;
  return ['// Silinx\'s Try it (#6652): the function called by XC16\'s start-up code\'s main(), the program\'s own not run',
    '#include <stdint.h>', '#include <stdbool.h>', f.proto,
    `int main(void) { ${f.ret === 'void' ? `${call};` : `volatile ${f.ret} __silinx_r = ${call}; (void) __silinx_r;`} for (;;) ; }`, ''].join('\n');
}

// a result's value from W0 and W1's bytes (little-endian), as its type says
function resultOf(type, bytes) {
  const [n, signed, float] = TYPES[type];
  if (!n) return null;
  if (float) return new DataView(Uint8Array.from(bytes).buffer).getFloat32(0, true);
  const u = bytes.slice(0, n).reduce((a, x, i) => a + x * 2 ** (8 * i), 0);
  return signed && u >= 2 ** (8 * n - 1) ? u - 2 ** (8 * n) : u;
}

/** The program's C globals (the ELF `elf`'s objects of 1 to 4 bytes in data memory): [{ name (its C name), addr, size }]. */
export function pic24Globals(elf) {
  const secs = elfSections(elf);
  return elfSymbols(elf).filter(s => s.type === 1 && s.size >= 1 && s.size <= 4 && DATA_SECTION.test(secs[s.section]?.name ?? '')
    && /^_[A-Za-z]/.test(s.name) && s.value >= RAM[0] && s.value + s.size - 1 <= RAM[1])
    .map(s => ({ name: s.name.slice(1), addr: s.value, size: s.size }));
}

/**
 * The function `fn` of the PIC24's file `file` (its text `files[file]`; `files` its node's, name → text) of the board
 * `board` called with `args`; `build({ harness })` builds its program (server/xc16-try.js, where XC16 is): { ok, elf (its
 * bytes), hex (its Intel HEX), log (its ERROR and WARNING lines) } or { ok: false, log }. { name, returned, cycles,
 * result, globals: [{ name, before, after }], pins, warnings (XC16's), lines } or { error }.
 */
export async function tryPic24Function({ build, board, files, file, fn, args = [], maxCycles = TRY_PIC24_CYCLES }) {
  const b = mcuBoard(board);
  if (!isPic24({ board })) return { error: `a PIC24's C function is tried on a PIC24's node (not ${board})` };
  const fns = cFunctions(files[file] ?? '', file), f = fns.find(x => x.name === fn);
  if (!f) return { error: `no function '${fn}' of scalar parameters in ${file} (its functions: ${fns.map(x => x.name).join(', ') || 'none'})` };
  if (args.length !== f.params.length) return { error: `${fn} takes ${f.params.length} argument(s) (${f.params.map(p => `${p.type} ${p.name}`).join(', ') || 'none'}), not ${args.length}` };
  const r = await build({ harness: pic24Harness(f, args) });
  if (!r.ok) return { error: `its program does not build: ${r.log.trim().split('\n').filter(l => /error/i.test(l)).slice(0, 2).join(' ') || r.log.trim().split('\n').slice(-2).join(' ')}` };
  // (a C function's symbol: its name with XC16's underscore)
  const sym = elfSymbols(r.elf).find(s => s.type === 2 && s.name === `_${fn}`);
  if (!sym) return { error: `${fn}: not in its program (inlined or left out by the linker)` };
  const run = await callIn(r.hex, b, sym.value, pic24Globals(r.elf), maxCycles);
  if (run.error) return run;
  const { w, ...out } = run, result = run.returned ? resultOf(f.ret, w) : null;
  // (XC16's warnings on its program, as Compile Firmware's lines)
  const warnings = String(r.log ?? '').split('\n').filter(l => /^WARNING:/.test(l));
  return { name: fn, ...out, result, warnings, lines: cLines(f, args, run, result) };
}

// the program (its .hex `hex`) run on the board's PIC24 from its reset to the function's entry (program address
// `entry`), then to its return
async function callIn(hex, b, entry, globals, maxCycles) {
  const { Pic24Node, Explorer1632 } = await import('../packages/silinx-pic24/src/index.js');
  let node;
  try { node = new Pic24Node({ hex, primaryHz: 8e6 }); } catch (e) { return { error: `its program cannot be run: ${e.message}` }; }
  const ports = new Explorer1632(node.device) && node.device.ports;
  const cpu = node.cpu, m = cpu.mem;
  for (const c0 = cpu.cycles; cpu.pc !== entry; cpu.step()) if (cpu.cycles - c0 > maxCycles) return { error: `its program did not reach the function within ${maxCycles} cycles` };
  // (a CALL's return address: PC<15:0>, then PC<22:16>, below W15)
  const sp = m[15], ret = m[(sp - 4) >> 1] | ((m[(sp - 2) >> 1] & 0x7f) << 16);
  const byte = a => (m[a >> 1] >> ((a & 1) * 8)) & 0xff;
  const val = g => { let x = 0; for (let k = g.size - 1; k >= 0; k--) x = x * 256 + byte(g.addr + k); return x; };
  const level = p => { try { return ports.level(p); } catch { return undefined; } };
  const pins0 = Object.fromEntries(b.pins.map(p => [p, level(p)]));
  const g0 = globals.map(val);
  const c0 = cpu.cycles;
  while (cpu.pc !== ret && cpu.cycles - c0 < maxCycles) cpu.step();
  const pins1 = Object.fromEntries(b.pins.map(p => [p, level(p)]));
  return {
    returned: cpu.pc === ret, cycles: cpu.cycles - c0, w: [byte(0), byte(1), byte(2), byte(3)],
    globals: globals.map((g, i) => ({ name: g.name, before: g0[i], after: val(g) })).filter(x => x.before !== x.after),
    pins: Object.keys(pins0).filter(p => pins0[p] !== undefined && pins0[p] !== pins1[p]).map(p => ({ pin: p, before: pins0[p], after: pins1[p] })),
  };
}
