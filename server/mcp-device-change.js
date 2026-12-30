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
import { wholeCommand } from './command-store.js';
import { LANGUAGE_IDS } from '../core/preferred-language.js';

const lc = (s) => String(s ?? '').toLowerCase();

// the bench's model of the project `name`, or a refusal
async function benchOf(name) {
  const { BENCH_PATH } = await import('../core/bench-doc.js');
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

// what the MCP does its own way of a change (core/device-change-apply.js, #7731): its lines collected, its module's ports
// read by I/O Pin Planning's, a node's folder renamed, a single device's target set by set_design_properties, its
// drawings' HDL made again; every step on the command's store `P`
function hooks(P, name, lines) {
  return {
    say: (...l) => lines.push(...l),
    async ports(top, label) {
      if (!top) return { line: `${label}: no top module: its constraints not written (set_top, then pin_planning auto)` };
      try { return await (await import('./mcp-pin-planning.js')).topPorts(name, await readProject(name), top); } catch (e) { return { line: `WARNING: ${label}: its constraints not written: ${e.message}` }; }
    },
    moveFolder: async (from, to) => (await import('./bench-folders.js')).applyNodeFolders(name, { renames: [{ from, to }], removed: [] }, { P }),
    afterLanguage: async (model, id) => (await import('../core/device-language.js')).drawingsAfterLanguage(P, name, model, id),
    // (its board or device, toolchain and language as Design Properties sets them, its folder renamed with its board, #7410;
    // its constraints' lines its own: Design Properties' of a file not converted, or of a chip's pins to check, left out)
    async setSingle(r) {
      const t = r.target, { SETTINGS_TOOLS } = await import('./mcp-settings.js');
      // (a chip's speed grade not given: its default, as beside other devices, #11644)
      const speed = t.board ? null : t.device.speed ?? (await import('../core/bench-shape.js')).chipDevice(t.part.type)?.speed;
      const set = await SETTINGS_TOOLS.find((x) => x.name === 'set_design_properties').run({ project: name,
        ...(r.same ? {} : t.board ? { board: t.board.id, ...(t.variant ? { variant: t.variant } : {}) } : { board: 'none', part: t.device.part, package: t.device.package, ...(speed ? { speed } : {}) }),
        ...(r.lang ? { preferred_language: r.lang } : {}) }, { store: P });
      // (a device on its own chip: its pins' line the change's, #8078: chosen by Silinx, or kept to check; on a board, its
      // constraints remapped after: the old file's ports on another kind's part not said, #8356)
      return set.text.split('\n').filter((l) => l && !(t.board && (/was not converted\.$/.test(l) || / port\(s\) on parts of the .* of another kind: /.test(l))) && !(!t.board && /^WARNING: check the pin locations in /.test(l)));
    },
    chipLine: true,
  };
}

// a change applied as one noted change (#11713), its lines: a device's beside others, a processor board's
async function noted(op, name, ...args) {
  const lines = [], { changeNoted } = await import('../core/device-change-apply.js'), store = await (await import('./mcp-library-moves.js')).noted();
  try { return { ...await changeNoted(op, store, name, ...args, (W) => hooks(W, name, lines)), lines }; } catch (e) { throw e.toolError ? e : toolError(e.message); }
}
// a change applied (core/device-change-apply.js's `op`), all of it or nothing (#9369), its lines; a refusal the tool's error
async function applied(op, name, ...args) {
  const lines = [];
  try { return { ...await wholeCommand(name, (p) => op(p, name, ...args, hooks(p, name, lines))), lines }; } catch (e) { throw e.toolError ? e : toolError(e.message); }
}

// a processor board changed (#7604's second part, core/device-change-mcu.js)
async function changeProcessor(name, m, p, board, runtime) {
  const M = await import('../core/device-change-mcu.js');
  const roots = (await P.fileTree(name)).map((f) => f.split('/')[0]);
  const r = M.changedProcessorPart(m, p.id, board, { runtime, taken: [...(m.parts ?? []).filter((x) => x !== p).map((x) => String(x.label || x.id)), ...roots] });
  if (r.error) throw toolError(r.error);
  return { ...await noted((await import('../core/device-change-apply.js')).changeProcessor, name, m, p, r), constraints: null };
}

// a multi-device project's device changed
async function changeNode(name, m, p, target, lang) {
  const r = (await import('../core/device-change.js')).changedBenchPart(m, p.id, target, { lang });
  if (r.error) throw toolError(r.error);
  return noted((await import('../core/device-change-apply.js')).changeNode, name, m, p, r);
}

// a single device's changed: its bench's part, then its target and language (set_design_properties'), its constraints
async function changeSingle(name, m, p, target, lang) {
  const { languageOf } = await import('../core/preferred-language.js');
  const r = (await import('../core/device-change.js')).changedBenchPart(m, p.id, target, { lang, wasLang: languageOf(await readProject(name)) });
  if (r.error) throw toolError(r.error);
  return applied((await import('../core/device-change-apply.js')).changeSingle, name, m, p, r);
}

export const DEVICE_CHANGE_TOOLS = [
  {
    name: 'change_device', title: 'Change… a device',
    description: 'Change a device of the bench, as its Change… does (#7604), in place: an FPGA\'s board (list_devices; none, then part, package and speed: on its own chip) and preferred_language, as New Project chooses them; a processor board another of its type (a MicroPython program\'s: any that runs it), its runtime. Its interfaces go to the same connectors of the new board, else its first free Pmod, else they and their cables are removed; a wire on one of its pins goes to the pin of that name, else is removed; its constraints are remapped (a port on the pin of the same name, then Auto-assign from Board) in the new format; a name that is the old board\'s default follows the board. A version is kept first.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, device: STR('The device: its name on the bench (with several devices, its folder\'s); default the bench\'s one device.'),
      board: STR('The new board (list_devices), or none: a device on its own chip (part, package, speed).'), variant: STR('Its variant (default the board\'s default).'),
      part: STR('With board none: the device, e.g. xc3s500e.'), package: STR('With board none: its package, e.g. fg320.'), speed: STR('With board none: its speed grade, e.g. -4 (default the chip\'s first).'),
      preferred_language: { type: 'string', enum: LANGUAGE_IDS, description: 'An FPGA\'s language: vhdl-93, vhdl-2008, verilog or systemverilog (default its own).' },
      runtime: { type: 'string', enum: ['micropython', 'circuitpython'], description: 'A processor board\'s Python firmware, a Pico\'s (default its own when the new board has it).' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    async run({ project: name, device = null, board = null, variant = null, part = null, package: pkg = null, speed = null, preferred_language: lang = null, runtime = null }) {
      const pj = await readProject(name);
      const C = await import('../core/device-change.js'), M = await import('../core/device-change-mcu.js'), { systemOnBench } = await import('../core/project-devices.js');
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
      const r = systemOnBench(pj) ? await changeNode(name, m, p, target, lang) : await changeSingle(name, m, p, target, lang);
      return { text: r.lines.join('\n'), data: { project: name, device: r.device, board: !none ? board : part ? null : C.partBoard(p), constraints: r.constraints, warnings: r.lines.filter((l) => /^WARNING/.test(l)) } };
    },
  },
];
