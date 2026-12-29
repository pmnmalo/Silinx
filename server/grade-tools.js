// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a grading process (server/grade-run.js) needs to build and run the programs of an exercise's board, or of its bench's (#7894): its
// compiler (Arduino's avr-gcc, msp430-elf-gcc, mipsel-elf-gcc, Silinx's XC16, clang) and a Pico's MicroPython or CircuitPython, kept on this machine or got
// by the process that starts it (programTools: the grading process itself downloads nothing and reads only the folders it
// is given, toolFolders), then made from those folders in the grading process (compilersOf, giveFirmware).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { mcuBoard } from '../core/bench-doc.js';
import { isBench, isModule } from '../core/grade-format.js';
import { benchDevices, exerciseBench } from '../core/grade-bench-format.js';
import { runsPs } from '../core/grade-zynq.js';
import { programLanguages } from '../core/grade-program-format.js';
import { isEsp32c3C, isMsp430, isPic32, isRa4m1, isRp2040C, isStm32 } from '../core/bench-plan.js';
import { isPythonNode } from '../core/python-build.js';
import { isXc16 } from '../core/xc16-compile.js';
import { rp2350File, runtimeFiles } from '../core/rp2040-firmware.js';

// each compiler: the programs it builds, by their node; its folder, kept or got now
const COMPILERS = {
  clang: { of: n => isRp2040C(n) || isStm32(n) || isRa4m1(n), folder: async () => (await import('./clang-arm.js')).clangArmPackage() },
  clangRiscv: { of: isEsp32c3C, folder: async () => (await import('./clang-riscv.js')).clangRiscvPackage() },   // (#9232)
  msp430Gcc: { of: isMsp430, folder: async () => (await import('./msp430-gcc.js')).msp430GccFolder() },
  mipsGcc: { of: isPic32, folder: async () => (await import('./mips-gcc.js')).mipsGccFolder() },   // (#11103)
  xc16: { of: isXc16, folder: async () => (await import('./xc16-open.js')).xc16OpenFolder() },
  avrGcc: { of: () => true, folder: async () => (await import('./avr-gcc.js')).avrGccFolder() },
};

// the files a Pico's emulator reads: its bootrom, whatever its program, and its MicroPython or CircuitPython for a Python one
const FIRMWARE = {
  rp2040: (python, runtime) => { const { uf2, bootrom } = runtimeFiles(runtime); return [bootrom.file, ...(python ? [uf2.file] : [])]; },
  rp2350: (python, runtime) => [rp2350File(runtime).file],
};
// (the boards whose MicroPython runs in a Worker of its own, core/bench-sim-esp32.js)
const IN_WORKER = ['esp32', 'nrf52', 'nrf52840'];

const got = async fn => { try { return await fn(); } catch (e) { return { reason: e.message }; } };

/**
 * What the grading processes of the exercise `ex` are given: { compilers: { its name: { dir } | { reason } }, firmware:
 * { files: { name: path } } | { reason } | null, worker: whether its programs run in a Worker }, or null when it grades
 * no program. A compiler none of the exercise's languages needs is not asked for.
 */
export async function programTools(ex) {
  if (isModule(ex)) return null;
  const devices = isBench(ex) ? benchDevices(exerciseBench(ex.bench).system) : [], programs = isBench(ex) ? devices.filter(n => mcuBoard(n.board)) : [ex.program];
  // (a Zynq's program, #9996: run by Silinx's C interpreter in a Worker, no compiler)
  const out = { compilers: {}, firmware: null, worker: devices.some(runsPs) };
  for (const p of programs) {
    const t = await boardTools(p, ex.allow?.languages, out.compilers);
    // (two programs' firmware, a Pico's and a Pico 2's, or MicroPython's and CircuitPython's: both; one that cannot be had, the reason)
    out.firmware = !t.firmware || !out.firmware ? t.firmware ?? out.firmware : t.firmware.reason || out.firmware.reason ? { reason: out.firmware.reason ?? t.firmware.reason } : { files: { ...out.firmware.files, ...t.firmware.files } };
    out.worker ||= t.worker;
  }
  return out;
}

