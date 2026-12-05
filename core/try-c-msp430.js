// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of an MSP430 (#7082, #6576 for the LaunchPads; a PIC24's: core/try-c-pic24.js, an STM32's:
// core/try-c-stm32.js): a function of an MSP430 program's .c (its top-level definitions of scalar parameters and result:
// core/try-c.js cFunctions) called with its arguments by a caller generated in place of the program's main()
// (msp430Harness: the watchdog stopped, the function called; the program's own C compiled with -Dmain=__silinx_user_main,
// not run), built by TI's msp430-elf-gcc (@silinx/msp430-gcc: in the page's worker, or the local server's for the MCP),
// its start-up code (crt0) run as on the board. The program runs on the emulated MSP430 (silinx-msp430) to the
// function's entry, then to its return (its stack back above the return address CALL or CALLA pushed): its result
// (msp430-gcc's registers: R12, R13:R12, R15..R12 for a double), the global variables it changed (by their C names, the
// ELF's objects in the RAM), the device's pins it changed, its cycles from its entry to its return, the compiler's
// warnings and the emulator's messages. Isomorphic module.
import { cFunctions, cLines, TYPES } from './try-c.js';
import { elfSymbols } from './elf-dwarf.js';
import { deviceByName } from '../packages/silinx-msp430/src/devices.js';
import { compilerMessages } from './avr-compile.js';

// the most cycles the program runs, to the function's entry and then to its return
const TRY_MSP430_CYCLES = 5e6;
// the caller's file, beside the program's sources
const HARNESS = '__silinx_try.c';
// msp430-gcc's scalar types whose sizes are not the AVR's (TYPES'): a double's 8 bytes
const MSP_TYPES = { double: [8, true, true] };
const typeOf = t => MSP_TYPES[t] ?? TYPES[t];
// the ports' pins (P1.0..P4.7: a device's own, the others it has not, left out)
const PINS = [1, 2, 3, 4].flatMap(p => Array.from({ length: 8 }, (_, b) => `P${p}.${b}`));

// the device's RAM ([first, past the last]: silinx-msp430's description), or null (not an MSP430's)
function msp430Ram(device) {
  let d;
  try { d = deviceByName(device); } catch { return null; }
  const r = d.regions.find(x => x.kind === 'ram');
  return r ? [r.start, r.end + 1] : null;
}

/** The caller of the function `f` (cFunctions') with the arguments `args`, in place of the program's main(). */
export function msp430Harness(f, args) {
  const lit = (p, v) => (typeOf(p.type)[2] ? `(${p.type})(${v})` : `(${p.type})(${Math.trunc(v)}LL)`);
  const call = `${f.name}(${f.params.map((p, i) => lit(p, args[i])).join(', ')})`;
  return ['// Silinx\'s Try it (#7082): the function called by the start-up code\'s main(), the program\'s own not run',
    '#undef main', '#include <msp430.h>', '#include <stdint.h>', '#include <stdbool.h>', f.proto,
    `int main(void) { WDTCTL = WDTPW | WDTHOLD; ${f.ret === 'void' ? `${call};` : `volatile ${f.ret} __silinx_r = ${call}; (void) __silinx_r;`} for (;;) ; }`, ''].join('\n');
}

/** The program `files` (its sources: name → text) built by `gcc` (createMsp430Gcc's) for `device` with the caller
 *  `harness` in place of its main(): { ok, elf, hex, log } or { ok: false, log }. */
export async function buildMsp430Try(gcc, { files, device, harness }) {
  const r = await gcc.build({ files: { ...files, [HARNESS]: harness }, device, extra: ['-Dmain=__silinx_user_main'] });
  return r.ok ? { ok: true, elf: r.elf, hex: r.hex, log: r.log } : { ok: false, log: r.log };
}

// a result's value from R12..R15's bytes (little-endian), as its type says
function resultOf(type, bytes) {
  const [n, signed, float] = typeOf(type);
  if (!n) return null;
  const v = new DataView(Uint8Array.from(bytes).buffer);
  if (float) return n === 8 ? v.getFloat64(0, true) : v.getFloat32(0, true);
  const u = bytes.slice(0, n).reduce((a, x, i) => a + x * 2 ** (8 * i), 0);
  return signed && u >= 2 ** (8 * n - 1) ? u - 2 ** (8 * n) : u;
}

/** The program's C globals (the ELF `elf`'s objects of 1 to 4 bytes in the RAM of `device`): [{ name, addr, size }]. */
export function msp430Globals(elf, device) {
  const [lo, hi] = msp430Ram(device) ?? [0, 0];
  return elfSymbols(elf).filter(s => s.type === 1 && s.size >= 1 && s.size <= 4 && /^[A-Za-z]/.test(s.name) && s.value >= lo && s.value + s.size <= hi)
    .map(s => ({ name: s.name, addr: s.value, size: s.size }));
}

