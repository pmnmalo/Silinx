// Silinx - a System's PIC24's or dsPIC33's (#11044) firmware compiled by XC16 (#5482, roadmap #5479's phase 1, docs/SPECIFICATION.md): its
// node's Compile Firmware (server/avr-compile.js's startFirmwareCompile, which hands a PIC24 node here; Build All's,
// server/bench-build-all.js). XC16 is the user's, as ISE is (Silinx installs nothing, ships nothing of it), found in one
// of two places (detectXc16):
//   - installed on this computer: config.json's paths.xc16 (its bin folder), the PATH, /Applications/microchip/xc16/
//     <version>/bin (macOS's installer) or /opt/microchip/xc16/<version>/bin (Linux's);
//   - the Docker image silinx/xc16:2.10 (config.json's xc16.image) on the ISE machine, reached over ssh as ISE's image is
//     (server/ise.js: ssh.host, its build folder under ssh.remoteDir), the node's build folder uploaded and its out/
//     brought back.
// config.json's xc16.mode chooses one of them: 'local', 'ssh', or 'docker' (the image in this computer's Docker, the ISE
// runner's nightly tests, #6019); without one of these, Silinx's XC16 builds (#7813: server/xc16-open.js).
// The node's C and assembly (core/xc16-compile.js) are copied into build/nodes/<id>/firmware/src/ and built there:
// xc16-gcc to out/<id>.elf, xc16-bin2hex to out/<id>.hex, which is written to the node's folder, the node's firmware (set
// to it when it had none), which the Board Emulator runs on silinx-pic24. XC16's errors and warnings are the job's ERROR
// and WARNING lines, by the project's file and line, as Check Syntax's.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { capture, runCommand } from './jobs.js';
import { loadConfig, which } from './toolchain.js';
import { localImage, runInImage, runInLocalImage } from './image-remote.js';
import { XC16_DEVICES, XC16_IMAGE, XC16_OPT, jtagWarning, nodeProgram, pic24FileOf, xc16Commands, xc16Messages, xc16Script } from '../core/xc16-compile.js';
import { mcuBoard } from '../core/bench-doc.js';
import { chipOnBoard } from '../core/boards-mcu.js';
import { isPic30Elf } from '../core/pic24-c-debug.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { xc16Chip } from '../core/xc16-chip.js';
import { takeBuildRecord, writeBuildRecord, emptyBuildFolder } from './bench-plan.js';
import { buildFolder } from './build-folder.js';
import { listedCode } from '../core/listed-code.js';
import { pic24PlanSources } from '../core/bench-plan.js';
import { nodePic24Assembly, assemblePic24Node } from '../core/pic24-asm-device.js';
import { firmwareMemory, memoryLines, xc16Ram } from '../core/mcu-memory.js';
import { writeMemoryReport } from './mcu-memory.js';
import { runOpenXc16, xc16OpenPresent } from './xc16-open.js';
import { XC16_OPEN_NAME } from '../core/xc16-pin.js';

/** Where XC16's installers put it: <folder>/<version>/bin. */
const XC16_DIRS = ['/Applications/microchip/xc16', '/opt/microchip/xc16'];
const IMAGE = /^[A-Za-z0-9][\w.\/:@-]*$/;
const TOOLS = ['xc16-gcc', 'xc16-bin2hex'];
const verKey = v => (/(\d+)\.(\d+)/.exec(v) || [0, 0, 0]).slice(1).map(Number);
const newer = (a, b) => { const [x, y] = [verKey(a), verKey(b)]; return y[0] - x[0] || y[1] - x[1]; };
const hasTools = bin => TOOLS.every(t => which(path.join(bin, t)));

// XC16's bin folder on this computer: { bin } or { reason }
function localBin(cfg, dirs) {
  const explicit = cfg?.paths?.xc16;
  if (explicit) {
    const p = String(explicit), bin = /xc16-gcc(\.exe)?$/.test(p) ? path.dirname(p) : p;
    return hasTools(bin) ? { bin } : { reason: 'config.json\'s paths.xc16 is not a bin folder of XC16 (its xc16-gcc and xc16-bin2hex)' };
  }
  const onPath = which('xc16-gcc');
  if (onPath && hasTools(path.dirname(onPath))) return { bin: path.dirname(onPath) };
  for (const d of dirs) {
    let vs = [];
    try { vs = fss.readdirSync(d).sort(newer); } catch { continue; }
    for (const v of vs) if (hasTools(path.join(d, v, 'bin'))) return { bin: path.join(d, v, 'bin') };
  }
  return { reason: 'no XC16 installed here (MPLAB XC16: its bin folder on the PATH or in config.json\'s paths.xc16)' };
}

