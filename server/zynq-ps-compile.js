// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq board's PS program compiled by the local server (#4687, part 1): Compile PS Program, for the MCP's run_process
// (process ps, node) and the interface. arm-none-eabi-gcc is the user's (Arm GNU Toolchain; Silinx installs nothing,
// ships nothing of it): config.json's paths['arm-none-eabi-gcc'], else the PATH, Homebrew's folders or Arm's macOS
// installer's (/Applications/ArmGNUToolchain/<version>/arm-none-eabi/bin). The program's sources (core/zynq-ps-compile.js:
// the node's ps/, a single device project's at its root) are copied into its build folder's src/ (build/nodes/<id>/ps/, a Board
// project's build/ps/), Silinx's startup code and linker script into its silinx/ (when the user has none), and linked
// there to out/<id>.elf (a single device project's out/ps.elf), checked to be in its memory (the on-chip one, or the DDR, #4692), where #4687's next part loads
// it over JTAG. The compiler's errors and warnings are the job's ERROR and WARNING lines, by the project's file and line.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { createJob, getJob, capture, runCommand } from './jobs.js';
import { loadConfig, which } from './toolchain.js';
import { benchFileOf } from '../core/bench-doc.js';
import { textOfBytes } from '../core/file-bytes.js';
import { bootBitstream, psBootImage, psBootLines, psBootPath } from '../core/zynq-ps-boot.js';
import { nodePs } from '../core/zynq-ps-clocks.js';
import { ARM_GCC_IMAGE, psBuildDir, psCommand, psDoneLine, psElf, psFileOf, psLinkerScript, psMessages, psNodeOfProject, psProgramIrq, psRecord, psRecordPath, psScript, psStartLine, psStartup } from '../core/zynq-ps-compile.js';
import { localImage, runInImage, runInLocalImage } from './image-remote.js';
import { buildFolder } from './build-folder.js';

const GCC = 'arm-none-eabi-gcc';
// (where Homebrew puts it, besides PATH: a server started from the Dock has a short PATH; Arm's macOS installer's)
const DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
const ARM_APPS = '/Applications/ArmGNUToolchain';
const IMAGE = /^[A-Za-z0-9][\w.\/:@-]*$/;
const running = new Map();   // project -> job id

/** arm-none-eabi-gcc's path: config.json's paths['arm-none-eabi-gcc'] (explicit), else the PATH's, the usual folders'
 *  or Arm's installer's newest; or null. `apps`: where Arm's macOS installer puts it. */
export function armGccPath(cfg, { apps = ARM_APPS } = {}) {
  const explicit = cfg?.paths?.[GCC];
  if (explicit) return which(String(explicit)) ? String(explicit) : null;
  let installed = [];
  try { installed = fss.readdirSync(apps).sort().reverse().map((v) => path.join(apps, v, 'arm-none-eabi', 'bin')); } catch { /* none */ }
  return which(GCC, [...DIRS, ...installed]);
}

// this computer's arm-none-eabi-gcc: { available, path, version, reason }
async function localGcc(cfg, opts) {
  const bin = armGccPath(cfg, opts);
  if (!bin) return { available: false, path: null, version: null, reason: `${GCC} not found (the Arm GNU Toolchain: on the PATH or in config.json's paths['${GCC}'])` };
  const v = await capture(bin, ['--version'], { timeoutMs: 10000 });
  const version = /\)\s*(\d+\.\d+(?:\.\d+)?)/.exec(v.out || '')?.[1] || /(\d+\.\d+\.\d+)/.exec(v.out || '')?.[1] || null;
  if (v.code !== 0 && v.code != null) return { available: false, path: bin, version: null, reason: `${bin} did not run (${GCC} --version: exit code ${v.code})` };
  return { available: true, path: bin, version, reason: `${GCC} ${version || ''} installed here`.replace('  ', ' ') };
}

/**
 * Can a PS program be compiled, and where? As XC16's (server/xc16-compile.js detectXc16): this computer's
 * arm-none-eabi-gcc, or its Docker image on the ISE machine (config.json's armGcc.image, ARM_GCC_IMAGE by default) over
 * ssh; config.json's armGcc.mode ('local' or 'ssh') chooses one, else this computer's when it has one; 'docker' the image in
 * this computer's Docker (the ISE runner's nightly tests, #6019). { available, via ('local' | 'ssh' | 'docker' | null),
 * path, version, image, reason, local: { available, reason }, remote: { available, reason } }.
 */
