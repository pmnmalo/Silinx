// The test rig's runner (#1830, docs/TEST-RIG.md): an example on a board of the rig, one cycle: its project made, built
// (Build All; an FPGA's, Implement to its bitstream), Try it's run of its scripted inputs (the expected serial output), its device programmed on that board and no
// other (Program All; an FPGA's, Program Device's job: the board named by its serial number), the same inputs played to it, what it answers compared. Each
// step the interface's own function: server/bench-build-all.js, server/impl-routes.js, server/programmer.js, server/mcp-bench-sim.js, server/bench-program.js,
// server/serial-monitor.js. A build or a run of Try it that fails never reaches the board.
//
//   const r = await runCase({ example: 'uart-arduino', board }, { log });
//   r: { example, board (its name on the rig), status: 'pass' | 'fail' | 'skip', step, why, checked, notDriven, warnings }
import * as P from '../../server/projects.js';
import { cancelJob, createJob, getJob } from '../../server/jobs.js';
import { startSystemBuild } from '../../server/bench-build-all.js';
import { startSystemProgram } from '../../server/bench-program.js';
import { projectSystemOf } from '../../server/bench-plan.js';
import { systemRun } from '../../server/mcp-bench-sim.js';
import { listUsbDevices } from '../../server/usb-devices.js';
import { serialPortOf, serialSession } from '../../server/serial-monitor.js';
import { deviceByKey, toolBoard } from '../../core/bench-program.js';
import { bytesText, disposeSystem, systemReport } from '../../core/bench-run.js';
import { readStimulus, runSteps, stimulusSteps } from '../../core/bench-stimulus.js';
import { exampleOnBoard } from '../../core/processor-example.js';
import { mcuBoard } from '../../core/bench-doc.js';
import { REPL_BAUD } from '../../core/raw-repl.js';
import { captureDifference, captureOf, expectedCapture } from './capture.mjs';
import { awaited, bytesFrom, rigInputs, serialDifference } from './serial.mjs';

// the longest each step may take, ms: past it the step is stopped and the case fails, the next one goes on
const LIMITS = { build: 900000, program: 300000, answer: 10000 };
// (from a board's port opening to its program running, when the rig's description does not say: an Uno's boot loader)
const BOOT_MS = 2500;
const BENCH = 'bench.circ.json';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// a job awaited, stopped at `ms`: its end; throws when it failed (the job on the error) or did not end in time
async function finished(job, ms, what) {
  const end = Date.now() + ms;
  let j = getJob(job.id), late = false;
  for (; j.status === 'running'; j = getJob(job.id)) {
    if (!late && Date.now() > end) { late = true; cancelJob(job.id); }
    if (late && Date.now() > end + 10000) break;   // (its processes killed 3 s after their SIGTERM)
    await sleep(50);
  }
  if (late) throw Object.assign(new Error(`${what} did not end in ${ms / 1000} s: stopped`), { job: j, late });
  if (j.status !== 'ok') throw Object.assign(new Error(j.error), { job: j });
  return j;
}

// the example's project made for the board `board` (Silinx's id), as New Project makes it: its description
async function projectOf(name, example, board) {
  if (!mcuBoard(board)) return P.createProject({ name, template: example, board });
  const pj = await P.createProject({ name, template: example });
  const on = exampleOnBoard(pj, { path: BENCH, text: await P.readFile(name, BENCH) }, board);
  if (on.error) throw new Error(on.error);
  for (const w of on.writes) await P.writeFile(name, w.path, w.text);
  return on.writes.length ? P.updateProject(name, (x) => ({ ...x, board })) : pj;
}

