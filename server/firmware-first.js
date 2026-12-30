// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller's firmware built before it runs (#7787): Try it (the bench's, a device's) and Simulate Bench run a node's
// .hex, a build's output, not a file of the project's: the MCP's simulate (server/mcp-bench-sim.js systemRun) builds
// first each node that runs whose firmware is not built or out of date (core/bench-plan.js firmwareFirst, by the record
// of its last build), as its Build does, a console line saying so. What runs in its sandbox needs no trust: an AVR's
// assembly and sketch (Silinx's assembler, Silinx's avr-gcc in WebAssembly), an MSP430's C (msp430-elf-gcc in
// WebAssembly), a PIC24's assembly (silinx-pic24's assembler), an STM32's C by clang-arm in WebAssembly when this
// computer has no arm-none-eabi-gcc or the project is not trusted; arduino-cli, XC16 and arm-none-eabi-gcc, the
// computer's own, only for a trusted project, as Build.
import { firmwareFirst, firmwareFirstLine, runRefusal } from '../core/bench-plan.js';
import { mcuBoard } from '../core/bench-doc.js';
import * as P from './projects.js';
import { planOf } from './bench-plan.js';
import { FIRMWARE_BUILDS } from './bench-build-all.js';

/**
 * The nodes `ids` (null: every one) of the running System `model` of the project `name` built first when they need it:
 * { lines (the console's), firmware: { id: its image } } or { lines, error } (a build that failed: the run does not
 * start). `clang`: STM32's clang-arm runner (a test's), `gcc`: its arm-none-eabi-gcc detection (a test's).
 * `run` false: before Program, which refuses each such device itself and goes on with the others (core/bench-plan.js programRefusal).
 */
export async function buildFirmwareFirst(name, model, ids = null, { clang = null, gcc = null, run = true } = {}) {
  const lines = [], firmware = {};
  const job = { id: 'firmware-first', procs: new Set(), cancelled: false, checkCancelled() {},
    log(l) { for (const x of String(l).split(/\r?\n/)) lines.push(x); } };
  const mcus = (model?.nodes ?? []).filter(n => mcuBoard(n.board) && (!ids || ids.includes(n.id)));
  if (!mcus.length) return { lines, firmware };
  // (the project's files and description: the System run, the project's top or not)
  const sys = { pj: await P.readProject(name), files: await P.fileTree(name) };
  const plan = await planOf(name, { ...model, nodes: mcus }, sys.files);
  const refused = run && runRefusal(plan, ids);   // (its program set not there: no earlier .hex run in its place, #11753)
  if (refused) return { lines, error: refused };
  for (const e of firmwareFirst(plan, ids)) {
    const n = mcus.find(x => x.id === e.id);
    job.log(firmwareFirstLine(e));
    try {
      await FIRMWARE_BUILDS[e.build](job, name, { ...sys, preferred: sys.pj?.preferredLanguage ?? null }, n, { clang, gcc });
    } catch (err) {
      job.log(`ERROR: ${e.id}: ${err.message}`);
      return { lines, error: `${e.id}: its firmware ${e.image} did not build: ${err.message.replace(new RegExp(`^${e.id}: `), '')}` };
    }
    firmware[e.id] = e.image;
  }
  return { lines, firmware };
}
