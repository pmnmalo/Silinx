// REST routes for implementation (ISE), programming, JTAG, jobs, toolchain, devices and .xise.
// Registered by server.js on the /api router.

import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import fss from 'node:fs';
import path from 'node:path';
import { getDeviceDb, resolveBoard } from './devices.js';
import { createJob, getJob, cancelJob, listJobs } from './jobs.js';
import { detectToolchain, saveConfig } from './toolchain.js';
import { collectReports, normalizeSteps } from './ise.js';
import { runVivado, isVivadoDevice, vivadoSteps, collectVivadoReports } from './vivado.js';
import { runQuartus, isQuartusDevice, quartusSteps } from './quartus.js';
import { collectQuartusReports } from './quartus-reports.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { DESIGN_ONLY_MESSAGES, builtTop, flowTop, noDevice, psTopped } from '../core/project-devices.js';
import { deviceFamily, experimentalDevice, familyName, noFlowMessage, noOpenFlowMessage, openFlowDevice, openFamilyOf, openOnlyDevice, bitstreamExtOf, quartusDevice } from '../packages/silinx-fpga/src/parts.js';
import { runOpenImplementation, openStatus, openSteps, buildDeviceJob, reportPart } from './open-flow.js';
import { programJob, scanJob, promJob, readBitInfo, checkBitPart, expectedDevice, parseBitHeader } from './programmer.js';
import { importXise, importIseSchematics, iseModuleSymbols } from './xise.js';
import { within, nativeRealOf } from './paths.js';
import { readOwn, writeOwn } from './own-files.js';
import { madeAside } from './new-project-dir.js';
import { fpgaViewModel } from './fpga-view.js';
import { ownerSecrets } from './owner-secrets.js';
import * as Projects from './projects.js';
import { mountXiseRoutes } from './xise-routes.js';
import { mountMergeRoutes } from './merge-routes.js';
import { mountVersionRoutes } from './version-routes.js';
import { mountKicadRoutes } from './kicad-routes.js';
import { IDENT } from './ident.js';
import { isTrusted, untrustedMessage } from '../core/trust.js';
import { iseOnlyDevice, iseOnlyMessage } from '../core/family-profile.js';
import { normalizePath } from '../core/import-gate.js';
import { foldName } from '../core/fold-name.js';
import { defaultUcf } from '../core/import-source.js';
import { ISE_OUTPUT } from '../core/project-software.js';
import { familyProfile } from '../core/family-profile.js';
import { checkBody, pathFree, IMPLEMENT_BODY, CAPTURE_BODY, FIRMWARE_BODY, TRY_C_BODY, PS_BODY, PROGRAM_SYSTEM_BODY, IDENTIFY_BODY, BOARD_SERIAL_BODY } from './http-errors.js';

const implJobs = new Map();   // project name -> id of its latest implementation job

// A project's top as the build's file names take it (build/<top>.bit, <top>.ncd, <top>.xdl): an identifier,
// else 400 (#1431: silinx.json written by hand, or by an older server, could name a path outside the project). With no top
// module, a lone Zynq's that needs none (#9657): the one Silinx writes, core/project-devices.js builtTop.
function topOf(project) {
  if (project.top && !IDENT.test(project.top)) throw new Projects.HttpError(400, `invalid top module name '${project.top}'`);
  return flowTop(project);
}

// An absolute .bit of the workspace is programmed as its project's (#3039): the project it is in, by its name and once
// its links are followed, must be trusted, as the project's own route asks (#2830); a file outside the workspace
// (iMPACT's file box: a .bit from the disk) is not any project's. A case-insensitive file system (macOS, Windows)
// takes the workspace's name in any case (#3358): the paths are compared as the system names them (realpath's
// native form keeps the disk's case, JS's the one it is given), and by name with their case folded there.
const FOLDS = process.platform === 'darwin' || process.platform === 'win32';
async function checkWorkspaceBit(full, shown = full) {
  const P = Projects, ws = path.resolve(P.workspaceDir()), names = new Set();
  const fold = s => (FOLDS ? foldName(s) : s);
  for (const [dir, f] of [[ws, path.resolve(full)], [nativeRealOf(ws), nativeRealOf(path.resolve(full))]]) {
    if (!fold(f).startsWith(fold(dir + path.sep))) continue;
    const first = f.split(path.sep)[dir.split(path.sep).length];   // the folder of the workspace it is in
    names.add(path.basename(nativeRealOf(path.join(ws, first))));  // the project's name, in its folder's case
  }
  for (const name of names) {
    let project = null;
    try { project = await P.readProject(name); } catch { /* not a project's folder */ }
    if (!project) throw new P.HttpError(403, `${shown} is in the workspace but in no project: a workspace's bitstream is programmed from its project`);
    if (!isTrusted(project)) throw new P.HttpError(403, untrustedMessage(name, 'programming the board', project));
  }
}

