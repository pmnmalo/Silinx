// The MCP server's tools of the HDL (server/mcp.js, #134): Check Syntax and the simulation, of the behavioural model or
// (#2674) of a simulation model of the flow (post-synthesis, post-translate, post-map, post-place & route, with its
// timing), as the interface simulates them (web/js/viewers.js runSimulation, netlistSources), the project's data
// files given to it, signals forced as SSim forces them; its waves written as a VCD file.
import fs from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { toolError, clip, elaborateView, readProject, diagLine, diagJson, diagMessage, STR, PROJECT } from './mcp-util.js';
import { askedNode } from './mcp-node.js';
import { makeMessage, messageData } from '../core/message.js';
import { psTopped, systemOnBench } from '../core/project-devices.js';
import { runFailed } from '../core/bench-verdict.js';
import { watchReads } from '../core/sim-status.js';
import { designSize, svInVerilogFiles } from '../core/hdl-check.js';
import { parseTime, parseValue } from '../core/ssim-values.js';
import { findSignalIn, injectForceIn } from '../core/ssim-forces.js';
import { deviceFamily, familyName, openFlowDevice, vivadoDevice } from '../packages/silinx-fpga/src/parts.js';
import { simModelsOf, toolOf } from '../core/tool-descriptors.js';
import { dpiEngine } from '../core/sv-dpi-c.js';
import { VERSION } from '../core/version.js';

const SIM_MODELS = { postsynth: 'Post-Synthesis', posttrans: 'Post-Translate', postmap: 'Post-Map', postpar: 'Post-Place & Route' };
// the process that makes each model (run_process), and the stage it comes after
// the System `simulate` runs (#4701): `top` its bench (bench.circ.json, #6433; a .sys.json of before, migrated), or a System
// project's with no top given
// a project's bench with no device and no simulation top (#8219): its Try it run for `time_ns` (1 µs by default), or null;
// what only an HDL test bench takes refused
async function benchRun(name, { time_ns: timeNs = 1000, ...rest }) {
  const pj = await P.readProject(name).catch(() => null);
  const { noDevice } = await import('../core/project-devices.js');
  const { BENCH_PATH } = await import('../core/bench-doc.js');
  if (!pj || pj.simTop || !noDevice(pj) || !(await P.fileTree(name)).includes(BENCH_PATH)) return null;
  const wrong = Object.entries(rest).filter(([k, v]) => v !== undefined && v !== false && !(k === 'model' && v === 'behavioral') && !(k === 'max_changes')).map(([k]) => k);
  if (wrong.length) throw toolError(`${wrong.join(', ')}: an HDL test bench's; the project's bench has none, it is simulated by Try it (#8219): time_ns alone`);
  if (!(timeNs > 0) || timeNs > 1e9) throw toolError('time_ns: from 0 to 1e9 ns');
  const r = await (await import('./mcp-simulate-drawing.js')).tryDrawing(name, BENCH_PATH, [{ after_us: timeNs / 1000 }]);
  return { ...r, text: `The bench has no HDL test bench: its circuit run by Try it for ${timeNs} ns, its inputs as they are (#8219).\n${r.text}` };
}

