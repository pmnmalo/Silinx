// The implementation processes (#405: out of app.js): ISE's flow run step by step with its live status
// (synthesis to bitstream), Check Constraints and the UCF made from the board, the open synthesis (Yosys in
// the browser), the optional processes (simulation models, timing, power, pin back-annotation) and Stop.
import { constraintsExt, readPins } from './constraints-format.js';
import { boardConstraintsFile, misplacedPorts, topGenerics } from '/core/board-constraints.js';
import { constraintsFileDiagnostics } from '/core/constraints-diagnostics.js';
import { noFlowWarning } from './device-picker.js';
import { api, followJob } from './api.js';
import { confirmDlg } from './ui.js';
import { textReport } from './status-line.js';
import { elaborate } from '/core/compile.js';
import { severityOf } from '/core/log-severity.js';
import { builtTop, flowTop, psTopped } from '/core/project-devices.js';
import { countEvent } from './analytics.js';
import { S, closeDoc, findDoc, openDoc, projectBoard, refreshSummary, setDirty } from './app.js';
import { appText, log, logError, logInfo, logLine, setDiagnostics, showConsolePage, showProblems, startRun, uiLog } from './console.js';
import { showCommandLines } from './messages.js';
import { reloadProject } from './project.js';
import { refreshOpenEditor, topUcfPorts, ucfPort } from './drawings.js';
import { EXTRA_STEPS, IMPL_IDS, SIM_MODEL_NAMES, checkSyntax, loadUcfText, openMode, projectTool, quartusMode, renderProcesses, vivadoMode,
  saveAll, saveImplStatus, setStatus, synthFingerprint } from './processes.js';
import { saveProjectJson, setTop } from './design.js';
import { OPEN_SYNTH, worstMark } from './tool-descriptors.js';
import { jobLog } from './job-log.js';
import { downloadUrl } from './download.js';
import { runState } from './state-run.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { projectLib } from './top-sources.js';
import { moduleAt, placeLib } from './place-modules.js';
import { procState } from './state-proc.js';

// Live per-step status from run.sh's "=== SILINX STEP <step> ===" markers and ISE WARNING/ERROR lines.
const STEP_PROC = { synth: 'synth', translate: 'translate', map: 'map', par: 'par', trce: 'par', bitgen: 'bitgen', prombit: 'bitgen',
  postsynth: 'postsynth', posttrans: 'posttrans', postmap: 'postmap', postpar: 'postpar', pin2ucf: 'pin2ucf', xpwr: 'xpwr', fpgaview: 'fpgaview', fpgadevice: 'fpgaview' };
export const worst = worstMark;

// ISE writes many warnings only to its report files (XST's .syr, MAP's .mrp): use their counts too.
async function applyReportWarnings(track) {
  let rep = null;
  try { rep = await api.reports(S.project.name); } catch { return; }
  if (!rep || rep.available === false) return;
  const mapWarn = (rep.map?.utilization || []).find(u => /warnings/i.test(u.name))?.used;
  const bump = (id, n) => { if (n > 0 && (procState.status[id] === 'ok')) { procState.status[id] = 'warn'; track.result[id] = 'warn'; } };
  bump('synth', rep.synthesis?.warnings);
  bump('map', mapWarn);
  if (procState.status.impl && procState.status.impl !== 'running') procState.status.impl = worst(procState.status.translate, procState.status.map, procState.status.par);
  renderProcesses();
}

