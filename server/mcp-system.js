// The MCP server's tools of a System project's System document (#4697, #2674, docs/SYSTEMS.md): check_system, the
// System's Check (core/system-check.js), with the project's modules (their ports, the FPGA nodes' modules elaborated) and
// its files (the firmware), each message as the console says it, after the System described (core/system-edit.js); edit_system, its
// nodes, interfaces and links edited as the System editor does (core/system-edit.js, #4700), then checked.
import * as P from './projects.js';
import { toolError, STR, PROJECT, projectText, readProject, elaborateView, systemFileArg } from './mcp-util.js';
import { readSystem, writeSystem, isSystemFile, isSystemSource, isNodePart, BENCH_ONLY_EDIT } from '../core/system-doc.js';
import { systemsOn, SYSTEMS_OFF } from '../core/build-channel.js';
import { editSystem, describeSystem, EDIT_ACTIONS } from '../core/system-edit.js';
import { systemRuleProfile } from '../core/project-profile.js';
import { analyzeSystem, systemCheckLines, wiringLines } from '../core/system-check.js';
import { benchBoardRefusal } from '../core/system-check-circuit.js';
import { ucfPort } from '../core/board-constraints.js';
import { normalizeCircuit } from '../core/circuit.js';
import { layoutPlan } from '../core/system-layout.js';
import { planLines } from '../core/system-plan.js';
import { boardLines, matchBoards } from '../core/system-usb.js';
import { applyNodeFolders, followBenches } from './system-folders.js';
import { constraintsTexts } from './system-constraints.js';
import { withNodePins, pinsToConstraints } from '../core/system-constraints.js';
import { psWrites } from '../core/zynq-ps.js';
import { changedMeanwhile, textTag } from '../core/text-tag.js';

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

// the System `sys`'s pins (a document's of before, an edit's) moved into its FPGA nodes' constraints files, each said
// (`said`); the System without them
async function pinsToFiles(name, sys, said) {
  const files = await P.fileTree(name);
  if (!sys.nodes.some(n => n.kind === 'fpga' && n.pins && Object.keys(n.pins).length)) return sys;
  const modules = await projectModules(name, sys);
  const r = pinsToConstraints(sys, { texts: await constraintsTexts(name, sys, files), portsOf: m => modules[m] || null });
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  said.push(...r.lines);
  return r.system;
}

// a System document of the project read: { text, system }, or the tool's error (not a System, unreadable)
async function readSystemFile(name, file) {
  if (!systemsOn()) throw toolError(SYSTEMS_OFF);   // (Systems not in a release yet, #5202)
  if (!isSystemSource(file)) throw toolError(`'${file}' is not a System document (.sys.json) nor a bench-only project's bench`);
  file = await systemFileArg(name, file);   // (a System project of before migrated onto its bench first, #6477)
  const text = await projectText(name, file, `no System '${file}' in the project '${name}'`);
  const r = readSystem(text, { path: file, project: name });
  if (r.error) throw toolError(`${file}: ${r.error}`);
  return { text, system: r.system, file };
}

/** A System's bench (or a System document of before, migrated onto its bench) checked as Check Bench checks it (#6590:
 *  check_drawing on a System project's bench, check_system its deprecated alias): described, its wires, its check's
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

/** check_system's last line (#6590): its replacement. */
const CHECK_SYSTEM_GONE = 'WARNING: check_system is deprecated (#6590): check_drawing on the bench.';
const SYS_FILE = STR('The System document (.sys.json).');
// (add_bench's deprecated names, #6466: add_shield, #5898, then add_assembly, #6322)
const BENCH_ALIASES = ['add_assembly', 'add_shield'];
const EDIT = { type: 'object', properties: {
  action: { type: 'string', enum: [...EDIT_ACTIONS, 'add_bench', ...BENCH_ALIASES] },
  node: { type: 'string' }, interface: { type: 'string' }, link: { type: 'string' },
  fields: { type: 'object', description: 'kind id board module variant pins firmware runtime circuit spiHz (circuit SPI clock) ps (Zynq <id>/ps/*.c, made if new; add_interface: PS UART) psClocks (Hz: cpu fclk0) psMap (.regs.json) lang usb x y; name, its kind\'s fields; a b (node.interface)' },
}, required: ['action'], additionalProperties: false };

