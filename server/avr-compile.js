// Silinx - a System's Arduino node's firmware compiled by the local server (#5503, roadmap #4695's phase 5,
// docs/SPECIFICATION.md): its node's Compile Firmware, for the interface (POST /projects/:p/firmware with { node }) and the
// MCP's run_process (process firmware, node). An assembly program (its folder's .asm, no .ino) is assembled by Silinx's AVR
// assembler (#5933, core/avr-asm.js), as the browser edition does; else arduino-cli, which the user installs with its
// Arduino AVR core (Silinx installs nothing), compiles the node's sketch (its folder's .ino, C and C++: core/avr-compile.js; the
// user's, set as its top, #7197) for its board, in a
// folder of its own, build/nodes/<id>/firmware/; its .hex is written to the node's folder, the node's firmware (set to it
// when it had none), which the Board Emulator runs on avr8js. The compiler's errors and warnings are the job's ERROR and
// WARNING lines, by the project's file and line, as Check Syntax's.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { createJob, getJob, capture, runCommand } from './jobs.js';
import { loadConfig, which } from './toolchain.js';
import { projectBenchModel } from '../core/project-bench-model.js';
import { benchFileOf, readBenchModel, systemFileText } from '../core/bench-doc.js';
import { changeNode } from '../core/bench-edit.js';
import { buildNodeSketch } from '../core/avr-sketch-build.js';
import { listedCode, listedDrawings } from '../core/listed-code.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { AVR_GCC_NAME } from '../core/avr-gcc-pin.js';
import { AVR_CORE, AVR_FQBN, AVR_PROPERTIES, assembleNode, compilerMessages, firmwareRefusal, nodeAssembly, nodeSketch, sketchFileOf } from '../core/avr-compile.js';
import { readFirmware } from '../core/avr-firmware.js';
import { avrFlash } from '../core/avr-chips.js';
import { arduinoRam, firmwareMemory, memoryLines, withMemory } from '../core/mcu-memory.js';
import { writeMemoryReport } from './mcu-memory.js';
import { buildPythonNode, isPythonNode } from '../core/python-build.js';
import { buildMicrobitHex, isMicrobitNode } from '../core/microbit-build.js';
import { isTrusted, untrustedMessage } from '../core/trust.js';
import { takeBuildRecord, writeBuildRecord, emptyBuildFolder } from './bench-plan.js';
import { buildTarget, leftLine } from '../core/device-program-build.js';
import { asmSources, sketchSources, microbitSources } from '../core/bench-plan.js';
import { benchTexts } from './bench-texts.js';

const running = new Map();   // project -> job id
/** The firmware compile of the project `name` running, its job, or null (one build of a project at a time, #5489). */
export const runningFirmware = name => { const j = getJob(running.get(name.toLowerCase())); return j?.status === 'running' ? j : null; };
// (where Homebrew and the installers put it, besides PATH: a server started from the Dock has a short PATH)
const DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];

/** arduino-cli's path: config.json's paths['arduino-cli'] (explicit), else PATH's and the usual folders'; or null. */
export function arduinoCliPath(cfg) {
  const explicit = cfg?.paths?.['arduino-cli'];
  if (explicit) return which(String(explicit)) ? String(explicit) : null;
  return which('arduino-cli', DIRS);
}

/**
 * Can an Arduino node's firmware be compiled here? { available, path, version, core (its Arduino AVR core's version,
 * or null), reason }: arduino-cli found and its core installed, or why not.
 */
export async function detectAvrCompiler(cfg = null) {
  const bin = arduinoCliPath(cfg ?? await loadConfig());
  if (!bin) return { available: false, path: null, version: null, core: null, reason: 'arduino-cli not found (install it and its Arduino AVR core: arduino-cli core install arduino:avr)' };
  const v = await capture(bin, ['version'], { timeoutMs: 10000 });
  const version = /Version:\s*([\w.\-]+)/.exec(v.out || '')?.[1] || null;
  const c = await capture(bin, ['core', 'list', '--format', 'json'], { timeoutMs: 20000 });
  let core = null;
  try {
    const j = JSON.parse(c.out.slice(c.out.indexOf('{')));
    const p = (j.platforms || j || []).find?.(x => x.id === AVR_CORE);
    core = p ? (p.installed_version || p.installed || p.version || '?') : null;
  } catch { /* not JSON: none */ }
  if (!core) return { available: false, path: bin, version, core: null, reason: `arduino-cli ${version || ''} found, without its Arduino AVR core (arduino-cli core install ${AVR_CORE})`.replace('  ', ' ') };
  return { available: true, path: bin, version, core, reason: `arduino-cli ${version || ''} with the Arduino AVR core ${core}`.replace('  ', ' ') };
}

