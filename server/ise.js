// Xilinx ISE 14.7 command-line flow for the FPGA families ISE supports (see UG628 "Command Line Tools User Guide").
//
// generateBuild() creates <project>/build/ containing:
//   src/...            copies of the design sources (so the dir is self-contained for docker/ssh)
//   <top>.prj          XST mixed-language project file
//   <top>.xst          XST script
//   <top>.ucf          constraints (copied from project.constraints)
//   <top>.ut           bitgen options
//   run.sh             full flow: xst -> ngdbuild -> map -> par -> trce -> bitgen (steps selectable)
//
// runImplementation() runs run.sh in the configured toolchain mode (local/docker/ssh) inside a
// job, then parses the reports into build/reports.json.

import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { openOnlyDevice } from '../packages/silinx-fpga/src/parts.js';
import { isSystemVerilog, iseSvMessage } from '../core/xise.js';
import { loadConfig, detectIse, iseStatus, iseModeOf, which } from './toolchain.js';
import { findBoard } from './devices.js';
import { vendorFlashText } from '../core/vendor-flash.js';
import { parseBitHeader } from './programmer.js';
import { progressReader } from './flow-progress.js';
import { circuitXstNames, isCircuitXstWarning, circuitXstNote } from '../core/circuit-xst.js';
import { SIM_MODELS, normalizeSteps, partStrings } from './ise-scripts.js';
import { generateBuild } from './ise-build.js';
import { runLocal, runDocker, runSsh } from './ise-run.js';

// (what the modules it was split into export, by the name they had here; the ports without a pin location:
// core/auto-pins.js, shared with the browser edition)
export { STEPS, ALL_STEPS, SIM_MODELS, shQuote, normalizeSteps, partStrings, generatePrj, generateXst, generateUt, generateRunSh } from './ise-scripts.js';
export { viewSources, generateBuild } from './ise-build.js';
export { DOCKER_ISOLATION, runLocal, runDocker, sshParts, remoteDirFor, runSsh, remoteFlowCommand, runPipe } from './ise-run.js';
export { unconstrainedPorts } from '../core/auto-pins.js';

// ---------------------------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------------------------

/**
 * Job body for POST /projects/:p/implement.
 * @param {object} job
 * @param {object} o { project, projectDir, steps?, generateOnly? }
 */
export async function runImplementation(job, { project, projectDir, steps, generateOnly = false }) {
  const st = normalizeSteps(steps);
  job.log(`Silinx implementation: ${project.name} top=${project.top} device=${partStrings(project.device || {}).xst}`);
  // (a design's SystemVerilog source: refused before anything is made or runs, #8034; a test bench's not synthesized)
  const sv = (project.files || []).filter(f => ['design', 'impl'].includes(f.role || 'design') && isSystemVerilog(f.path)).map(f => f.path);
  if (sv.length) throw Object.assign(new Error(iseSvMessage(sv)), { status: 400 });
  const gen = await generateBuild(project, projectDir, { steps: st });
  for (const w of gen.warnings) job.log(`WARNING: ${w}`);
  for (const n of gen.notes ?? []) job.log(n);
  job.log(`Generated ${gen.files.join(', ')} in ${gen.buildDir}`);
  const result = { buildDir: gen.buildDir, generated: gen.files, steps: st, warnings: gen.warnings, mode: null, reports: null, completedSteps: [], failedStep: null };
  if (generateOnly) {
    job.log('Scripts generated only (generateOnly). Run build/run.sh on a machine with ISE 14.7.');
    return result;
  }

  // the ISE flow also when Toolchain Settings is in the Silinx toolchain mode (a project whose
  // synthesis tool is XST): its ISE mode (local, docker or ssh)
  const cfg0 = await loadConfig();
  const cfg = { ...cfg0, mode: iseModeOf(cfg0) };
  const det = { ise: detectIse(cfg), helpers: { bash: which('bash'), docker: which(cfg.docker.command || 'docker'), ssh: which('ssh'), rsync: which('rsync'), scp: which('scp'), tar: which('tar') } };
  const status = iseStatus(cfg, det);
  result.mode = cfg.mode;
  if (!status.available) {
    job.log(`ISE is not available in mode '${cfg.mode}': ${status.reason}`);
    job.log(`How to fix: ${status.help}`);
    job.log(`The build directory and run.sh were still generated: ${gen.buildDir}`);
    throw Object.assign(new Error(`Xilinx ISE not available (${cfg.mode} mode): ${status.reason.replace(/\.$/, '')}. Configure it via the Toolchain settings (PUT /api/toolchain), or run ${path.join(gen.buildDir, 'run.sh')} on a machine with ISE 14.7.`), { result });
  }
  job.log(`Running ISE flow in '${cfg.mode}' mode: ${status.reason}`);

  const onLine = progressReader(job, result);

  // XST's warnings on a digital circuit's chips left out of the log, counted (#4020, core/circuit-xst.js)
  const restore = leaveOutCircuitWarnings(job, await circuitsOf(gen));
  let code;
  try {
    if (cfg.mode === 'local') code = await runLocal(job, cfg, det, gen, st, onLine);
    else if (cfg.mode === 'docker') code = await runDocker(job, cfg, gen, st, onLine);
    else code = await runSsh(job, cfg, det, project, gen, st, onLine);
  } finally {
    const leftOut = restore();
    if (leftOut.length) result.leftOut = leftOut;
    // Always try to parse whatever reports exist (also after failures / cancel).
    try {
      result.reports = await collectReports(gen.buildDir, gen.top, gen.device);
      // (the report's count of XST's warnings without them, and how many were left out)
      if (leftOut.length && result.reports.synthesis?.warnings != null) Object.assign(result.reports.synthesis, { warnings: Math.max(0, result.reports.synthesis.warnings - leftOut.length), leftOut: leftOut.length });
      await fs.writeFile(path.join(gen.buildDir, 'reports.json'), JSON.stringify(result.reports, null, 2) + '\n');
    } catch (e) { job.log(`WARNING: report parsing failed: ${e.message}`); }
  }
  if (code !== 0) {
    throw Object.assign(new Error(`ISE flow failed${result.failedStep ? ` in step '${result.failedStep}'` : ''} (exit code ${code})`), { result });
  }
  job.log(result.reports?.bit ? `Bitstream: ${result.reports.bit.path}` : 'Flow finished.');
  // the board's flash tool and its .bin (#3711)
  const board = findBoard(project.board), flash = vendorFlashText(board, gen.top);
  if (flash && fss.existsSync(path.join(gen.buildDir, `${gen.top}_prom.bin`))) job.log(`Programming file: ${flash}`);
  return result;
}