export async function detectArmGcc(cfg = null, opts = {}) {
  cfg ??= await loadConfig();
  const mode = ['local', 'ssh', 'docker'].includes(cfg.armGcc?.mode) ? cfg.armGcc.mode : 'auto';
  const image = cfg.armGcc?.image || ARM_GCC_IMAGE;
  const l = mode === 'ssh' || mode === 'docker' ? { available: false, path: null, version: null, reason: `not used (config.json's armGcc.mode is ${mode})` } : await localGcc(cfg, opts);
  let remote, docker = null;
  if (mode === 'local') remote = { available: false, reason: 'not used (config.json\'s armGcc.mode is local)' };
  else if (!IMAGE.test(image)) remote = { available: false, reason: 'config.json\'s armGcc.image is not an image\'s name' };
  else if (mode === 'docker') ({ docker, ...remote } = await localImage(image));
  else if (!cfg.ssh?.host) remote = { available: false, reason: 'no ISE machine (no ssh host in the toolchain settings)' };
  else if (!which('ssh')) remote = { available: false, reason: 'ssh not found' };
  else remote = { available: true, reason: `the image ${image} on the ISE machine, over ssh` };
  const both = { local: { available: l.available, reason: l.reason }, remote };
  if (l.available) return { available: true, via: 'local', path: l.path, version: l.version, image: null, reason: `${l.reason}${remote.available ? ' (the ISE machine\'s image not used)' : ''}`, ...both };
  // (the image's version its tag's: silinx/arm-none-eabi:12.2; `docker` this computer's, the image in its Docker)
  if (remote.available) return { available: true, via: mode === 'docker' ? 'docker' : 'ssh', path: null, version: /:v?(\d+(?:\.\d+)*)$/.exec(image)?.[1] || null, image, reason: `${GCC} in ${remote.reason} (${l.reason})`, ...both, ...(docker ? { docker } : {}) };
  return { available: false, via: null, path: l.path, version: l.version, image: null, reason: `${l.reason}; ${remote.reason}`, ...both };
}

/** The project's node whose PS program is compiled or run: a System's FPGA node on a Zynq board (`node`, its id), a
 *  Single device project's implicit node (no `node`); { files, node }. `tool`: the program the refusal of an untrusted project
 *  names. */
export async function psNodeOf(name, node, tool = GCC) {
  const pj = await P.readProject(name);
  const files = await P.fileTree(name);
  const file = benchFileOf(files);
  const text = file ? await P.readFile(name, file).catch(() => '') : '';
  const r = psNodeOfProject(name, pj, files, file ? { [file]: text } : {}, node, tool);
  if (r.error) throw new P.HttpError(r.status, r.error);
  return { files, node: r.node };
}

// the program's sources copied into its build folder's src/, Silinx's startup and linker script into silinx/
async function buildDir(name, node, prog) {
  const root = await buildFolder(name, psBuildDir(node));
  await fs.rm(root, { recursive: true, force: true });
  for (const f of prog.sources) {
    const to = P.safeJoin(root, path.join('src', f.slice(prog.dir.length + 1)));
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(P.safeJoin(P.projectDir(name), f), to);
  }
  await fs.mkdir(path.join(root, 'silinx'), { recursive: true });
  await fs.writeFile(path.join(root, 'silinx', 'startup.S'), psStartup(prog.memory, prog.irq));
  await fs.writeFile(path.join(root, 'silinx', 'ps.ld'), psLinkerScript(prog.memory));
  await fs.mkdir(path.join(root, 'out'), { recursive: true });
  return root;
}

/** The entry of the Zynq device `node` in its bench's build plan, a lone device's own (its bitstream, whether it is up to date). */
export const bitEntry = async (name, node) => await (await import('./lone-zynq.js')).entry(name)
  ?? (await (await import('./bench-plan.js')).readBuildPlan(name)).nodes.find((e) => e.id === node.id);

// the bitstream for the node's boot image, or why none (#4692)
async function bitstreamOf(name, node) {
  let entry;
  try {
    entry = await bitEntry(name, node);
  } catch (e) { return { why: `whether its bitstream is up to date could not be read: ${e.message}` }; }
  return bootBitstream(node, entry, (f) => fs.readFile(P.safeJoin(P.projectDir(name), f)));
}

/** One node's PS program compiled (`gcc`: arm-none-eabi-gcc's path): its lines logged; its result { node, elf (its
 *  path in the project), boot (its boot image's, or null), entry, size, memsz, warnings }. */
