// The MCP server's tools of the processes (server/mcp.js, #134): running a process, reading its reports.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { toolError, clip, clipMiddle, redactor, projectPath, readProject, PROJECT, STR, diagLine, elaborateView } from './mcp-util.js';
import { askedNode, benchNames } from './mcp-node.js';
import { designUtilization } from '../core/summary-utilization.js';
import { severityOf } from '../core/log-severity.js';
import { lineMessage, messageData } from '../core/message.js';
import { messageLocation, messagePaths, projectPath as sourcePath } from '../core/message-location.js';
import { MODEL_PROCESS, hasSimModels, noSimModelMessage, silinxFlowOf } from './mcp-hdl.js';
import { SILINX, processSteps } from '../core/tool-descriptors.js';
import { builtTop, devicesApart, flowTop } from '../core/project-devices.js';
import { unmeasuredLine, untimedBlockLines } from '../packages/silinx-fpga/src/index.js';
import { quartusDevice, vivadoDevice } from '../packages/silinx-fpga/src/parts.js';

// run_process's processes: those of the interface's tree (core/tool-descriptors.js, the Xilinx flow's names, #4751), each
// the steps its process runs (processSteps): the flow up to its stage, then its own step (the simulation models: Generate
// Post-… Simulation Model, #2674)
const PROCESS_IDS = {
  synthesize: 'synth', implement: 'impl', bitstream: 'bitgen', timing: 'trce', power: 'xpwr', pins: 'pin2ucf',
  post_synthesis_model: 'postsynth', post_translate_model: 'posttrans', post_map_model: 'postmap', post_par_model: 'postpar',
};
export const PROCESSES = Object.fromEntries(Object.entries(PROCESS_IDS).map(([name, id]) => [name, processSteps(SILINX, id)]));
// a report of the build folder: its file, by the toolchain of the last run (#460: the Silinx toolchain
// writes Yosys's statistics, no map or par report: those two are made from its Design Summary)
export const REPORT_FILES = {
  open: {
    power: top => `build/${top}.pwr`,
    timing: () => 'build/open/timing.txt',
    synthesis: top => `build/open/${top}_stat.txt`,
    map: null,
    par: null,
    pins: top => `build/${top}_pins.ucf`,
    drc: null,
  },
  ise: {
    power: top => `build/${top}.pwr`,
    timing: top => `build/${top}.twr`,
    synthesis: top => `build/${top}.syr`,
    map: top => `build/${top}_map.mrp`,
    par: top => `build/${top}.par`,
    pins: top => `build/${top}_pins.ucf`,
    drc: null,
  },
  // AMD Vivado's (the 7-series, #1649, server/vivado.js): report_utilization after synthesis and after routing,
  // report_route_status, report_timing_summary, report_power, report_io, report_drc
  vivado: {
    power: top => `build/${top}_power.rpt`,
    timing: top => `build/${top}_timing.rpt`,
    synthesis: top => `build/${top}_synth_util.rpt`,
    map: top => `build/${top}_util.rpt`,
    par: top => `build/${top}_route.rpt`,
    pins: top => `build/${top}_io.rpt`,
    drc: top => `build/${top}_drc.rpt`,
  },
  // Intel Quartus Prime's (the Intel FPGAs, #5378, server/quartus.js): its tools' reports in output_files/
  quartus: {
    power: null,
    timing: top => `build/output_files/${top}.sta.rpt`,
    synthesis: top => `build/output_files/${top}.map.rpt`,
    map: top => `build/output_files/${top}.fit.rpt`,
    par: top => `build/output_files/${top}.fit.summary`,
    pins: top => `build/output_files/${top}.pin`,
    drc: null,
  },
};
const TOOLCHAIN_NAMES = { silinx: 'Silinx toolchain', ise: 'Xilinx ISE', vivado: 'AMD Vivado', quartus: 'Intel Quartus Prime', arduino: 'arduino-cli', 'avr-gcc': 'Silinx\'s avr-gcc', 'msp430-gcc': 'Silinx\'s msp430-elf-gcc', 'mips-gcc': 'Silinx\'s mipsel-elf-gcc', 'avr-asm': 'Silinx\'s AVR assembler', xc16: 'XC16', 'pic24-asm': 'silinx-pic24\'s assembler', micropython: 'MicroPython\'s compiler', 'arm-gcc': 'arm-none-eabi-gcc', 'clang-arm': 'clang and lld in WebAssembly', 'arduino+xc16': 'arduino-cli and XC16', system: 'its devices\' toolchains' };
// the map and par reports of a Silinx toolchain run, from its Design Summary (build/reports.json); the router's passes
// only when the engine counts them (nextpnr's do not, #2420)
export const OPEN_REPORTS = {
  map: r => r.map && [`Design summary (pack, Silinx toolchain) of ${r.top}:`, ...(r.map.utilization || []).map(u => `  ${u.name}: ${u.used}${u.total ? ` out of ${u.total} ${u.percent}%` : ''}`),
    `${r.map.errors ?? 0} error(s), ${r.map.warnings ?? 0} warning(s).`].join('\n'),
  // (the nets and PIPs when the routed design is XDL, the Xilinx families'; the timing's model when it is said, the 7-series'
  // nextpnr's estimate, #3146)
  par: r => r.par && [`Place and route (Silinx toolchain) of ${r.top}: ${r.par.routed ? 'all signals are completely routed' : `${r.par.unroutedSignals} signal(s) not routed`}${r.par.nets != null ? ` (${r.par.nets} nets, ${r.par.pips} PIPs${r.par.iterations != null ? `, ${r.par.iterations} passes` : ''})` : ''}.`,
    ...(r.timing ? [`Timing constraints: ${r.timing.met === false ? `not met (${r.timing.timingErrors})` : r.timing.met === null ? (r.timing.untimedBlocks && !r.timing.minPeriodNs ? 'no path timed' : 'none') : r.timing.untimed || r.timing.untimedBlocks ? 'met on the paths timed' : r.timing.unmeasured?.constraints ? `met, ${r.timing.unmeasured.constraints} with a pad whose delay was not measured` : 'all met'}${r.timing.minPeriodNs ? `; minimum period ${r.timing.minPeriodNs} ns (${r.timing.maxFreqMHz} MHz)` : ''}${r.timing.model ? `, ${r.timing.model}` : ''}.`, ...(r.timing.untimed || []).map(([a, b]) => `Not timed: the paths between clock ${a} and clock ${b}.`),  ...untimedBlockLines(r.timing.untimedBlocks), ...(r.timing.unmeasured?.pads || []).map(p => `Not measured: ${unmeasuredLine(p)}.`)] : [])].join('\n'),
};