// (steps: the run's; a warning of the constraints counts in Translate's icon when the run has it,
// else in the first step's: #129)
// out: where its lines go (a run's, #4749: its line; the console's logLine); at(id): the id its mark is kept by (a bench's
// device's, #11281)
export function stepTracker(steps, out = logLine, { at = id => id } = {}) {
  const result = {};              // process id -> ok | warn | err (this run)
  let cur = null, warns = 0;
  const early = {};               // warnings printed before the step they concern has started
  const t = { warnings: 0, failed: false, diags: [], result, get current() { return cur; } };
  const setProc = (id, st) => { result[id] = st === 'running' ? result[id] : worst(result[id], st); procState.status[at(id)] = st === 'running' ? 'running' : result[id]; };
  const refreshGroups = () => {
    if (['translate', 'map', 'par'].some(k => result[k] || procState.status[at(k)] === 'running')) {
      const done = result.par && procState.status[at('par')] !== 'running';
      procState.status[at('impl')] = done || t.failed ? worst(result.translate, result.map, result.par) : 'running';
    }
  };
  const finish = (ok = true) => {
    if (!cur) return;
    const id = STEP_PROC[cur];
    setProc(id, ok ? (warns ? 'warn' : 'ok') : 'err');
    cur = null;
  };
  // (opts: log()'s, e.g. { diag: false } for a line already in the Warnings tab)
  t.line = (line, opts) => {
    out(line, opts);
    let m;
    if ((m = /^=== SILINX STEP (\w+) ===/.exec(line))) {
      finish();
      cur = m[1]; warns = early[cur] || 0;
      if (cur === 'synth' && early['*']) warns += early['*'];
      if (STEP_PROC[cur]) setProc(STEP_PROC[cur], 'running');
    } else if ((m = /^=== SILINX FAILED (\w+)/.exec(line))) {
      cur = cur || m[1];
      t.failed = true;
      finish(false);
    } else if (/^=== SILINX DONE ===/.test(line)) {
      finish();
    } else if (severityOf(line) === 'warning') {
      // any warning line counts (ISE "WARNING:Tool:N - ...", Silinx "WARNING: ...", Yosys "Warning: ...", #4730); the line
      // itself reaches the Warnings tab through log()
      t.warnings++;
      if (cur) warns++;
      else { const step = /constraints file|\.ucf\b|LOC/i.test(line) && (!steps || steps.includes('translate')) ? 'translate' : '*'; early[step] = (early[step] || 0) + 1; }
    }
    refreshGroups();
    renderProcesses();
  };
  t.end = ok => {
    if (cur) finish(ok);
    refreshGroups();
    renderProcesses();
  };
  return t;
}

// Catch board/device/UCF mismatches before spending minutes in ISE.
// ---- UCF check (nets that do not exist, bus bits, duplicate pins, I/O standards, syntax…)
// (`target`: a System's FPGA node's top, device and board, #5581; else the project's)
export async function ucfDiagnostics(text, file, target = null) {
  const pj = target ? { ...S.project, ...target } : S.project;
  const { ports, iostandards } = constraintsData(target), lang = moduleAt(pj.top, target?.node)?.lang || 'vhdl';
  const { packagePinNames } = await import('/core/package-pin-names.js');
  const { inputOnlyPins } = await import('/core/input-only-pins.js');   // (#10335: on first use, not at start-up)
  // (a Zynq's ports joined to its processor need no pin, #11742)
  const joined = psTopped(pj) ? await (await import('/core/zynq-joined-ports.js')).psJoinedPorts(pj, { ports, text, read: f => api.readFile(S.project.name, f) }) : [];
  // (the top, its package's pins, its board's pins and their banks, #2296; core/constraints-diagnostics.js, the MCP's
  // check_constraints's, #4732)
  return constraintsFileDiagnostics(file, text, { top: pj.top || null, ports, lang, device: pj.device, board: projectBoard(pj), iostandards, inputOnly: await inputOnlyPins(pj.device), pinNames: await packagePinNames(pj.device), joined });
}

/** A System's FPGA node's target for the constraints file `path`, as Check Constraints and the MCP's check it: { top,
 *  board, device }, or null (not a node's file); its module (core/bench-constraints.js) loaded on first use (#6476). */
export async function constraintsTargetOf(path) {
  const [{ nodeConstraintsTarget }, { projectBenchModel }] = await Promise.all([import('/core/bench-constraints.js'), import('/core/project-bench-model.js')]);
  const { model, implicit } = projectBenchModel(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} });
  return implicit ? null : nodeConstraintsTarget(model, path);
}

