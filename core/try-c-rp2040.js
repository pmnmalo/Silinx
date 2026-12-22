// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of a Raspberry Pi Pico (#9231), as an STM32's (core/try-c-stm32.js): a function of its .c called with
// its arguments by a caller in place of the program's main(), the program built as its Build builds it by clang, Silinx's
// start-up code and SystemInit run as on the board. It runs on the RP2040 of the bench (rp2040js, core/bench-sim-rp2040-c.js)
// to the function's entry, then to its return: its result, the global variables and the pins it changed, its cycles
// (clk_sys's, those it sleeps in a WFI too). The code editor's Try it and the MCP's try_it say the same lines. Isomorphic module.
import { mcuBoard } from './bench-doc.js';
import { rp2040Program, rp2040Elf } from './rp2040-compile.js';
import { buildArmTry, stm32Globals, tryArmFunction, TRY_STM32_CYCLES } from './try-c-stm32.js';

/** The node `node`'s program (nodeRp2040's `prog`) built with the caller `harness` in place of its main(): buildStm32Try's. */
export const buildRp2040Try = (node, { part, sources, led }, read, run, harness) =>
  buildArmTry(node, all => rp2040Program(part, all, { dir: node.id, name: node.id, led }), sources, read, run, harness);

/** The function `fn` of the Pico's C file `file` called with `args`: tryStm32Function's parameters and result. */
export async function tryRp2040Function({ build, board, files, file, fn, args = [], maxCycles = TRY_STM32_CYCLES }) {
  const b = mcuBoard(board);
  if (b?.build !== 'rp2040') return { error: `a Raspberry Pi Pico's C function is tried on a Pico's node (not ${board})` };
  return tryArmFunction({ build, files, file, fn, args, call: (elf, entry) => callIn(elf, b, entry, maxCycles) });
}

// the program (its ELF `elf`) run on the board's RP2040 from boot2 to the function's entry, then to its return (LR's
// address then)
async function callIn(elf, b, entry, maxCycles) {
  const image = rp2040Elf(elf, b.arch);
  if (image.error) return { error: image.error };
  const { loadRp2040 } = await import('./bench-sim-rp2040.js');
  const { rp2040CContract } = await import('./bench-sim-rp2040-c.js');
  const { engineOf } = await import('./bench-contract.js');
  const { writeHex } = await import('../packages/silinx-cortexm/src/image.js');
  await loadRp2040([]);
  const e = engineOf(rp2040CContract({ board: b.id, program: { name: 'try.hex', data: writeHex(image.segments, image.entry) } }));
  if (e.finished) return { error: e.log[0]?.text ?? 'its program cannot be run' };
  const { core, clock } = e.mcu, r = core.registers;
  // (run() to just after now: one instruction, or one cycle of a sleep)
  const to = (pc) => {
    let cycles = 0;
    while (e.pc !== pc && cycles <= maxCycles) { const t = clock.nanos, ns = e.cycleNs; e.run(t * 1000 + 1); cycles += (clock.nanos - t) / ns; }
    return { reached: e.pc === pc, cycles: Math.round(cycles) };
  };
  if (!to(entry).reached) return { error: `its program did not reach the function within ${maxCycles} cycles` };
  const globals = stm32Globals(elf, e.mcu.sram.length), val = g => e.varValue(g), level = p => e.value(p);
  const ret = (r[14] & ~1) >>> 0, g0 = globals.map(val), pins0 = b.pins.map(level);
  const { reached: returned, cycles } = to(ret);
  const bytes = w => [0, 8, 16, 24].map(s => (w >>> s) & 0xff);
  return {
    returned, cycles, r01: [...bytes(r[0]), ...bytes(r[1])],
    globals: globals.map((g, i) => ({ name: g.name, before: g0[i], after: val(g) })).filter(x => x.before !== x.after),
    pins: b.pins.map((pin, i) => ({ pin, before: pins0[i], after: level(pin) })).filter(x => x.before !== x.after),
  };
}
