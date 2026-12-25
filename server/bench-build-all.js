// Silinx - a System built by its plan (#5489, roadmap #5479's phase 2, docs/SPECIFICATION.md): the System row's Build All
// (POST /projects/:p/build with { node: '*' }) and the MCP's run_process build (node: its id, or *). The plan first
// (server/bench-plan.js, one line a node), then each node it builds in its order, the FPGA nodes first: an FPGA node
// to its bitstream by the Silinx toolchain (server/bench-implement.js implementOne), an Arduino node's sketch to its
// .hex by arduino-cli (server/avr-compile.js compileOne), a PIC24's C by XC16 (server/xc16-compile.js, #5482), a
// micro:bit's program into its .hex with MicroPython (server/avr-compile.js pythonOne, #9397). Build All builds the nodes that are not up to date; a node's
// own Build builds it whatever its state. A node that fails is said and the next goes on; the job fails when one did
// (core/bench-build-all.js, the browser edition's too, #7988).
import * as P from './projects.js';
import { createJob, getJob } from './jobs.js';
import { buildByPlan, buildRunning, chosenBuilds } from '../core/bench-build-all.js';
import { isTrusted } from '../core/trust.js';
import { planOf, projectSystemOf } from './bench-plan.js';

const running = new Map();   // project -> job id
const BITGEN = ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'];

// another build of the project running (its implementation, its firmware, its Build All): its message, or null
async function busy(name) {
  const { runningImplementation } = await import('./bench-implement.js');
  const { runningFirmware } = await import('./avr-compile.js');
  const was = getJob(running.get(name.toLowerCase()));
  const j = was?.status === 'running' ? was : runningImplementation(name) || runningFirmware(name);
  return j ? buildRunning(name, j.id) : null;
}

/**
 * A job building the System of the project `name`: every node not up to date (`node` '*', Build All) or the node `node`
 * (its id), in the plan's order. Its result: { built: [ids], failed: [ids], skipped: [ids] (up to date, or nothing to
 * build) }.
 */
export async function startSystemBuild(name, { node } = {}) {
  const sys = await projectSystemOf(name);
  const plan = await planOf(name, sys.model, sys.files);
  const { chosen, error } = chosenBuilds(plan, name, node);
  if (error) throw new P.HttpError(400, error);
  const why = await busy(name);
  if (why) throw new P.HttpError(409, why);
  const job = createJob('build', async j => {
    const build = async e => {
      const n = sys.model.nodes.find(x => x.id === e.id);
      if (e.build === 'silinx') await (await import('./bench-implement.js')).implementOne(j, name, sys.pj, n, BITGEN);
      else return compileFirmware(j, name, sys, n, e.build);
      return null;
    };
    return buildByPlan(plan, chosen, { log: l => j.log(l), build, isStop: e => e?.name === 'JobCancelled' });
  }, { meta: { project: name, node } });
  running.set(name.toLowerCase(), job.id);
  return job;
}

// a PIC24's C by XC16 (#5482: server/xc16-compile.js), a trusted project's; its assembly by silinx-pic24's assembler, no XC16
// needed (#5932)
async function pic24(j, name, sys, n) {
  const { detectXc16, compilePic24 } = await import('./xc16-compile.js');
  const { nodePic24Assembly } = await import('../core/pic24-asm-device.js');
  const tool = nodePic24Assembly(n, sys.files) ? null : await detectXc16();
  const refused = (await import('./avr-compile.js')).nativeRefusal(name, sys.pj, { xc16: tool });
  if (refused) throw new Error(refused);
  if (tool && !tool.available) throw new Error(`its firmware needs XC16 on the local server or the ISE machine: ${tool.reason}`);
  return compilePic24(j, name, sys, n, tool);
}

// an Arduino's sketch, by arduino-cli (a trusted project's) or Silinx's avr-gcc; its .asm by Silinx's AVR assembler, no
// arduino-cli needed (#5933)
async function avr(j, name, sys, n) {
  const { sketchCompiler, compileOne, nativeRefusal } = await import('./avr-compile.js');
  const { nodeAssembly } = await import('../core/avr-compile.js');
  const tool = nodeAssembly(n, sys.files) ? null : await sketchCompiler();
  const refused = nativeRefusal(name, sys.pj, { sketch: tool });
  if (refused) throw new Error(refused);
  if (tool && !tool.available) throw new Error(`its firmware needs arduino-cli on the local server: ${tool.reason}`);
  return compileOne(j, name, sys, n, tool?.kind === 'arduino-cli' ? tool.path : null);
}

// an STM32's C by this computer's arm-none-eabi-gcc for a trusted project, #6647; else by clang-arm in WebAssembly, in its
// sandbox, installed or downloaded by its first use, #7817
async function stm32(j, name, sys, n, { clang, gcc: detect } = {}) {
  const S = await import('./stm32-device-build.js');
  const gcc = isTrusted(sys.pj) ? await S.stm32Gcc(detect).catch(() => null) : null;
  return gcc ? S.compileStm32Node(j, name, sys, n, gcc) : S.compileStm32NodeClang(j, name, sys, n, clang ?? undefined);
}

/** What makes each firmware here, by its build's id (core/device-classes.js BUILDS, a plan's `build`): (job, project, System, node,
 *  { clang: clang-arm's runner, gcc: the arm-none-eabi-gcc detection }, a test's) → the firmware made: Build All's, a device's own and the
 *  one made before a run (server/firmware-first.js). A compiler of this computer for a trusted project only; Silinx's in WebAssembly in their sandbox (#7946). */
export const FIRMWARE_BUILDS = {
  'avr-gcc': avr, 'arduino-cli': avr, 'avr-asm': avr,
  xc16: pic24, 'pic24-asm': pic24,
  stm32,
  // (an MSP430's C by msp430-elf-gcc, #6648, a Raspberry Pi Pico's by clang-arm, #9231, in WebAssembly: nothing native runs)
  msp430: async (j, name, sys, n) => (await import('./msp430-device-build.js')).compileMsp430Node(j, name, sys, n),
  rp2040: async (j, name, sys, n, { clang } = {}) => (await import('./rp2040-device-build.js')).compileRp2040Node(j, name, sys, n, clang ?? undefined),
  // (an Arduino Uno R4's C by clang-arm, #10124, the same way)
  ra4m1: async (j, name, sys, n, { clang } = {}) => (await import('./stm32-device-build.js')).compileStm32NodeClang(j, name, sys, n, clang ?? undefined),
  // (an ESP32-C3's C by clang-riscv, #9232, the same way)
  esp32c3: async (j, name, sys, n) => (await import('./esp32c3-device-build.js')).compileEsp32c3Node(j, name, sys, n),
  // (a PIC16's C by Silinx's own compiler, #10325)
  pic16: async (j, name, sys, n) => (await import('./pic16-device-build.js')).compilePic16Node(j, name, sys, n),
};

// a node's firmware made, as its Compile Firmware; set in the System document when it had none: its path (a micro:bit's: null, its entry's)
async function compileFirmware(j, name, sys, n, build) {
  const { ownBuild, pythonOne, setMadeFirmwares } = await import('./avr-compile.js');
  // (a micro:bit's .hex, #9397: its program checked and put in MicroPython's file system; nothing native runs)
  if (build === 'microbit-hex') { await pythonOne(j, name, sys, n); return null; }
  const made = await ownBuild(name, sys, n, x => FIRMWARE_BUILDS[build](j, name, sys, x));
  await setMadeFirmwares(j, name, sys, [made]);
  return made.hex;
}