/** Why Silinx does not program a board of the device `device` with `bitfile`, or null: a family of the Silinx toolchain
 *  whose board it does not program (the GateMate's, #2431, openFPGALoader's); a bench's device's too (#9909). */
export function notProgrammed(device, board, bitfile) {
  const fam = deviceFamily(device), file = path.basename(bitfile);
  if (!familyProfile(fam).openFlow?.package || familyProfile(fam).program) return null;
  const tool = board && resolveBoard(board)?.board?.programmer?.tools?.openFPGALoader?.board;
  return `a ${familyName(fam)}'s board is not programmed from Silinx: its ${file} is loaded by openFPGALoader${tool ? ` (openFPGALoader -b ${tool} ${file})` : ''}, outside Silinx`;
}

/**
 * Program the board: POST /program, and the MCP server's program_board (server/mcp-board.js). b: { project, bitfile (the
 * project's file, else its build/<top><ext>; an absolute .bit without a project), board, tool, cable, device, position,
 * force }; the project trusted (#2830). Returns the job (server/programmer.js programJob).
 */
export async function startProgramming(b = {}) {
  const P = Projects, bad = (msg, status = 400) => new P.HttpError(status, msg);
  let bitfile = null, project = null;
  if (b.project) {
    project = await P.readProject(b.project);
    if (!isTrusted(project)) throw bad(untrustedMessage(b.project, 'programming the board', project), 403);   // (#2830)
    const dir = P.projectDir(b.project);
    if (b.bitfile) bitfile = path.isAbsolute(b.bitfile) ? b.bitfile : P.safeJoin(dir, b.bitfile);
    else {
      if (!topOf(project)) throw bad('project has no top module; cannot locate build/<top>.bit');
      bitfile = path.join(dir, 'build', `${builtTop(project)}${bitstreamExtOf(project.device)}`);   // (the iCE40's .bin, the Gowin's .fs, #2298; an Intel FPGA's .svf or .rbf, #5379)
    }
  } else if (b.bitfile) {
    if (!path.isAbsolute(b.bitfile)) throw bad('bitfile must be an absolute path when no project is given');
    bitfile = b.bitfile;
  } else throw bad('give a project or a bitfile');
  if (!/\.bit$/i.test(bitfile) && !(/\.(bin|fs|svf|rbf)$/i.test(bitfile) && !path.isAbsolute(b.bitfile || ''))) throw bad('only .bit files, or a project\'s .bin (the iCE40), .fs (the Gowin) or .svf or .rbf (an Intel FPGA), can be programmed');
  // (an absolute one as the system resolves it, its links and then its '..' followed in that order, once: the path
  // checked is the one opened, #3039)
  if (path.isAbsolute(b.bitfile || '')) {
    bitfile = nativeRealOf(bitfile);
    await checkWorkspaceBit(bitfile, b.bitfile);
  }
  if (!fss.existsSync(bitfile)) throw bad(`bitstream not found: ${bitfile} (run the implementation first)`, 404);
  // a file outside the project (iMPACT's file box takes any path): only a real Xilinx bitstream,
  // and the same answer for any other file as for a missing one (no file-existence check by the API)
  if (path.isAbsolute(b.bitfile || '')) {
    let ok = false;
    try { const fd = await fs.open(bitfile); try { const { buffer, bytesRead } = await fd.read(Buffer.alloc(4096), 0, 4096, 0); parseBitHeader(buffer.subarray(0, bytesRead)); ok = true; } finally { await fd.close(); } } catch { /* not a bitstream */ }
    if (!ok) throw bad(`bitstream not found: ${b.bitfile} (run the implementation first)`, 404);
  }
  const board = b.board || project?.board || null;
  if (board && !resolveBoard(board)) throw bad(`unknown board '${board}'`);
  // the device the bitstream must be built for: the project's, else the board's, never the request's (#3040); a
  // mismatch refused unless the request says force
  // (the project's programmer, #6800: its tool and cable before the board's)
  const opts = { tool: b.tool, cable: b.cable, device: b.device, position: b.position, board, bitfile, expectDevice: expectedDevice(project, board), force: b.force === true, own: project?.programmer || null };
  const why = notProgrammed(opts.expectDevice, board, bitfile);
  if (why) throw bad(why);
  return createJob('program', j => programJob(j, opts), { meta: { project: b.project || null, bitfile, board } });
}

/** The project's bitstream (GET /projects/:p/bitinfo, the MCP server's bitstream_info, #4751): { available, path, its
 *  header's design, part, date and time, a warning when it was built for another device; an open family's size }:
 *  its path the project's, never the server's (#4753). */