/** The digital circuits among a build's sources (their generated HDL's names, core/circuit-xst.js). */
export async function circuitsOf(gen) {
  const out = [];
  for (const f of gen.sources || []) { const c = circuitXstNames(await readIf(path.join(gen.buildDir, f.buildPath))); if (c) out.push(c); }
  return out;
}

/** XST's warnings on a digital circuit's chips left out of the job's log while it runs (#4020): the returned function
 *  puts the log back, says how many were left out and why, and returns them. */
export function leaveOutCircuitWarnings(job, circuits) {
  const log = job.log, out = [];
  if (circuits.length) job.log = function (line) { if (isCircuitXstWarning(line, circuits)) out.push(String(line)); else log.call(this, line); };
  return () => { job.log = log; if (out.length) job.log(circuitXstNote(out.length)); return out; };
}

// ---------------------------------------------------------------------------------------------
// Report parsing
// ---------------------------------------------------------------------------------------------
// (the Quality comparison's key of an ISE build holds this file's text from the line above to its end, #6514: keep the
// report parsing here, at the end)

const num = s => (s === undefined || s === null ? null : Number(String(s).replace(/,/g, '')));

/** Parse "Number of X: used out of total pct%" style lines. */
function utilLines(text) {
  const items = [];
  const re = /^[ \t]*((?:Total )?Number (?:of|used as) [^:\n]+?)\s*:\s+([\d,]+)(?:\s+out of\s+([\d,]+)\s+(\d+)%)?[ \t]*$/gm;
  let m;
  while ((m = re.exec(text))) {
    items.push({ name: m[1].trim(), used: num(m[2]), total: m[3] ? num(m[3]) : null, percent: m[4] ? num(m[4]) : null });
  }
  return items;
}

function pick(items, re) {
  const it = items.find(i => re.test(i.name));
  return it ? { used: it.used, total: it.total, percent: it.percent } : null;
}