/** run_process's text: the run's errors and warnings, then '…' and the end of its log, then its result; no '…' with
 *  nothing before it (#2795); a long one cut in its middle, its result kept (#11290). */
export function processText({ errors, warnings, lines, head, logLines = 40 }) {
  return clipMiddle([...(errors.length || warnings.length ? [...errors, ...warnings, '…'] : []), ...lines.slice(-Math.max(1, logLines)), head].join('\n'));
}

/** A process's log's errors and warnings, as the console classes them (#4730: core/log-severity.js, the interface's
 *  console and its count of warnings): ISE's, Vivado's (its critical warnings too, #1649), Yosys's and nextpnr's. */
export function processMessages(lines, paths = []) {
  const errors = lines.filter(l => severityOf(l) === 'error'), warnings = lines.filter(l => severityOf(l) === 'warning');
  // (#4746: each one's file and line, as the Errors / Warnings tabs open them, when the project holds that file)
  const locations = [];
  for (const [severity, list] of [['error', errors], ['warning', warnings]]) {
    for (const text of list) {
      const at = messageLocation(text), file = at && sourcePath(at.file, paths);
      if (file) locations.push({ severity, text, file, line: at.line, ...(at.col ? { col: at.col } : {}) });
    }
  }
  return { errors, warnings, locations };
}

/** A process's messages (#4749: as the interface's console makes them, core/message.js lineMessage): its errors' and
 *  warnings' lines, Implementation's, each with its tool and location (the project's file its text names), then its
 *  result's line. */
export function processMessageList({ errors, warnings, head, ok, process, paths = [] }) {
  const of = (text, cls) => messageData(lineMessage(text, { cls, source: 'impl', process, paths }));
  return [...errors.map(l => of(l, 'err')), ...warnings.map(l => of(l, 'warn')), of(head, ok ? 'ok' : 'err')];
}