/**
 * What builds a sketch here (#5934): arduino-cli when config.json names it (paths["arduino-cli"]: its libraries, a board
 * core of its own), else Silinx's avr-gcc, Arduino's toolchain in WebAssembly (server/avr-gcc.js: no install, downloaded
 * once). { kind ('avr-gcc' | 'arduino-cli'), available, path, reason }.
 */
export async function sketchCompiler(cfg = null) {
  cfg ??= await loadConfig();
  if (cfg?.paths?.['arduino-cli']) return { kind: 'arduino-cli', ...await detectAvrCompiler(cfg) };
  const { avrGccPresent } = await import('./avr-gcc.js');
  return { kind: 'avr-gcc', available: true, path: null, reason: `${AVR_GCC_NAME}, ${avrGccPresent() ? 'kept on this computer' : 'downloaded from npm\'s registry on its first use'}` };
}

// the node's sketch built by Silinx's avr-gcc (core/avr-sketch-build.js, as the browser edition does): its lines logged
async function buildWithAvrGcc(job, name, node, sketch) {
  const { serverAvrGcc } = await import('./avr-gcc.js');
  const gcc = await serverAvrGcc({ log: l => job.log(l) });
  job.checkCancelled();
  return buildNodeSketch(gcc, node, sketch, f => P.readFile(name, f));
}

// the project's System, its document's path and text
async function systemOf(name) {
  const pj = await P.readProject(name);
  // (its trust asked by the tools that need it, startFirmwareCompile's nativeRefusal: a compiler of this computer only, #7946)
  const files = await P.fileTree(name);
  const file = benchFileOf(files);
  const texts = await benchTexts(name, files, file), text = file ? texts[file] : '';
  const r = projectBenchModel(pj, { files, texts });
  if (r.error) throw new P.HttpError(400, `${r.system}: ${r.error}`);
  if (!r.model || r.implicit) throw new P.HttpError(400, `the project '${name}' has no device on its bench: a firmware is compiled for a microcontroller of the bench`);
  return { pj, files, file, text, nodes: r.model.nodes, preferred: pj.preferredLanguage ?? null };
}

/**
 * The refusal of a Build of the untrusted project `name` (`pj` its project) by a compiler of this computer, which runs on
 * the project's own text and reads its includes from this computer (#2830): arduino-cli (`sketch` sketchCompiler's) and
 * Microchip's XC16 (`xc16` detectXc16's, via local, ssh or docker); or null. Silinx's own compilers in WebAssembly (avr-gcc,
 * XC16, clang-arm, msp430-elf-gcc) and assemblers run in their sandbox: no trust asked (#7946).
 */
export function nativeRefusal(name, pj, { sketch = null, xc16 = null } = {}) {
  if (isTrusted(pj)) return null;
  if (sketch?.kind === 'arduino-cli') return untrustedMessage(name, 'arduino-cli', pj);
  if (xc16 && xc16.via !== 'silinx') return untrustedMessage(name, 'XC16', pj);
  return null;
}

// the node's folder made a sketch in build/nodes/<id>/firmware/<name>/ (arduino-cli's: its folder named as its main .ino)
async function sketchDir(name, node, sketch) {
  const root = P.safeJoin(P.projectDir(name), path.join('build', 'nodes', node.id, 'firmware'));
  await emptyBuildFolder(root);   // (its last build's record kept, #7947)
  const dir = path.join(root, sketch.name);
  for (const f of sketch.sources) {
    const to = P.safeJoin(dir, f.slice(node.id.length + 1));
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(P.safeJoin(P.projectDir(name), f), to);
  }
  for (const u of sketch.extra ?? []) await fs.writeFile(path.join(dir, u.file), u.text);   // (its listed modules' code, #7193)
  return { root, dir };
}