// (constraintsData's last: made again when the design, the top, the board or the device changed)
let lastData = null;
/** What a constraints file names, as its check reads it: { ports (the top's, ucfPort's), resources (its board's),
 *  iostandards (its family's) } (`target`: a System's FPGA node's, #5581); the editor's completion's too (#6512). */
export function constraintsData(target = null) {
  const pj = target ? { ...S.project, ...target } : S.project;
  const key = [designState.lib, target?.node, pj.top, pj.board, pj.device?.part, pj.device?.family, S.devices];
  if (lastData && key.every((x, i) => x === lastData.key[i])) return lastData.data;
  let ports = [];
  if (pj.top && designState.lib) {
    try {
      const design = elaborate(target?.node != null ? placeLib(target.node) : projectLib(), pj.top);   // (a device's own top, #11532)
      if (design.top) ports = design.top.ports.map(ucfPort);
    } catch { /* no port data */ }
  }
  const db = S.devices;
  const famId = db?.parts?.find(x => x.part === pj.device?.part)?.family || pj.device?.family;
  const data = { ports, resources: projectBoard(pj)?.resources ?? [], iostandards: db?.families?.find(f => f.id === famId)?.ioStandards || null };
  lastData = { key, data };
  return data;
}

// (warnings: in quiet mode, an array that gets the warning lines instead of the console when there is
// no error: the process that checks the constraints before it runs prints them as its own, counted
// in its "completed successfully with N warning(s)" (#129); their entries are added to the Warnings
// tab's, Check Syntax's kept)
export async function checkUcfFile(path = S.project?.constraints, { quiet = false, warnings = null, target = null } = {}) {
  if (!path) return true;
  if (!await saveAll()) return false;
  let text;
  try { text = await api.readFile(S.project.name, path); } catch { return true; }
  const diags = await ucfDiagnostics(text, path, target);
  const ne = diags.filter(d => d.severity === 'error').length, nw = diags.length - ne;
  if (quiet && !diags.length) return true;
  const line = d => `${d.severity === 'error' ? 'ERROR' : 'WARNING'}:ConstraintSystem - "${d.file}" Line ${d.line}: ${d.message}`;
  if (quiet && warnings && !ne) {
    // (the console's and the open editors' entries: setDiagnostics keeps them itself, not listed twice, #4728)
    setDiagnostics([...procState.diags.filter(d => d.source !== 'console' && d.source !== 'sim' && d.source !== 'editor' && d.tool !== 'ConstraintSystem'), ...diags]);
    warnings.push(...diags.map(line));
    return true;
  }
  setDiagnostics(diags);
  // (Implementation's, in the Design task too, #2692; a run, its lines its own, #4749; quiet: no header, the lines the console's)
  const R = quiet ? { log } : startRun({ process: 'Check Constraints', source: 'impl', of: ` of ${path}` });
  if (!quiet) showCommandLines('impl');
  for (const d of diags) R.log(line(d), d.severity === 'error' ? 'err' : 'warn', { diag: false });
  if (ne || !quiet) showProblems(diags);   // (the Errors tab, else the Warnings tab, in front: run again too, #2803)
  if (ne) { R.log(`\nProcess "Check Constraints" failed (${ne} error(s), ${nw} warning(s))`, 'err', { diag: false }); return false; }
  if (!quiet) R.log(`\nProcess "Check Constraints" completed successfully${nw ? ` with ${nw} warning(s)` : ''}`, 'ok');
  return true;
}

// (warnings: gets the constraints' warning lines, for the process to print: checkUcfFile)
async function checkConstraints(warnings = null) {
  const pj = S.project;
  const board = projectBoard(pj);
  if (pj.constraints && filesState.fileTree.includes(pj.constraints) && !await checkUcfFile(pj.constraints, { quiet: true, warnings })) {
    uiLog(`ERROR: fix the errors in ${pj.constraints} before implementing (see the Errors tab).`, 'err');
    return false;
  }
  if (!board) return true;
  const devStr = d => `${d.part}${d.speed}-${d.package}`;
  if (board.device.part !== pj.device.part || board.device.package !== pj.device.package) {
    uiLog(`ERROR: the project device ${devStr(pj.device)} does not match the board ${board.name} (${devStr(board.device)}). Fix it in Project > Design Properties.`, 'err');
    return false;
  }
  return boardConstraints(board);
}

