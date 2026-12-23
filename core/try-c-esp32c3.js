// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of an ESP32-C3 (#9232), as an STM32's (core/try-c-stm32.js) and a Raspberry Pi Pico's: a function of
// its .c called with its arguments by a caller in place of the program's main(), the program built as its Build builds it by
// clang for the RISC-V, Silinx's start-up code and SystemInit run as on the board. It runs on silinx-riscv
// (core/bench-sim-esp32c3.js) to the function's entry, then to its return (RA's address then): its result (the RISC-V's
// calling convention, soft float: a0, a1:a0 for a double), the global variables and the pins it changed, its cycles
// (approximate: Espressif gives none). The code editor's Try it and the MCP's try_it say the same lines. Isomorphic module.
import { mcuBoard } from './bench-doc.js';
import { DRAM, SRAM_SIZE } from '../packages/silinx-riscv/src/index.js';
import { engineOf } from './bench-contract.js';
import { esp32c3Program, esp32c3Elf } from './esp32c3-compile.js';
import { esp32c3Contract } from './bench-sim-esp32c3.js';
import { buildArmTry, stm32Globals, tryArmFunction, TRY_STM32_CYCLES } from './try-c-stm32.js';

/** The node `node`'s program (nodeEsp32c3's `prog`) built with the caller `harness` in place of its main(): buildStm32Try's. */
export const buildEsp32c3Try = (node, { sources }, read, run, harness) =>
  buildArmTry(node, all => esp32c3Program(all, { dir: node.id, name: node.id }), sources, read, run, harness);

/** The function `fn` of the ESP32-C3's C file `file` called with `args`: tryStm32Function's parameters and result. */
export async function tryEsp32c3Function({ build, board, files, file, fn, args = [], maxCycles = TRY_STM32_CYCLES }) {
  const b = mcuBoard(board);
  if (b?.build !== 'esp32c3') return { error: `an ESP32-C3's C function is tried on an ESP32-C3's node (not ${board})` };
  return tryArmFunction({ build, files, file, fn, args, call: (elf, entry) => callIn(elf, b, entry, maxCycles) });
}

// the program (its ELF `elf`) run from its start-up code to the function's entry, then to its return
function callIn(elf, b, entry, maxCycles) {
  const image = esp32c3Elf(elf);
  if (image.error) return { error: image.error };
  const e = engineOf(esp32c3Contract({ image: { entry: image.entry, segments: image.segments.map(s => ({ address: s.address, data: s.bytes })) } }));
  const { cpu } = e.node, x = cpu.x;
  const to = (pc) => {
    const c0 = cpu.cycles;
    while (cpu.pc !== pc && !cpu.stuck && !cpu.halted && cpu.cycles - c0 <= maxCycles) cpu.step(64);
    return { reached: cpu.pc === pc, cycles: cpu.cycles - c0 };
  };
  if (!to(entry).reached) return { error: `its program did not reach the function within ${maxCycles} cycles` };
  const globals = stm32Globals(elf, SRAM_SIZE, DRAM), val = g => e.varValue(g), level = p => e.value(p);
  const ret = x[1] >>> 0, g0 = globals.map(val), pins0 = b.pins.map(level);
  const { reached: returned, cycles } = to(ret);
  cpu.catchUp();
  const bytes = w => [0, 8, 16, 24].map(s => (w >>> s) & 0xff);
  return {
    returned, cycles, r01: [...bytes(x[10]), ...bytes(x[11])],
    globals: globals.map((g, i) => ({ name: g.name, before: g0[i], after: val(g) })).filter(v => v.before !== v.after),
    pins: b.pins.map((pin, i) => ({ pin, before: pins0[i], after: level(pin) })).filter(v => v.before !== v.after),
  };
}
