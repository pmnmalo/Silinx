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
      else await compileFirmware(j, name, sys, n);
    };
    return buildByPlan(plan, chosen, { log: l => j.log(l), build, isStop: e => e?.name === 'JobCancelled' });
  }, { meta: { project: name, node } });
  running.set(name.toLowerCase(), job.id);
  return job;
}

// an Arduino node's sketch compiled (its .asm assembled, #5933), as its Compile Firmware: a trusted project's, arduino-cli found; a PIC24's C by
// XC16 (#5482: server/xc16-compile.js); its firmware set in the System document when it had none
async function compileFirmware(j, name, sys, n) {
  const { isPic24 } = await import('../core/xc16-compile.js');
  const { isStm32, isMsp430, isRp2040C } = await import('../core/bench-plan.js');
  const { isMicrobitNode } = await import('../core/microbit-build.js');
  if (isMicrobitNode(n)) {
    // (a micro:bit's .hex, #9397: its program checked and put in MicroPython's file system; nothing native runs)
    await (await import('./avr-compile.js')).pythonOne(j, name, sys, n);
    return;
  }
  if (isRp2040C(n)) {
    // (a Raspberry Pi Pico's C by clang-arm in WebAssembly, #9231: nothing native runs)
    const { compileRp2040Node } = await import('./rp2040-device-build.js');
    const { setMadeFirmwares } = await import('./avr-compile.js');
    await setMadeFirmwares(j, name, sys, [await compileRp2040Node(j, name, sys, n)]);
    return;
  }
  if (isMsp430(n)) {
    // (an MSP430's C by msp430-elf-gcc in WebAssembly, #6648: nothing native runs)
    const M = await import('./msp430-device-build.js');
    const { setMadeFirmwares } = await import('./avr-compile.js');
    await setMadeFirmwares(j, name, sys, [await M.compileMsp430Node(j, name, sys, n)]);
    return;
  }
  if (isStm32(n)) {
    // (an STM32's C by this computer's arm-none-eabi-gcc for a trusted project, #6647; else by clang-arm in WebAssembly, in
    // its sandbox, installed or downloaded by its first use, #7817)
    const S = await import('./stm32-device-build.js');
    const { setMadeFirmwares } = await import('./avr-compile.js');
    const gcc = isTrusted(sys.pj) ? await S.stm32Gcc().catch(() => null) : null;
    await setMadeFirmwares(j, name, sys, [await (gcc ? S.compileStm32Node(j, name, sys, n, gcc) : S.compileStm32NodeClang(j, name, sys, n))]);
    return;
  }
  const pic = isPic24(n);
  // (a compiler of this computer for a trusted project only; Silinx's in WebAssembly in their sandbox, #7946)
  const { sketchCompiler, compileOne, setMadeFirmwares, nativeRefusal } = await import('./avr-compile.js');
  let made;
  if (pic) {
    const { detectXc16, compilePic24 } = await import('./xc16-compile.js');
    // (an assembly program needs no XC16: silinx-pic24's assembler, #5932)
    const { nodePic24Assembly } = await import('../core/pic24-asm-device.js');
    const tool = nodePic24Assembly(n, sys.files) ? null : await detectXc16();
    const refused = nativeRefusal(name, sys.pj, { xc16: tool });
    if (refused) throw new Error(refused);
    if (tool && !tool.available) throw new Error(`its firmware needs XC16 on the local server or the ISE machine: ${tool.reason}`);
    made = await compilePic24(j, name, sys, n, tool);
  } else {
    // (an assembly program needs no arduino-cli: Silinx's AVR assembler, #5933)
    const { nodeAssembly } = await import('../core/avr-compile.js');
    const tool = nodeAssembly(n, sys.files) ? null : await sketchCompiler();
    const refused = nativeRefusal(name, sys.pj, { sketch: tool });
    if (refused) throw new Error(refused);
    if (tool && !tool.available) throw new Error(`its firmware needs arduino-cli on the local server: ${tool.reason}`);
    made = await compileOne(j, name, sys, n, tool?.kind === 'arduino-cli' ? tool.path : null);
  }
  await setMadeFirmwares(j, name, sys, [made]);
}