async function compilePs(job, name, files, node, tool) {
  const prog = await psProgramIrq(node, files, (f) => P.readFile(name, f));
  if (prog.error) throw new Error(prog.error);
  const root = await buildDir(name, node, prog);
  const units = prog.units.map((f) => `src/${f.slice(prog.dir.length + 1)}`);
  job.log(psStartLine(node, prog, tool.via === 'local' ? GCC : `${GCC} in the image ${tool.image} ${tool.via === 'docker' ? 'in this computer\'s Docker' : 'on the ISE machine'}`));
  const text = [];
  // (its lines the console's once parsed: the job's own log not the compiler's raw output, which names the build folder)
  const quiet = { get cancelled() { return job.cancelled; }, procs: job.procs, log: (l) => text.push(String(l)) };
  const onLine = null;   // (quiet.log has every line already: runCommand gives each to both, #6262)
  let code;
  if (tool.via !== 'local') {
    await fs.writeFile(path.join(root, 'build.sh'), psScript({ prog, units }));
    const who = node.id;
    if (tool.via === 'docker') code = await runInLocalImage(quiet, { root, image: tool.image, docker: tool.docker }, onLine);
    else code = await runInImage(quiet, await loadConfig(), { remote: `${name}.${node.id}.arm`, root, image: tool.image, who, tool: GCC }, onLine, (l) => job.log(l));
  } else {
    const [cmd, args] = psCommand({ gcc: tool.path, prog, units });
    code = await runCommand(quiet, cmd, args, { cwd: root, echo: false, onLine });
  }
  job.checkCancelled();
  const { errors, warnings } = psMessages(text.join('\n'), (p) => psFileOf(p, root, prog), prog.memory);
  for (const l of [...errors, ...warnings]) job.log(l);
  if (code !== 0) {
    if (tool.via !== 'local' && text.some((l) => /No such image|Unable to find image/i.test(l))) job.log(`ERROR: the image ${tool.image} is not ${tool.via === 'docker' ? 'in this computer\'s Docker' : 'on the ISE machine'} (build it there from Debian's gcc-arm-none-eabi and libnewlib-arm-none-eabi)`);
    else if (!errors.length) job.log(`ERROR: ${GCC} failed (exit code ${code}): ${text.filter((l) => l.trim() && !/^\$ /.test(l)).slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    throw new Error(`its PS program did not compile (${errors.length || 1} error(s), ${warnings.length} warning(s))`);
  }
  const bytes = await fs.readFile(path.join(root, prog.elf)).catch(() => null);
  if (!bytes) throw new Error(`${GCC} made no ${prog.elf}`);
  const elf = psElf(new Uint8Array(bytes), prog.memory);
  if (elf.error) throw new Error(elf.error);
  const at = `${psBuildDir(node)}/${prog.elf}`;
  // (what it was compiled from, the copies in src/, read as the project's files are, in whatever encoding: a run of the compiled program checks it, #4690)
  const { projectDeviceParts } = await import('./device-identity.js'), part = (await projectDeviceParts(name))[node.id];   // (#11362)
  const record = await psRecord(prog, async (f) => textOfBytes(await fs.readFile(path.join(root, 'src', f.slice(prog.dir.length + 1)))));
  await fs.writeFile(P.safeJoin(P.projectDir(name), psRecordPath(node)), JSON.stringify({ ...record, ...(part ? { part } : {}) }, null, 2) + '\n');
  job.log(psDoneLine(node, at, elf, prog.memory));
  // (and as a boot image, for an SD card, #4692)
  const { bit, why } = await bitstreamOf(name, node), boot = psBootImage({ elf, ps: nodePs(node), bit }), said = psBootLines(node, boot, why);
  if (!boot.error) await fs.writeFile(P.safeJoin(P.projectDir(name), psBootPath(node)), boot.bytes);
  for (const l of said) job.log(l);
  return { node: node.id, elf: at, boot: boot.error ? null : psBootPath(node), entry: elf.entry, size: elf.size, memsz: elf.memsz, warnings: warnings.length + said.length - 1 };
}

/**
 * A job compiling the PS program of the project `name`: a System's Zynq node's (`node`, its id), a single device project's on a
 * Zynq board (no node). Refused, with its reason, before it starts: an untrusted project, a node with no processing
 * system, no compiler.
 */
export async function startPsCompile(name, { node } = {}) {
  const { files, node: n } = await psNodeOf(name, node);
  const prog = await psProgramIrq(n, files, (f) => P.readFile(name, f));
  if (prog.error) throw new P.HttpError(400, prog.error);
  const tool = await detectArmGcc();
  if (!tool.available) throw new P.HttpError(400, `Compile PS Program needs ${GCC} on the local server or the ISE machine: ${tool.reason}`);
  const key = name.toLowerCase();
  const was = running.get(key);
  if (was && getJob(was)?.status === 'running') throw new P.HttpError(409, `a PS program of '${name}' is already being compiled (job ${was}); wait for it or cancel it`);
  const job = createJob('ps', (j) => compilePs(j, name, files, n, tool), { meta: { project: name, node: n.id, toolchain: GCC, via: tool.via } });
  running.set(key, job.id);
  return job;
}