// the design checks' errors of the top's Check Syntax (its hierarchy's only, #4421) before a build, as a process's result;
// `stopped` null with none, or with one of the compiler's, which the build says itself; and the elaboration's warnings, as the
// synthesis's log has them (#11158), for a build of Vivado's or Quartus's, which reads the sources itself and says its own (#11137)
// (`node`: a bench's device's, of what its build reads alone, #11281)
async function checkedFirst(name, pj, proc, node = null) {
  const { diags } = await elaborateView(name, { top: pj.top, lint: false, hierarchy: true, device: node, own: node != null });
  const bad = diags.filter(d => d.severity === 'error');
  const said = [...new Set(diags.filter(d => d.severity === 'warning' && d.source !== 'lint' && d.line > 0).map(d => `WARNING:Silinx - "${d.file}" line ${d.line}: ${d.message}`))];
  if (!bad.length || bad.some(d => d.source !== 'lint')) return { stopped: null, said };
  const lines = [...bad.map(diagLine), `Process "${proc}" stopped: Check Syntax found errors.`];
  const paths = messagePaths((await P.readSources(name).catch(() => [])).map(s => s.path), pj.constraints);
  return { stopped: { top: pj.top, lines, ...processMessages(lines, paths), paths, ok: false }, said };
}

// the Library modules the FPGAs `ids` (every one's, null) use and do not list, listed on the bench: the lines said (core/library-used.js)
const usedListed = async (name, ids) => (await (await import('../core/library-used.js')).listUsed(P, name, ids)).lines;

/** A process of the project's top run to its end (or stopped after timeoutS): its log redacted, its errors and
 *  warnings, whether it ended well, its toolchain. Errors: tool errors. */