/**
 * The function `fn` of the file `file` (its text `files[file]`; `files` the program's, name → text) of an MSP430
 * `device` ('msp430g2553', 'msp430fr2433') called with `args`; `build({ harness })` builds its program
 * (buildMsp430Try's): { ok, elf, hex, log } or { ok: false, log }. { name, returned, cycles, result, globals: [{ name,
 * before, after }], pins, warnings (the compiler's, as a Build says them: its files the project's, `dir` their folder,
 * the node's 'g2et/'), lines } or { error }.
 */
export async function tryMsp430Function({ build, device, files, file, fn, args = [], maxCycles = TRY_MSP430_CYCLES, dir = '' }) {
  if (!msp430Ram(device)) return { error: `an MSP430's C function is tried on an MSP430 (not ${device})` };
  const fns = cFunctions(files[file] ?? '', file), f = fns.find(x => x.name === fn);
  if (!f) return { error: `no function '${fn}' of scalar parameters in ${file} (its functions: ${fns.map(x => x.name).join(', ') || 'none'})` };
  if (args.length !== f.params.length) return { error: `${fn} takes ${f.params.length} argument(s) (${f.params.map(p => `${p.type} ${p.name}`).join(', ') || 'none'}), not ${args.length}` };
  const r = await build({ harness: msp430Harness(f, args) });
  if (!r.ok) return { error: `its program does not build: ${r.log.trim().split('\n').filter(l => /error/i.test(l)).slice(0, 2).join(' ') || r.log.trim().split('\n').slice(-2).join(' ')}` };
  const sym = elfSymbols(r.elf).find(s => s.type === 2 && s.name === fn);
  if (!sym) return { error: `${fn}: not in its program (inlined or left out by the linker)` };
  const run = await callIn(r.hex, device, sym.value, msp430Globals(r.elf, device), maxCycles);
  if (run.error) return run;
  const { regs, log, ...out } = run, result = run.returned ? resultOf(f.ret, regs) : null;
  // (the compiler's warnings, and the emulator's messages: a write lost, a pin locked…)
  const warnings = [...compilerMessages(r.log ?? '', p => (p in files ? `${dir}${p}` : null)).warnings, ...run.log.map(l => `WARNING: the emulated ${device.toUpperCase()}: ${l}`)];
  return { name: fn, ...out, result, warnings, lines: cLines(f, args, run, result) };
}

// the program (its Intel HEX `hex`) run on the device from its reset to the function's entry (`entry`), then to its
// return: its stack pointer above where it was at the entry (the return address popped, CALL's or CALLA's)
async function callIn(hex, device, entry, globals, maxCycles) {
  const { Msp430, parseHex } = await import('../packages/silinx-msp430/src/index.js');
  const cpu = new Msp430(device.toUpperCase());
  try { cpu.load(parseHex(hex)); } catch (e) { return { error: `its program cannot be run: ${e.message}` }; }
  const stuck = c0 => cpu.cycles - c0 > maxCycles;
  for (const c0 = cpu.cycles; cpu.pc !== entry; cpu.step()) if (stuck(c0) || (cpu.sleeping && !cpu.clockEvents.length)) return { error: `its program did not reach the function within ${maxCycles} cycles` };
  const sp = cpu.sp, bus = cpu.bus;
  const val = g => { let x = 0; for (let k = g.size - 1; k >= 0; k--) x = x * 256 + bus.read8(g.addr + k); return x; };
  const level = p => { try { return cpu.ports.level(p); } catch { return undefined; } };
  const pins0 = Object.fromEntries(PINS.map(p => [p, level(p)]).filter(([, v]) => v !== undefined));
  const g0 = globals.map(val);
  const c0 = cpu.cycles;
  while (cpu.sp <= sp && !stuck(c0) && !(cpu.sleeping && !cpu.clockEvents.length)) cpu.step();
  const pins1 = Object.fromEntries(Object.keys(pins0).map(p => [p, level(p)]));
  const bytes = [12, 13, 14, 15].flatMap(i => [cpu.r[i] & 0xff, (cpu.r[i] >> 8) & 0xff]);
  return {
    returned: cpu.sp > sp, cycles: cpu.cycles - c0, regs: bytes, log: [...cpu.log],
    globals: globals.map((g, i) => ({ name: g.name, before: g0[i], after: val(g) })).filter(x => x.before !== x.after),
    pins: Object.keys(pins0).filter(p => pins0[p] !== pins1[p]).map(p => ({ pin: p, before: pins0[p], after: pins1[p] })),
  };
}