export async function bitInfo(name, own = null) {
  const P = Projects;
  // (`own`: a bench's FPGA's, #11290: { project, dir }, as it is built and its build folder)
  const project = own?.project ?? await P.readProject(name), dir = own?.dir ?? 'build';
  if (!topOf(project)) return { available: false, reason: 'no top module' };
  // (an open family's bitstream, the iCE40's .bin, the ECP5's .bit: no Xilinx header, its size, #2298, #2302; its family's flag)
  if (openOnlyDevice(project.device) || quartusDevice(project.device)) {
    const rel = `${dir}/${project.top}${bitstreamExtOf(project.device)}`, family = { [deviceFamily(project.device)]: true };
    const st = await fs.stat(path.join(P.projectDir(name), rel)).catch(() => null);
    return st ? { available: true, path: rel, size: st.size, ...family } : { available: false, path: rel, ...family };
  }
  const rel = `${dir}/${builtTop(project)}.bit`, bit = path.join(P.projectDir(name), rel);
  if (!fss.existsSync(bit)) return { available: false, path: rel };
  try {
    const info = await readBitInfo(bit);
    return { available: true, ...info, path: rel, warning: checkBitPart(info, project.device) };
  } catch (e) { return { available: false, path: rel, error: pathFree(e) }; }
}

/** The board's Platform Flash PROM (XCF0xS): POST /prom, and the MCP server's program_prom (#4751). b: { project, op
 *  (program, verify, erase, read: a backup, reconfigure), bitfile (the project's file, else build/<top>_prom.bit), board,
 *  verify, reconfigure, force }; the project trusted (#2830). Returns the job (server/programmer.js promJob). */
export async function startProm(b = {}) {
  const P = Projects, bad = (msg, status = 400) => new P.HttpError(status, msg);
  if (!b.project) throw bad('give a project');
  const project = await P.readProject(b.project);
  if (!isTrusted(project)) throw bad(untrustedMessage(b.project, 'programming the PROM', project), 403);   // (#2830)
  const dir = P.projectDir(b.project);
  const board = b.board || project.board || null;
  if (board && !resolveBoard(board)) throw bad(`unknown board '${board}'`);
  const opts = { op: b.op, device: b.device, verify: b.verify !== false, reconfigure: !!b.reconfigure, board, expectDevice: expectedDevice(project, board), force: b.force === true };
  if (b.op === 'program' || b.op === 'verify') {
    if (!topOf(project) && !b.bitfile) throw bad('project has no top module; cannot locate build/<top>_prom.bit');
    opts.bitfile = b.bitfile ? P.safeJoin(dir, b.bitfile) : path.join(dir, 'build', `${builtTop(project)}_prom.bit`);
    if (!/\.bit$/i.test(opts.bitfile)) throw bad('only .bit files can be written to the PROM');
  }
  if (b.op === 'read') opts.outfile = path.join(dir, 'build', 'prom-backup', `prom-${new Date().toISOString().replace(/[:.]/g, '-')}.bin`);
  return createJob('prom', j => promJob(j, opts), { meta: { project: b.project, op: b.op } });
}

/** The JTAG chain's devices: POST /jtag/scan, and the MCP server's jtag_scan (#4751). b: { tool, cable, device, board }.
 *  Returns the job (server/programmer.js scanJob). */
export async function startScan(b = {}) {
  const P = Projects, bad = (msg, status = 400) => new P.HttpError(status, msg);
  if (b.board && !resolveBoard(b.board)) throw bad(`unknown board '${b.board}'`);
  return createJob('scan', j => scanJob(j, { tool: b.tool, cable: b.cable, device: b.device, board: b.board }), { meta: { board: b.board || null } });
}

/**
 * Start an implementation of a project: POST /projects/:p/implement, and the MCP server's run_process
 * (server/mcp.js). body: { steps, toolchain ('silinx' | 'vivado' | 'quartus'; 'ise' refused, #6940), synthUpToDate, checked, generateOnly }. A 7-series device's
 * flow is AMD Vivado's (#1649, server/vivado.js). Returns the job.
 */