async function systemOf(name, top) {
  const { isSystemFile, isSystemSource, benchFileOf } = await import('../core/bench-doc.js');
  const pj = await P.readProject(name).catch(() => null);
  // (#a,b: its nodes a and b alone, #5581; the project's System's when no file is named; a multi-device project's bench, its
  // System when it has no System document, #6433; a System document's name, its bench's once migrated, refused else, #7925)
  if (top && !top.startsWith('#')) { const f = top.replace(/#.*$/, ''); return isSystemFile(f) || (isSystemSource(f) && systemOnBench(pj)) ? top : null; }
  if (!systemOnBench(pj)) { if (top) throw toolError(`top: ${top}: the project '${name}' has no bench of several devices`); return null; }
  const f = benchFileOf(await P.fileTree(name));
  if (!f) throw toolError(`the project '${name}' has no bench (bench.circ.json)`);
  return f + (top || '');
}

export const MODEL_PROCESS = { postsynth: 'post_synthesis_model', posttrans: 'post_translate_model', postmap: 'post_map_model', postpar: 'post_par_model' };
// the models each flow makes (#3707): the interface's tool's (core/tool-descriptors.js toolOf, simModelsOf, #4751): a
// device's Silinx toolchain, but a 7-series one's AMD Vivado unless `silinx` (the Silinx toolchain asked for, on a device it
// implements); none on the experimental families
export const simModelsOfDevice = (device, silinx) => simModelsOf(toolOf(device, vivadoDevice(device) ? silinx : true));
/** True if the 7-series' flow is the Silinx toolchain's: the toolchain asked for (run_process), else the project's synthesis tool
 *  (as impl-routes.js startImplementation chooses it). */
export const silinxFlowOf = (pj, toolchain) => ['silinx', 'open'].includes(toolchain || (pj?.synthTool === 'silinx' || psTopped(pj) ? 'silinx' : ''));   // (a lone Zynq's PL top: the Silinx toolchain's, #9683)
/** True if the device's flow makes the model (`model`; none: any); silinx: the 7-series' flow is the Silinx toolchain's. */
export const hasSimModels = (device, model, { silinx = false } = {}) => (model ? simModelsOfDevice(device, silinx).includes(model) : simModelsOfDevice(device, silinx).length > 0);
export const noSimModelMessage = (device, model, { silinx = false } = {}) => {
  const made = simModelsOfDevice(device, silinx);
  const names = made.map(m => SIM_MODELS[m].toLowerCase());
  if (vivadoDevice(device) && openFlowDevice(device) && !silinx) return `AMD Vivado's flow makes no ${SIM_MODELS[model].toLowerCase()} simulation model of the ${familyName(deviceFamily(device))} (the Silinx toolchain's makes its post-synthesis and post-place & route ones: toolchain 'silinx', or the project's synthesis tool Silinx): simulate the behavioral model`;
  return `the ${familyName(deviceFamily(device))} flow makes no ${SIM_MODELS[model].toLowerCase()} simulation model (${made.length ? `only the ${names.join(' and ')} one${made.length > 1 ? 's' : ''}` : 'it makes none'}): simulate the behavioral model${made.length ? ` or the ${names.join(' or the ')} one` : ''}`;
};
const STAGE = { postsynth: 'synth', posttrans: 'translate', postmap: 'map', postpar: 'par' };

// the project's data files ($readmemh, textio: viewers.js readDataFiles), with the sources' texts
export async function dataFiles(name, srcs) {
  const map = new Map(srcs.map(s => [s.path, s.text]));
  // (and the C a test bench's DPI calls, #8852)
  for (const f of (await P.fileTree(name)).filter(f => /\.(mem|hex|txt|dat|coe|bin|c|h|hh|hpp)$/i.test(f) && !/^build\//.test(f))) {
    try { map.set(f, await P.readFile(name, f)); } catch { /* ignore */ }
  }
  return map;
}

// the netlist of a simulation model as the interface simulates it: its timing (the post-place & route SDF) built in,
// its nets single bits; { sources, notes, warnings } or a tool error when there is none
async function modelSources(name, pj, model, generate) {
  const { projectReports } = await import('./impl-routes.js');
  const modelOf = async () => { const r = await projectReports(name).catch(() => null); return r?.simModels?.[model] && r.top === pj.top ? r.simModels[model] : null; };
  let m = await modelOf();
  const notes = [], warnings = [];
  if (!m) {
    if (!generate) throw toolError(`There is no ${SIM_MODELS[model].toLowerCase()} simulation model of '${pj.top}' yet: run_process ${MODEL_PROCESS[model]} (or generate: true).`);
    const { runProcess } = await import('./mcp-processes.js');
    const r = await runProcess(name, MODEL_PROCESS[model]);
    if (!r.ok) throw toolError(`"${MODEL_PROCESS[model]}" failed: ${r.errors.slice(0, 3).join('; ') || 'see run_process'}`);
    notes.push(`${SIM_MODELS[model]} simulation model generated (${MODEL_PROCESS[model]}).`);
    m = await modelOf();
    if (!m) throw toolError(`"${MODEL_PROCESS[model]}" made no ${SIM_MODELS[model].toLowerCase()} model`);
  }
  // older than the sources: said, as the interface says it of a stale model
  const t = m.mtime ? Date.parse(m.mtime) : null;
  const newest = Math.max(0, ...(pj.files || []).map(f => { try { return fs.statSync(path.join(P.projectDir(name), f.path)).mtimeMs; } catch { return 0; } }));
  if (t && newest > t) warnings.push(`WARNING: the ${SIM_MODELS[model].toLowerCase()} model is older than the sources (run "${MODEL_PROCESS[model]}" again to update it).`);
  let raw = await P.readFile(name, m.path);
  if (m.sdf) {
    try {
      const { parseSdf, annotateSdf } = await import('../core/sdf.js');
      const a = annotateSdf(raw, 'vhdl', parseSdf(await P.readFile(name, m.sdf)));
      raw = a.text;
      notes.push(`Timing: ${m.sdf} (${a.annotated} instances with their delays).`);
    } catch (e) { warnings.push(`WARNING: the model is simulated without its timing (${m.sdf}: ${e.message}).`); }
  }
  const { scalarizeNetlist } = await import('../core/netlist-hier.js');
  const { primitiveSources } = await import('../core/unisim.js');
  // (a Verilog model: the iCE40's, ECP5's and Gowin's, Yosys's netlists, #2299)
  const verilog = /\.v$/i.test(m.path);
  const net = { path: m.path, lang: verilog ? 'verilog' : 'vhdl', text: verilog ? raw : scalarizeNetlist(raw), role: 'design', netlist: model };
  return { sources: [...primitiveSources([net]), net], notes, warnings, file: m.path };
}

// the forces of a simulation as SSim's Force Constant / Force Clock add them (web/js/isim-dialogs.js, isim-forces.js
// addForce, through core/ssim-forces.js): their messages ('Force: …'); errors as tool errors
function applyForces(sim, design, list) {
  if (!Array.isArray(list)) throw toolError('forces: a list of { signal, value } or { signal, clock, period… }');
  const out = [], all = [];
  for (const [k, f] of list.entries()) {
    const what = `forces[${k}]`;
    const sig = findSignalIn(design, String(f?.signal ?? ''));
    if (!sig) throw toolError(`${what}: signal '${f?.signal ?? ''}' not found`);
    if (!sig.wave) throw toolError(`${what}: arrays/memories cannot be forced`);
    const time = (v, d) => { if (v === undefined || v === null || v === '') return d; const ps = typeof v === 'number' ? Math.round(v * 1000) : parseTime(String(v), 'ns'); if (Number.isNaN(ps)) throw toolError(`${what}: invalid time '${v}'`); return ps; };
    const radix = f.radix || 'default';
    const val = (text, d) => { try { return parseValue(String(text ?? d), sig.t, radix); } catch (e) { throw toolError(`${what}: ${e.message}`); } };
    const start = time(f.start, 0), cancel = time(f.cancel, null);
    let force;
    if (f.clock) {
      if (f.value !== undefined) throw toolError(`${what}: a clock has lead and trail, not value`);
      const period = time(f.period, 10000), duty = f.duty ?? 50;
      if (!(period >= 2)) throw toolError(`${what}: period must be at least 2 ps`);
      if (!(duty > 0 && duty < 100)) throw toolError(`${what}: duty cycle must be between 0 and 100`);
      const hi = Math.max(1, Math.min(period - 1, Math.round(period * duty / 100)));
      force = { pattern: [{ off: 0, val: val(f.lead, '0') }, { off: hi, val: val(f.trail, '1') }], repeat: period,
        desc: `clock ${f.lead ?? '0'}/${f.trail ?? '1'} period ${period / 1000} ns duty ${duty}%` };
    } else {
      if (f.value === undefined) throw toolError(`${what}: value, or clock`);
      force = { pattern: [{ off: 0, val: val(f.value) }], repeat: 0, desc: `${f.value}` };
    }
    // (a new force of the signal cuts the earlier ones from its start, as addForce's truncateForces)
    for (const g of all.filter(g => g.sig === sig)) {
      if (g.start >= start) { g.rt.done = true; g.cut = true; continue; }
      if (g.end == null || g.end > start) { g.end = start; g.endRelease = false; g.rt.done = true; injectForceIn(sim, design, g); }
    }
    const one = { sig, ...force, start, end: cancel, endRelease: true };
    injectForceIn(sim, design, one);
    all.push(one);
    out.push(`Force: ${sig.path} = ${force.desc} from ${start / 1000} ns${cancel != null ? ` until ${cancel / 1000} ns` : ''}`);
  }
  return out;
}

// simulate's bounds (#3408): the run stops at a wall-clock limit (timeout_s) and at a number of time steps (as the C
// simulation's, server/mcp-hls.js), a cancelled request stops it too; the waves recorded and the delta cycles are the
// interface's (core/simulator.js: maxWaveEvents, maxDeltas); the changes returned are bounded
export const SIM_LIMITS = Object.freeze({ timeoutS: 60, maxTimeoutS: 600, steps: 20_000_000, maxChanges: 1000, changes: 100_000 });
const SIM_CHUNK = 20_000;   // time steps between two looks at the clock and at a cancellation
/** The tests' hooks: onRun() when a simulation starts running (its design elaborated), onYield() at each of its yields;
 *  yieldMs, the longest a yield waits on for another call's file system request (null: YIELD_MS). */
export const SIM_TESTING = { onRun: null, onYield: null, yieldMs: null };
const nth = n => n.toLocaleString('en-US');

// a simulation's yield: a timer's wait, and more while the file system has a request of another call's (#7462: on Windows a
// read takes longer than the timer, and another call's reads went through one a yield), up to YIELD_MS (a read slower than
// that, as on a loaded runner, goes through one a yield still: the tests set a longer one, #7596)
const YIELD_MS = 10;
const fsWaiting = () => process.getActiveResourcesInfo().some(r => r.startsWith('FSReq'));
async function simYield() {
  const end = Date.now() + (SIM_TESTING.yieldMs ?? YIELD_MS);
  do await new Promise(r => setTimeout(r, 1));
  while (fsWaiting() && Date.now() < end);
}

/** The simulation run to `until` (ps) in chunks: its status, and the limit that stopped it (null: none; steps: the
 *  time steps' limit, SIM_LIMITS.steps). */
export async function runBounded(sim, until, { timeoutS, signal, steps: maxSteps = SIM_LIMITS.steps }) {
  const deadline = Date.now() + timeoutS * 1000;
  // (the clock looked at inside a process's run too, #3525: one that does not wait stops at the deadline)
  sim.deadline = deadline;
  let steps = 0, lastYield = Date.now(), st;
  SIM_TESTING.onRun?.();
  for (;;) {
    const n = Math.min(SIM_CHUNK, maxSteps - steps);
    st = sim.run(until, { maxSteps: n });
    if (sim.timedOut) return { st, limit: 'time' };
    // (a debugger's stop, #6650; a run to no end with nothing left to run: Pause's)
    if (st.finished || st.stopped || st.now >= until || !st.pending) return { st, limit: null };
    steps += n;
    if (steps >= maxSteps) return { st, limit: 'steps' };
    if (Date.now() >= deadline) return { st, limit: 'time' };
    // (the server reads a cancellation between two chunks; a timer's wait, not setImmediate's, so that the event loop
    // waits for the file system there and another project's call goes on through its reads at once, not one read a
    // chunk, #5065: 1 s, not 5, to answer project_info during a simulation; no slower a simulation)
    if (Date.now() - lastYield > 50) { await simYield(); lastYield = Date.now(); SIM_TESTING.onYield?.(); }
    if (signal?.aborted) throw toolError('cancelled');
  }
}

// a simulation's messages' severities (#4749: its log's kinds, as the Errors / Warnings tabs list them, #4746)
const SIM_SEVERITY = { error: 'error', failure: 'error', fatal: 'error', warning: 'warning', note: 'info' };

// what a failed check_syntax or simulate holds (#3681): the compiler's lines, which quote the design's names and files
const FAILED = 'the compiler\'s messages, which quote the design\'s names and files';

export const HDL_TOOLS = [
  {
    name: 'check_syntax', title: 'Check Syntax',
    description: 'Parse and elaborate the design (or the test bench) as Check Syntax does: errors and warnings with file and line, the design checks (latches, sensitivity lists, unused signals…) included, a C source or a drawing whose module cannot be made by its own errors; a circuit project\'s (no device) as its Check Design (its drawings named); a lone processor board\'s, its program.',
    inputSchema: { type: 'object', properties: { project: PROJECT, top: STR('The module to elaborate (default: the project\'s top, or its test bench with simulation).'), node: STR('The bench\'s FPGA whose module top is, of several (its own of that name).'), file: STR('One source, as its editor\'s Check Syntax: C or C++ (an FPGA\'s by Silinx HLS, a processor\'s as its own), an AVR\'s or PIC24\'s assembly, Python (MicroPython\'s compiler), JSON or TOML (a constraints file: check_constraints).'), simulation: { type: 'boolean', description: 'Check the simulation view (the test bench and the design).' },
      lint: { type: 'boolean', description: 'Lint warnings, as Edit ▸ Design Checks (Lint Warnings) (default true); false: left out, errors kept.' } }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, top, node = null, file, simulation = false, lint = true }) {
      if (file != null) return (await import('./mcp-check-file.js')).checkFile(name, file);   // (#6130)
      // (nothing named in a project with no top module, #8605: a single processor board's program, as its editor's Check Syntax)
      if (top == null && !simulation) { const r = await (await import('./mcp-check-file.js')).checkProgram(name); if (r) return r; }
      await askedNode(name, await readProject(name), node);   // (a name of no device refused, #11290)
      const view = await elaborateView(name, { top, sim: simulation, lint, device: node, one: true });
      const { design, top: mod } = view;
      // (+ a Verilog file's SystemVerilog, #8034: Check Syntax's, not simulate's)
      const diags = [...view.diags, ...svInVerilogFiles(view.lib)], proc = 'Check Syntax';
      const errors = diags.filter(d => d.severity === 'error'), warnings = diags.filter(d => d.severity !== 'error');
      const ok = !errors.length && !!design?.top;
      const lines = [...diags.map(diagLine),
        ok ? `Process "${proc}" of <${mod}> completed successfully${warnings.length ? ` with ${warnings.length} warning(s)` : ''} (${designSize(design)}).`
          : `Process "${proc}" of <${mod}> failed (${errors.length} error(s), ${warnings.length} warning(s)).`];
      // (its messages, #4749: the console's lines of the interface's run, its result's too)
      const messages = [...diags.map(d => diagMessage(d, { process: proc })), messageData(makeMessage({ text: lines.at(-1), severity: ok ? 'ok' : 'error', source: 'check', process: proc }))];
      // (a failure's lines quote the design's names and files: the project's own text, #3681)
      // (each message's quick fixes, their titles, as its "Fix: …" in the Errors / Warnings tabs: quick_fix, #8947)
      const { fixesOfView, diagWithFixes } = await import('./mcp-quickfix.js');
      const fixesOf = await fixesOfView(name, view), withFixes = d => diagWithFixes(fixesOf, d);
      return { untrusted: ok ? undefined : FAILED, text: lines.join('\n'), data: { project: name, top: mod, ok, errors: errors.map(withFixes), warnings: warnings.map(withFixes), messages }, isError: false };
    },
  },
  {
    name: 'simulate', title: 'Simulate Behavioral Model',
    description: 'Simulate the project\'s test bench (or another top) for a time, behavioural or a flow\'s model (post-synthesis to post-route): its messages (report / $display, assertions), where it stopped, the signals\' values (the bench\'s by default; paths tb/uut/count), their changes; coverage.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, top: STR('The simulation top (default: the project\'s test bench); the bench (bench.circ.json, a multi-device bench\'s default; #a,b: devices a, b alone): its cables\' bytes, build/<name>.vcd.'),
      node: STR('The device whose module top is, of several.'),
      type: { type: 'object', description: 'The bench\'s terminals: { terminal: text }.' },
      ports: { type: 'object', description: 'The bench\'s real devices\' serial ports: { device: /dev/cu.usbmodem101 } (left out: each its board\'s, by its USB id).' },
      pause: { type: 'boolean', description: 'Pause at the run\'s end: a processor of the bench where it runs (its call stack, memory); a test bench at its next statement (its variables, calls). A test bench stops at its project\'s breakpoints too (set_process_properties simulation).' },
      debug: { type: 'array', items: { type: 'string' }, description: 'Steps after each stop, in order: into, over, out, continue, cursor:N (N a line; a test bench\'s cursor:FILE:N too); a Zynq\'s compiled PS program\'s: instruction, address:0x5c (on to it).' },
      time_ns: { type: 'number', description: 'How long to simulate, in ns (default 1000; at most 1e9).' },
      signals: { type: 'array', items: { type: 'string' }, description: 'The signals to return (names of the top, or paths through instances: uut/count; default: its saved waves\' (<top>.wcfg), else the top\'s).' },
      max_changes: { type: 'integer', description: `The changes of each signal returned at most (default 20, the last ones; from 1 to ${SIM_LIMITS.maxChanges}, and ${nth(SIM_LIMITS.changes)} in all).` },
      timeout_s: { type: 'integer', description: `The time limit, in wall-clock seconds (default ${SIM_LIMITS.timeoutS}; at most ${SIM_LIMITS.maxTimeoutS}; and ${nth(SIM_LIMITS.steps)} time steps).` },
      model: { type: 'string', enum: ['behavioral', ...Object.keys(SIM_MODELS)], description: 'What the test bench runs against: behavioral (the sources, default) or the flow\'s model of the top (postpar with its timing).' },
      generate: { type: 'boolean', description: 'A model not made yet: make it first (its run_process), as "Generate and Simulate" does.' },
      vcd: STR('Write the waves as a VCD file into the exchange folder (its name, e.g. tb.vcd; a new file).'),
      coverage: { type: 'string', enum: ['off', 'summary', 'full'] },
      forces: { type: 'array', items: { type: 'object', properties: {
        signal: STR('Its path (clk, uut/count, /tb/uut/count).'), value: { type: ['string', 'integer'] },
        clock: { type: 'boolean' }, lead: { type: ['string', 'integer'] }, trail: { type: ['string', 'integer'] },
        period: { type: ['string', 'number'] }, duty: { type: 'number' },
        start: { type: ['string', 'number'] }, cancel: { type: ['string', 'number'] },
        radix: { type: 'string', enum: ['bin', 'hex', 'dec', 'oct', 'ascii'], description: 'Default: binary, a VHDL / Verilog literal or 0x… read as such.' },
      }, required: ['signal'] }, description: 'Forces, as SSim\'s Force (ssim force add), over what drives the signal: a value, or a clock: lead (0) then trail (1) every period (10 ns), duty % (50); from start (0) until cancel (never), times as 20 ns, 1.5 us or ns. A later force cuts the earlier.' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, top, node = null, time_ns: timeGiven, type, ports, pause, debug, signals, max_changes: maxChanges = 20, timeout_s: timeoutS = SIM_LIMITS.timeoutS, model = 'behavioral', generate = false, vcd, forces, coverage = 'off' }, { signal } = {}) {
      // (a multi-device project's System, #4701: Simulate Bench, 100 ms by default)
      const sysFile = await systemOf(name, top);
      const own = !sysFile && top === 'bench.circ.json' ? await (await import('./mcp-try-it.js')).singleBench(name) : null;   // (a device alone on its bench, #9683)
      if (own) return (await import('./mcp-bench-sim.js')).simulateSystem(name, top, { ms: timeGiven != null ? timeGiven / 1e6 : undefined, type, ports, pause, debug, signal, system: { file: top, system: own } });
      if (sysFile) return (await import('./mcp-bench-sim.js')).simulateSystem(name, sysFile, { ms: timeGiven != null ? timeGiven / 1e6 : undefined, type, ports, pause, debug, signal });
      if (ports) throw toolError('ports: the bench\'s real devices\' (top: the bench)');
      // (a bench with no device and no HDL test bench, #8219: simulated by Try it, its circuit run for the time, its inputs as
      // they are, as try_it bench's step)
      if (!top) {
        const bench = await benchRun(name, { time_ns: timeGiven, type, pause, debug, signals, model, generate, vcd, forces });
        if (bench) return bench;
      }
      const timeNs = timeGiven ?? 1000;
      if (type) throw toolError('type: the bench\'s terminals (top: the bench)');
      if (!(timeNs > 0) || timeNs > 1e9) throw toolError('time_ns: from 0 to 1e9 ns');
      if (!Number.isInteger(maxChanges) || maxChanges < 1 || maxChanges > SIM_LIMITS.maxChanges) throw toolError(`max_changes: from 1 to ${SIM_LIMITS.maxChanges}`);
      if (!Number.isInteger(timeoutS) || timeoutS < 1 || timeoutS > SIM_LIMITS.maxTimeoutS) throw toolError(`timeout_s: from 1 to ${SIM_LIMITS.maxTimeoutS} s`);
      if (model !== 'behavioral' && !SIM_MODELS[model]) throw toolError(`model: behavioral or one of ${Object.keys(SIM_MODELS).join(', ')}`);
      if (coverage === 'full' && model !== 'behavioral') throw toolError('coverage: of the behavioural model only (model: behavioral)');
      // the behavioural Check Syntax first, as the interface's simulation does
      await askedNode(name, await readProject(name), node);
      const view = await elaborateView(name, { top, sim: true, hierarchy: true, device: node, one: true });   // (its hierarchy only, #4421)
      const { srcs, top: mod, diags } = view;
      let { design } = view;
      const errors = diags.filter(d => d.severity === 'error');
      // (its last run's state, as the interface marks it, #11307: the behavioural model's)
      const simFile = view.lib?.modules.get(mod.toLowerCase())?.file ?? null;
      const note = async run => { if (model === 'behavioral') await (await import('./mcp-sim-status.js')).noteBenchRun(name, view.lib?.modules.get(mod.toLowerCase())?.name ?? mod, { file: simFile, ...run }).catch(() => {}); };
      if (errors.length || !design?.top) await note({ failed: true });
      if (errors.length || !design?.top) return { untrusted: FAILED, text: [...errors.map(diagLine), `The simulation of <${mod}> did not start: ${errors.length} error(s) (check_syntax with simulation).`].join('\n'), data: { project: name, top: mod, started: false, errors: errors.map(diagJson) }, isError: true };
      // a model of the flow: the test bench against its netlist, compiled after the sources (its entity replaces the RTL one)
      const head = [];
      let simSrcs = srcs;
      if (model !== 'behavioral') {
        const pj = await P.readProject(name);
        if (!pj.top) throw toolError(`the project '${name}' has no top module: its models are of the top`);
        const silinx = silinxFlowOf(pj);
        if (!hasSimModels(pj.device, model, { silinx })) throw toolError(noSimModelMessage(pj.device, model, { silinx }));
        const net = await modelSources(name, pj, model, generate);
        head.push(...net.notes, ...net.warnings);
        const { compile, elaborate } = await import('../core/compile.js');
        const { primitiveSources } = await import('../core/unisim.js');
        simSrcs = [...srcs, ...net.sources];
        const lib = compile([...primitiveSources(srcs), ...simSrcs]);
        lib.errors = lib.errors.filter(e => !/redefined/.test(e.message));
        design = elaborate(lib, mod);
        const errs = [...lib.errors, ...design.diags].filter(d => d.severity === 'error');
        if (errs.length || !design.top) return { untrusted: FAILED, text: [...head, ...errs.map(diagLine), `The simulation of <${mod}> with the ${SIM_MODELS[model].toLowerCase()} model did not start: ${errs.length} error(s).`].join('\n'), data: { project: name, top: mod, model, started: false, errors: errs.map(diagJson) }, isError: true };
      }
      const { Simulator, toVCD } = await import('../core/simulator.js');
      const V = await import('../core/values.js');
      const log = [];
      // the signals by name: the top's, then through its instances (uut/count)
      const byPath = new Map();
      const walk = (inst, prefix) => {
        for (const p of inst.ports || []) if (!byPath.has(prefix + p.name)) byPath.set(prefix + p.name, p.sig);
        for (const s of inst.signals || []) if (!byPath.has(prefix + s.name)) byPath.set(prefix + s.name, s);
        for (const c of inst.children || []) walk(c, `${prefix}${c.name}/`);
      };
      walk(design.top, '');
      // (by default the waves its window saved last, the behavioural model's, #9136; else the top's own signals)
      const saved = signals?.length || model !== 'behavioral' ? null : await (await import('./mcp-wcfg.js')).savedWaveSignals(name, design, mod);
      const wanted = signals?.length ? signals : saved ? saved.signals.slice(0, Math.max(1, Math.floor(SIM_LIMITS.changes / maxChanges))) : [...byPath.keys()].filter(k => !k.includes('/'));
      const unknown = wanted.filter(n => !byPath.has(n) && !byPath.has(String(n).toLowerCase()));
      if (unknown.length) throw toolError(`no signal ${unknown.map(n => `'${n}'`).join(', ')} in <${mod}> (names of the top, or paths as uut/count)`);
      if (wanted.length * maxChanges > SIM_LIMITS.changes)
        throw toolError(`signals × max_changes: at most ${nth(SIM_LIMITS.changes)} changes returned (${wanted.length} signals × ${maxChanges}): fewer signals, or a smaller max_changes`);
      // the waves kept: the changes returned, the wanted signals' last max_changes, the others' present only (#3503:
      // a long run in bounded memory, no recording's limit); with a VCD, every change (the recording's limit then)
      const shown = new Set(wanted.map(n => byPath.get(n) ?? byPath.get(String(n).toLowerCase())));
      const waveTail = vcd ? null : sig => (shown.has(sig) ? maxChanges : 1);
      // (the project's Simulation Properties: its breakpoints, its run's seed and plusargs, #6650, #8695, #9118)
      const { simulateSettingsOf, plusargList } = await import('../core/bench-alone.js');
      const { breakpoints, seed, plusargs } = simulateSettingsOf(await P.readProject(name), { nodes: [] });
      if (seed) head.push(`Random seed: ${seed}`);
      if (plusargs) head.push(`Plusargs: ${plusargs}`);
      const files = await dataFiles(name, simSrcs), dpi = dpiEngine(files);   // (the DPI's C, #8852)
      const { files: watched, reads } = watchReads(files);
      const sim = new Simulator(design, { ...(seed ? { seed } : {}), ...(plusargs ? { plusargs: plusargList(plusargs) } : {}), files: watched, ...(dpi ? { dpi } : {}), toolVersion: VERSION, waveTail, onLog: e => { if (log.length < 500) log.push({ timeNs: e.time / 1000, kind: e.kind, text: e.text, ...(e.file ? { file: e.file, line: e.line || 0 } : {}) }); } });   // (its file and line: the Errors tab's, #4746)
      if (forces) for (const line of applyForces(sim, design, forces)) head.push(line);
      // (its coverage, #8661: the behavioural model's, core/coverage.js)
      const covered = model === 'behavioral' && coverage !== 'off' ? await import('../core/coverage.js') : null;
      covered?.startCoverage(sim);
      // (the project's breakpoints on its HDL lines, Pause and the steps, #6650: server/mcp-hdl-debug.js)
      const { debugHdlRun } = await import('./mcp-hdl-debug.js');
      const process = model === 'behavioral' ? 'Simulate Behavioral Model' : `Simulate ${SIM_MODELS[model]} Model`;
      const { st, limit, stops, said } = await debugHdlRun(sim, timeNs * 1000, (s, until) => runBounded(s, until, { timeoutS, signal }), { breakpoints, pause, debug, name: process });
      // (a test bench's string, queue or associative array: its text, '{3, 4}, #8782)
      const fmt = (s, v) => (V.isSvType(s.t) ? V.svText(v, s.t) : s.t?.w === 1 ? V.toBin(v) : `${V.toBin(v).length <= 16 ? `"${V.toBin(v)}"` : `x"${V.format(v, 'hex')}"`}`);
      const sigs = {};
      for (const n of wanted) {
        const s = byPath.get(n) ?? byPath.get(String(n).toLowerCase());
        const w = s.wave;
        const changes = w ? w.t.map((t, i) => [t / 1000, fmt(s, w.v[i])]) : [];
        sigs[n] = { width: V.isSvType(s.t) ? null : s.t?.w ?? null, final: changes.length ? changes.at(-1)[1] : null, changes: changes.slice(-Math.max(1, maxChanges)), totalChanges: (w?.dropped || 0) + changes.length };
      }
      const failed = runFailed(log, st.finished);   // (as the regression judges it, #11306)
      const ended = !!st.finished || (sim.nextEventTime() == null && !sim.active.length && !sim.nbaQ.length);
      // (stopped at a breakpoint or at a limit, no error said: the mark there was before, as the interface's)
      if (failed || ended || !(sim.stopped || limit)) await note({ log, failed, finished: st.finished, at: st.now, ended, reads, files });
      const stopped = `Simulation of <${mod}> stopped at ${st.now / 1000} ns${st.finished ? ` (${st.finished})` : sim.stopped ? ` (${sim.stopped.file}:${sim.stopped.line})` : ''}.`;
      const limitLine = limit === 'time' ? `WARNING: the simulation stopped at its time limit (${timeoutS} s), before ${timeNs} ns: a shorter time_ns, or a longer timeout_s (at most ${SIM_LIMITS.maxTimeoutS}).`
        : limit === 'steps' ? `WARNING: the simulation stopped at its limit of ${nth(SIM_LIMITS.steps)} time steps, before ${timeNs} ns: a shorter time_ns.` : null;
      // its waves as a VCD file, into the exchange folder (Export VCD: the user picks the file)
      let vcdPath = null;
      if (vcd) {
        const { exchangePath } = await import('./mcp-transfer.js');
        vcdPath = await exchangePath(vcd, 'vcd');
        if (!/\.vcd$/i.test(vcdPath)) throw toolError(`vcd: '${vcd}' is not a .vcd`);
        if (!fs.existsSync(path.dirname(vcdPath))) throw toolError(`no folder '${path.dirname(vcdPath)}'`);
        try { fs.writeFileSync(vcdPath, toVCD(design, sim), { flag: 'wx' }); } catch (e) { throw toolError(e.code === 'EEXIST' ? `'${vcdPath}' exists: a VCD does not replace a file (give another name)` : e.message); }
      }
      const cov = covered ? covered.coverageReport(sim, simSrcs) : null;
      const covLines = cov ? [cov.summary, ...cov.warnings.map(w => `WARNING: ${w}`)] : [];
      const logText = l => `[${l.timeNs.toFixed(3)} ns] ${l.kind === 'print' ? '' : `${l.kind.toUpperCase()}: `}${l.text}`;
      // (its messages, #4749: the interface's simulation's, its process's title; the design's with their file and line)
      const simMessage = (text, severity, location = null) => messageData(makeMessage({ text, severity, source: 'sim', process, location }));
      const messages = [...head.map(t => simMessage(t, /^WARNING\b/.test(t) ? 'warning' : 'info')), ...diags.filter(d => d.severity !== 'error').map(d => diagMessage(d, { source: 'sim', process })),
        ...log.map(l => simMessage(logText(l), SIM_SEVERITY[l.kind] ?? 'text', l.file ? { file: l.file, line: l.line } : null)),
        ...said.map(t => simMessage(t, /^WARNING\b/.test(t) ? 'warning' : 'info')),
        simMessage(stopped, failed ? 'error' : 'info', sim.stopped ? { file: sim.stopped.file, line: sim.stopped.line } : null), ...(limitLine ? [simMessage(limitLine, 'warning')] : []),
        ...covLines.map(t => simMessage(t, /^WARNING\b/.test(t) ? 'warning' : 'info'))];
      const text = [...head, ...diags.filter(d => d.severity !== 'error').map(diagLine), ...log.map(logText), ...said, stopped, ...(limitLine ? [limitLine] : []), ...covLines,
        ...Object.entries(sigs).map(([n, s]) => `${n} = ${s.final ?? '(no value)'}${s.totalChanges > 1 ? ` (${s.totalChanges} changes)` : ''}`), ...(vcdPath ? [`Waves written: ${vcdPath}.`] : [])].join('\n');
      // (the lines the design prints, report / $display: the project's own text, #3528)
      return { untrusted: log.length ? 'the design\'s messages (report, $display, assertions)' : undefined, text: clip(text), data: { project: name, top: mod, model, started: true, stoppedAtNs: st.now / 1000, finished: st.finished || null, limit: limit ? { kind: limit, ...(limit === 'time' ? { seconds: timeoutS } : { steps: SIM_LIMITS.steps }) } : null, failed, log, signals: sigs, ...(saved ? { waves: saved.file } : {}), warnings: diags.filter(d => d.severity !== 'error').map(diagJson), notes: head, messages, ...(sim.stopped ? { stopped: stops.at(-1) } : {}), ...(stops.length > 1 ? { stops } : {}), ...(vcdPath ? { vcd: vcdPath } : {}), ...(cov ? { coverage: covered.coverageData(cov, coverage) } : {}) }, isError: false };
    },
  },
];
