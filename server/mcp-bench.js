// The MCP server's check of a multi-device project's System (#4697, #2674, docs/SPECIFICATION.md): checkBench, check_drawing's on the
// bench (#6590), the System's Check (core/bench-check.js), with the project's modules (their ports, the FPGA nodes' modules
// elaborated) and its files (the firmware), each message as the console says it, after the System described
// (core/bench-edit.js). Its tools of before, check_system and edit_system, removed with no alias (#7925): check_drawing
// and edit_circuit on the bench.
import * as P from './projects.js';
import { toolError, projectText, readProject, elaborateView, benchIds, systemFileArg } from './mcp-util.js';
import { readBenchModel, isSystemSource, isNodePart } from '../core/bench-doc.js';
import { describeSystem } from '../core/bench-edit.js';
import { writtenHz } from '../core/bench-own-clock.js';
import { analyzeSystem, systemCheckLines, wiringLines } from '../core/bench-check.js';
import { ucfPort } from '../core/board-constraints.js';
import { topElsewhere } from '../core/device-sources.js';
import { normalizeCircuit } from '../core/circuit.js';
import { fidelityLines } from '../core/bench-fidelity.js';
import { simulateSettingsOf } from '../core/bench-alone.js';
import { withRealDevices } from '../core/bench-real.js';
import { planLines } from '../core/bench-plan.js';
import { boardLines, matchBoards } from '../core/bench-usb.js';
import { constraintsTexts } from './bench-constraints.js';
import { withNodePins } from '../core/bench-constraints.js';

// the circuit nodes' circuits ({ path: circuit }; one that cannot be read left out: its node's check says so, #5215)
async function projectCircuits(name, sys, files) {
  const out = {};
  for (const p of new Set(sys.nodes.filter(n => n.kind === 'circuit' && n.circuit && files.includes(n.circuit)).map(n => n.circuit))) {
    try { out[p] = normalizeCircuit(JSON.parse(await P.readFile(name, p))); } catch { /* (not a circuit: not checked) */ }
  }
  return out;
}

// the FPGA nodes' PS–PL register maps' texts ({ path: text }, #4688: their bus checked; one that cannot be read left out)
async function psMapTexts(name, sys, files) {
  const out = {};
  for (const p of new Set(sys.nodes.filter(n => n.kind === 'fpga' && n.psMap && files.includes(n.psMap)).map(n => n.psMap))) {
    try { out[p] = await P.readFile(name, p); } catch { /* (not read: its place checked only) */ }
  }
  return out;
}

// the project's modules ({ name: ports, null when it does not elaborate }): every module of its sources, the FPGA nodes'
// elaborated; and their own ports ({ id: ports }), each from its device's sources (#10308): { modules, nodePorts, written (the clock, Hz, each is written for, #11163), elsewhere
// (the file of one's top that is not its own, #11645) }
async function projectModules(name, sys) {
  const out = {}, nodePorts = {}, written = {}, elsewhere = {}, ids = await benchIds(name, await readProject(name));
  for (const n of sys.nodes.filter(x => x.kind === 'fpga' && x.module)) {
    const top = String(n.module);
    let v;
    try { v = await elaborateView(name, { top, device: n.id }); } catch { continue; }
    for (const m of v.lib?.modules?.values() || []) if (!(m.name in out)) out[m.name] = null;
    const away = topElsewhere(ids, n, v.lib);
    if (away) elsewhere[n.id] = away;
    if (v.design?.top) written[n.id] = writtenHz(v.design.top.params), out[top] = nodePorts[n.id] = v.design.top.ports.map(ucfPort).map(p => ({ name: p.name, dir: p.dir, width: p.width }));
  }
  return { modules: out, nodePorts, written, elsewhere };
}

// a System's Check (its text, `file` its path in the project `name`): { lines, errors, warnings: { message, item }, wires,
// ports (each node's typed ports, #5485) }
async function checkSystemFile(name, file, text) {
  const r = readBenchModel(text, { path: file, project: name });
  if (r.error) throw toolError(`${file}: ${r.error}`);
  await readProject(name);
  const files = await P.fileTree(name);
  // (each FPGA node's pins its constraints file's, #5581)
  const constraints = await constraintsTexts(name, r.system, files);
  const { diags, wires, ports } = analyzeSystem(r.system, { ...await projectModules(name, r.system), files, circuits: await projectCircuits(name, r.system, files), constraints, texts: await psMapTexts(name, r.system, files) });
  const json = d => ({ message: d.message, item: d.ref?.id ?? null });
  return { lines: systemCheckLines(file, diags), errors: diags.filter(d => d.severity === 'error').map(json), warnings: diags.filter(d => d.severity === 'warning').map(json), wires, ports };
}