/**
 * Constraints made for another board (#3742: Implement's check, and the Board Emulator's before it runs): their pins
 * that are not on the board said in the console, and their regeneration from the board's pin table offered. True when
 * the pins are the board's (or there are no constraints) or the constraints were regenerated (Implement: with every port); false
 * when declined. emulate: the Board Emulator's or Try it's (a warning, its own words; `name` its name, #8051 phase 4); quiet:
 * said, not asked (false).
 */
export async function boardConstraints(board, { emulate = false, quiet = false, name = 'Try it' } = {}) {
  const pj = S.project;
  if (!board || !pj.constraints || !filesState.fileTree.includes(pj.constraints)) return true;
  const { locsNotOnBoard } = await import('/packages/silinx-fpga/src/parts.js');
  let bad = [];
  // (in the device's format: a PCF's, an LPF's, a CST's pins too, #2296)
  try { bad = locsNotOnBoard(readPins(pj.device, await api.readFile(pj.name, pj.constraints), { ports: topUcfPorts() }).assignments, board); } catch { return true; }
  if (!bad.length) return true;
  const list = bad.slice(0, 8).map(b => `${b.net}=${b.loc}`).join(', ') + (bad.length > 8 ? ', …' : '');
  if (emulate) uiLog(`WARNING: ${name}: ${pj.constraints} uses ${bad.length} pin(s) that are not on the ${board.name} (constraints made for another board): ${list}`, 'warn');
  else uiLog(`ERROR: ${pj.constraints} uses ${bad.length} pin(s) that are not on the ${board.name}: ${list}`, 'err');
  const fix = !quiet && await confirmDlg('Constraints do not match the board',
    `${pj.constraints} assigns ${bad.length} pin(s) that do not exist on the ${board.name} (${list}).\n\nRegenerate the constraints from the ${board.name} pin table now? (ports are matched by name: clk, led, sw, btn, seg, an…)`);
  if (!fix) {
    if (emulate) uiLog(`${name}: not run: ${pj.constraints} is another board's; regenerate it for the ${board.name} (Update Constraints) or set its pins in I/O Pin Planning.`, 'warn');
    return false;
  }
  const all = await regenerateUcf(board);
  return emulate || all;   // (the emulator runs with the ports not assigned unconnected, as it says)
}

export async function regenerateUcf(board = projectBoard()) {
  const pj = S.project;
  if (!board || !pj.top) return false;
  const design = elaborate(projectLib(), pj.top);
  if (!design.top) return false;
  // (core/board-constraints.js: the file the MCP's set_top update_constraints writes, #4732)
  const { text, matched, unmatched } = boardConstraintsFile(pj.top, design.top.ports.map(ucfPort), board, topGenerics(design.top));
  pj.constraints ||= `constraints/top${constraintsExt(board.device)}`;
  await api.writeFile(pj.name, pj.constraints, text);
  await saveProjectJson();
  await reloadProject(false);
  const d = findDoc(`file:${pj.constraints}`);
  if (d) { d.editor.setValue(text); d.editor.markClean(); setDirty(d, false); }
  log(`${pj.constraints} regenerated for ${board.name}: ${matched.join(', ') || 'no ports matched'}${unmatched.length ? `; NOT assigned (use I/O Pin Planning): ${unmatched.join(', ')}` : ''}`, unmatched.length ? 'warn' : 'ok');
  return unmatched.length === 0;
}
/** The UCF of a new project from an example on another board (the browser edition; the server writes it, #36): made
 *  from the board's pin table when its pins are not on the board (#2430) or are on parts of other kinds (#8356). */