export async function runProcess(name, proc, { toolchain, node: asked, timeoutS = 1800, signal, progress } = {}) {
  const pj = await readProject(name);
  // (the FPGA alone on the bench by its name: the project's, #11290)
  const node = PROCESSES[proc] ? await askedNode(name, pj, asked) : asked;
  if (proc === 'build') await buildOfSeveral(name, pj, asked);
  // (a System's Arduino node's firmware compiled by Silinx's avr-gcc or arduino-cli, #5503, #5934, a PIC24's by XC16, #5482: server/avr-compile.js, the
  // node's Compile Firmware)
  if (proc === 'firmware') return runFirmware(name, { toolchain, node, timeoutS, signal, progress });
  // (a System built by its plan, the nodes not up to date, the FPGAs first, #5489: server/bench-build-all.js, Build All)
  if (proc === 'build') return runBuild(name, { toolchain, node, timeoutS, signal, progress });
  // (a Zynq board's PS program compiled by arm-none-eabi-gcc, #4687: server/zynq-ps-compile.js, Compile PS Program)
  if (proc === 'ps') return runPs(name, { toolchain, node, timeoutS, signal, progress });
  // (its PL as a PYNQ overlay, #9247: server/pynq-overlay.js, Write PYNQ Overlay)
  if (proc === 'pynq') return runPynq(name, { toolchain, node, timeoutS, signal, progress });
  const steps = PROCESSES[proc];
  if (!steps) throw toolError(`process: one of ${[...Object.keys(PROCESSES), 'firmware', 'ps', 'pynq', 'build'].join(', ')}`);
  // (a System's FPGA node, or every one, on its own board, #5446: server/bench-implement.js; else its top's)
  // (no device chosen, its devices each in its folder: every one built, the maintainer's decision on #7925, as Build does;
  // by what its bench holds, core/project-devices.js devicesApart)
  if (node === undefined && !builtTop(pj) && devicesApart(pj) && ['synthesize', 'implement', 'bitstream'].includes(proc)) return runProcess(name, proc, { toolchain, node: '*', timeoutS, signal, progress });
  if (node === undefined && (!builtTop(pj) || (!pj.top && Object.values(MODEL_PROCESS).includes(proc)))) throw toolError(`the project '${name}' has no top module`);   // (a lone Zynq's with no module of its own built, #9657)
  // (a model the flow does not make: refused, as simulate refuses it, #3707)
  const model = Object.keys(MODEL_PROCESS).find(m => MODEL_PROCESS[m] === proc);
  const silinx = silinxFlowOf(pj, toolchain);
  if (node === undefined && model && !hasSimModels(pj.device, model, { silinx })) throw toolError(noSimModelMessage(pj.device, model, { silinx }));
  // (the Library modules the devices built use and do not list: listed in their Modules first, #11288, as the interface's)
  const used = await usedListed(name, node === undefined || node === '*' ? null : [node]);
  // (the top's Check Syntax first, as the interface's Implement does, #9697: with errors, nothing is built; a PS alone has no module to check, #9657)
  let said = [];
  if (node === undefined && pj.top) {
    const { stopped, said: warned } = await checkedFirst(name, pj, proc);
    said = warned;
    if (stopped) return { ...stopped, used, silinx, toolchain: silinx ? 'silinx' : quartusDevice(pj.device) ? 'quartus' : vivadoDevice(pj.device) ? 'vivado' : 'silinx' };
  }
  if (node !== undefined && node !== '*') {
    const b = await (await import('./bench-implement.js')).nodeBuild(name, node).catch(e => { throw toolError(e.message); });
    const stopped = b.module && (await checkedFirst(name, { ...pj, top: b.module, constraints: b.project.constraints }, proc, node)).stopped;
    if (stopped) return { ...stopped, used, top: `device ${node}`, silinx: true, toolchain: 'silinx' };
  }
  const { startImplementation } = await import('./impl-routes.js');
  let job;
  try { job = await startImplementation(name, { steps, ...(toolchain ? { toolchain } : {}), ...(node !== undefined ? { node } : {}) }); } catch (e) { throw toolError(e.message); }
  const run = await waitFor(job, proc, { timeoutS, signal, progress });
  const tc = ['vivado', 'quartus'].includes(job.meta?.toolchain) ? job.meta.toolchain : 'silinx';
  const lines = tc === 'silinx' ? run : [...said, ...run];
  const paths = messagePaths((await P.readSources(name).catch(() => [])).map(s => s.path), pj.constraints);   // (its constraints file too, #6057)
  const { errors, warnings, locations } = processMessages(lines, paths);
  return { used, top: node === undefined ? flowTop(pj) : node === '*' ? 'System' : `device ${node}`, lines, errors, warnings, locations, paths, ok: job.status === 'ok', silinx: tc === 'silinx', toolchain: tc };
}

// a node's firmware compiled (node: its id, or * every node whose program is compiled): run_process firmware's result, as a flow's
async function runFirmware(name, { toolchain, node, timeoutS, signal, progress }) {
  // (a single device project's processor board by default, as the memory report takes it, #9166)
  if (node === undefined) {
    const { processorBoardOf, processorNodeId } = await import('../core/processor-board.js');
    const pj = await readProject(name);
    if (processorBoardOf(pj)) node = processorNodeId(pj.board);
  }
  if (node === undefined) throw toolError('node: the firmware process compiles a microcontroller\'s firmware (its device\'s label, or * every one of the bench whose program is compiled)');
  if (toolchain !== undefined) throw toolError('toolchain: a firmware is compiled by its device\'s own compiler (an Arduino\'s sketch by Silinx\'s avr-gcc, or arduino-cli when config.json names it, its .asm by Silinx\'s AVR assembler; a PIC24\'s C by XC16, its assembly by silinx-pic24\'s assembler; a PIC16\'s C by Silinx\'s own compiler): no toolchain to choose');
  let job;
  try { job = await (await import('./avr-compile.js')).startFirmwareCompile(name, { node }); } catch (e) { throw toolError(e.message); }
  const lines = await waitFor(job, 'firmware', { timeoutS, signal, progress });
  // (the node's sources: its sketch's files, the messages' locations)
  const paths = await P.fileTree(name).catch(() => []);
  const { errors, warnings, locations } = processMessages(lines, paths);
  return { top: node === '*' ? 'System' : `device ${node}`, lines, errors, warnings, locations, paths, ok: job.status === 'ok', silinx: false, toolchain: job.meta?.toolchain || 'arduino' };
}

