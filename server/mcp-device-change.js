// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's Change… a device (#7604, core/device-change.js, the interface's web/js/device-change-ui.js): an FPGA
// device of the bench made another FPGA, as New Project chooses one (a board, or with none a device on its own chip) in a
// language, in place, with its adaptations: its interfaces and its cables, its wires, its constraints remapped by its
// pins' names, a name that is its old board's default following the new one, its drawings' HDL in its new language. A
// multi-device project's device on its bench; a single device's through set_design_properties too (its board, device,
// toolchain and language, its folder renamed with its board, #7410). A processor board another of its type, or a
// MicroPython program's any board that runs it (#7604's second part, core/device-change-mcu.js), a single device project's
// board its silinx.json's too. A version of the project is kept first (server/mcp-versions.js).
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT } from './mcp-util.js';
import { LANGUAGE_IDS } from '../core/preferred-language.js';

const lc = (s) => String(s ?? '').toLowerCase();

// the bench's model of the project `name`, or a refusal
async function benchOf(name) {
  const { BENCH_PATH } = await import('../core/system-doc.js');
  if (!(await P.fileTree(name)).includes(BENCH_PATH)) throw toolError(`the project '${name}' has no bench (${BENCH_PATH}): no device to change`);
  const { normalizeCircuit } = await import('../core/circuit.js');
  try { return normalizeCircuit(JSON.parse(await P.readFile(name, BENCH_PATH))); } catch (e) { throw toolError(`${BENCH_PATH} cannot be read: ${e.message}`); }
}

// the bench's part of the device `device` (its name, its folder's), else its one device (an FPGA, a processor board)
function partOf(m, device, isDevice) {
  const named = (p) => String(p.label || p.id);
  if (device != null) {
    const p = (m.parts ?? []).find((x) => lc(named(x)) === lc(device) || lc(x.id) === lc(device));
    if (!p) throw toolError(`no device '${device}' on the bench (${(m.parts ?? []).filter(isDevice).map(named).join(', ') || 'none'})`);
    return p;
  }
  const devs = (m.parts ?? []).filter(isDevice);
  if (devs.length !== 1) throw toolError(devs.length ? `device: the bench has ${devs.length} devices (${devs.map(named).join(', ')}): name one` : 'the bench has no device to change');
  return devs[0];
}

// a processor board changed (#7604's second part, core/device-change-mcu.js): its lines. A single device project's board
// its silinx.json's too (core/processor-board.js processorBoardOf)
async function changeProcessor(name, m, p, board, runtime) {
  const M = await import('../core/device-change-mcu.js'), D = await import('../core/system-doc.js');
  const label = String(p.label || p.id), roots = (await P.fileTree(name)).map((f) => f.split('/')[0]);
  const r = M.changedProcessorPart(m, p.id, board, { runtime, taken: [...(m.parts ?? []).filter((x) => x !== p).map((x) => String(x.label || x.id)), ...roots] });
  if (r.error) throw toolError(r.error);
  let model = r.model;
  const lines = [...r.lines];
  if (r.name !== label) {
    const rn = (await import('../core/bench-node.js')).renameNode(model, p.id, r.name);
    if (rn.error) throw toolError(rn.error);
    model = rn.model;
  }
  await P.writeFile(name, D.BENCH_PATH, JSON.stringify(model, null, 2));
  if (r.name !== label) lines.push(...await (await import('./system-folders.js')).applyNodeFolders(name, { renames: [{ from: label, to: r.name }], removed: [] }));
  const pj = await readProject(name);
  if (pj.board && pj.board === r.was.type) await P.updateProject(name, (x) => ({ ...x, board: r.board.id }));
  const fw = model.parts.find((x) => x.id === p.id)?.firmware;
  if (fw) lines.push(`${r.name}: its program ${fw} kept`);
  return { lines, device: r.name, board: r.board.id, constraints: null };
}

// its constraints remapped onto its new board (`r` changedBenchPart's): the lines that say it. Its language alone changed:
// none; a device on its own chip: kept, its pins to check (a board's names mean nothing there), as Design Properties says
async function constraints(name, r, { text, fromDevice, from, top, path, oldPath, label }) {
  const C = await import('../core/device-change.js');
  if (r.same) return [];
  if (!r.target.board) return text == null ? [] : [C.chipConstraintsLine(label, oldPath, path, r.target.device)];
  if (!top) return [`${label}: no top module: its constraints not written (set_top, then pin_planning auto)`];
  const pj = await readProject(name);
  let ports;
  try { ports = await (await import('./mcp-pin-planning.js')).topPorts(name, pj, top); } catch (e) { return [`WARNING: ${label}: its constraints not written: ${e.message}`]; }
  const c = C.remapConstraints({ text, fromDevice, from, to: r.target.board, connectors: r.interfaces.connectors, top, ports });
  await P.writeFile(name, path, c.text);
  return [...C.constraintsLines(label, path, c, r.target.board.name), ...(text != null && oldPath !== path ? [`${label}: ${oldPath} kept, no longer its constraints file`] : [])];
}

