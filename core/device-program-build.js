// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller device's program found and compiled by the toolchains it is given (moved from web/js/bench-firmware-build.js,
// #7894), written nowhere: an Arduino's .asm by Silinx's AVR assembler (#5933), its sketch by avr-gcc (#5934); a PIC24's
// assembly by silinx-pic24's (#5932), its C and a dsPIC33's (#11044) by Silinx's XC16 (#7813); an STM32's (#6647) and a Raspberry Pi Pico's C (#9231)
// by clang-arm, an ESP32-C3's by clang-riscv (#9232), an MSP430's by msp430-elf-gcc (#6648), a PIC16's by Silinx's own
// compiler (#10325), a PIC32's by GNU GCC (#11103). What a build does with it (its files, its record) is its caller's: the
// page's Build and Build All (web/js/bench-firmware-build.js). Isomorphic module.
import { assembleNode, nodeAssembly, nodeSketch } from './avr-compile.js';
import { nodePic24Assembly } from './pic24-asm-program.js';   // (its assembler loaded on first use, #6302)
import { isXc16, nodeProgram } from './xc16-compile.js';
import { buildRecordPath, isEsp32c3C, isGivenFirmware, isMsp430, isPic16, isPic32, isRa4m1, isRp2040C, isStm32, nodeEsp32c3, nodeMsp430, nodePic16, nodePic32, nodeRa4m1, nodeRp2040, nodeStm32 } from './bench-plan.js';
import { builtFirmwarePath } from './bench-layout.js';
import { isPythonNode } from './python-build.js';
import { firmwareMemory, withMemory } from './mcu-memory.js';

/** What the device `node` builds among the project's paths `files`: { kind, prog } (its program, core/'s), { error }, or
 *  null (no program). */
export function nodeProgramOf(node, files) {
  const of = (kind, prog) => (prog.error ? { error: prog.error } : { kind, prog });
  if (isRp2040C(node)) return of('rp2040', nodeRp2040(node, files));
  if (isEsp32c3C(node)) return of('esp32c3', nodeEsp32c3(node, files));
  if (isPythonNode(node)) return { kind: 'python', prog: { files } };
  if (isStm32(node)) return of('stm32', nodeStm32(node, files));
  if (isRa4m1(node)) return of('ra4m1', nodeRa4m1(node, files));
  if (isMsp430(node)) return of('msp430', nodeMsp430(node, files));
  if (isPic16(node)) return of('pic16', nodePic16(node, files));
  if (isPic32(node)) return of('pic32', nodePic32(node, files));
  if (isXc16(node)) {
    const asm = nodePic24Assembly(node, files);
    return asm ? of('pic24-asm', asm) : of('pic24-c', nodeProgram(node, files));
  }
  const asm = nodeAssembly(node, files);
  if (asm) return { kind: 'avr-asm', prog: asm };
  const sketch = nodeSketch(node, files);
  return sketch.error ? null : { kind: 'sketch', prog: sketch };
}

/**
 * The device `node` as its own Build builds it (#10453): { node, left }. Its firmware made outside Silinx (core/bench-plan.js
 * isGivenFirmware) is never written over: the node is then given the .hex of its folder's build/ as its firmware, named as its program,
 * and `left` is the other's path (else null). `files`: the project's paths; `read(path)`: a file's text (a throw: none).
 */
export async function buildTarget(node, files, read) {
  const text = async (f) => { try { return await read(f); } catch { return null; } };
  const p = isGivenFirmware(node, null) ? nodeProgramOf(node, files) : null;
  if (!p?.prog || p.kind === 'python' || !(files.includes(node.firmware) || await text(node.firmware) != null)) return { node, left: null };
  let record = null;
  try { record = JSON.parse(await text(buildRecordPath(node))); } catch { /* (no record read: not known as Silinx's) */ }
  if (!isGivenFirmware(node, record)) return { node, left: null };
  // (the same program: a sketch or an assembly program is chosen by its firmware's name)
  const name = p.prog.main ? p.prog.main.split('/').pop().replace(/\.\w+$/, '') : node.id;
  return { node: { ...node, firmware: builtFirmwarePath(node.id, name) }, left: node.firmware };
}

/** The console's line of a Build that left the device's own firmware as it is, `hex` its firmware from then on. */
export const leftLine = (id, { hex, left }) => `${id}: its firmware is now ${hex}; ${left}, made outside Silinx, is left as it is`;