// a Zynq board's PS program compiled (node: a System's Zynq node's id; none in a single device project): run_process ps's result
async function runPs(name, { toolchain, node, timeoutS, signal, progress }) {
  if (toolchain !== undefined) throw toolError('toolchain: a PS program is compiled by arm-none-eabi-gcc (no toolchain to choose)');
  let job;
  try { job = await (await import('./zynq-ps-compile.js')).startPsCompile(name, { node }); } catch (e) { throw toolError(e.message); }
  const lines = await waitFor(job, 'ps', { timeoutS, signal, progress });
  const paths = await P.fileTree(name).catch(() => []);
  const { errors, warnings, locations } = processMessages(lines, paths);
  return { top: node === undefined ? 'PS program' : `device ${node}`, lines, errors, warnings, locations, paths, ok: job.status === 'ok', silinx: false, toolchain: 'arm-gcc' };
}

// a Zynq device's PL as a PYNQ overlay (node: as runPs's): run_process pynq's result
async function runPynq(name, { toolchain, node, timeoutS, signal, progress }) {
  if (toolchain !== undefined) throw toolError('toolchain: a PYNQ overlay is made of the bitstream already built (no toolchain to choose)');
  let job;
  try { job = await (await import('./pynq-overlay.js')).startPynqOverlay(name, { node }); } catch (e) { throw toolError(e.message); }
  const lines = await waitFor(job, 'pynq', { timeoutS, signal, progress });
  const paths = await P.fileTree(name).catch(() => []);
  const { errors, warnings, locations } = processMessages(lines, paths);
  return { top: node === undefined ? 'PYNQ overlay' : `device ${node}`, lines, errors, warnings, locations, paths, ok: job.status === 'ok', silinx: false, toolchain: 'silinx' };
}

// a processor node's memory report (#6542: its last Build's, build/nodes/<id>/memory.txt; node: a single device project's board's
// by default)
async function memoryReport(name, node) {
  const pj = await readProject(name);
  const { processorBoardOf, processorNodeId } = await import('../core/processor-board.js');
  const id = node ?? (processorBoardOf(pj) ? processorNodeId(pj.board) : undefined);
  if (id === undefined) throw toolError('node: the memory report is a processor\'s (its id)');
  const { readMemoryReport } = await import('./mcu-memory.js');
  const text = await readMemoryReport(name, id);
  if (text == null) return { text: `No memory report yet for ${id} of '${name}': run_process firmware with node ${id} (Implement's Build).`, data: { project: name, node: id, report: 'memory', available: false } };
  return { text, data: { project: name, node: id, report: 'memory', path: `build/nodes/${id}/memory.txt`, available: true }, untrusted: 'the report' };
}

// a System's FPGA node's report (#5632): its Design Summary (its device's utilization rows), or a report of its last run,
// the Silinx toolchain's, its files in its build folder (build/nodes/<id>/build/), its module its top
async function nodeReport(name, report, node) {
  if (report !== 'summary' && !Object.hasOwn(REPORT_FILES.open, report)) throw toolError(`report: summary or one of ${Object.keys(REPORT_FILES.ise).join(', ')}`);
  const redact = await redactor();
  let r;
  try { r = JSON.parse(redact(JSON.stringify(await (await import('./impl-routes.js')).projectReports(name, { node })))); } catch (e) { throw toolError(e.message); }
  const at = `device ${node}`, base = `build/nodes/${r.node}/`;
  if (r.available === false) return { text: `No report yet for ${at} of '${name}': run_process implement with node ${node}.`, data: { project: name, node, report, available: false } };
  if (report === 'summary') {
    const pj = await readProject(name);
    const { nodeProject } = await import('../core/bench-fpga-project.js');
    const { readBenchModel, benchFileOf } = await import('../core/bench-doc.js');
    const files = await P.fileTree(name), sys = benchFileOf(files);
    const n = readBenchModel(await P.readFile(name, sys), { path: sys, project: name }).system.nodes.find((x) => x.id === r.node);
    const device = nodeProject(pj, n, '').device;
    const { findPart } = await import('./devices.js');
    r.designSummary = { utilization: designUtilization(r, findPart(device.part) || null, device.package) };
    return { text: clip(JSON.stringify(r, null, 1)), data: { project: name, node, report, available: true, summary: r }, untrusted: 'the report' };
  }
  const file = REPORT_FILES.open[report]?.(r.module);
  if (!file) {
    const text = OPEN_REPORTS[report]?.(r);
    if (text) return { text: redact(text), data: { project: name, node, report, toolchain: 'silinx', path: `${base}build/reports.json`, available: true }, untrusted: 'the report' };
  } else {
    const full = await projectPath(name, `${base}${file}`);
    if (fs.existsSync(full)) return { text: clip(redact(await fsp.readFile(full, 'latin1'))), data: { project: name, node, report, toolchain: 'silinx', path: `${base}${file}`, available: true }, untrusted: 'the report' };
  }
  return { text: `No ${report} report for ${at} of '${name}' from its last run (Silinx toolchain${file ? `: ${base}${file}` : ''}).`, data: { project: name, node, report, toolchain: 'silinx', available: false } };
}