/** XST synthesis report (.syr). */
export function parseSyr(text) {
  const out = { selectedDevice: null, utilization: [], summary: {}, timing: null, errors: null, warnings: null };
  const dev = /Selected Device\s*:\s*(\S+)/.exec(text);
  if (dev) out.selectedDevice = dev[1];
  const sec = text.indexOf('Device utilization summary');
  if (sec >= 0) {
    const end = text.indexOf('Partition Resource Summary', sec);
    const chunk = text.slice(sec, end > 0 ? end : sec + 4000);
    out.utilization = utilLines(chunk);
  }
  const u = out.utilization;
  out.summary = {
    slices: pick(u, /^Number of Slices$/i),
    ffs: pick(u, /Slice Flip Flops/i) || pick(u, /Slice Registers/i),
    luts: pick(u, /4 input LUTs/i) || pick(u, /Slice LUTs/i),
    iobs: pick(u, /bonded IOBs/i),
    bram: pick(u, /BRAMs|RAMB16/i),
    mult: pick(u, /MULT18X18/i),
    gclks: pick(u, /GCLKs/i),
  };
  const t = /Minimum period:\s*([\d.]+)ns\s*\(Maximum Frequency:\s*([\d.]+)MHz\)/i.exec(text);
  if (t) out.timing = { minPeriodNs: num(t[1]), maxFreqMHz: num(t[2]), estimate: true };
  else if (/Minimum period:\s*No path found/i.test(text)) out.timing = { minPeriodNs: null, maxFreqMHz: null, estimate: true, noPath: true };
  const e = /Number of errors\s*:\s*(\d+)/.exec(text); if (e) out.errors = +e[1];
  const w = /Number of warnings\s*:\s*(\d+)/.exec(text); if (w) out.warnings = +w[1];
  return out;
}

/** MAP report (_map.mrp). */
export function parseMrp(text) {
  const out = { utilization: [], summary: {}, errors: null, warnings: null, equivalentGates: null };
  const sec = text.indexOf('Design Summary');
  const chunk = sec >= 0 ? text.slice(sec, (text.indexOf('Table of Contents', sec + 1) > 0 ? text.indexOf('Table of Contents', sec + 1) : sec + 8000)) : text;
  out.utilization = utilLines(chunk);
  const u = out.utilization;
  out.summary = {
    slices: pick(u, /occupied Slices/i),
    ffs: pick(u, /Slice Flip Flops/i) || pick(u, /Slice Registers/i),
    luts: pick(u, /^Total Number of 4 input LUTs/i) || pick(u, /4 input LUTs/i) || pick(u, /Number of Slice LUTs/i),
    iobs: pick(u, /bonded IOBs/i),
    bram: pick(u, /RAMB16/i),
    mult: pick(u, /MULT18X18/i),
    bufg: pick(u, /BUFGMUX/i),
    dcm: pick(u, /DCMs/i),
  };
  const e = /Number of errors:\s*(\d+)/.exec(chunk); if (e) out.errors = +e[1];
  const w = /Number of warnings:\s*(\d+)/.exec(chunk); if (w) out.warnings = +w[1];
  const g = /Total equivalent gate count for design:\s*([\d,]+)/.exec(text); if (g) out.equivalentGates = num(g[1]);
  return out;
}

/** PAR report (.par). */
export function parsePar(text) {
  const out = { routed: false, unroutedSignals: null, timingScore: null, constraintsMet: null, done: /PAR done!/.test(text) };
  if (/All signals are completely routed\./.test(text)) { out.routed = true; out.unroutedSignals = 0; }
  const ur = /(\d+)\s+signals? (?:are|is) not completely routed/.exec(text) || /The router encountered (\d+) unrouted/.exec(text);
  if (ur) { out.routed = false; out.unroutedSignals = +ur[1]; }
  const ts = /Timing Score:\s*(\d+)/.exec(text); if (ts) out.timingScore = +ts[1];
  if (/All constraints were met\./.test(text)) out.constraintsMet = true;
  else if (/(\d+)\s+constraints? not met\./.test(text) || /Timing Score:\s*[1-9]/.test(text)) out.constraintsMet = false;
  return out;
}

/** Static timing report (.twr). */
export function parseTwr(text) {
  const out = { timingErrors: null, score: null, met: null, minPeriodNs: null, maxFreqMHz: null, paths: null, constraints: [] };
  const te = /Timing errors:\s*(\d+)\s+Score:\s*(\d+)/.exec(text);
  if (te) { out.timingErrors = +te[1]; out.score = +te[2]; out.met = out.timingErrors === 0; }
  const mp = /Minimum period:\s*([\d.]+)ns(?:\{\d+\})?\s*\(Maximum frequency:\s*([\d.]+)MHz\)/i.exec(text);
  if (mp) { out.minPeriodNs = num(mp[1]); out.maxFreqMHz = num(mp[2]); }
  const cov = /Constraints cover (\d+) paths?, (\d+) nets?, and (\d+) connections?/.exec(text);
  if (cov) out.paths = +cov[1];
  const re = /Timing constraint:\s*(.+?)\s*\n([\s\S]*?)(?=\n\s*-{20,}|\nTiming constraint:|$)/g;
  let m;
  while ((m = re.exec(text))) {
    const body = m[2];
    const header = m[1].replace(/;$/, '');
    const c = { constraint: header, name: (/^(\S+)\s*=/.exec(header) || [])[1] || header };
    const err = /(\d+) timing errors? detected/.exec(body); if (err) c.timingErrors = +err[1];
    const per = /Minimum period is\s+([\d.]+)ns/.exec(body); if (per) { c.minPeriodNs = num(per[1]); c.maxFreqMHz = +(1000 / c.minPeriodNs).toFixed(3); }
    const pa = /(\d+) paths? analyzed/.exec(body); if (pa) c.paths = +pa[1];
    out.constraints.push(c);
  }
  if (out.met === null && out.constraints.length) out.met = out.constraints.every(c => !c.timingErrors);
  if (/All constraints were met\./.test(text) && out.met === null) out.met = true;
  return out;
}