// a drawing's unit its program does not call (#7197), a pin two of them take (#7239): said by its build
async function sayUncalled({ node, files, read, log }) {
  const U = await import('./device-units.js');
  const texts = Object.fromEntries(await Promise.all(U.unitSources(files, node.id).map(async (f) => [f, await read(f).catch(() => '')])));
  for (const u of U.uncalledUnits(texts)) log(U.uncalledLine(u, node.id));
  for (const w of U.pinClashes(node.id, U.unitsOf(texts))) log(`WARNING: ${w}`);
}

// the drawn modules it lists from outside its folder (#7193, #7388, #7842): their code made for its pins
async function listedUnits({ node, files, read, log, preferred }) {
  const listed = await (await import('./listed-code.js')).listedCode(node, files, read, preferred);
  for (const l of [...listed.lines, ...listed.errors]) log(l);
  if (listed.errors.length) throw new Error(`${node.id}: a module it lists is not made (${listed.errors.length} error(s))`);
  return listed.units;
}

// a program of C (and assembly) with the drawn modules its node lists beside its own sources: `build(node, program, read, ctx)`
const withUnits = (build) => async (prog, ctx) => {
  const units = await listedUnits(ctx);
  const own = (await import('./listed-code.js')).withListed(ctx.node.id, prog.sources, ctx.read, units);
  return build(ctx.node, { ...prog, sources: own.sources }, own.read, ctx);
};

/** What compiles or assembles each kind of program (nodeProgramOf's; MicroPython's, 'python', runs as it is): (program, ctx) →
 *  compileProgram's result. */
export const PROGRAM_COMPILERS = {
  'avr-asm': async (prog, { node, read }) => {
    const r = await assembleNode(node, prog, await read(prog.main));
    return r.ok ? withMemory(r, firmwareMemory(node, { flash: r.size, assembly: true })) : r;
  },
  'pic24-asm': async (prog, { node, read }) => (await import('./pic24-asm-device.js')).assemblePic24Node(node, prog, await read(prog.main)),
  sketch: async (prog, ctx) => {
    const extra = await listedUnits(ctx);
    await sayUncalled(ctx);
    return (await import('./avr-sketch-build.js')).buildNodeSketch(await ctx.tools.avrGcc(ctx.log), ctx.node, { ...prog, extra }, ctx.read);
  },
  'pic24-c': async (prog, ctx) => {
    await sayUncalled(ctx);
    const units = await listedUnits(ctx);
    return (await import('./xc16-open-build.js')).buildPic24Node(await ctx.tools.xc16(ctx.log), ctx.node, prog, ctx.read, units);
  },
  // (no drawing's code is made for a PIC16)
  pic16: async (prog, { node, read }) => (await import('./pic16-device-build.js')).buildPic16Node(node, prog, read),
  // (nor for a PIC32)
  pic32: async (prog, { node, read, log, tools }) => (await import('./pic32-device-build.js')).buildPic32Node(await tools.mipsGcc(log), node, prog, read),
  msp430: withUnits(async (node, prog, read, { log, tools }) => (await import('./msp430-device-build.js')).buildMsp430Node(await tools.msp430Gcc(log), node, prog, read)),
  esp32c3: withUnits(async (node, prog, read, { log, signal, tools }) => (await import('./esp32c3-device-build.js')).buildEsp32c3Node(node, prog, read, await tools.clangRiscv(log, signal))),
  rp2040: withUnits(async (node, prog, read, { log, signal, tools }) => { const run = await tools.clang(log, signal); return (await import('./rp2040-device-build.js')).buildRp2040Node(node, prog, read, run); }),
  ra4m1: withUnits(async (node, prog, read, { log, signal, tools }) => { const run = await tools.clang(log, signal); return (await import('./ra4m1-device-build.js')).buildRa4m1Node(node, prog, read, run); }),
  stm32: withUnits(async (node, prog, read, { log, signal, tools }) => { const run = await tools.clang(log, signal); return (await import('./stm32-device-build.js')).buildStm32Node(node, prog, read, run); }),
};

/** The program `prog` of the kind `kind` (nodeProgramOf's) compiled or assembled: core/'s result { ok, lines, hex, elf, memory,
 *  error }. ctx: { node, files (the project's paths), read(path), log(line), signal, preferred (its Preferred Language), tools: {
 *  avrGcc(log), msp430Gcc(log), mipsGcc(log), xc16(log), clang(log, signal), clangRiscv(log, signal) } (each a toolchain, had when its program needs it) }. */
export const compileProgram = async (kind, prog, ctx) => PROGRAM_COMPILERS[kind](prog, ctx);