export async function startImplementation(name, body = {}) {
  const P = Projects;
  const bad = (msg, status = 400) => new P.HttpError(status, msg);
  // (a System's FPGA node, or every one, on its own board: server/bench-implement.js, #5446)
  if (body.node !== undefined) return (await import('./bench-implement.js')).startNodeImplementation(name, body);
  const project = await P.readProject(name);
  const projectDir = P.projectDir(name);
  let steps;
  try { steps = normalizeSteps(body.steps); } catch (e) { throw bad(e.message); }
  if (noDevice(project)) throw bad(DESIGN_ONLY_MESSAGES.flow(project.name));   // (a design and simulation project, #3780)
  // (a simulation model is the top module's own, #9657)
  if (!topOf(project) || (!project.top && steps.some(s => /^post(synth|trans|map|par)$/.test(s)))) throw bad('set the top module of the project before implementing');
  // (an experimental family with no back end: its flows to come; the 7-series' is Vivado's, #1649, the Silinx toolchain's #3146)
  if (experimentalDevice(project.device) && !isVivadoDevice(project.device) && !isQuartusDevice(project.device)) throw bad(noFlowMessage(project.device));
  // (a lone Zynq's build records what it was built from, for its boot image, #4692)
  const recorded = async (builds, run) => (builds && psOfBoard(project.board, project.boardVariant) ? (await import('./lone-zynq.js')).recorded(name, steps, run) : run());
  // one ISE run per project: two runs would share (and wipe) the same build/ folder
  const key = name.toLowerCase();   // case-insensitive file systems: one folder
  const running = implJobs.get(key);
  if (running && getJob(running)?.status === 'running') throw bad(`an implementation of '${name}' is already running (job ${running}); wait for it or cancel it`, 409);
  // the Silinx toolchain: no vendor tool, Silinx's own flow (server/open-flow.js). The request's toolchain, else the
  // project's synthesis tool (synthTool; 'xst', Xilinx ISE's, the Silinx toolchain's since #6940)
  if (body.toolchain === 'ise') throw bad(ISE_RETIRED);
  // (a lone Zynq's PL top, its register map's or its EMIO lines': the Silinx toolchain's whatever the project's, #9683)
  const lone = psTopped(project) ? await import('./lone-zynq.js') : null, no = lone?.refusal(project, body.toolchain);
  if (no) throw bad(no);
  const choice = lone ? 'silinx' : body.toolchain || ({ silinx: 'silinx', xst: 'silinx', vivado: 'vivado' })[project.synthTool];
  // (a 7-series device: Vivado's, #1649, unless the Silinx toolchain is asked for or is the project's synthesis tool: its
  // 7-series back end, on trial, #3146; a toolchain asked for Vivado: its)
  // (a Vivado-only family's, #3895: the Kintex-7, the Spartan-7's but the XC7S50 (#6842): Vivado's whatever the project's synthesis tool;
  // the Silinx toolchain or ISE asked for: an error)
  // (an Intel device, #5378: Intel Quartus Prime's, another toolchain asked for an error; but a Cyclone V part of the Silinx
  // toolchain's, #5377, by it when it is asked for or is the project's synthesis tool)
  const openIntel = isQuartusDevice(project.device) && openFlowDevice(project.device) && ['silinx', 'open'].includes(choice);
  if (isQuartusDevice(project.device) && ['silinx', 'open'].includes(body.toolchain) && !openIntel) throw bad(noOpenFlowMessage(project.device));
  if (isQuartusDevice(project.device) && !openIntel) {
    if (body.toolchain && body.toolchain !== 'quartus') throw bad(`Intel Quartus Prime implements the ${String(project.device.part).toUpperCase()} (${familyName(deviceFamily(project.device))}), not ${body.toolchain} (toolchain: 'quartus')`);
    try { steps = quartusSteps(steps); } catch (e) { throw bad(e.message); }
    if (!isTrusted(project)) throw bad(untrustedMessage(name, 'Intel Quartus Prime', project), 403);
    const job = createJob('implement', j => { captureLeftOut(j, project, 'Intel Quartus Prime'); return runQuartus(j, { project, projectDir, steps, generateOnly: !!body.generateOnly }); }, { meta: { project: name, steps, toolchain: 'quartus' } });
    implJobs.set(key, job.id);
    return job;
  }
  if (body.toolchain === 'quartus') throw bad(`Intel Quartus Prime implements the Intel FPGAs (the MAX 10, the Cyclone IV E, the Cyclone V), not the ${String(project.device?.part || '').toUpperCase()}`);
  const only = isVivadoDevice(project.device) && !openFlowDevice(project.device);
  if (only && ['silinx', 'open'].includes(body.toolchain)) throw bad(noOpenFlowMessage(project.device));
  const vivado = body.toolchain === 'vivado' || only || (isVivadoDevice(project.device) && !['silinx', 'open'].includes(choice));
  if (body.toolchain === 'vivado' && !isVivadoDevice(project.device)) throw bad(`AMD Vivado implements the 7-series devices of Vivado ML Standard (the Artix-7, the Spartan-7, the Kintex-7, the Zynq-7000), not the ${String(project.device?.part || '').toUpperCase()}`);
  if (vivado) {
    try { steps = vivadoSteps(steps); } catch (e) { throw bad(e.message); }
    if (!isTrusted(project)) throw bad(untrustedMessage(name, 'AMD Vivado', project), 403);
    const board = project.board ? resolveBoard(project.board, { variant: project.boardVariant, part: project.device?.part })?.board || null : null;
    const job = createJob('implement', j => { captureLeftOut(j, project, 'AMD Vivado'); return recorded(!body.generateOnly, () => runVivado(j, { project, projectDir, steps, board, generateOnly: !!body.generateOnly })); }, { meta: { project: name, steps, toolchain: 'vivado' } });
    implJobs.set(key, job.id);
    return job;
  }
  // (Xilinx ISE's XST no more, #6940: an ISE family's device the Silinx toolchain does not implement has no implementation)
  if (iseOnlyDevice(project.device)) throw bad(iseOnlyMessage(project.device));
  // (the synthesis up to date, #280: the run starts at Translate from its netlist)
  const synthUpToDate = !!body.synthUpToDate && !lone;   // (a lone Zynq's top is written at each build)
  try { steps = openSteps(body.steps, { synthUpToDate, family: openFamilyOf(deviceFamily(project.device)) }); } catch (e) { throw bad(e.message); }
  const job = createJob('implement', j => recorded(true, async () => runOpenImplementation(j, { project: lone ? await lone.prepare(j, name, project, steps) : project, projectDir, steps, synthUpToDate, checked: !!body.checked })), { meta: { project: name, steps, toolchain: 'silinx' } });
  implJobs.set(key, job.id);
  return job;
}