// run_process build of a bench whose FPGA is alone (#11290): it has no plan of several devices, its bitstream is its build
async function buildOfSeveral(name, pj, node) {
  const { lone } = await benchNames(name, pj);
  if (lone && (node == null || node === '*' || node === lone)) throw toolError(`build: ${lone} is alone on the bench of '${name}': run_process bitstream builds it`);
}

// a System built (node: its id, or * every node not up to date): run_process build's result, as a flow's
async function runBuild(name, { toolchain, node = '*', timeoutS, signal, progress }) {
  if (toolchain !== undefined) throw toolError('toolchain: a bench\'s devices are built by their own (an FPGA\'s by the Silinx toolchain, a microcontroller\'s firmware by its own compiler: Silinx\'s avr-gcc or arduino-cli, Silinx\'s AVR assembler, XC16, silinx-pic24\'s assembler, Silinx\'s PIC16 C compiler)');
  const used = await usedListed(name, node === '*' ? null : [node]);
  let job;
  try { job = await (await import('./bench-build-all.js')).startSystemBuild(name, { node }); } catch (e) { throw toolError(e.message); }
  const lines = await waitFor(job, 'build', { timeoutS, signal, progress });
  const paths = await P.fileTree(name).catch(() => []);
  const { errors, warnings, locations } = processMessages(lines, paths);
  return { top: node === '*' ? 'System' : `device ${node}`, lines, errors, warnings, locations, paths, ok: job.status === 'ok', silinx: false, toolchain: 'system', used };
}

// a job followed to its end (stopped after timeoutS, or when the client cancels): its lines redacted
async function waitFor(job, proc, { timeoutS, signal, progress }) {
  const end = Date.now() + timeoutS * 1000;
  // (its log's lines as its progress, when the client asks for it: the count, the last line redacted, #4734)
  const redactLine = progress ? await redactor() : null;
  const tell = () => { if (progress && job.lines.length) progress(job.lines.length, redactLine(job.lines[job.lines.length - 1])); };
  while (job.status === 'running' && Date.now() < end && !signal?.aborted) { tell(); await new Promise(r => setTimeout(r, 250)); }
  tell();
  if (job.status === 'running') {
    const { cancelJob } = await import('./jobs.js');
    cancelJob(job.id);
    throw toolError(signal?.aborted ? `the process ${proc} was cancelled: stopped` : `the process ${proc} did not end in ${timeoutS} s: stopped`);
  }
  const redact = await redactor();
  return job.lines.map(redact);
}

// run_process's bounds (#3408): how long it waits (then the process is stopped), the lines of the log returned
const PROCESS_LIMITS = Object.freeze({ timeoutS: 7200, logLines: 1000 });