async function readIf(p) { try { return await fs.readFile(p, 'latin1'); } catch { return null; } }

/** Parse every report present in build/ into one JSON object. */
/** XPower text report (.pwr): on-chip power and junction temperature. */
export function parsePwr(text) {
  const num = (re) => { const m = re.exec(text); return m ? parseFloat(m[1]) : null; };
  const supply = /\|\s*Supply Power \(mW\)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)/.exec(text);
  return {
    totalMw: supply ? parseFloat(supply[1]) : num(/\|\s*Total\s*\|\s*([\d.]+)/),
    dynamicMw: supply ? parseFloat(supply[2]) : null,
    staticMw: supply ? parseFloat(supply[3]) : null,
    junctionC: num(/Junction Temp \(C\)\s*\|\s*([\d.]+)/),
  };
}

export async function collectReports(buildDir, top, device) {
  const out = { generatedAt: new Date().toISOString(), top, device: device || null };
  const syr = await readIf(path.join(buildDir, `${top}.syr`));
  if (syr) out.synthesis = parseSyr(syr);
  const mrp = await readIf(path.join(buildDir, `${top}_map.mrp`));
  if (mrp) out.map = parseMrp(mrp);
  const par = await readIf(path.join(buildDir, `${top}.par`));
  if (par) out.par = parsePar(par);
  const twr = await readIf(path.join(buildDir, `${top}.twr`));
  if (twr) out.timing = parseTwr(twr);
  const bitPath = path.join(buildDir, `${top}.bit`);
  if (fss.existsSync(bitPath)) {
    const st = await fs.stat(bitPath);
    let header = null;
    // (an open family's .bit, the ECP5's: Lattice's, no Xilinx header to read, #2302)
    if (!openOnlyDevice(device)) try { header = parseBitHeader(await fs.readFile(bitPath)); } catch (e) { header = { error: e.message }; }
    out.bit = { path: bitPath, size: st.size, mtime: st.mtime.toISOString(), header };
  }
  const pwr = await readIf(path.join(buildDir, `${top}.pwr`));
  if (pwr) out.power = parsePwr(pwr);
  // simulation models written by netgen (post-synthesis / translate / map / place & route)
  out.simModels = {};
  for (const [step, rel] of Object.entries(SIM_MODELS)) {
    const f = path.join(buildDir, rel(top));
    if (!fss.existsSync(f)) continue;
    out.simModels[step] = { path: `build/${rel(top)}`, mtime: (await fs.stat(f)).mtime.toISOString() };
    // the place & route model's timing, netgen's SDF beside it (#558): Simulate applies it (core/sdf.js)
    const sdf = f.replace(/\.vhd$/, '.sdf');
    if (step === 'postpar' && fss.existsSync(sdf)) out.simModels[step].sdf = `build/${rel(top).replace(/\.vhd$/, '.sdf')}`;
  }
  const pins = path.join(buildDir, `${top}_pins.ucf`);
  if (fss.existsSync(pins)) out.pinsUcf = { path: `build/${top}_pins.ucf`, mtime: (await fs.stat(pins)).mtime.toISOString() };
  // A compact headline for the UI.
  out.summary = {
    synthesized: !!syr,
    mapped: !!mrp,
    routed: out.par ? out.par.routed : null,
    timingMet: out.timing ? out.timing.met : (out.par ? out.par.constraintsMet : null),
    maxFreqMHz: out.timing?.maxFreqMHz ?? out.synthesis?.timing?.maxFreqMHz ?? null,
    utilization: out.map?.summary || out.synthesis?.summary || null,
    bitstream: !!out.bit,
  };
  return out;
}