/** A run asked of Xilinx ISE (#6940): the route's schema refuses it first; startImplementation's other callers get this. */
const ISE_RETIRED = 'toolchain ise: Silinx no longer runs Xilinx ISE\'s XST; the Silinx toolchain implements the Xilinx ISE families it supports';

// the logic analyzer's capture (#3176) is inserted by the Silinx toolchain only: its wrapper reads the probes through
// hierarchical names, which XST and Vivado's synthesis do not take
export const CAPTURE_LEFT_OUT = tool => `WARNING:Silinx - the logic analyzer's capture is inserted by the Silinx toolchain only: ${tool} implements the design without it.`;
function captureLeftOut(job, project, tool) {
  if (project.capture) job.log(CAPTURE_LEFT_OUT(tool));
}

/** A project's reports (GET /projects/:p/reports; the MCP server's get_report): { available: false } before any run. A
 *  System's FPGA node's (`node`, its id, #5632): server/bench-implement.js nodeReports. */
export async function projectReports(name, { node } = {}) {
  if (node != null && node !== '') return (await import('./bench-implement.js')).nodeReports(name, String(node));
  const P = Projects;
  const project = await P.readProject(name);
  const buildDir = path.join(P.projectDir(name), 'build');
  try { return JSON.parse(await readOwn(P.projectDir(name), 'build/reports.json', 'utf8')); }   // (no link on its way, #6931)
  catch { /* not saved yet */ }
  if (!fss.existsSync(buildDir) || !topOf(project)) return { available: false };
  if (isVivadoDevice(project.device) && fss.existsSync(path.join(buildDir, 'run.tcl'))) return collectVivadoReports(buildDir, project.top, project.device);
  if (isQuartusDevice(project.device) && fss.existsSync(path.join(buildDir, `${project.top}.qpf`))) return collectQuartusReports(buildDir, project.top, project.device);
  return collectReports(buildDir, builtTop(project), project.device);
}