// a processor board's single device project's bench made (#6590: edit_system's add_bench of before, #5898, #6322, #6466), as its
// row's Add Bench (server/mcp-processor.js addShieldTo), then checked: run_process add_bench's result
async function addBench(name, { toolchain, node }) {
  if (toolchain !== undefined || node !== undefined) throw toolError(`${toolchain !== undefined ? 'toolchain' : 'node'}: add_bench makes a processor board's bench (no toolchain, no node)`);
  const pj = await readProject(name);
  const { benchFileOf } = await import('../core/bench-doc.js');
  // (a Circuit or an FPGA project's bench is no System's, #6834)
  const file = devicesApart(pj) ? benchFileOf(await P.fileTree(name)) : null;
  if (!file) throw toolError(`add_bench: the project '${name}' has no processor board alone on its bench`);
  const said = await (await import('./mcp-processor.js')).addShieldTo(name, file);
  const { lines, errors, warnings } = await (await import('./mcp-bench.js')).systemCheck(name, benchFileOf(await P.fileTree(name)));
  return { text: [said, ...lines].join('\n'), data: { project: name, process: 'add_bench', ok: !errors.length, errors, warnings }, isError: false,
    untrusted: 'the bench\'s names and its problems, which quote them' };
}

export const PROCESS_TOOLS = [
  {
    name: 'run_process', title: 'Run a process',
    description: 'Run a process and wait: bitstream: Generate Programming File; pins: Back-annotate Pin Locations; post_*_model: then simulate with model; firmware: a processor\'s Build (its .hex; a .py checked); ps: a Zynq PS\'s C (arm-none-eabi-gcc); pynq: its built PL as a PYNQ overlay; build: the bench\'s out-of-date devices, by its plan; add_bench: a processor board\'s bench. The Silinx toolchain by default; vivado: 7-series, no simulation models. Returns the errors, the warnings (with files and lines) and the log\'s end.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, process: { type: 'string', enum: [...Object.keys(PROCESSES), 'firmware', 'ps', 'pynq', 'build', 'add_bench'] },
      toolchain: { type: 'string', enum: ['silinx', 'vivado', 'quartus'], description: 'Default: the project\'s synthesis tool (Xilinx ISE\'s XST none, #6940; the Artix-7 and Zynq-7000 logic also silinx, on trial).' },
      node: STR('A device\'s label (* all): an FPGA\'s; firmware: a processor\'s (none: a lone device\'s board; * every compiled one); ps, pynq: a Zynq\'s; build: any.'),
      log_lines: { type: 'integer', description: `The lines of the end of the log returned (default 40; from 1 to ${PROCESS_LIMITS.logLines}).` },
      timeout_s: { type: 'integer', description: `How long to wait, in seconds (default 1800; from 1 to ${PROCESS_LIMITS.timeoutS}): then the process is stopped.` },
    }, required: ['project', 'process'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    async run({ project: name, process: proc, toolchain, node, log_lines: logLines = 40, timeout_s: timeoutS = 1800 }, { signal, progress } = {}) {
      if (!Number.isInteger(logLines) || logLines < 1 || logLines > PROCESS_LIMITS.logLines) throw toolError(`log_lines: from 1 to ${PROCESS_LIMITS.logLines}`);
      if (!Number.isInteger(timeoutS) || timeoutS < 1 || timeoutS > PROCESS_LIMITS.timeoutS) throw toolError(`timeout_s: from 1 to ${PROCESS_LIMITS.timeoutS} s`);
      if (proc === 'add_bench') return addBench(name, { toolchain, node });
      const { used = [], top, lines, errors, warnings, locations, paths, ok, toolchain: tc } = await runProcess(name, proc, { toolchain, node, timeoutS, signal, progress });
      // (a project shared live: its followers see the run, #4002)
      await (await import('./mcp-collab.js')).sharedRun(name, { steps: PROCESSES[proc] || [proc], ok, warnings, lines }).catch(() => {});
      const pj = { top };
      const head = `Process "${proc}" of <${pj.top}> ${ok ? `completed successfully${warnings.length ? ` with ${warnings.length} warning(s)` : ''}` : `failed (${errors.length} error(s), ${warnings.length} warning(s))`} (${TOOLCHAIN_NAMES[tc]}).`;
      return { text: [...used, processText({ errors, warnings, lines, head, logLines })].join('\n'),
        data: { project: name, process: proc, toolchain: tc, ok, errors, warnings, locations, log: lines.slice(-Math.max(1, logLines)), messages: processMessageList({ errors, warnings, head, ok, process: proc, paths }) }, isError: !ok,
        // (a failure's errors and log quote the design's names and files: the project's own text, #3681)
        untrusted: ok ? undefined : 'the process\'s messages, which quote the design\'s names and files' };
    },
  },
  {
    name: 'get_report', title: 'Read a report',
    description: 'The Design Summary of the last run (summary: the utilization, the timing, the files, as JSON; designSummary.utilization: the Device Utilization Summary\'s caption and rows, as the interface shows them), or the text of a report of the last run: synthesis, map, par, timing, power, pins, drc; memory: a processor\'s last Build\'s flash and RAM against its device\'s (with the Silinx toolchain: Yosys\'s statistics for synthesis, the pack and route summaries for map and par; with AMD Vivado: its utilization after synthesis and after routing, its route status, timing summary, power, I/O and DRC reports).',
    inputSchema: { type: 'object', properties: { project: PROJECT, report: { type: 'string', enum: ['summary', ...Object.keys(REPORT_FILES.ise), 'memory'], description: 'The report (default summary).' }, node: STR('An FPGA\'s; memory: a processor\'s (a lone board\'s by default).') }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, report = 'summary', node: asked }) {
      // (a processor node's memory report, its last Build's, #6542: View Memory Report's)
      if (report === 'memory') return memoryReport(name, asked);
      // (a System's FPGA node's, #5632: its build folder's, build/nodes/<id>/, the Silinx toolchain's; its own device)
      const pj = await readProject(name), node = await askedNode(name, pj, asked);
      if (node !== undefined) return nodeReport(name, report, node);
      const redact = await redactor();
      if (report === 'summary') {
        const { projectReports } = await import('./impl-routes.js');
        const r = JSON.parse(redact(JSON.stringify(await projectReports(name))));
        if (r.available === false) return { text: `No report yet for '${name}': run a process (run_process).`, data: { project: name, report, available: false } };
        // (the Design Summary's Device Utilization Summary, as the interface shows it: the family's own rows, #4512)
        const { findPart } = await import('./devices.js');
        r.designSummary = { utilization: designUtilization(r, findPart(pj.device?.part) || null, pj.device?.package) };
        return { text: clip(JSON.stringify(r, null, 1)), data: { project: name, report, available: true, summary: r }, untrusted: 'the report' };
      }
      if (!Object.hasOwn(REPORT_FILES.ise, report)) throw toolError(`report: summary or one of ${Object.keys(REPORT_FILES.ise).join(', ')}`);
      // the toolchain of the last run (its Design Summary), else the files there are
      const { projectReports } = await import('./impl-routes.js');
      const summary = await projectReports(name).catch(() => ({ available: false }));
      const top = builtTop(pj) || 'top';
      const build = path.join(P.projectDir(name), 'build');
      const tc = summary.available !== false ? ({ open: 'silinx', vivado: 'vivado', quartus: 'quartus' })[summary.source] || 'ise'
        : fs.existsSync(path.join(build, 'run.tcl')) ? 'vivado' : fs.existsSync(path.join(build, `${top}.qpf`)) ? 'quartus' : fs.existsSync(path.join(build, `${top}.syr`)) ? 'ise' : 'silinx';
      const open = tc === 'silinx', who = TOOLCHAIN_NAMES[tc];
      const file = REPORT_FILES[open ? 'open' : tc][report]?.(top);
      if (!file) {
        const text = summary.available !== false && OPEN_REPORTS[report]?.(summary);
        if (text) return { text: redact(text), data: { project: name, report, toolchain: 'silinx', path: 'build/reports.json', available: true }, untrusted: 'the report' };
      } else {
        const full = await projectPath(name, file);
        if (fs.existsSync(full)) { const text = redact(await fsp.readFile(full, 'latin1')); return { text: clip(text), data: { project: name, report, toolchain: tc, path: file, available: true }, untrusted: 'the report' }; }
      }
      const proc = { synthesis: 'synthesize', map: 'implement', par: 'implement', timing: 'timing', power: 'power', pins: 'pins', drc: 'implement' }[report];
      return { text: summary.available === false && !fs.existsSync(path.join(P.projectDir(name), 'build')) ? `No ${report} report for '${name}': no process has run yet (run_process ${proc}).`
        : `No ${report} report for '${name}' from its last run (${who}${file ? `: ${file}` : ''}): run_process ${proc} first.`, data: { project: name, report, toolchain: tc, available: false } };
    },
  },
];