// what the programs of `program` (its board, its Python firmware) need, its compilers added to `compilers`: { firmware, worker }
async function boardTools(program, allowed, compilers) {
  const board = mcuBoard(program.board), own = programLanguages(program), langs = (allowed ?? own).filter(l => own.includes(l));
  for (const l of langs.filter(x => x === 'c' || x === 'cpp')) {
    const [name, c] = Object.entries(COMPILERS).find(([, k]) => k.of({ id: 'device', board: board.id, lang: l }));
    compilers[name] ??= await got(async () => ({ dir: await c.folder() }));
  }
  const python = langs.includes('micropython') && isPythonNode({ board: board.id });
  const files = FIRMWARE[board.arch]?.(python, program.runtime);
  const firmware = files ? await got(async () => {
    const { rp2040Path } = await import('./rp2040-firmware.js');
    return { files: Object.fromEntries(await Promise.all(files.map(async f => [f, await rp2040Path(f)]))) };
  }) : null;
  return { firmware, worker: python && IN_WORKER.includes(board.arch) };
}

/** The folders and files of `tools` (programTools') the grading process may read. */
export const toolFolders = tools => [...Object.values(tools?.compilers ?? {}).map(c => c.dir), ...Object.values(tools?.firmware?.files ?? {})].filter(Boolean);

/** In the grading process: the compilers of `tools`, as core/device-program-build.js compileProgram takes them. */
export function compilersOf(tools) {
  const dirOf = (name) => {
    const c = tools?.compilers?.[name];
    if (!c?.dir) throw new Error(c?.reason || 'no compiler for it');
    return c.dir;
  };
  // (clang for the ARM and for the RISC-V: the same steps, each its own package)
  const clangOf = async name => {
    const module = await import(pathToFileURL(path.join(dirOf(name), 'gen/bundle.js')).href);
    return (await import('./stm32-device-build.js')).clangRunner(() => {}, { module });
  };
  const reader = dir => p => fs.readFileSync(path.join(dir, p));
  return {
    async avrGcc() { const read = reader(dirOf('avrGcc')); return (await import('../packages/silinx-avr-gcc/src/index.js')).createAvrGcc({ read }); },
    async msp430Gcc() { const read = reader(dirOf('msp430Gcc')); return (await import('../packages/silinx-msp430-gcc/src/index.js')).createMsp430Gcc({ read }); },
    async mipsGcc() { const read = reader(dirOf('mipsGcc')); return (await import('../packages/silinx-mips-gcc/src/index.js')).createMipsGcc({ read }); },
    async xc16() {
      const read = reader(dirOf('xc16'));
      const xc16 = await (await import('../packages/silinx-xc16/src/index.js')).createXc16({ read });
      const { openXc16Steps, runOpenXc16Steps } = await import('../core/xc16-open-build.js');
      return async ({ files, id, mcpu, units }) => {
        const log = [], { code, out } = await runOpenXc16Steps(xc16, openXc16Steps({ id, mcpu, units }), files, { log: l => log.push(l) });
        return { code, log: log.join('\n'), out };
      };
    },
    clang: () => clangOf('clang'),
    clangRiscv: () => clangOf('clangRiscv'),
  };
}

/** In the grading process: a Pico's firmware read from the files given (none looked for), an ESP32's or a micro:bit's
 *  MicroPython and a Zynq's program in a Worker. */
export async function giveFirmware(tools) {
  if (tools?.firmware) {
    const { files, reason } = tools.firmware;
    (await import('../core/bench-sim-rp2040.js')).setRp2040Source(async (file) => {
      if (!files?.[file]) throw new Error(reason || `no ${file} here`);
      return new Uint8Array(fs.readFileSync(files[file]));
    });
  }
  if (tools?.worker) await Promise.all([import('./esp32-spawn.js'), import('./zynq-ps-spawn.js')]);
}