export function registerImplRoutes(api, { wrap, projects: P }) {
  const bad = (msg, status = 400) => new P.HttpError(status, msg);

  // ----- devices / toolchain ------------------------------------------------------------------
  api.get('/devices', wrap(async () => getDeviceDb()));

  // ?project=<name>: also whether the Silinx toolchain can implement that project's device (open)
  // (and the names of this computer a shared project's followers never get, its lines and reports: server/owner-secrets.js)
  const withOpen = async (tc0, name) => {
    const tc = { ...tc0, redact: await ownerSecrets() };
    if (!name) return tc;
    try { const pj = await P.readProject(String(name)); return { ...tc, open: openStatus(pj.device || {}) }; } catch { return tc; }
  };
  api.get('/toolchain', wrap(async req => withOpen(await detectToolchain(), req.query.project)));

  api.put('/toolchain', wrap(async req => {
    try { await saveConfig(req.body || {}, { fromApi: true }); }
    catch (e) { throw e.status ? bad(e.message, e.status) : e; }   // (a file system's error: the envelope's internal error, no path, #4753)
    return withOpen(await detectToolchain(), req.query.project);
  }));

  // the Silinx toolchain for a project's device: { available, reason, part, graph, bitDb, canBuild }
  api.get('/projects/:p/open-status', wrap(async req => openStatus((await P.readProject(req.params.p)).device || {})));

  // build the description of a device (its routing graph) from the user's own ISE: { part } or
  // { project } (that project's device)
  const deviceJobs = new Map();   // part -> job id
  api.post('/toolchain/build-device', wrap(async req => {
    const b = req.body || {};
    let part = b.part;
    if (!part && b.project) { try { part = reportPart((await P.readProject(b.project)).device || {}); } catch (e) { throw bad(e.message); } }
    part = String(part || '').toLowerCase();
    if (!/^xc[a-z0-9]+-\d+$/.test(part)) throw bad(`invalid part '${part}' (e.g. xc3s250ecp132-4)`);
    const running = deviceJobs.get(part);
    if (running && getJob(running)?.status === 'running') throw bad(`the description of ${part} is already being built (job ${running})`, 409);
    const job = createJob('build-device', j => buildDeviceJob(j, { part }), { meta: { part } });
    deviceJobs.set(part, job.id);
    return { job: job.id, part };
  }));

  // ----- implementation -----------------------------------------------------------------------
  // (its body checked as the MCP's run_process takes it, #4753)
  api.post('/projects/:p/implement', checkBody(IMPLEMENT_BODY), wrap(async req => ({ job: (await startImplementation(req.params.p, req.body || {})).id })));

  // (a System's Arduino node's firmware compiled by arduino-cli: server/avr-compile.js, #5503)
  api.post('/projects/:p/firmware', checkBody(FIRMWARE_BODY), wrap(async req => ({ job: (await (await import('./avr-compile.js')).startFirmwareCompile(req.params.p, req.body)).id })));
  // (a PIC24 node's C function tried, its program built by XC16 here: server/xc16-try.js, #6652)
  api.post('/projects/:p/try-c', checkBody(TRY_C_BODY), wrap(async req => (await import('./xc16-try.js')).tryPic24(req.params.p, req.body)));
  // (a Zynq board's PS program compiled by arm-none-eabi-gcc: server/zynq-ps-compile.js, #4687)
  api.post('/projects/:p/ps', checkBody(PS_BODY), wrap(async req => ({ job: (await (await import('./zynq-ps-compile.js')).startPsCompile(req.params.p, req.body)).id })));
  // (… loaded over JTAG and started by OpenOCD: server/zynq-ps-run.js, #4687)
  api.post('/projects/:p/ps-run', checkBody(PS_BODY), wrap(async req => ({ job: (await (await import('./zynq-ps-run.js')).startPsRun(req.params.p, req.body)).id })));
  // (… and its PL as a PYNQ overlay: server/pynq-overlay.js, #9247)
  api.post('/projects/:p/pynq', checkBody(PS_BODY), wrap(async req => ({ job: (await (await import('./pynq-overlay.js')).startPynqOverlay(req.params.p, req.body)).id })));

  // (a System built by its plan, the FPGA nodes first: server/bench-build-all.js and server/bench-plan.js, #5489)
  api.get('/projects/:p/build-plan', wrap(async req => (await import('./bench-plan.js')).readBuildPlan(req.params.p)));
  // (the connected boards matched to the System's nodes by their USB id: server/usb-devices.js, #5489)
  api.get('/projects/:p/boards', wrap(async req => (await import('./usb-devices.js')).connectedBoards(req.params.p)));
  // (its nodes programmed on their boards, the FPGAs first: server/bench-program.js, #5489, #5447; the steps first, for the
  // interface to ask for a board the match left open)
  api.get('/projects/:p/program-plan', wrap(async req => {
    const { steps, devices } = await (await import('./bench-program.js')).programPlan(req.params.p, { node: String(req.query.node || '*') });
    return { steps, devices };
  }));
  api.post('/projects/:p/program-system', checkBody(PROGRAM_SYSTEM_BODY), wrap(async req => ({ job: (await (await import('./bench-program.js')).startSystemProgram(req.params.p, req.body)).id })));
  // (Identify, #8232: a device's candidate boards, one made to signal, the one picked stored on this computer:
  // server/board-identify.js)
  api.get('/projects/:p/identify', wrap(async req => (await import('./board-identify.js')).identifyCandidates(req.params.p, String(req.query.node || ''))));
  api.post('/projects/:p/identify', checkBody(IDENTIFY_BODY), wrap(async req => ({ job: (await (await import('./board-identify.js')).startIdentify(req.params.p, req.body)).id })));
  api.get('/projects/:p/board-serials', wrap(async req => (await import('./board-identify.js')).boardSerials(req.params.p)));
  api.put('/projects/:p/board-serial', checkBody(BOARD_SERIAL_BODY), wrap(async req => (await import('./board-identify.js')).rememberBoard(req.params.p, req.body)));
  api.post('/projects/:p/build', checkBody(FIRMWARE_BODY), wrap(async req => ({ job: (await (await import('./bench-build-all.js')).startSystemBuild(req.params.p, req.body)).id })));

  api.get('/projects/:p/reports', wrap(req => projectReports(req.params.p, { node: req.query?.node })));

  // the logic analyzer's capture on the board (#3176, server/ila-board.js: adepttool, the MCP tool capture's): a job, its
  // lines the run's, its result { capture, file }
  api.post('/projects/:p/capture', checkBody(CAPTURE_BODY), wrap(async req => {
    const name = req.params.p, { arm = true, timeoutS = 10, device, node } = req.body || {};   // (checked: CAPTURE_BODY, #4753)
    await Projects.readProject(name);
    const { captureProject } = await import('./ila-board.js');
    const job = createJob('capture', async j => { const r = await captureProject(name, { arm, timeoutMs: timeoutS * 1000, device, node, log: l => j.log(l) }); return { capture: r.capture, file: r.file }; },
      { meta: { project: name } });
    return { job: job.id };
  }));

  // the implemented design inside the FPGA (web/js/fpgaview.js): build/<top>.xdl + build/device.xdlrc,
  // written by the 'fpgaview' step; the model is cached in build/fpga-view.json. The Silinx toolchain's
  // routed design (build/open/routed.xdl) with the device description when it is newer than ISE's.
  api.get('/projects/:p/fpga-view', wrap(async req => {
    // (`node`: a bench's FPGA's, its own build's, #11281)
    const own = req.query?.node ? await (await import('./bench-implement.js')).nodeBuild(req.params.p, String(req.query.node)) : null;
    const project = own?.project ?? await P.readProject(req.params.p);
    if (!topOf(project)) return { available: false, reason: 'no-top' };
    const root = P.projectDir(req.params.p), rel = own?.dir ?? 'build', dir = path.join(root, rel);
    if (!within(root, dir)) return { available: false, reason: 'no-ncd' };   // (a link out of the project: its cache is written there)
    // (its cache read and written with no link on its way, a link at its place replaced: server/own-files.js, #6931)
    const f = name => path.join(dir, name);
    const mtime = async p => (await fs.stat(p).catch(() => null))?.mtimeMs || 0;
    const { MODEL_VERSION } = await import('../packages/silinx-fpga/src/parts.js');
    const [ncd, xdl, dev, openXdl] = await Promise.all([f(`${project.top}.ncd`), f(`${project.top}.xdl`), f('device.xdlrc'), f('open/routed.xdl')].map(mtime));
    if (openXdl && openXdl >= ncd) {
      const st = openStatus(project.device || {});
      if (!st.graph) return { available: false, reason: 'error', error: st.reason };
      const graphMtime = await mtime(st.graph), key = `open:${MODEL_VERSION}:${openXdl}:${st.graph}:${graphMtime}`;
      try { const c = JSON.parse(await readOwn(root, `${rel}/open/fpga-view.json`, 'utf8')); if (c.key === key) return c.model; } catch { /* not cached */ }
      // (built in a worker thread, the device's graph parsed there: the server answers meanwhile, #4774)
      const model = await fpgaViewModel({ source: 'open', xdl: f('open/routed.xdl'), graph: st.graph, graphMtime }, `${dir}:${key}`);
      await writeOwn(root, `${rel}/open/fpga-view.json`, JSON.stringify({ key, model }));
      return model;
    }
    if (!ncd) return { available: false, reason: 'no-ncd' };
    if (!xdl || !dev || xdl < ncd) return { available: false, reason: xdl ? 'stale' : 'no-xdl' };
    const key = `${MODEL_VERSION}:${ncd}:${xdl}:${dev}`;   // a new model format rebuilds the cache
    try { const c = JSON.parse(await readOwn(root, 'build/fpga-view.json', 'utf8')); if (c.key === key) return c.model; } catch { /* not cached */ }
    const model = await fpgaViewModel({ source: 'ise', xdl: f(`${project.top}.xdl`), xdlrc: f('device.xdlrc'), xdlrcMtime: dev }, `${dir}:${key}`);
    await writeOwn(root, 'build/fpga-view.json', JSON.stringify({ key, model }));
    return model;
  }));

  api.get('/projects/:p/bitinfo', wrap(req => bitInfo(req.params.p)));

  // ----- programming / JTAG -------------------------------------------------------------------
  // (the project in the path, as every project's route, its lock taken; POST /program with { project } its older form, kept, #4754)
  const inPath = req => {
    const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    if (b.project !== undefined && b.project !== req.params.p) throw bad(`project: '${b.project}' in the body, '${req.params.p}' in the address`);
    return { ...b, project: req.params.p };
  };
  api.post('/projects/:p/program', wrap(async req => ({ job: (await startProgramming(inPath(req))).id })));
  api.post('/program', wrap(async req => ({ job: (await startProgramming(req.body || {})).id })));

  // Platform Flash PROM (XCF0xS) of the board: program / verify / erase / read (backup) / reconfigure.
  api.post('/projects/:p/prom', wrap(async req => ({ job: (await startProm(inPath(req))).id })));
  api.post('/prom', wrap(async req => ({ job: (await startProm(req.body || {})).id })));

  api.post('/jtag/scan', wrap(async req => ({ job: (await startScan(req.body || {})).id })));

  // ----- jobs ---------------------------------------------------------------------------------
  api.get('/jobs', wrap(async () => listJobs()));

  api.get('/jobs/:id', wrap(async req => {
    const j = getJob(req.params.id, req.query.since);
    if (!j) throw bad(`job '${req.params.id}' not found`, 404);
    return j;
  }));

  api.post('/jobs/:id/cancel', wrap(async req => {
    const j = cancelJob(req.params.id);
    if (!j) throw bad(`job '${req.params.id}' not found`, 404);
    return j;
  }));

  // ----- ISE .xise project files -------------------------------------------------------------- (xise-routes.js)
  mountXiseRoutes({
    P, api, wrap, bad
  });
  // ----- Merge Contribution… (#4206) -------------------------------------------------------- (merge-routes.js)
  mountMergeRoutes({ P, api, wrap, bad, NODE_CODEC });
  mountVersionRoutes({ P, api, wrap, bad });
  // ----- Browse KiCad Libraries… (#4285) --------------------------------------------------- (kicad-routes.js)
  mountKicadRoutes({ P, api, wrap, bad });

}