// an FPGA's design implemented to its bitstream by the Silinx toolchain, as Generate Programming File does (Build All is a
// bench's of several devices)
async function fpgaBuild(name) {
  const { startImplementation } = await import('../../server/impl-routes.js');
  return startImplementation(name, { toolchain: 'silinx', steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'] });
}

// its bitstream on the rig's board, as Program Device: a programmer that cannot pick the board by its serial number is
// refused, never the first board it finds
async function fpgaProgram(name, pj, board) {
  const [{ programJob, resolveOptions }, { loadConfig }, { bitstreamExtOf }] = await Promise.all([import('../../server/programmer.js'), import('../../server/toolchain.js'), import('../../packages/silinx-fpga/src/parts.js')]);
  const device = deviceByKey(await listUsbDevices(), board.serial ?? board.port);
  if (!device) throw new Error('it is not connected: no board with its serial number or port');
  const { tool } = resolveOptions({}, await loadConfig(), board.board), pick = toolBoard(tool, device);
  if (!pick) throw new Error(`${tool} cannot pick a board by its serial number: the rig does not program the first one it finds`);
  const bitfile = P.safeJoin(P.projectDir(name), `build/${pj.top}${bitstreamExtOf(pj.device)}`);
  return createJob('program', (j) => programJob(j, { board: board.board, bitfile, expectDevice: pj.device, ...pick }), { meta: { project: name } });
}

// Try it's run of the project `name`'s bench with the inputs the rig plays (its stimulus file's typed text):
// { bytes (the expected answer, from the text's time on), ms (the run's after the text), warnings }
async function expectedSerial(name, typed) {
  const r = await systemRun(name, BENCH, { as: `Try it: ${name}`, check: true });
  try {
    if (r.ready.error) throw new Error(r.ready.error);
    const { sim, terminals } = r.ready, end = r.ms * 1e9, at = (typed.at_ns ?? 0) * 1e3;
    if (!terminals.has(typed.terminal)) throw new Error(`no serial terminal ${typed.terminal} (${[...terminals.keys()].join(', ') || 'none'})`);
    await runSteps(r.ready, stimulusSteps({ type: [typed] }, { terminals: [...terminals.keys()], nodes: sim.nodes, end }), end);
    const got = terminals.get(typed.terminal).received, rep = systemReport(r.ready);
    if (rep.errors.length) throw new Error(rep.errors.join('; '));
    return { bytes: bytesFrom(got, at), ms: (end - at) / 1e9,
      warnings: [...r.said.filter((l) => /^WARNING/.test(l)), ...rep.warnings] };
  } finally { disposeSystem(r.ready); }
}

// the board's serial port opened, the text typed once its program runs, its answer: { bytes, before }
async function boardSerial(name, node, board, typed, expected, answerMs) {
  const port = board.serialPort ?? board.port ?? deviceByKey(await listUsbDevices(), board.serial)?.port;
  if (!port) throw new Error('its serial port is not known: give it in the rig\'s description (serialPort)');
  const { link } = await serialPortOf({ project: name, node, port, ...(/\.repl$/.test(typed.terminal) && { baud: REPL_BAUD }) });
  const bootMs = board.bootMs ?? BOOT_MS;
  const s = await serialSession({ port, link, send: [...new TextEncoder().encode(typed.text)], sendAfterMs: bootMs, listenMs: bootMs + expected.ms + answerMs,
    until: (bytes) => { const got = bytesFrom(bytes, bootMs); return got.length > 0 && !awaited(expected.bytes, got); } });
  return { bytes: bytesFrom(s.bytes, bootMs), before: bytesText(s.bytes.filter((b) => b.t < bootMs)) };
}

// the logic analyzer's capture on the board: its probes' samples. Its cable's tool picks the board by its place in its own
// list (adepttool's), read again now: never the first one found
async function boardCapture(name, board, timeoutMs, log) {
  const { captureProject } = await import('../../server/ila-board.js');
  const device = deviceByKey(await listUsbDevices(), board.serial ?? board.port)?.adept;
  if (device == null) throw new Error('the logic analyzer reads a board through adepttool, which lists none with its serial number');
  return (await captureProject(name, { device, timeoutMs, log: (l) => log(`  ${l}`) })).capture.probes;
}

// the samples it is to read: the simulation's of the project's design
async function expectedSamples(name, capture) {
  const { viewSourcesOf } = await import('../../server/mcp-util.js'), pj = await P.readProject(name);
  return expectedCapture(await viewSourcesOf(name, pj, false), pj.top, capture);
}

/**
 * The cycle of `example` on the rig's board `board` (scripts/rig/description.mjs's), its lines by `log`; the project made
 * in the workspace (scripts/rig.mjs gives it one of its own). checked: what held ('built', 'programmed', 'serial output').
 * A failure's `step`: 'build', 'simulation', 'try it', 'program', 'logic analyzer' or 'serial output'.
 */
export async function runCase({ example, board }, { log = () => {}, limits = {} } = {}) {
  const max = { ...LIMITS, ...limits }, name = `rig-${board.id}-${example}`;
  const out = { example, board: board.id, status: 'pass', step: null, why: null, checked: [], notDriven: [], warnings: [] };
  // (the board named by the rig: Program All's warning that it was chosen by hand is what the rig asks for)
  const asked = /^WARNING: \S+: its board chosen by hand: /;
  const lines = (j) => { for (const l of (j?.lines ?? []).filter((x) => !asked.test(x))) { log(`  ${l}`); if (/^WARNING/.test(l)) out.warnings.push(l); } };
  let step = 'build';
  try {
    const pj = await projectOf(name, example, board.board);
    const fpga = !mcuBoard(board.board);
    const devices = fpga ? [] : (await projectSystemOf(name)).model.nodes.filter((n) => n.kind === 'fpga' || n.kind === 'mcu');
    if (!fpga && devices.length !== 1) return { ...out, status: 'skip', why: `a bench of ${devices.length} devices: the rig runs one device's` };
    const node = devices[0], file = pj.system?.simulate?.stimulus;
    const { stimulus, error } = file ? readStimulus(await P.readFile(name, file)) : {};
    if (error) throw new Error(`${file}: ${error}`);
    const inputs = rigInputs(stimulus);
    out.notDriven = inputs.notDriven;
    if (inputs.refused) return { ...out, status: 'skip', why: inputs.refused };

    const capture = captureOf(example, board.board);
    if (capture) await P.updateProject(name, (x) => ({ ...x, capture: capture.settings }));
    lines(await finished(fpga ? await fpgaBuild(name) : await startSystemBuild(name, { node: '*' }), max.build, fpga ? 'Implement' : 'Build All'));
    out.checked.push('built');

    let samples = null;
    if (capture) {
      step = 'simulation';
      samples = await expectedSamples(name, capture);
      out.warnings.push(...samples.warnings);
    }
    step = 'try it';
    let expected = null;
    if (inputs.typed) {
      // (its controls are the helper board's to play: Try it's run is of what the rig plays)
      await P.writeFile(name, file, `${JSON.stringify({ format: 'silinx-stimulus', version: 1, controls: [], type: [inputs.typed], expect: [] })}\n`);
      expected = await expectedSerial(name, inputs.typed);
      out.warnings.push(...expected.warnings);
      if (!expected.bytes.length) throw new Error(`Try it's run answers nothing to ${JSON.stringify(inputs.typed.text)}: nothing to compare`);
      log(`  Try it: ${JSON.stringify(inputs.typed.text)} typed, ${JSON.stringify(bytesText(expected.bytes))} answered.`);
    }

    step = 'program';
    const p = await finished(fpga ? await fpgaProgram(name, pj, board) : await startSystemProgram(name, { node: '*', chosen: { [node.id]: board.serial ?? board.port } }), max.program, fpga ? 'Program Device' : 'Program All');
    lines(p);
    if (p.result.given?.length) return { ...out, status: 'skip', step, why: 'its program is a .uf2 the user copies: Silinx does not write it on the board' };
    out.checked.push('programmed');

    if (samples) {
      step = 'logic analyzer';
      const why = captureDifference(samples.probes, await boardCapture(name, board, max.answer, log), capture.settings.pre);
      if (why) throw new Error(why);
      log(`  The board's samples are the simulation's: ${samples.probes.map((x) => x.path).join(', ')}.`);
      out.checked.push('logic analyzer');
    }
    if (!expected) return out;
    step = 'serial output';
    const got = await boardSerial(name, node.id, board, inputs.typed, expected, max.answer);
    if (got.before) log(`  Its start-up said ${JSON.stringify(got.before.slice(0, 200))}: not compared.`);
    const why = serialDifference(expected.bytes, got.bytes);
    if (why) throw new Error(why);
    log(`  The board answered the same: ${JSON.stringify(bytesText(got.bytes))}.`);
    out.checked.push('serial output');
    return out;
  } catch (e) {
    lines(e.job);
    log(`  ERROR: ${step}: ${e.message}`);
    // (Program All's own reason, the device's, rather than "the device(s) uno not programmed"; a stopped one's is the stop)
    const node = step === 'program' && !e.late ? e.job?.result?.nodes?.find((n) => n.error) : null;
    return { ...out, status: 'fail', step, why: node?.error ?? e.message };
  }
}

/** The report's lines of the cases' results: a line each, then the count; what was checked, and what was not. */
export function reportLines(results) {
  const n = (s) => results.filter((r) => r.status === s).length;
  const line = (r) => {
    const left = [r.status === 'pass' && !r.checked.some((c) => c === 'serial output' || c === 'logic analyzer') && 'its outputs not checked', r.notDriven.length && `not pressed: ${r.notDriven.join(', ')}`].filter(Boolean);
    const what = r.status === 'pass' ? r.checked.join(', ') : `${r.status === 'fail' ? `${r.step}: ` : ''}${r.why}`;
    return `${r.status.toUpperCase()} ${r.example} on ${r.board}: ${what}${left.length ? ` (${left.join('; ')})` : ''}`;
  };
  return [...results.map(line), `Rig: ${n('pass')} passed, ${n('fail')} failed, ${n('skip')} skipped.`];
}
