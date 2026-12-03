// The MCP server's check of a multi-device project's System (#4697, #2674, docs/SYSTEMS.md): checkBench, check_drawing's on the
// bench (#6590), the System's Check (core/system-check.js), with the project's modules (their ports, the FPGA nodes' modules
// elaborated) and its files (the firmware), each message as the console says it, after the System described
// (core/system-edit.js). Its tools of before: check_system, checkBench's deprecated alias; edit_system, gone (its nodes are
// its bench's parts, edited by edit_circuit), its call naming what replaced it.
import * as P from './projects.js';
import { toolError, STR, PROJECT, projectText, readProject, elaborateView, systemFileArg } from './mcp-util.js';
import { readSystem, isSystemSource, isNodePart } from '../core/system-doc.js';
import { systemsOn, SYSTEMS_OFF } from '../core/build-channel.js';
import { describeSystem } from '../core/system-edit.js';
import { analyzeSystem, systemCheckLines, wiringLines } from '../core/system-check.js';
import { ucfPort } from '../core/board-constraints.js';
import { normalizeCircuit } from '../core/circuit.js';
import { planLines } from '../core/system-plan.js';
import { boardLines, matchBoards } from '../core/system-usb.js';
import { constraintsTexts } from './system-constraints.js';
import { withNodePins } from '../core/system-constraints.js';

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
// elaborated
async function projectModules(name, sys) {
  const out = {};
  const tops = [...new Set(sys.nodes.filter(n => n.kind === 'fpga' && n.module).map(n => String(n.module)))];
  for (const top of tops) {
    let v;
    try { v = await elaborateView(name, { top }); } catch { continue; }
    for (const m of v.lib?.modules?.values() || []) if (!(m.name in out)) out[m.name] = null;
    if (v.design?.top) out[top] = v.design.top.ports.map(ucfPort).map(p => ({ name: p.name, dir: p.dir, width: p.width }));
  }
  return out;
}

// a System's Check (its text, `file` its path in the project `name`): { lines, errors, warnings: { message, item }, wires,
// ports (each node's typed ports, #5485) }
async function checkSystemFile(name, file, text) {
  const r = readSystem(text, { path: file, project: name });
  if (r.error) throw toolError(`${file}: ${r.error}`);
  await readProject(name);
  const files = await P.fileTree(name);
  // (each FPGA node's pins its constraints file's, #5581)
  const constraints = await constraintsTexts(name, r.system, files);
  const { diags, wires, ports } = analyzeSystem(r.system, { modules: await projectModules(name, r.system), files, circuits: await projectCircuits(name, r.system, files), constraints, texts: await psMapTexts(name, r.system, files) });
  const json = d => ({ message: d.message, item: d.ref?.id ?? null });
  return { lines: systemCheckLines(file, diags), errors: diags.filter(d => d.severity === 'error').map(json), warnings: diags.filter(d => d.severity === 'warning').map(json), wires, ports };
}

// a System document of the project read: { text, system }, or the tool's error (not a System, unreadable)
async function readSystemFile(name, file) {
  if (!systemsOn()) throw toolError(SYSTEMS_OFF);   // (Systems not in a release yet, #5202)
  if (!isSystemSource(file)) throw toolError(`'${file}' is not a System's bench (bench/bench.circ.json) nor a System document of before (.sys.json)`);
  file = await systemFileArg(name, file);   // (a multi-device project of before migrated onto its bench first, #6477)
  const text = await projectText(name, file, `no System '${file}' in the project '${name}'`);
  const r = readSystem(text, { path: file, project: name });
  if (r.error) throw toolError(`${file}: ${r.error}`);
  return { text, system: r.system, file };
}

/** A System's bench (or a System document of before, migrated onto its bench) checked as Check Bench checks it (#6590:
 *  check_drawing on a multi-device project's bench, check_system its deprecated alias): described, its wires, its check's
 *  lines; its build plan, its nodes' connected boards (`boards`). The tool's result. */
export async function checkBench(name, file, { boards = false } = {}) {
  const { text, system: doc, file: at } = await readSystemFile(name, file);
  file = at;   // (its document migrated onto its bench: the bench's, #6477)
  const { lines, errors, warnings, wires, ports } = await checkSystemFile(name, file, text);
  // (described with its FPGA nodes' pins, their constraints files', #5581)
  const system = withNodePins(doc, await constraintsTexts(name, doc, await P.fileTree(name))).system;
  // (its build plan, the System row's Build Plan's lines too, #5489: server/system-plan.js; in its data, its text Check Bench's)
  const { planOf } = await import('./system-plan.js');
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
  const { withCableLinks } = await import('../core/circuit-cables.js');
  const { partDef } = await import('../core/circuit-parts.js');
  const ran = withCableLinks(system, Object.fromEntries(system.nodes.filter(n => n.circuit && byPath[n.circuit]).map(n => [n.id, byPath[n.circuit]])), { isBoard: t => isNodePart(partDef(t)) });   // (a Terminal's and a broker's parts too, #6477)
  // (its wires: the editor's Wiring view, a line each, after the System described, #5216)
  return { text: [...describeSystem(ran), ...wiringLines(wires), ...lines].join('\n'),
    data: { project: name, file, system, ok: !errors.length, errors, warnings, wires, ports, plan: { ...plan, lines: planLines(plan) }, ...(usb ? { boards: usb } : {}) }, isError: false,
    untrusted: 'the System\'s names and its problems, which quote them' };
}

/** The System's check (its bench's, or a System document's of before migrated onto it) of the project `name`: { lines,
 *  errors, warnings } (run_process add_bench's, #6590). */
export async function systemCheck(name, file) {
  const { text, file: at } = await readSystemFile(name, file);
  return checkSystemFile(name, at, text);
}

// check_system's last line (#6590): its replacement
const CHECK_SYSTEM_GONE = 'WARNING: check_system is deprecated (#6590): check_drawing on the bench.';
const SYS_FILE = STR('The System document (.sys.json).');
/** edit_system's error (#6590): what replaced it. */
export const EDIT_SYSTEM_GONE = 'gone (#6590): a multi-device project\'s nodes are its bench\'s parts (bench/bench.circ.json), edited by edit_circuit: add (a board or an instrument), set (a part\'s settings: firmware, module…; label renames its node), interface (a board\'s interfaces added, changed, removed), cable (a link), delete; a processor board\'s bench made by run_process add_bench';

export const SYSTEM_TOOLS = [
  {
    name: 'edit_system', title: 'Edit a System (gone: edit_circuit on the bench)',
    description: 'Gone (#6590): a multi-device project\'s nodes are its bench\'s parts, edited by edit_circuit on the bench; a processor board\'s bench made by run_process add_bench. Its call names them.',
    inputSchema: { type: 'object', properties: { project: PROJECT, file: STR('The System\'s bench.'), edits: { type: 'array' }, delete_folders: { type: 'boolean' } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run() { throw toolError(EDIT_SYSTEM_GONE); },
  },
  {
    name: 'check_system', title: 'Check a System (deprecated: check_drawing)',
    description: 'Deprecated (#6590): check_drawing on the System\'s bench, which says what Check Bench says. Describe and check a multi-device project\'s System; its build plan; boards: its nodes\' connected boards by USB id.',
    inputSchema: { type: 'object', properties: { project: PROJECT, file: SYS_FILE, boards: { type: 'boolean' } }, required: ['project', 'file'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, file, boards = false }) {
      const r = await checkBench(name, file, { boards });
      return { ...r, text: `${r.text}\n${CHECK_SYSTEM_GONE}` };
    },
  },
];
