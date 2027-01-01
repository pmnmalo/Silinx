// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of a PIC32 (#11103), as an STM32's (core/try-c-stm32.js): a function of its .c called with its
// arguments by a caller in place of the program's main() (its own compiled with -Dmain=__silinx_user_main, not run), the
// program built as its Build builds it by @silinx/mips-gcc, Silinx's start-up code run as on the board. It runs on the
// emulated PIC32MX (silinx-pic24/pic32) to the function's entry, then to its return (ra's address then): its result (o32,
// soft float: v0, v1:v0 for a double), the global variables it changed (by their C names, the ELF's objects in the RAM), the
// pins it changed, its cycles, the compiler's warnings and the emulator's messages. The code editor's Try it and the MCP's
// try_it say the same lines. Isomorphic module.
import { compilerMessages } from './avr-compile.js';
import { stm32Globals, tryArmFunction, TRY_STM32_CYCLES } from './try-c-stm32.js';

// the caller's file, beside the program's sources
const HARNESS = '__silinx_try.c';

// a .s with the program's main (an assembly program's, #12186): -Dmain= renames a .c's and a .S's, not its, which no preprocessor reads
// (its strings and comments left as they are)
const withoutMain = text => text.replace(/"(?:[^"\\\n]|\\.)*"|\/\*[^]*?\*\/|#.*|(?<![\w.$])main(?![\w.$])/g, t => (t === 'main' ? '__silinx_user_main' : t));

/** The program `files` (its sources: name → text) built by `gcc` (createMipsGcc's) for `device` with the caller `harness` in
 *  place of its main(), its messages by the files of `dir` (the node's 'pic32/'): { ok, elf, hex, log } or { ok: false, log }. */
export async function buildPic32Try(gcc, { files, device, harness, dir = '' }) {
  const own = Object.fromEntries(Object.entries(files).map(([f, t]) => [f, /\.s$/.test(f) ? withoutMain(t) : t]));
  const r = await gcc.build({ files: { ...own, [HARNESS]: `#undef main\n${harness}` }, device, extra: ['-Dmain=__silinx_user_main'] });
  const { errors, warnings } = compilerMessages(r.log ?? '', p => (p in files ? `${dir}${p}` : null));
  return r.ok ? { ok: true, elf: r.elf, hex: r.hex, log: warnings.join('\n') } : { ok: false, log: errors.join('\n') || r.log };
}

/** The function `fn` of the PIC32's C file `file` (its text `files[file]`) called with `args`; `build({ harness })` builds its
 *  program (buildPic32Try's): tryStm32Function's result. */
export async function tryPic32Function({ build, files, file, fn, args = [], maxCycles = TRY_STM32_CYCLES }) {
  let hex = '', said = [];
  const r = await tryArmFunction({
    files, file, fn, args,
    build: async o => { const made = await build(o); hex = made.hex; return made; },
    call: async (elf, entry) => { const { log, ...run } = await callIn(elf, hex, entry, maxCycles); said = log ?? []; return run; },
  });
  return r.error ? r : { ...r, warnings: [...r.warnings, ...said.map(m => `WARNING: the emulated PIC32MX360F512L: ${m}`)] };
}

// the program (its ELF `elf`, its Intel HEX `hex`) run from its reset to the function's entry, then to its return
async function callIn(elf, hex, entry, maxCycles) {
  const { Pic32Mcu } = await import('../packages/silinx-pic24/src/pic32/index.js');
  const { cpu, ports, bus, device } = new Pic32Mcu(hex);
  // (its handler failing goes no further; a WAIT that nothing ends, no further than the limit)
  const to = pc => { const c0 = cpu.cycles; while (cpu.pc >>> 0 !== pc && cpu.cycles - c0 <= maxCycles && !cpu.log.some(m => m.kind === 'error')) cpu.step(c0 + maxCycles + 1 - cpu.cycles); return cpu.pc >>> 0 === pc; };
  if (!to(entry)) return { error: `its program did not reach the function within ${maxCycles} cycles` };
  const pins = [...ports.pins.keys()], level = () => pins.map(p => ports.level(p));
  // (the RAM's addresses in the program, cached or not, are the same memory's)
  const globals = [0x80000000, 0xa0000000].flatMap(base => stm32Globals(elf, device.ramBytes, base));
  const val = g => { let x = 0; for (let k = g.size - 1; k >= 0; k--) x = x * 256 + bus.read((g.addr & 0x1fffffff) + k, 1); return x; };
  const ret = cpu.r[31] >>> 0, g0 = globals.map(val), pins0 = level(), c0 = cpu.cycles;
  const returned = to(ret), cycles = cpu.cycles - c0, pins1 = level();
  const bytes = w => [0, 8, 16, 24].map(s => (w >>> s) & 0xff);
  return {
    returned, cycles, r01: [...bytes(cpu.r[2]), ...bytes(cpu.r[3])], log: cpu.log.filter(m => m.kind !== 'info').map(m => m.text),
    globals: globals.map((g, i) => ({ name: g.name, before: g0[i], after: val(g) })).filter(x => x.before !== x.after),
    pins: pins.map((pin, i) => ({ pin, before: pins0[i], after: pins1[i] })).filter(x => x.before !== x.after),
  };
}