/** Map an .xise file path into the project: keep safe relative paths, else <dir>/<basename>. */
// (made whole or not at all, as every new project, #11405)
export const importXiseProject = (P, name, xiseText, provided) => madeAside(name, () => importXiseInto(P, name, xiseText, provided));
async function importXiseInto(P, name, xiseText, provided) {
  let parsed;
  try { parsed = importXise(xiseText); } catch (e) { throw Object.assign(new Error(e.message), { status: 400 }); }
  const lookup = p => provided[p] ?? provided[path.posix.basename(p)];
  await P.createProject({ name, template: 'empty', fromOutside: true });
  const files = [];
  const missing = [];
  const refused = [];   // (a path the import gate refuses, #2956)
  const sources = {};
  for (const f of parsed.files) {
    const target = safeRel(f.path, f.role === 'sim' ? 'sim' : 'src');
    if (target.reason) { refused.push(`${f.path}: not imported: ${target.reason}`); continue; }
    const text = lookup(f.path);
    if (typeof text === 'string') { await P.writeFile(name, target, text); sources[target] = text; } else missing.push(f.path);
    files.push({ path: target, lang: f.lang, role: f.role });
  }
  // ISE schematics -> Silinx schematics + their synchronized HDL
  const warnings = [...refused, ...parsed.warnings];
  if (parsed.schematics.length) {
    const schFiles = {}, roles = {};
    for (const x of parsed.schematics) {
      const target = safeRel(x.path, x.role === 'sim' ? 'sim' : 'src');
      if (target.reason) { warnings.push(`${x.path}: not imported: ${target.reason}`); continue; }
      const text = lookup(x.path);
      if (typeof text !== 'string') { missing.push(x.path); continue; }
      schFiles[target] = text; roles[target] = x.role;
    }
    const symbols = {};
    for (const [k, v] of Object.entries(provided)) if (/\.sym$/i.test(k)) symbols[path.posix.basename(k)] = v;
    const existing = p => provided[p];
    // (the modules' symbols ISE draws otherwise than Silinx's default: their .sym.json, #3828)
    for (const f of iseModuleSymbols(symbols, sources, existing)) await P.writeFile(name, f.path, f.text);
    for (const r of importIseSchematics(schFiles, { sources, symbols, lang: parsed.lang, existing })) {
      warnings.push(...r.warnings);
      if (!r.json) continue;
      await P.writeFile(name, r.json, r.jsonText);
      await P.writeFile(name, r.hdl, r.code);
      if (!files.some(f => f.path === r.hdl)) files.push({ path: r.hdl, lang: r.lang, role: roles[r.sch] || 'design' });
    }
  }
  // (no UCF in the .xise: its default, in the folder its sources share when they are in a device's folder, #7013, #7317)
  let constraints = defaultUcf(files);
  if (parsed.constraints) {
    const c = safeRel(parsed.constraints, 'constraints');
    if (c.reason) warnings.push(`${parsed.constraints}: not imported: ${c.reason}`);
    else {
      constraints = c;
      const text = lookup(parsed.constraints);
      if (typeof text === 'string') await P.writeFile(name, constraints, text); else missing.push(parsed.constraints);
    }
  }
  const saved = await P.updateProject(name, pj => Object.assign(pj, {
    device: parsed.device.part ? parsed.device : pj.device,
    top: parsed.top || '', simTop: parsed.simTop || '', files, constraints,
    impl: { ...pj.impl, ...parsed.impl },
    ...(parsed.vhdlStandard ? { vhdlStandard: parsed.vhdlStandard } : {}),   // (ISE's VHDL-200X, #6147)
    trusted: false,   // (a project from outside: trusted only once the user says so, #2830)
  }));
  return { project: saved, missing, warnings };
}

// Files ISE/ISim generate in a project folder: never imported (they are rebuilt by the flow).
// (an ISE project's import leaves these out; a Silinx project's only ISE's own outputs, a narrower list, since this one
// also takes files a Silinx project may hold, an iCE40's .pcf, a .xml, a .html, a .bin, a .log: core/project-software.js
// ISE_ONLY_OUTPUT, #8849)
export { ISE_OUTPUT };   // (core/project-software.js, the browser edition's import too, #9322)

// inflate stops at the entry's declared size (core/zip.js: a zip bomb is refused, not inflated)
export const NODE_CODEC = { deflate: d => zlib.deflateRawSync(d), inflate: (d, limit) => zlib.inflateRawSync(d, limit === undefined ? {} : { maxOutputLength: Math.max(1, limit) }) };

// (the path as the import gate takes it, #2830: no hidden folder such as .git/, no build/, #2956; one that leaves the
// project, or is absolute, is the file's name in <dir>/; a String, else { reason } it is refused)
function safeRel(p, dir) {
  const norm = String(p).replace(/\\/g, '/');
  const n = normalizePath(norm);
  if (n.path) return n.path;
  const b = normalizePath(`${dir}/${path.posix.basename(norm)}`);
  return b.path || { reason: n.reason };
}