/** Silinx's XC16 (#7813): XC16 v2.10 in WebAssembly, @silinx/xc16 (core/xc16-pin.js), detectXc16's answer for it. */
function openXc16() {
  const unused = { available: false, reason: 'not used (Silinx\'s XC16 builds)' };
  return { available: true, via: 'silinx', bin: null, root: null, version: '2.10', image: null,
    reason: `${XC16_OPEN_NAME}${xc16OpenPresent() ? '' : ', downloaded by its first build'}`, local: unused, remote: unused };
}

/**
 * Can a PIC24 node's firmware be compiled, and where? { available, via ('silinx' | 'local' | 'ssh' | 'docker' | null), bin, root (XC16's
 * install folder, this computer's), version (this computer's XC16's, or null), image (the ISE machine's, or null),
 * reason, local: { available, reason }, remote: { available, reason } }: which one is used, and why the other is not.
 * `dirs`: where the installers put XC16 (XC16_DIRS).
 */
export async function detectXc16(cfg = null, { dirs = XC16_DIRS } = {}) {
  cfg ??= await loadConfig();
  // (Silinx's XC16 but when config.json's xc16.mode asks for Microchip's, #7813: the package @silinx/xc16 in WebAssembly,
  // in this process, downloaded by its first build)
  const mode = cfg.xc16?.mode;
  if (!['local', 'ssh', 'docker'].includes(mode)) return openXc16();
  const image = cfg.xc16?.image || XC16_IMAGE;
  let local = { available: false, reason: `not used (config.json's xc16.mode is ${mode})` }, bin = null, root = null, version = null;
  if (mode === 'local') {
    const l = localBin(cfg, dirs);
    if (l.bin) {
      bin = l.bin; root = path.dirname(bin);
      const v = await capture(path.join(bin, 'xc16-gcc'), ['--version'], { timeoutMs: 10000 });
      version = /Microchip v?(\d+\.\d+)/.exec(v.out || '')?.[1] || /\bv(\d+\.\d+)\b/.exec(bin)?.[1] || null;
      // (one device's support is enough, #11823: runXc16 asks for the script of the device it builds for)
      const some = Object.values(XC16_DEVICES).some((d) => fss.existsSync(path.join(root, 'support', d.family, 'gld', d.gld)));
      local = some ? { available: true, reason: `XC16 ${version || ''} installed here`.replace('  ', ' ') }
        : { available: false, reason: `XC16 ${version || ''} installed here, without the PIC24FJ1024GB610's or the dsPIC33EP512MU810's linker script (its PIC24F or dsPIC33E support)`.replace('  ', ' ') };
    } else local = { available: false, reason: l.reason };
  }
  let remote, docker = null;
  if (mode === 'local') remote = { available: false, reason: 'not used (config.json\'s xc16.mode is local)' };
  else if (!IMAGE.test(image)) remote = { available: false, reason: 'config.json\'s xc16.image is not an image\'s name' };
  else if (mode === 'docker') ({ docker, ...remote } = await localImage(image));
  else if (!cfg.ssh?.host) remote = { available: false, reason: 'no ISE machine (no ssh host in the toolchain settings)' };
  else if (!which('ssh')) remote = { available: false, reason: 'ssh not found' };
  else remote = { available: true, reason: `the image ${image} on the ISE machine, over ssh` };
  const both = { local, remote };
  if (local.available) return { available: true, via: 'local', bin, root, version, image: null, reason: local.reason, ...both };
  // (the image's version its tag's: silinx/xc16:2.10; `docker` this computer's, the image in its Docker)
  if (remote.available) return { available: true, via: mode === 'docker' ? 'docker' : 'ssh', bin: null, root: null, version: /:v?(\d+\.\d+)$/.exec(image)?.[1] || null, image, reason: `XC16 in ${remote.reason} (${local.reason})`, ...both, ...(docker ? { docker } : {}) };
  return { available: false, via: null, bin: null, root: null, version, image: null, reason: `${local.reason}; ${remote.reason}`, ...both };
}

// the node's sources copied into its build folder's src/ (its .hex and the compiler's outputs, out/, made there)
async function buildDir(name, node, prog) {
  const root = await buildFolder(name, `build/nodes/${node.id}/firmware`);
  await emptyBuildFolder(root);   // (its last build's record kept, #7947)
  for (const f of prog.sources) {
    const to = P.safeJoin(root, path.join('src', f.slice(node.id.length + 1)));
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(P.safeJoin(P.projectDir(name), f), to);
  }
  await fs.mkdir(path.join(root, 'out'), { recursive: true });
  return root;
}

// XC16 on this computer: its commands run in the build folder, one after another; the first exit code that is not 0
async function runLocal(quiet, root, cmds, onLine) {
  for (const [cmd, args] of cmds) {
    const code = await runCommand(quiet, cmd, args, { cwd: root, echo: false, onLine });
    if (code !== 0) return code;
  }
  return 0;
}