// a drawing's unit its program does not call (#7197, core/device-units.js), a pin two of them take (#7239): said by its build
async function sayUncalled(job, name, node, files) {
  const { uncalledUnits, uncalledLine, unitSources, pinClashes, unitsOf } = await import('../core/device-units.js');
  const texts = Object.fromEntries(await Promise.all(unitSources(files, node.id).map(async (f) => [f, await P.readFile(name, f).catch(() => '')])));
  for (const u of uncalledUnits(texts)) job.log(uncalledLine(u, node.id));
  // (a pin two of its drawings take, one writing it, #7239)
  for (const w of pinClashes(node.id, unitsOf(texts))) job.log(`WARNING: ${w}`);
}

/** One node's firmware compiled (the System `sys`: systemOf's; arduino-cli `bin`, or none: Silinx's avr-gcc, #5934): its
 *  lines logged, its .hex written; its result (Build All's too, server/bench-build-all.js). */
export async function compileOne(job, name, sys, node, bin) {
  // (its program the user's, set as its top: no sketch made from its drawings since #7197)
  const files = sys.files;
  // (an assembly program, its folder's .asm with no sketch: Silinx's AVR assembler, no arduino-cli, #5933)
  const asm = nodeAssembly(node, files);
  if (asm) return assembleOne(job, name, node, asm, files);
  const sketch = nodeSketch(node, files);
  if (sketch.error) throw new Error(sketch.error);
  // (the drawn modules it lists from outside its folder, #7193: their code made for its pins, beside its sketch's files)
  const listed = await listedCode(node, files, (f) => P.readFile(name, f), sys.preferred);
  for (const l of [...listed.lines, ...listed.errors]) job.log(l);
  if (listed.errors.length) throw new Error(`${node.id}: a module it lists is not made (${listed.errors.length} error(s))`);
  sketch.extra = listed.units;
  await sayUncalled(job, name, node, files);
  // (what its .hex is built from, for the System's build plan, #5489: its sources as they are now, its listed drawings too)
  const record = await takeBuildRecord(name, { ...node, firmware: node.firmware || sketch.hex }, [...sketchSources(files, node.id), ...listed.units.map((u) => u.from)]);
  if (!bin) {
    // (no arduino-cli named: Silinx's avr-gcc, #5934)
    const r = await buildWithAvrGcc(job, name, node, sketch);
    for (const l of r.lines) job.log(l);
    if (!r.ok) throw new Error(r.error);
    await P.writeFile(name, sketch.hex, r.hex);
    if (r.elf) await P.writeFile(name, debugElfPath(node.id), elfText(r.elf));   // (its ELF, its debugger's, #6618)
    const dir = P.safeJoin(P.projectDir(name), path.join('build', 'nodes', node.id, 'firmware'));
    await fs.rm(dir, { recursive: true, force: true });
    await fs.mkdir(dir, { recursive: true });
    await writeBuildRecord(name, node, record);
    await writeMemoryReport(name, r.memory);
    return { node: node.id, hex: sketch.hex, size: r.size, warnings: r.warnings, set: !node.firmware };
  }
  const { root, dir } = await sketchDir(name, node, sketch);
  const out = path.join(root, 'out');
  const fqbn = AVR_FQBN[node.board];
  job.log(`${node.id}: its sketch ${sketch.main} (${sketch.sources.length} file(s) of ${node.id}/) for ${node.board} (${fqbn}), by arduino-cli, in build/nodes/${node.id}/firmware/.`);
  const text = [];
  // (its lines the console's once parsed: the job's own log not the compiler's raw output, which names the build folder)
  const quiet = { get cancelled() { return job.cancelled; }, procs: job.procs, log: () => {} };
  const code = await runCommand(quiet, bin, ['compile', '--fqbn', fqbn, ...(AVR_PROPERTIES[node.board] ?? []).flatMap(p => ['--build-property', p]), '--warnings', 'default', '--build-path', path.join(root, 'build'), '--output-dir', out, dir],
    { echo: false, onLine: l => text.push(l) });
  job.checkCancelled();
  const { errors, warnings } = compilerMessages(text.join('\n'), p => sketchFileOf(p, dir, node.id));
  for (const l of [...errors, ...warnings]) job.log(l);
  if (code !== 0) {
    if (!errors.length) job.log(`ERROR: ${node.id}: arduino-cli failed (exit code ${code}): ${text.filter(l => l.trim()).slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    throw new Error(`${node.id}: its sketch did not compile (${errors.length || 1} error(s), ${warnings.length} warning(s))`);
  }
  const hex = await fs.readFile(path.join(out, `${sketch.name}.ino.hex`), 'utf8').catch(() => null);
  if (hex == null) throw new Error(`${node.id}: arduino-cli made no ${sketch.name}.ino.hex`);
  const fw = readFirmware(sketch.hex, hex, avrFlash(node.board));
  if (fw.error) throw new Error(fw.error);
  await P.writeFile(name, sketch.hex, hex);
  // (its ELF, arduino-cli's with -g: its debugger's, #6618)
  const elf = await fs.readFile(path.join(out, `${sketch.name}.ino.elf`)).catch(() => null);
  if (elf) await P.writeFile(name, debugElfPath(node.id), elfText(new Uint8Array(elf)));
  await writeBuildRecord(name, node, record);
  job.log(`${node.id}: its firmware ${sketch.hex}, ${fw.size} bytes of the flash.`);
  // (its memory report: its flash, and the static data arduino-cli's compile says, #6542)
  const memory = firmwareMemory(node, { flash: fw.size, ram: arduinoRam(text.join('\n')) });
  for (const l of memoryLines(memory)) job.log(l);
  await writeMemoryReport(name, memory);
  return { node: node.id, hex: sketch.hex, size: fw.size, warnings: warnings.length + memory.warnings.length, set: !node.firmware };
}

// the node's .asm assembled (core/avr-compile.js assembleNode, as the browser edition does): its lines logged, its .hex written
async function assembleOne(job, name, node, asm, files) {
  const record = await takeBuildRecord(name, { ...node, firmware: node.firmware || asm.hex }, asmSources(files, node.id));
  const a = await assembleNode(node, asm, await P.readFile(name, asm.main));
  // (its memory report, #6542)
  const r = a.ok ? withMemory(a, firmwareMemory(node, { flash: a.size, assembly: true })) : a;
  for (const l of r.lines) job.log(l);
  if (!r.ok) throw new Error(r.error);
  await P.writeFile(name, asm.hex, r.hex);
  // (its build folder, where the record of what it was built from lives: made fresh, as a sketch's is)
  const dir = P.safeJoin(P.projectDir(name), path.join('build', 'nodes', node.id, 'firmware'));
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  await writeBuildRecord(name, node, record);
  await writeMemoryReport(name, r.memory);
  return { node: node.id, hex: asm.hex, size: r.size, warnings: r.warnings, set: !node.firmware };
}

/** The node `n`'s own Build by `compile(node)` (its result compileOne's): a firmware made outside Silinx is left as it is (`left`), another made
 *  and set as its own (core/device-program-build.js buildTarget, #10453). */
export async function ownBuild(name, sys, n, compile) {
  const { node, left } = await buildTarget(n, sys.files, f => P.readFile(name, f));
  const made = await compile(node);
  return left ? { ...made, set: true, left } : made;
}

/** The nodes of `made` (compileOne's results) that had no firmware, or one made outside Silinx (`left`), get the one made: their System
 *  document written once. */
export async function setMadeFirmwares(j, name, sys, made) {
  const unset = made.filter(m => m.set);
  if (!unset.length || !sys.file || j.cancelled) return;
  // (read again: the document as it is now, an edit during the compile kept)
  let m = readBenchModel(await P.readFile(name, sys.file).catch(() => sys.text), { path: sys.file, project: name }).system;
  for (const u of m ? unset : []) { const r = changeNode(m, u.node, { firmware: u.hex }); if (!r.error) m = r.system; }
  if (m) {
    await P.writeFile(name, sys.file, systemFileText(sys.file, m, await P.readFile(name, sys.file).catch(() => '')));   // (a bench-only project's: its bench, #6477)
    for (const u of unset) j.log(u.left ? leftLine(u.node, u) : `${u.node}: its firmware set to ${u.hex} in ${sys.file}.`);
  }
}

/**
 * A job compiling the firmware of the microcontroller node `node` of the project `name` (its id), or of every one of
 * its Arduino, PIC24 and STM32 nodes ('*'), one after another: an Arduino's by arduino-cli, a PIC24's by XC16
 * (server/xc16-compile.js, #5482), an STM32's by arm-none-eabi-gcc (server/stm32-device-build.js, #6647), an MSP430's by
 * msp430-elf-gcc in WebAssembly (server/msp430-device-build.js, #6648), a Pico's C by clang-arm (#9231), a PIC16's by
 * Silinx's own compiler (server/pic16-device-build.js, #10325). A node that fails is said and the next one goes on; the job fails when one did. The
 * nodes with no firmware get the one made (their System document written).
 */
export async function startFirmwareCompile(name, { node } = {}) {
  const sys = await systemOf(name);
  const mcus = sys.nodes.filter(n => n.kind === 'mcu');
  // (Build All: a micro:bit's .hex made too, #6646)
  const every = node === '*' ? mcus.filter(n => !firmwareRefusal(n) || isMicrobitNode(n)) : sys.nodes.filter(n => n.id === node);
  if (node !== '*' && !every.length) throw new P.HttpError(400, `no device '${node}' on the bench of '${name}' (its microcontrollers: ${mcus.map(n => n.id).join(', ') || 'none'})`);
  if (!every.length) throw new P.HttpError(400, `the bench of '${name}' has no Arduino, PIC16, PIC24, STM32 or MSP430 board`);
  // (every one: a firmware made outside Silinx left as it is, as Build All leaves it, #10453)
  const given = node === '*' ? (await Promise.all(every.map(n => buildTarget(n, sys.files, f => P.readFile(name, f))))).map(r => r.left) : [];
  const chosen = every.filter((n, i) => !given[i]);
  // (a Python node's Build: its program checked and measured, nothing compiled, #6542)
  if (node !== '*' && isPythonNode(chosen[0])) return startPythonBuild(name, sys, chosen[0]);
  const why = node !== '*' && firmwareRefusal(chosen[0]);
  if (why) throw new P.HttpError(400, why);
  const { isPic24 } = await import('../core/xc16-compile.js');
  const { isStm32, isMsp430, isPic16, isRa4m1, isRp2040C, isEsp32c3C } = await import('../core/bench-plan.js');
  const stms = chosen.filter(n => isStm32(n) || isRa4m1(n)), pics = chosen.filter(isPic24), avrs = chosen.filter(n => !isPic24(n) && !isStm32(n) && !isMsp430(n) && !isPic16(n) && !isRa4m1(n) && !isRp2040C(n) && !isEsp32c3C(n) && !isMicrobitNode(n));
  // (a Raspberry Pi Pico's C by clang-arm in WebAssembly, #9231: server/rp2040-device-build.js)
  const R = chosen.some(isRp2040C) ? await import('./rp2040-device-build.js') : null;
  // (an ESP32-C3's C by clang-riscv in WebAssembly, #9232: server/esp32c3-device-build.js)
  const E = chosen.some(isEsp32c3C) ? await import('./esp32c3-device-build.js') : null;
  // (an MSP430's C by msp430-elf-gcc in WebAssembly, #6648: server/msp430-device-build.js)
  const M = chosen.some(isMsp430) ? await import('./msp430-device-build.js') : null;
  // (a PIC16's C by Silinx's own compiler, #10325: server/pic16-device-build.js)
  const K = chosen.some(isPic16) ? await import('./pic16-device-build.js') : null;
  // (an STM32's C by this computer's arm-none-eabi-gcc, #6647: server/stm32-device-build.js; with none, by clang-arm in
  // WebAssembly, installed or downloaded by its first use, #7817; an Arduino Uno R4's, #10124, by clang-arm alone)
  const S = stms.length ? await import('./stm32-device-build.js') : null;
  const gcc = chosen.some(isStm32) && isTrusted(sys.pj) ? await S.stm32Gcc().catch(() => null) : null;   // (a trusted project's only, #7946)
  // (a sketch's compiler: Silinx's avr-gcc, or the arduino-cli config.json names, #5934; an assembly program Silinx's assembler, #5933)
  const tool = avrs.some(n => !nodeAssembly(n, sys.files)) ? await sketchCompiler() : null;
  const X = pics.length ? await import('./xc16-compile.js') : null;
  // (XC16 for the PIC24s' C only: an assembly program is silinx-pic24's assembler's, #5932)
  const { nodePic24Assembly } = await import('../core/pic24-asm-device.js');
  const needXc16 = pics.some(n => !nodePic24Assembly(n, sys.files));
  const xc16 = needXc16 ? await X.detectXc16() : null;
  const refused = nativeRefusal(name, sys.pj, { sketch: tool, xc16 });
  if (refused) throw new P.HttpError(403, refused);
  if (tool && !tool.available) throw new P.HttpError(400, `Build needs arduino-cli on the local server: ${tool.reason}`);
  if (xc16 && !xc16.available) throw new P.HttpError(400, `Build needs XC16 on the local server or the ISE machine: ${xc16.reason}`);
  const key = name.toLowerCase();
  const was = running.get(key);
  if (was && getJob(was)?.status === 'running') throw new P.HttpError(409, `a firmware of '${name}' is already being compiled (job ${was}); wait for it or cancel it`);
  const job = createJob('firmware', async j => {
    const failed = [], made = [];
    every.forEach((n, i) => { if (given[i]) j.log(`${n.id}: ${given[i]}, made outside Silinx, is left as it is`); });
    for (const n of chosen) {
      try { made.push(isMicrobitNode(n) ? await pythonOne(j, name, sys, n) : await ownBuild(name, sys, n, x => isMsp430(x) ? M.compileMsp430Node(j, name, sys, x) : isPic16(x) ? K.compilePic16Node(j, name, sys, x) : isRp2040C(x) ? R.compileRp2040Node(j, name, sys, x) : isEsp32c3C(x) ? E.compileEsp32c3Node(j, name, sys, x) : isStm32(x) || isRa4m1(n) ? (gcc && isStm32(n) ? S.compileStm32Node(j, name, sys, x, gcc) : S.compileStm32NodeClang(j, name, sys, x)) : isPic24(x) ? X.compilePic24(j, name, sys, x, xc16) : compileOne(j, name, sys, x, tool?.kind === 'arduino-cli' ? tool.path : null))); }
      catch (e) { if (e?.name === 'JobCancelled') throw e; failed.push(n.id); j.log(`ERROR: ${n.id}: ${e.message}`); }
    }
    await setMadeFirmwares(j, name, sys, made);
    if (failed.length) throw new Error(`the device(s) ${failed.join(', ')} failed`);
    return { nodes: made };
  }, { meta: { project: name, node, toolchain: !stms.length && !pics.length && !avrs.length && M ? 'msp430-gcc' : !stms.length && !pics.length && !avrs.length && R ? 'clang-arm' : !stms.length && !pics.length && !avrs.length && E ? 'clang-riscv' : !stms.length && !pics.length && !avrs.length && K ? 'pic16-cc' : stms.length && !pics.length && !avrs.length ? (gcc ? 'arm-gcc' : 'clang-arm') : !pics.length ? (!tool ? 'avr-asm' : tool.kind === 'avr-gcc' ? 'avr-gcc' : 'arduino') : !avrs.length ? (xc16 ? 'xc16' : 'pic24-asm') : 'arduino+xc16' } });
  running.set(key, job.id);
  return job;
}

// a Python node's Build (core/python-build.js, as the browser edition's): its .py checked by MicroPython's compiler, its
// files measured against its file system, its memory report written; a micro:bit's .hex made too (#6646: what it is built
// from recorded); its result (a micro:bit's: { node, hex }) or null
export async function pythonOne(j, name, sys, n) {
  const { checkPython } = await import('../core/py-check.js');
  const r = await buildPythonNode(n, sys.files, f => P.readFile(name, f), checkPython, sys.preferred);
  for (const l of r.lines) j.log(l);
  if (!r.ok) throw new Error(r.error);
  await writeMemoryReport(name, r.memory);
  if (!isMicrobitNode(n)) return null;
  const { microbitFirmwareText } = await import('./microbit-firmware.js');
  const record = await takeBuildRecord(name, n, [...microbitSources(n, sys.files), ...listedDrawings(n, sys.files).drawings]);   // (its listed drawings too, #7388)
  const h = await buildMicrobitHex(n, sys.files, f => P.readFile(name, f), microbitFirmwareText);
  for (const l of h.lines) j.log(l);
  if (!h.ok) throw new Error(h.error);
  await P.writeFile(name, h.path, h.hex);
  await fs.mkdir(P.safeJoin(P.projectDir(name), path.join('build', 'nodes', n.id, 'firmware')), { recursive: true });
  await writeBuildRecord(name, n, record);
  return { node: n.id, hex: h.path };
}

// one Python node's Build as a job of its own; one build of a project at a time
function startPythonBuild(name, sys, n) {
  const key = name.toLowerCase(), was = running.get(key);
  if (was && getJob(was)?.status === 'running') throw new P.HttpError(409, `a firmware of '${name}' is already being compiled (job ${was}); wait for it or cancel it`);
  const job = createJob('firmware', async j => {
    const made = await pythonOne(j, name, sys, n);
    return { nodes: made ? [made] : [] };
  }, { meta: { project: name, node: n.id, toolchain: 'micropython' } });
  running.set(key, job.id);
  return job;
}