// a System document of the project read: { text, system }, or the tool's error (not a System, unreadable)
async function readSystemFile(name, file) {
  file = await systemFileArg(name, file);   // (a multi-device project of before migrated onto its bench first, #6477)
  if (!isSystemSource(file)) throw toolError(`'${file}' is not the project's bench (bench.circ.json)`);
  const text = await projectText(name, file, `no bench '${file}' in the project '${name}'`);
  const r = readBenchModel(text, { path: file, project: name });
  if (r.error) throw toolError(`${file}: ${r.error}`);
  return { text, system: r.system, file };
}

/** A System's bench (or a System document of before, migrated onto its bench) checked as Check Bench checks it (#6590:
 *  check_drawing on a multi-device project's bench): described, its wires, its check's
 *  lines; its build plan, its nodes' connected boards (`boards`). The tool's result. */
export async function checkBench(name, file, { boards = false, inside = false } = {}) {
  const { text, system: doc, file: at } = await readSystemFile(name, file);
  file = at;   // (its document migrated onto its bench: the bench's, #6477)
  const { lines, errors, warnings, wires, ports } = await checkSystemFile(name, file, text);
  // (described with its FPGA nodes' pins, their constraints files', #5581)
  const system = withNodePins(doc, await constraintsTexts(name, doc, await P.fileTree(name))).system;
  // (its build plan, the System row's Build Plan's lines too, #5489: server/bench-plan.js; in its data, its text Check Bench's)
  const { planOf } = await import('./bench-plan.js');
  const plan = await planOf(name, system, await P.fileTree(name));
  // (its nodes' boards by their USB id, as Connected Boards, #5489: server/usb-devices.js; the local server's devices)
  let usb;
  if (boards) {
    const devices = await (await import('./usb-devices.js')).listUsbDevices();
    const m = matchBoards(system, devices);
    usb = { devices, nodes: m.nodes, lines: boardLines(m, devices) };
  }
  // (described with its benches' cables among its links, #6328: as it runs)
  const files = await P.fileTree(name), byPath = await projectCircuits(name, system, files);
  const { withCableLinks, withoutBareBenches } = await import('../core/circuit-cables.js');
  const { partDef } = await import('../core/circuit-parts.js');
  const circuits = Object.fromEntries(system.nodes.filter(n => n.circuit && byPath[n.circuit]).map(n => [n.id, byPath[n.circuit]])), isBoard = t => isNodePart(partDef(t));   // (a Terminal's and a broker's parts too, #6477)
  const ran = withCableLinks(system, circuits, { isBoard });
  // (the design's signals at its boards' parts and its chips' pins, as its drawing shows them, #8070: before its check's lines)
  const { partSignals, signalLines } = await import('../core/bench-signals.js');
  const signals = byPath[file] ? partSignals(system, byPath[file]) : {};
  // (Show inside's, #8225: its boards' chips wired to their I/O by their constraints)
  const W = inside && byPath[file] ? await import('../core/board-chip-wiring.js') : null;
  // (what its devices' engines do not simulate, #5499: as a run says it, a bench of boards and cables alone no device of it; its real boards, none)
  const set = simulateSettingsOf(await P.readProject(name), system);
  const omitted = fidelityLines((await import('../core/bench-kinds.js')).systemFidelity(withRealDevices(withoutBareBenches(ran, circuits, { isBoard }).system, set.real, set.qemu)));
  // (its wires: the editor's Wiring view, a line each, after the System described, #5216)
  return { text: [...describeSystem(ran, { paths: new Set(files) }), ...wiringLines(wires), ...(byPath[file] ? signalLines(byPath[file], signals) : []), ...(W ? W.insideLines(byPath[file], signals, system) : []), ...omitted.map(l => l.text), ...lines].join('\n'),
    data: { project: name, file, system, notSimulated: omitted.map(({ ids, omits }) => ({ ids, omits })), ok: !errors.length, errors, warnings, wires, ports, ...(byPath[file] ? { signals } : {}), ...(W ? { inside: W.insideData(byPath[file], signals, system) } : {}), plan: { ...plan, lines: planLines(plan) }, ...(usb ? { boards: usb } : {}) }, isError: false,
    untrusted: 'the bench\'s names and its problems, which quote them' };
}

/** The System's check (its bench's, or a System document's of before migrated onto it) of the project `name`: { lines,
 *  errors, warnings } (run_process add_bench's, #6590). */
export async function systemCheck(name, file) {
  const { text, file: at } = await readSystemFile(name, file);
  return checkSystemFile(name, at, text);
}