// the node's .s / .asm assembled (core/pic24-asm-device.js, as the browser edition does): its lines logged, its .hex written
async function assembleOne(job, name, node, asm, files) {
  const record = await takeBuildRecord(name, { ...node, firmware: node.firmware || asm.hex }, asm.sources);
  const r = assemblePic24Node(node, asm, await P.readFile(name, asm.main));
  for (const l of r.lines) job.log(l);
  if (!r.ok) throw new Error(r.error);
  await P.writeFile(name, asm.hex, r.hex);
  const dir = await buildFolder(name, `build/nodes/${node.id}/firmware`);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  await writeBuildRecord(name, node, record);
  await writeMemoryReport(name, r.memory);
  return { node: node.id, hex: asm.hex, size: r.words, warnings: r.warnings, set: !node.firmware };
}

// a drawing's unit its program does not call (#7197, core/device-units.js), a pin two of them take (#7239): said by its build
async function sayUncalled(job, name, node, files) {
  const { uncalledUnits, uncalledLine, unitSources, pinClashes, unitsOf } = await import('../core/device-units.js');
  const texts = Object.fromEntries(await Promise.all(unitSources(files, node.id).map(async (f) => [f, await P.readFile(name, f).catch(() => '')])));
  for (const u of uncalledUnits(texts)) job.log(uncalledLine(u, node.id));
  // (a pin two of its drawings take, one writing it, #7239)
  for (const w of pinClashes(node.id, unitsOf(texts))) job.log(`WARNING: ${w}`);
}

/** One PIC24 node's firmware compiled (the System `sys`: server/avr-compile.js systemOf's; XC16 `tool`: detectXc16's):
 *  its lines logged, its .hex written; its result, as an Arduino node's (Build All's too). */
export async function compilePic24(job, name, sys, node, tool = null) {
  // (its program the user's, set as its top: no sketch made from its drawings since #7197)
  const files = sys.files;
  // (an assembly program, its folder's .s / .asm with no C: silinx-pic24's assembler, no XC16, #5932)
  const asm = nodePic24Assembly(node, files);
  if (asm?.error) throw new Error(asm.error);
  if (asm) return assembleOne(job, name, node, asm, files);
  await sayUncalled(job, name, node, files);
  // (the drawn modules it lists from outside its folder, #7193, #7388: their C made for its pins, beside its own sources)
  const listed = await listedCode(node, files, (f) => P.readFile(name, f), sys.preferred);
  for (const l of [...listed.lines, ...listed.errors]) job.log(l);
  if (listed.errors.length) throw new Error(`${node.id}: a module it lists is not made (${listed.errors.length} error(s))`);
  return xc16Build(job, name, node, files, tool, listed.units);
}

/**
 * XC16's `commands` (xc16Commands, or Try it's xc16TryCommands with its `harness`) run on the build folder `root` of the
 * node's program (`device`, `units`) where `tool` (detectXc16's) says: this computer's XC16, its image in this
 * computer's Docker, or on the ISE machine (its remote folder `<project>.<node>.<remoteTag>`). Their output to `quiet`'s
 * log (each line, #6262); `said` a line of the job's own. Its exit code.
 */
export async function runXc16(quiet, { name, node, root, tool, commands, device, units, harness, remoteTag = 'xc16' }, said) {
  if (tool.via === 'silinx') return runOpenXc16(quiet, { root, id: node.id, device, units, harness });
  // (this computer's XC16 with the device's family installed: detectXc16 takes one with any of them)
  if (tool.via === 'local' && !fss.existsSync(path.join(tool.root, 'support', device.family, 'gld', device.gld))) throw new P.HttpError(400, `${node.id}: XC16 ${tool.version || ''} installed here has no linker script of the ${mcuBoard(node.board).mcu} (its ${device.family} support)`.replace('  ', ' '));
  if (tool.via === 'local') return runLocal(quiet, root, commands({ id: node.id, device, units, harness, bin: tool.bin, root: tool.root }), null);
  await fs.writeFile(path.join(root, 'build.sh'), xc16Script({ id: node.id, device, units, harness, commands }));
  if (tool.via === 'docker') return runInLocalImage(quiet, { root, image: tool.image, docker: tool.docker }, null);
  return runInImage(quiet, await loadConfig(), { remote: `${name}.${node.id}.${remoteTag}`, root, image: tool.image, who: node.id, tool: 'XC16' }, null, said);
}

/** The node's program (its folder's C and assembly, the project's `files`; `listed`: the code of the drawn modules it lists,
 *  listedCode's units, #7388) built by XC16 (`tool`: detectXc16's): its
 *  lines logged, its .hex written; compilePic24's result. Compile Firmware's for a node with C; the tests' for an
 *  example's assembly too, XC16's output against silinx-pic24's assembler's (#6019, #6320). */