export async function boardUcf() {
  const pj = S.project, board = projectBoard(pj);
  if (board && pj.top && pj.constraints && !filesState.fileTree.includes(pj.constraints) && !/\.ucf$/i.test(pj.constraints)) return regenerateUcf(board);   // (an XDC or a PCF: the board's, #3142)
  if (!board || !pj.top || !pj.constraints || !filesState.fileTree.includes(pj.constraints)) return false;
  const { parseUcf, locsNotOnBoard } = await import('/packages/silinx-fpga/src/parts.js');
  let bad = [];
  // (a pin of no part of the board, or of another kind's part than its port's: an LED's on the VGA connector's, #8356)
  try { const a = parseUcf(await api.readFile(pj.name, pj.constraints), { ports: topUcfPorts() }).assignments; bad = [...locsNotOnBoard(a, board), ...misplacedPorts(board, a)]; } catch { return false; }
  return bad.length ? regenerateUcf(board) : false;
}
export async function runImpl(mod, steps, opts = {}) {
  // one ISE run at a time (one build directory): checked and taken before any await
  if (procState.busy) { logError('An implementation is already running (use Stop to cancel it)'); return false; }
  // (an experimental family: no flow runs it yet, #3142; the server and the MCP server refuse it too)
  if (projectTool().id === 'no-flow' && noFlowWarning(S.project?.device)) { log(noFlowWarning(S.project.device).replace(/^WARNING/, 'ERROR'), 'err'); return false; }
  procState.busy = true;
  const pjName = S.project.name;
  try { return await runImplInner(mod, steps, opts, pjName); }
  finally { procState.busy = false; }
}
async function runImplInner(mod, steps, opts, pjName) {
  let ok = false;
  const alone = !S.project.top && mod === flowTop(S.project);   // (a Zynq with no module of its own, #9657: Silinx's top, no source to check nor constraints of its own)
  if (!alone && S.project.top !== mod) {
    if (!await confirmDlg('Set Top Module', `'${mod}' is not the top-level module of the implementation.\nSet it as top and continue?`)) return;
    await setTop(mod, false);
  }
  procState.diags = procState.diags.filter(d => d.source !== 'console');   // new run: drop the previous run's messages
  const extra = [...steps].reverse().find(st => EXTRA_STEPS[st] && st !== 'trce') || (opts.timing ? 'trce' : null);
  const procId = extra || (steps.includes('bitgen') ? 'bitgen' : steps.includes('translate') ? 'impl' : 'synth');
  const procName = EXTRA_STEPS[procId] || { synth: openMode() ? OPEN_SYNTH : vivadoMode() ? 'Synthesize - Vivado' : quartusMode() ? 'Synthesize - Quartus' : OPEN_SYNTH, impl: 'Implement Design', bitgen: 'Generate Programming File' }[procId];
  // Synthesize always starts with Check Syntax (same messages as the Check Syntax process)
  if (!alone && await saveAll()) await (await import('./library-used-ui.js')).listUsedLibrary();   // (the Library modules it uses and does not list, #11288)
  if (alone) { if (!await saveAll()) return; } else if (!await checkSyntax(mod, false, { hierarchy: true })) {
    setStatus('synth', 'err');
    uiLog(`Process "${procName}" stopped: Check Syntax found errors (see the Errors tab).`, 'err');
    return;
  }
  // the constraints' warnings: printed as the process's own once it has started, and counted (#129)
  const ucfWarnings = [];
  if (!alone && !await checkConstraints(ucfWarnings)) {
    for (const l of ucfWarnings) log(l, 'warn', { diag: false });
    setStatus(steps.includes('translate') ? 'translate' : 'synth', 'err');
    uiLog(`Process "${procName}" stopped: the constraints have errors.`, 'err');
    return;
  }
  // the Silinx toolchain: is the project's device supported (a device description and a bit database)?
  if (openMode()) {
    const st = await api.openStatus(S.project.name).catch(e => ({ available: false, reason: e.message }));
    if (!st.available) {
      setStatus(procId, 'err');
      const R0 = startRun({ process: procName, source: 'impl', of: ' (Silinx toolchain)' });   // (its lines its own, #4749)
      for (const l of ucfWarnings) R0.log(l, 'warn', { diag: false });
      R0.log(`ERROR: the Silinx toolchain cannot implement this design: ${st.reason}.`, 'err', { draw: appText });
      R0.end(`\nProcess "${procName}" failed`, 'err');
      return;
    }
  }
  // the Silinx toolchain: the synthesis up to date (its inputs those it synthesized ok) is not run again
  // (#280); Synthesize itself, and a run with the Post-Synthesis Simulation Model, still run it
  let synthFp = null, synthUpToDate = false;
  if (openMode() && steps.includes('synth')) {
    try { synthFp = synthFingerprint(await api.sources(S.project.name)); } catch { /* run it */ }
    if (synthFp && steps.includes('translate') && !steps.includes('postsynth') && runState.synthDone?.fingerprint === synthFp) {
      steps = steps.filter(st => st !== 'synth');
      synthUpToDate = true;
    }
  }
  // Clear the icons of the processes this run will redo (they get running/ok/warn/err as it goes).
  const runs = new Set([...(steps.includes('synth') ? ['synth'] : []), ...(steps.includes('translate') ? ['translate', 'impl'] : []), ...(steps.includes('map') ? ['map'] : []), ...(steps.includes('par') ? ['par'] : []), ...(steps.includes('bitgen') ? ['bitgen'] : [])]);
  for (const id of runs) procState.status[id] = null;
  setStatus(procId, 'running');
  const R = startRun({ process: procName, source: 'impl' });   // (its lines its own, #4749)
  const track = stepTracker(steps, R.line);
  for (const l of ucfWarnings) track.line(l, { diag: false });
  try {
    const tc = S.toolchain || await api.toolchain();
    // (the Silinx toolchain runs with no vendor tool; a device of Vivado's runs AMD Vivado, #1649, one of Quartus's Intel
    // Quartus Prime, #5378; Xilinx ISE's XST no more, #6940)
    const vivado = vivadoMode(), quartus = quartusMode();
    const ran = openMode() || (quartus ? !!tc.quartus?.available : !!tc.vivado?.available);
    if (!ran && quartus) {
      R.log(`Intel Quartus Prime not available (${tc.quartus?.mode} mode): ${tc.quartus?.reason}`, 'warn', { draw: appText });
      R.log('The build directory, the Quartus project and run.sh are still generated so they can be run on a machine with Quartus Prime Lite. Configure it in Toolchain Settings (quartus in ~/.silinx/config.json).', 'info', { draw: appText });
    } else if (!ran && vivado) {
      R.log(`AMD Vivado not available (${tc.vivado?.mode} mode): ${tc.vivado?.reason}`, 'warn', { draw: appText });
      R.log('The build directory, run.tcl and run.sh are still generated so they can be run on a machine with Vivado 2025.2. Configure it in Toolchain Settings (the gear in the toolbar).', 'info', { draw: appText });
    }
    if (synthUpToDate) { procState.status.synth = runState.synthDone.status; renderProcesses(); }
    const { job } = await api.implement(S.project.name, { steps, generateOnly: !ran, ...(synthUpToDate && { synthUpToDate }), ...(!alone && { checked: true }) });
    runState.currentJob = job;
    runState.stopRequested = false;
    renderProcesses();
    // (the job's error said once, #4597, #4728: "Process failed: <error>" says it, its one entry in the Errors tab)
    // (the top Silinx writes for a lone Zynq, #9683: a line of its own, in the interface's language)
    const jl = jobLog((l, o) => track.line(l, / its PL's top /.test(l) ? { ...o, draw: appText } : o));
    const res = await followJob(job, jl.line);
    jl.end(res);
    const stopped = runState.stopRequested;
    track.end(res.status === 'ok');
    if (stopped) {
      // stopped by the user: the interrupted step and the ones not reached are left unmarked
      for (const id of IMPL_IDS) if (procState.status[id] === 'running') procState.status[id] = null;
      if (track.current) procState.status[STEP_PROC[track.current]] = null;
      for (const [id, st] of Object.entries(track.result)) if (st === 'err') procState.status[id] = null;
      renderProcesses();
      R.stopped();   // (the user's own Stop: no warning, #4728)
      return;
    }
    if (S.project?.name !== pjName) { R.log(`Implementation of '${pjName}' finished (another project is open now).`, 'info'); return res.status === 'ok'; }
    // the synthesis this run made: kept as up to date when it ended ok (#280)
    if (synthFp && ['ok', 'warn'].includes(track.result.synth)) runState.synthDone = { fingerprint: synthFp, status: track.result.synth };
    else if (track.result.synth === 'err') runState.synthDone = null;
    if (ran) { await applyReportWarnings(track); await saveImplStatus(); }
    if (res.status === 'ok' && ran) {
      R.log(`\nProcess "${procName}" completed successfully${track.warnings ? ` with ${track.warnings} warning(s)` : ''}`, 'ok');
      // (its mark kept too, #8118: a model out of date is known so in the next session)
      if (extra) { setStatus(procId, track.warnings ? 'warn' : 'ok'); await saveImplStatus(); }
      ok = true;
      // the browser edition: the bitstream is downloaded (there is no build folder to find it in)
      if (res.download && steps.includes('bitgen')) {
        downloadUrl(res.download.url, res.download.filename);
        R.log(`Bitstream downloaded: ${res.download.filename} (Configure Target Device programs the board with it).`, 'info');
      }
      countEvent(steps.includes('bitgen') ? 'bitstream' : 'implement');
    } else if (res.status === 'ok') {
      setStatus(procId, 'warn');
      // (the vendor's toolchain that did not run, #9339: Vivado's or Quartus's, the ones with scripts to run elsewhere)
      R.log(`\nScripts generated in ${S.project.name}/build (${quartus ? 'Intel Quartus Prime' : 'AMD Vivado'} not run).`, 'warn', { draw: appText });
    } else {
      if (!track.failed) setStatus(procId, 'err');
      R.failed(res.error);   // (see log: its errors are listed)
    }
    if (track.failed) showConsolePage('errors');
    refreshSummary();
  } catch (e) {
    setStatus(procId, 'err');
    R.log(`ERROR: ${e.message}`, 'err', { draw: appText });
  } finally {
    // processes that never got to run in this execution must not keep the "running" spinner
    for (const id of IMPL_IDS) if (procState.status[id] === 'running') procState.status[id] = null;
    procState.busy = false;
    runState.currentJob = null;
    renderProcesses();
  }
  return ok;
}

// ---- optional processes: simulation models, timing, power, pins
export const FLOW_UP_TO = { synth: ['synth'], translate: ['synth', 'translate'], map: ['synth', 'translate', 'map'], par: ['synth', 'translate', 'map', 'par'] };
export async function generateSimModel(mod, step) {
  const stage = { postsynth: 'synth', posttrans: 'translate', postmap: 'map', postpar: 'par' }[step];
  if (!await runImpl(mod, [...FLOW_UP_TO[stage], step])) return false;
  const rel = (await api.reports(S.project.name).catch(() => null))?.simModels?.[step]?.path;
  if (rel) uiLog(`${SIM_MODEL_NAMES[step]} simulation model: ${rel} (simulate it in the Simulation view).`, 'ok');
  return true;
}
// (its timing in the Design Summary, which it opens no more, #8929, the maintainer's: an open one follows the run)
export async function postParTiming(mod) {
  await runImpl(mod, FLOW_UP_TO.par, { timing: true });
}
export async function textPowerReport(mod) {
  if (!await runImpl(mod, [...FLOW_UP_TO.par, 'xpwr'])) return;
  const rel = `build/${builtTop(S.project)}.pwr`;
  try { await showTextDoc(`${S.project.top}.pwr`, await api.readFile(S.project.name, rel)); } catch (e) { uiLog(`WARNING: cannot read ${rel}: ${e.message}`, 'warn'); }
}
// Back-annotate Pin Locations: the pins chosen by the tools (ISE's pin2ucf; in the Silinx toolchain,
// the pads its placer chose, written as pin2ucf writes them) are added to the project's UCF for the
// ports that have no LOC yet (existing LOCs are never changed).
export async function backAnnotatePins(mod) {
  if (!await runImpl(mod, [...FLOW_UP_TO.par, 'pin2ucf'])) return;
  await loadUcfText();
  const file = S.project.constraints || `${S.project.top}.ucf`;
  await addPins({ file, had: filesState.ucfText, pins: `build/${builtTop(S.project)}_pins.ucf`, ports: topUcfPorts(), tool: openMode() ? 'Silinx toolchain' : 'pin2ucf', named: S.project.constraints || 'the UCF', written: async (text) => {
    filesState.ucfText = text;
    if (!S.project.constraints) { S.project.constraints = file; await saveProjectJson(); }
  } });
}
/** The pins of the pin file `pins` (the build's) added to the constraints file `file` (`had`: its text) for the ports with no LOC, once
 *  confirmed (`named`: the file as the question names it); `written(text, file)` once it is written (#11281: a bench's device's too);
 *  `at()`: the file as it is once confirmed, or null: nothing written (#11511). */
export async function addPins({ file, had, pins, ports, tool, named = file, at = () => file, written }) {
  const { backAnnotateUcf } = await import('/packages/silinx-fpga/src/parts.js');
  let r;
  try { r = backAnnotateUcf(had, await readBuildFile(pins), { ports, tool }); } catch (e) { uiLog(`WARNING: no pin file: ${e.message}`, 'warn'); return; }
  const { added: add, lines, text } = r;
  if (!add.length) { uiLog('Back-annotate Pin Locations: every port already has a LOC in the UCF (nothing to add).', 'ok'); return; }
  if (!await confirmDlg('Back-annotate Pin Locations', `Add the ${add.length} pin location(s) chosen by the tools to ${named}?\n\n${lines.slice(0, 12).join('\n')}${add.length > 12 ? '\n…' : ''}`)) return;
  const to = at();   // (where it is now: its device renamed while the question was open; null: gone, said)
  if (to === null) return;
  await api.writeFile(S.project.name, to, text);
  refreshOpenEditor(to, text);
  await written(text, to);
  await reloadProject(false);
  uiLog(`Back-annotated ${add.length} pin location(s) into ${to}.`, 'ok');
}
// A file of the build: in the project's build/ folder (the server), or in the browser edition's memory
// (its builds are not kept with the project)
export async function readBuildFile(rel) {
  const t = api.buildFile ? await api.buildFile(S.project.name, rel) : await api.readFile(S.project.name, rel);
  if (t == null) throw new Error(`file '${rel}' not found`);
  return typeof t === 'string' ? t : new TextDecoder().decode(t);
}
/** A read-only text in a document of its own (the power report), made again when it is shown again (#1621). */
export async function showTextDoc(title, text, { device = null, titled = () => title } = {}) {   // (a bench's device's: titled(device), a renamed one's its new name's)
  const id = `text:${title}`, named = dev => ({ id: `text:${titled(dev)}`, title: titled(dev) });
  const old = findDoc(id);
  if (old) await closeDoc(old);
  openDoc({ id, title, device, named, icon: 'report', create(el) { el.append(textReport(text)); } });
}

// Stop the running implementation (kills the ISE tool / container run.sh via the job manager).
export async function stopProcesses() {
  if (!runState.currentJob) { logInfo('No process is running'); return; }
  runState.stopRequested = true;
  uiLog('Stopping…', 'info');
  // (a run in the page, Run Regression's: its job says how it stops, #9297)
  if (runState.currentJob.stop) { runState.currentJob.stop(); return; }
  try { await api.cancelJob(runState.currentJob); } catch (e) { uiLog(`ERROR: cannot stop the process: ${e.message}`, 'err'); }
}