// the board a part is on now, resolved (null: a device's own chip)
const boardOf = (C, p) => (C.partBoard(p) ? C.resolveTarget({ board: C.partBoard(p), variant: p.variant ?? null }).board : null);

// a multi-device project's device changed: its lines
async function changeNode(name, m, p, target, lang) {
  const C = await import('../core/device-change.js'), D = await import('../core/system-doc.js'), SC = await import('../core/system-constraints.js');
  const r = C.changedBenchPart(m, p.id, target, { lang });
  if (r.error) throw toolError(r.error);
  const label = String(p.label || p.id), lines = [...r.lines];
  // (its name its old board's default: the new board's, its folder with it, decision 3)
  const ids = (m.parts ?? []).filter((x) => x !== p).map((x) => String(x.label || x.id)), roots = (await P.fileTree(name)).map((f) => f.split('/')[0]);
  const to = C.followName(label, C.nameBase(p), r.target.board?.id ?? r.target.device.part, [...ids, ...roots]);
  let model = r.model;
  if (to !== label) {
    const rn = (await import('../core/bench-node.js')).renameNode(model, p.id, to);
    if (rn.error) throw toolError(rn.error);
    model = rn.model;
  }
  // (its constraints: read where they were, written where its new board's format puts them)
  const was = { id: label, kind: 'fpga', board: C.partBoard(p), variant: p.variant, module: p.module, constraints: p.constraints };
  const oldPath = SC.nodeConstraintsPath(was), tree = await P.fileTree(name);
  const text = tree.includes(oldPath) ? await P.readFile(name, oldPath) : null;
  await P.writeFile(name, D.BENCH_PATH, JSON.stringify(model, null, 2));
  if (to !== label) lines.push(...await (await import('./system-folders.js')).applyNodeFolders(name, { renames: [{ from: label, to }], removed: [] }));
  const now = model.parts.find((x) => x.id === p.id);
  const at = (f) => (to !== label && f.startsWith(`${label}/`) ? to + f.slice(label.length) : f);
  const path = at(C.constraintsFor(now.constraints ?? oldPath, r.target.device));
  const from = boardOf(C, p);
  lines.push(...await constraints(name, r, { text, fromDevice: from?.device ?? null, from, top: now.module, path, oldPath: at(oldPath), label: to }));
  // (its drawings' HDL in its new language, as its Properties' language does, #7192)
  if (r.lang) lines.push(...await (await import('./mcp-circuit.js')).drawingsAfterLanguage(name, model, p.id));
  return { lines, device: to, constraints: path };
}

// a single device's changed: its bench's part, then its target and language (set_design_properties'), its constraints
async function changeSingle(name, m, p, target, lang) {
  const C = await import('../core/device-change.js'), D = await import('../core/system-doc.js'), { languageOf } = await import('../core/preferred-language.js');
  const pj = await readProject(name);
  const r = C.changedBenchPart(m, p.id, target, { lang, wasLang: languageOf(pj) });
  if (r.error) throw toolError(r.error);
  const tree = await P.fileTree(name);
  const text = pj.constraints && tree.includes(pj.constraints) ? await P.readFile(name, pj.constraints) : null;
  const from = boardOf(C, p);
  // (its part's language the project's, #7191: set by set_design_properties below, which makes its drawings' HDL again)
  await P.writeFile(name, D.BENCH_PATH, JSON.stringify(C.withOldLanguage(r), null, 2));
  // (its board or device, toolchain and language as Design Properties sets them, its folder renamed with its board, #7410)
  const { SETTINGS_TOOLS } = await import('./mcp-settings.js'), t = r.target;
  const set = await SETTINGS_TOOLS.find((x) => x.name === 'set_design_properties').run({ project: name,
    ...(r.same ? {} : t.board ? { board: t.board.id, ...(t.variant ? { variant: t.variant } : {}) } : { board: 'none', part: t.device.part, package: t.device.package, ...(t.device.speed ? { speed: t.device.speed } : {}) }),
    ...(r.lang ? { preferred_language: r.lang } : {}) });
  const after = await readProject(name), IS = await import('../core/import-source.js'), label = IS.deviceDir(after) ?? String(p.label || p.id);
  // (its constraints' lines its own: Design Properties' of a file not converted left out; a device on its own chip: its)
  const said = set.text.split('\n').filter((l) => l && !(t.board && /was not converted\.$/.test(l)));
  const { constraintsExtOf } = await import('../packages/silinx-fpga/src/parts.js');
  const path = after.constraints || `${IS.deviceSub(after, 'constraints')}/top${constraintsExtOf(after.device)}`;
  const was = pj.constraints ? C.movedPath(pj.constraints, IS.deviceDir(pj), label) : path;
  const lines = [...r.lines.filter((l) => !/: its language .+ now$/.test(l)), ...said, ...(t.board ? await constraints(name, r, { text, fromDevice: pj.device, from, top: after.top, path, oldPath: was, label }) : [])];
  if (t.board && !r.same && !after.constraints && after.top) await P.updateProject(name, (x) => ({ ...x, constraints: path }));
  return { lines, device: label, constraints: (await readProject(name)).constraints || null };
}