export const SYSTEM_TOOLS = [
  {
    name: 'edit_system', title: 'Edit a System',
    description: 'Edit a System project\'s System in order (one refused: none): add_, change_, remove_ a node (fpga, mcu, terminal, circuit, broker: those its profile allows), interface (uart, gpio, spi, i2c), link; checked. Files in <id>/. add_bench (alone; add_assembly, add_shield its deprecated names): a processor board\'s Board project\'s bench, a breadboard around its board.',
    inputSchema: { type: 'object', properties: { project: PROJECT, file: SYS_FILE, edits: { type: 'array', maxItems: 100, items: EDIT },
      delete_folders: { type: 'boolean' } }, required: ['project', 'file', 'edits'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    async run({ project: name, file, edits, delete_folders: deleteFolders = false }) {
      // (a processor board's bench, #5898, #6322, #6466: its circuit written, the System's circuit node added;
      // core/processor-shield.js; add_assembly and add_shield its deprecated names, said)
      const asm = Array.isArray(edits) ? edits.find(e => e?.action === 'add_bench' || BENCH_ALIASES.includes(e?.action))?.action : undefined;
      // (a bench-only project's System is its bench's, #6433: its nodes are its parts, edited there; its bench holding its
      // board alone completed by add_bench, #6539; in a release, Systems not in it said first, #5202)
      if (!systemsOn()) throw toolError(SYSTEMS_OFF);
      if (!asm && !isSystemFile(file) && isSystemSource(file)) throw toolError(`${file}: ${BENCH_ONLY_EDIT}`);
      let { system, text: read, file: at } = await readSystemFile(name, file);
      if (at !== file) throw toolError(`${at}: ${BENCH_ONLY_EDIT}`);   // (its document migrated onto its bench, #6477)
      const profile = systemRuleProfile(await readProject(name));   // (a node kind its profile does not allow refused, #5910)
      const before = system, renames = [];
      if (!Array.isArray(edits) || !edits.length) throw toolError('edits: a list of { action, … }');
      if (asm) {
        if (edits.length > 1) throw toolError(`${asm}: an edit alone (nothing written)`);
        const said = await (await import('./mcp-processor.js')).addShieldTo(name, file, asm);
        const { lines, errors, warnings: found } = await checkSystemFile(name, file, await P.readFile(name, file));
        const old = asm === 'add_bench' ? [] : [`WARNING: ${asm} is deprecated (#6466): give add_bench.`];
        return { text: [said, ...lines, ...old].join('\n'), data: { project: name, file, edits: ['add_bench shield'], ok: !errors.length, errors, warnings: [...old, ...found] }, isError: false,
          untrusted: 'the System\'s names and its problems, which quote them' };
      }
      const said = [];
      let benches;   // (a node a board of a bench: removed there, #6328)
      for (const [k, e] of edits.entries()) {
        if (e?.action === 'remove_node') {
          benches ??= await projectCircuits(name, system, await P.fileTree(name));
          const why = benchBoardRefusal(system, benches, e.node);
          if (why) throw toolError(`edit ${k} (remove_node): ${why} (nothing written)`);
        }
        const r = editSystem(system, e || {}, { profile });
        if (r.error) throw toolError(`edit ${k} (${e?.action ?? '?'}): ${r.error} (nothing written)`);
        if (e.action === 'change_node' && r.id !== e.node) renames.push({ from: e.node, to: r.id });
        system = r.system;
        said.push(`${e.action} ${r.id}`);
      }
      // (changed meanwhile by another writer, the System editor's save, #5915: nothing moved nor written, as the page's)
      const changed = changedMeanwhile(file, await P.readFile(name, file).catch(() => null), textTag(read));
      if (changed) throw toolError(`${changed} (nothing written: run edit_system again)`);
      // (the nodes' folders first, #5488: one that cannot be renamed writes nothing)
      const plan = layoutPlan(before, system, renames);
      said.push(...await applyNodeFolders(name, plan, { deleteFolders: !!deleteFolders }));
      said.push(...await followBenches(name, system, plan.renames));   // (its benches' boards and cables, #6328)
      // (its pins, edited or of before, in its FPGA nodes' constraints files, #5581)
      system = await pinsToFiles(name, system, said);
      // (a Zynq board's PS's program named and not in the project: its starter, #4686)
      for (const w of psWrites(system, await P.fileTree(name))) { await P.writeFile(name, w.path, w.text); said.push(`${w.path}: the PS's starter program`); }
      const text = writeSystem(system);
      try { await P.writeFile(name, file, text, { ifMatch: textTag(read) }); } catch (e) { if (e.status === 412) throw toolError(`${e.message} (run edit_system again)`); throw e; }
      const { lines, errors, warnings } = await checkSystemFile(name, file, text);
      return { text: [...said, ...lines].join('\n'), data: { project: name, file, edits: said, ok: !errors.length, errors, warnings }, isError: false,
        untrusted: 'the System\'s names and its problems, which quote them' };
    },
  },
  {
    name: 'check_system', title: 'Check a System (deprecated: check_drawing)',
    description: 'Deprecated (#6590): check_drawing on the System\'s bench, which says what Check Bench says. Describe and check a System project\'s System; its build plan; boards: its nodes\' connected boards by USB id.',
    inputSchema: { type: 'object', properties: { project: PROJECT, file: SYS_FILE, boards: { type: 'boolean' } }, required: ['project', 'file'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, file, boards = false }) {
      const r = await checkBench(name, file, { boards });
      return { ...r, text: `${r.text}\n${CHECK_SYSTEM_GONE}` };
    },
  },
];
