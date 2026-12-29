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
import { MCU_KINDS } from '../core/device-classes.js';
import { boardKind, mcuBoard } from '../core/bench-doc.js';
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

// the compilers a build looks for on this computer or on the ISE machine: `find(node, System)` the one it is built by, null when it
// needs none (an assembly program: Silinx's assemblers, #5932, #5933), `needs` what is said when it is not there
const TOOLS = {
  sketch: { needs: 'arduino-cli on the local server', find: async (n, sys) => {
    const { nodeAssembly } = await import('../core/avr-compile.js');
    return nodeAssembly(n, sys.files) ? null : (await import('./avr-compile.js')).sketchCompiler();
  } },
  xc16: { needs: 'XC16 on the local server or the ISE machine', find: async (n, sys) => {
    const { nodePic24Assembly } = await import('../core/pic24-asm-device.js');
    return nodePic24Assembly(n, sys.files) ? null : (await import('./xc16-compile.js')).detectXc16();
  } },
  // (a trusted project's only, #7946; none: clang-arm in WebAssembly, in its sandbox, #7817; `detect` a test's)
  gcc: { find: async (n, sys, detect) => (isTrusted(sys.pj) ? (await import('./stm32-device-build.js')).stm32Gcc(detect).catch(() => null) : null) },
};
// the tool `key` of the node `n`'s build: the one `tools` has (buildTools', looked for once for every device), else found now,
// refused when its project is not trusted or it is not there
async function toolOf(key, name, sys, n, tools) {
  if (tools) return tools[key] ?? null;
  const tool = await TOOLS[key].find(n, sys);
  const refused = (await import('./avr-compile.js')).nativeRefusal(name, sys.pj, { [key]: tool });
  if (refused) throw new Error(refused);
  if (tool && !tool.available) throw new Error(`its firmware needs ${TOOLS[key].needs}: ${tool.reason}`);
  return tool;
}

// a PIC24's C by XC16 (#5482: server/xc16-compile.js), a trusted project's; its assembly by silinx-pic24's assembler
async function pic24(j, name, sys, n, { tools } = {}) {
  const tool = await toolOf('xc16', name, sys, n, tools);
  return (await import('./xc16-compile.js')).compilePic24(j, name, sys, n, tool);
}

// an Arduino's sketch, by arduino-cli (a trusted project's) or Silinx's avr-gcc; its .asm by Silinx's AVR assembler
async function avr(j, name, sys, n, { tools } = {}) {
  const tool = await toolOf('sketch', name, sys, n, tools);
  return (await import('./avr-compile.js')).compileOne(j, name, sys, n, tool?.kind === 'arduino-cli' ? tool.path : null);
}

// an STM32's C by this computer's arm-none-eabi-gcc for a trusted project, #6647; else by clang-arm in WebAssembly, in its
// sandbox, installed or downloaded by its first use, #7817
async function stm32(j, name, sys, n, { clang, gcc: detect, tools } = {}) {
  const S = await import('./stm32-device-build.js');
  const gcc = tools ? tools.gcc : await TOOLS.gcc.find(n, sys, detect);
  return gcc ? S.compileStm32Node(j, name, sys, n, gcc) : S.compileStm32NodeClang(j, name, sys, n, clang ?? undefined);
}

/** What makes each firmware here, by its build's id (core/device-classes.js BUILDS, a plan's `build`): (job, project, System, node,
 *  { tools: buildTools' (none: each looks for its own), clang: clang-arm's runner, gcc: the arm-none-eabi-gcc detection, a test's }) → the firmware made: Build All's, a device's own and the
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
  // (a PIC32's C by GNU GCC in WebAssembly, #11103)
  pic32: async (j, name, sys, n) => (await import('./pic32-device-build.js')).compilePic32Node(j, name, sys, n),
};

// the builds of the table: the tool each looks for (TOOLS), and its toolchain's name, its job's (`tools` those found); several
// devices built at once are named by the first here
const SKETCH = { tool: 'sketch', toolchain: ({ sketch }) => (!sketch ? 'avr-asm' : sketch.kind === 'avr-gcc' ? 'avr-gcc' : 'arduino') };
const XC16 = { tool: 'xc16', toolchain: ({ xc16 }) => (xc16 ? 'xc16' : 'pic24-asm') };
/** Each build of FIRMWARE_BUILDS: { tool (a key of TOOLS, or none), toolchain(tools) }. */
export const BUILD_TOOLCHAINS = {
  'avr-gcc': SKETCH, 'arduino-cli': SKETCH, 'avr-asm': SKETCH,
  xc16: XC16, 'pic24-asm': XC16,
  stm32: { tool: 'gcc', toolchain: ({ gcc }) => (gcc ? 'arm-gcc' : 'clang-arm') }, ra4m1: { toolchain: () => 'clang-arm' },
  msp430: { toolchain: () => 'msp430-gcc' }, rp2040: { toolchain: () => 'clang-arm' }, esp32c3: { toolchain: () => 'clang-riscv' },
  pic16: { toolchain: () => 'pic16-cc' }, pic32: { toolchain: () => 'mips-gcc' },
};

/** The build of the microcontroller `n`, by its kind's row alone (core/device-classes.js `builds`: those of one kind are made by one
 *  function here, which chooses by its files), its program there or not. */
export const buildOf = (n) => MCU_KINDS[boardKind(mcuBoard(n.board))].builds[0];

/** The tools the builds of the devices `nodes` need, each looked for once: { tools, missing: [why each that is not there is
 *  needed], toolchain (their job's) }. A project not trusted is its caller's to refuse (server/avr-compile.js nativeRefusal). */
export async function buildTools(sys, nodes) {
  const tools = {}, rows = nodes.map((n) => BUILD_TOOLCHAINS[buildOf(n)]);
  for (const [i, n] of nodes.entries()) if (rows[i]?.tool) tools[rows[i].tool] ??= await TOOLS[rows[i].tool].find(n, sys);
  const missing = Object.keys(TOOLS).filter((k) => tools[k] && tools[k].available === false).map((k) => `${TOOLS[k].needs}: ${tools[k].reason}`);
  const first = Object.values(BUILD_TOOLCHAINS).find((r) => rows.includes(r)) ?? SKETCH;
  return { tools, missing, toolchain: rows.includes(SKETCH) && rows.includes(XC16) ? 'arduino+xc16' : first.toolchain(tools) };
}

/** The firmware of the node `n` made by the build `build`, `tools` buildTools': what it made (a micro:bit's .hex, #9397: its program
 *  checked and put in MicroPython's file system, nothing native run), its document not written (setMadeFirmwares). */
export async function makeFirmware(j, name, sys, n, build, tools = null) {
  const { ownBuild, pythonOne } = await import('./avr-compile.js');
  if (!FIRMWARE_BUILDS[build]) return pythonOne(j, name, sys, n);
  return ownBuild(name, sys, n, x => FIRMWARE_BUILDS[build](j, name, sys, x, { tools }));
}

// a node's firmware made, as its Compile Firmware; set in the System document when it had none: its path (a micro:bit's: null, its entry's)
async function compileFirmware(j, name, sys, n, build) {
  const made = await makeFirmware(j, name, sys, n, build);
  if (!FIRMWARE_BUILDS[build]) return null;
  await (await import('./avr-compile.js')).setMadeFirmwares(j, name, sys, [made]);
  return made.hex;
}
