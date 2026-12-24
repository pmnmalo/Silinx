// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller's firmware built before it runs (#7787): Try it (the bench's, a device's) and Simulate Bench run a node's
// .hex, a build's output, not a file of the project's: the MCP's simulate (server/mcp-bench-sim.js systemRun) builds
// first each node that runs whose firmware is not built or out of date (core/bench-plan.js firmwareFirst, by the record
// of its last build), as its Build does, a console line saying so. What runs in its sandbox needs no trust: an AVR's
// assembly and sketch (Silinx's assembler, Silinx's avr-gcc in WebAssembly), an MSP430's C (msp430-elf-gcc in
// WebAssembly), a PIC24's assembly (silinx-pic24's assembler), an STM32's C by clang-arm in WebAssembly when this
// computer has no arm-none-eabi-gcc or the project is not trusted; arduino-cli, XC16 and arm-none-eabi-gcc, the
// computer's own, only for a trusted project, as Build.
import { firmwareFirst, firmwareFirstLine } from '../core/bench-plan.js';
import { mcuBoard } from '../core/bench-doc.js';
import { isTrusted, untrustedMessage } from '../core/trust.js';
import * as P from './projects.js';
import { planOf } from './bench-plan.js';

/**
 * The nodes `ids` (null: every one) of the running System `model` of the project `name` built first when they need it:
 * { lines (the console's), firmware: { id: its image } } or { lines, error } (a build that failed: the run does not
 * start). `clang`: STM32's clang-arm runner (a test's), `gcc`: its arm-none-eabi-gcc detection (a test's).
 */
export async function buildFirmwareFirst(name, model, ids = null, { clang = null, gcc = null } = {}) {
  const lines = [], firmware = {};
  const job = { id: 'firmware-first', procs: new Set(), cancelled: false, checkCancelled() {},
    log(l) { for (const x of String(l).split(/\r?\n/)) lines.push(x); } };
  const mcus = (model?.nodes ?? []).filter(n => mcuBoard(n.board) && (!ids || ids.includes(n.id)));
  if (!mcus.length) return { lines, firmware };
  // (the project's files and description: the System run, the project's top or not)
  const sys = { pj: await P.readProject(name), files: await P.fileTree(name) };
  const plan = await planOf(name, { ...model, nodes: mcus }, sys.files);
  for (const e of firmwareFirst(plan, ids)) {
    const n = mcus.find(x => x.id === e.id);
    job.log(firmwareFirstLine(e));
    try {
      await buildOne(job, name, { ...sys, preferred: sys.pj?.preferredLanguage ?? null }, n, e, { clang, gcc });
    } catch (err) {
      job.log(`ERROR: ${e.id}: ${err.message}`);
      return { lines, error: `${e.id}: its firmware ${e.image} did not build: ${err.message.replace(new RegExp(`^${e.id}: `), '')}` };
    }
    firmware[e.id] = e.image;
  }
  return { lines, firmware };
}

// the node `n` (its plan's entry `e`) built as its Build builds it, what needs no trust in its sandbox
async function buildOne(job, name, sys, n, e, { clang, gcc }) {
  const trusted = isTrusted(sys.pj);
  if (e.build === 'msp430') {
    const { compileMsp430Node } = await import('./msp430-device-build.js');
    return compileMsp430Node(job, name, sys, n);
  }
  if (e.build === 'pic16') {
    // (a PIC16's C by Silinx's own compiler, #10325: nothing native runs)
    const { compilePic16Node } = await import('./pic16-device-build.js');
    return compilePic16Node(job, name, sys, n);
  }
  if (e.build === 'rp2040') {
    // (a Raspberry Pi Pico's C by clang-arm in WebAssembly, #9231: nothing native runs)
    const { compileRp2040Node } = await import('./rp2040-device-build.js');
    return compileRp2040Node(job, name, sys, n, clang ?? undefined);
  }
  if (e.build === 'esp32c3') {
    // (an ESP32-C3's C by clang-riscv in WebAssembly, #9232: nothing native runs)
    const { compileEsp32c3Node } = await import('./esp32c3-device-build.js');
    return compileEsp32c3Node(job, name, sys, n);
  }
  if (e.build === 'ra4m1') {
    // (an Arduino Uno R4's C by clang-arm in WebAssembly, #10124: nothing native runs)
    return (await import('./stm32-device-build.js')).compileStm32NodeClang(job, name, sys, n, clang ?? undefined);
  }
  if (e.build === 'stm32') {
    const S = await import('./stm32-device-build.js');
    // (this computer's arm-none-eabi-gcc for a trusted project, as Build; else clang-arm in WebAssembly)
    const native = trusted ? await S.stm32Gcc(gcc).catch(err => err) : null;
    if (native && !(native instanceof Error)) return S.compileStm32Node(job, name, sys, n, native);
    // (clang-arm installed, or downloaded by its first use, #7817)
    return S.compileStm32NodeClang(job, name, sys, n, clang ?? undefined);
  }
  if (e.build === 'pic24-asm' || e.build === 'xc16') {
    const { compilePic24, detectXc16 } = await import('./xc16-compile.js');
    if (e.build === 'pic24-asm') return compilePic24(job, name, sys, n, null);
    const tool = await detectXc16();
    // (Silinx's XC16 in WebAssembly runs in its sandbox, as msp430-elf-gcc and clang-arm: no trust asked, #7898)
    if (!trusted && tool.via !== 'silinx') throw new Error(untrustedMessage(name, 'XC16', sys.pj));
    if (!tool.available) throw new Error(`its firmware needs XC16 on the local server or the ISE machine: ${tool.reason}`);
    return compilePic24(job, name, sys, n, tool);
  }
  const { compileOne, sketchCompiler } = await import('./avr-compile.js');
  if (e.build === 'arduino-cli') {
    if (!trusted) throw new Error(untrustedMessage(name, 'arduino-cli', sys.pj));
    const tool = await sketchCompiler();
    if (!tool.available) throw new Error(`its firmware needs arduino-cli on the local server: ${tool.reason}`);
    return compileOne(job, name, sys, n, tool.path);
  }
  // (an AVR's assembly by Silinx's assembler, its sketch by Silinx's avr-gcc in WebAssembly)
  return compileOne(job, name, sys, n, null);
}