export const DEVICE_CHANGE_TOOLS = [
  {
    name: 'change_device', title: 'Change… a device',
    description: 'Change a device of the bench, as its Change… does (#7604), in place: an FPGA\'s board (list_devices; none, then part, package and speed: on its own chip) and preferred_language, as New Project chooses them; a processor board another of its type (a MicroPython program\'s: any that runs it), its runtime. Its interfaces go to the same connectors of the new board, else its first free Pmod, else they and their cables are removed; a wire on one of its pins goes to the pin of that name, else is removed; its constraints are remapped (a port on the pin of the same name, then Auto-assign from Board) in the new format; a name that is the old board\'s default follows the board. A version is kept first.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, device: STR('The device: its name on the bench (a multi-device project\'s node, its folder\'s); default the bench\'s one device.'),
      board: STR('The new board (list_devices), or none: a device on its own chip (part, package, speed).'), variant: STR('Its variant (default the board\'s default).'),
      part: STR('With board none: the device, e.g. xc3s500e.'), package: STR('With board none: its package, e.g. fg320.'), speed: STR('With board none: its speed grade, e.g. -4.'),
      preferred_language: { type: 'string', enum: LANGUAGE_IDS, description: 'An FPGA\'s language: vhdl-93, vhdl-2008 or verilog (default its own).' },
      runtime: { type: 'string', enum: ['micropython', 'circuitpython'], description: 'A processor board\'s Python firmware, a Pico\'s (default its own when the new board has it).' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    async run({ project: name, device = null, board = null, variant = null, part = null, package: pkg = null, speed = null, preferred_language: lang = null, runtime = null }) {
      const pj = await readProject(name);
      const C = await import('../core/device-change.js'), M = await import('../core/device-change-mcu.js'), { isSystemProject } = await import('../core/project-kind.js');
      const m = await benchOf(name), p = partOf(m, device, (x) => C.isFpgaDevice(x) || M.isProcessorDevice(x));
      // (a processor board: another board, its Python firmware, #7604's second part)
      if (M.isProcessorDevice(p)) {
        // (its bare chip, #7675: board none, its part and package, chip:atmega328p-pdip28)
        const chip = board === 'none' && part && pkg ? `chip:${String(part).toLowerCase()}-${String(pkg).toLowerCase()}` : null;
        const extra = Object.entries({ variant, ...(chip ? {} : { part, package: pkg }), speed, preferred_language: lang }).filter(([, v]) => v != null).map(([k]) => k);
        if (extra.length) throw toolError(`${extra.join(', ')}: an FPGA's; ${p.label || p.id} is a processor board (board, runtime; none, part and package: its bare chip)`);
        if (!board && !runtime) throw toolError('give board (list_devices), or runtime');
        const r = await changeProcessor(name, m, p, chip ?? board ?? p.type, runtime);
        return { text: r.lines.join('\n'), data: { project: name, device: r.device, board: r.board, constraints: null, warnings: r.lines.filter((l) => /^WARNING/.test(l)) } };
      }
      if (!C.isFpgaDevice(p)) throw toolError(`${p.label || p.id} is no device: change_device changes an FPGA or a processor board for another`);
      if (runtime) throw toolError(`runtime: a processor board's; ${p.label || p.id} is an FPGA`);
      const none = !board || board === 'none';
      if (!none && (pkg || speed)) throw toolError('give a board or a device (part, package, speed), not both: a board\'s device is its own');
      if (none && !part && !lang) throw toolError('give board (or none, then part and package), or preferred_language');
      // (no board nor part given: its own board or chip, its language alone changed)
      const target = !none ? { board, variant, part } : part ? { device: { part, package: pkg, speed } } : C.ownTarget(p);
      const r = isSystemProject(pj) ? await changeNode(name, m, p, target, lang) : await changeSingle(name, m, p, target, lang);
      return { text: r.lines.join('\n'), data: { project: name, device: r.device, board: !none ? board : part ? null : C.partBoard(p), constraints: r.constraints, warnings: r.lines.filter((l) => /^WARNING/.test(l)) } };
    },
  },
];