export async function xc16Build(job, name, node, files, tool, listed = []) {
  const prog = nodeProgram(node, files);
  if (prog.error) throw new Error(prog.error);
  // (what its .hex is built from, for the System's build plan, #5489: its sources as they are now, its listed drawings too)
  const record = await takeBuildRecord(name, { ...node, firmware: node.firmware || prog.hex }, [...pic24PlanSources(files, node.id), ...listed.map(u => u.from)]);
  const root = await buildDir(name, node, prog);
  // (its listed modules' C, #7388: units of its build beside its own, src/<module>.c)
  for (const u of listed) await fs.writeFile(path.join(root, 'src', u.file), u.text);
  const units = [...prog.units.map(f => `src/${f.slice(node.id.length + 1)}`), ...listed.filter(u => /\.c$/.test(u.file)).map(u => `src/${u.file}`)];
  const b = mcuBoard(node.board);
  const where = tool.via === 'silinx' ? XC16_OPEN_NAME : tool.via === 'local' ? `XC16 ${tool.version || ''} on this computer`.replace('  ', ' ') : `XC16 in the image ${tool.image} ${tool.via === 'docker' ? 'in this computer\'s Docker' : 'on the ISE machine'}`;
  job.log(`${node.id}: its program (${prog.units.length} C and assembly file(s) of ${node.id}/) for the ${chipOnBoard(b)}, by ${where}, ${XC16_OPT} (XC16's free licence: -O0 to -O2), in build/nodes/${node.id}/firmware/.`);
  const text = [];
  // (its lines the console's once parsed: the job's own log not the compiler's raw output, which names the build folder)
  const quiet = { get cancelled() { return job.cancelled; }, procs: job.procs, log: l => text.push(String(l)) };
  const code = await runXc16(quiet, { name, node, root, tool, commands: xc16Commands, device: prog.device, units }, l => job.log(l));
  job.checkCancelled();
  const { errors, warnings } = xc16Messages(text.join('\n'), p => pic24FileOf(p, root, node.id));
  for (const l of [...errors, ...warnings]) job.log(l);
  if (code !== 0) {
    if (tool.via !== 'local' && text.some(l => /No such image|Unable to find image/i.test(l))) job.log(`ERROR: ${node.id}: the image ${tool.image} is not ${tool.via === 'docker' ? 'in this computer\'s Docker' : 'on the ISE machine'} (build it there from Microchip's XC16 installer)`);
    else if (!errors.length) job.log(`ERROR: ${node.id}: XC16 failed (exit code ${code}): ${text.filter(l => l.trim() && !/^\$ /.test(l)).slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    throw new Error(`${node.id}: its program did not compile (${errors.length || 1} error(s), ${warnings.length} warning(s))`);
  }
  const hex = await fs.readFile(path.join(root, 'out', `${node.id}.hex`), 'utf8').catch(() => null);
  if (hex == null) throw new Error(`${node.id}: xc16-bin2hex made no out/${node.id}.hex`);
  const chip = await xc16Chip(node.board);
  let parsed;
  try { parsed = chip.parse(hex); } catch (e) { throw new Error(`${node.id}: XC16's out/${node.id}.hex: ${e.message}`); }
  const words = parsed.words;
  // (#6027: the JTAG port left on while the program uses port A, its configuration words the .hex's)
  const texts = await Promise.all(prog.units.map(async f => ({ path: f, text: await fs.readFile(P.safeJoin(P.projectDir(name), f), 'utf8').catch(() => '') })));
  const jtag = jtagWarning(node.id, chip.config(parsed), texts);
  if (jtag) { job.log(jtag); warnings.push(jtag); }
  await P.writeFile(name, prog.hex, hex);
  // (its ELF kept, its debugger's: its C lines and globals in a Simulate run, #7069: core/pic24-c-debug.js)
  const elf = await fs.readFile(path.join(root, 'out', `${node.id}.elf`)).then(b => new Uint8Array(b), () => null);
  if (elf && isPic30Elf(elf)) await P.writeFile(name, debugElfPath(node.id), elfText(elf));
  await writeBuildRecord(name, node, record);
  job.log(`${node.id}: its firmware ${prog.hex}, ${words} program word(s).`);
  // (its memory report: its program words, and the data memory its linker's map says, #6542)
  const map = await fs.readFile(path.join(root, 'out', `${node.id}.map`), 'utf8').catch(() => '');
  const memory = firmwareMemory(node, { flash: words, ram: xc16Ram(map) });
  for (const l of memoryLines(memory)) job.log(l);
  await writeMemoryReport(name, memory);
  return { node: node.id, hex: prog.hex, size: words, warnings: warnings.length + memory.warnings.length, set: !node.firmware };
}
