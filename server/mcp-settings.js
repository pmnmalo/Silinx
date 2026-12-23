// The MCP server's tools of a project's settings (server/mcp.js, #2674): the devices and boards to choose from,
// Design Properties (the board, the device, the synthesis tool, the Preferred Language), Process Properties (the
// Optimization, the FPGA's start-up clock) and a drawing's Source Properties (its
// language), as the interface's dialogs (web/js/wizards.js projectProperties, implProperties, sourceProperties)
// set them: the same checks of a new device (web/js/device-change.js), the constraints file of its format
// (web/js/constraints-format.js), Update Constraints from the new board's pins, the drawings' HDL made again in
// their language (server/drawing-sync.js).
import { triggerText } from '../core/bench-trigger.js';
import fs from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { topForBoardText } from '../core/board-generics.js';
import { boardOfProject } from '../core/board-constraints.js';
import { intelOrderingCode } from '../core/devices-intel.js';
import { toolError, readProject, viewSourcesOf, STR, PROJECT, deviceName } from './mcp-util.js';
import { fpgaDevices } from './mcp-node.js';
import { DESIGN_ONLY_MESSAGES, systemOnBench, oneFpga, noDevice } from '../core/project-devices.js';
import { benchFileOf, readBenchModel, mcuBoard, mcuType } from '../core/bench-doc.js';
import { boardWithChip } from '../core/boards-mcu.js';
import { processorBoardOf } from '../core/processor-board.js';
import { DEVICE_CLASSES, classOf } from '../core/device-classes.js';
import { runnableNodes, emulateNodesOf, withEmulateNodes, simulateSettingsOf, withSimulateSettings } from '../core/bench-alone.js';
import { MODEL_NAMES, emulateModelsOf, withEmulateModels } from '../core/bench-models.js';
import { emulatorProperties } from './mcp-emulator-view.js';
import { boardOnBench } from './mcp-board-bench.js';
import { LANGUAGE_IDS, SOURCE_LANGUAGE_VALUES, fileLanguage, hdlOf, languageName, languageOf, parseLanguage, parseSourceLanguage, sourceLanguageIn, withFileChoice, withLanguage, hdlLanguageOf } from '../core/preferred-language.js';
import { folderForTarget, folderMovedLine, renamedBenchDevice, renamedBenchPaths } from '../core/device-folder.js';
import { followLinks } from './bench-folders.js';
import { wholeCommand } from './command-store.js';
import { VIEW_RE } from '../core/drawing-kinds.js';

// a project with its Preferred Language, if one is given (#6147)
const withLanguageIf = (pj, language) => (language ? withLanguage(pj, language) : pj);

// a project's programmer (#6800, Toolchain Settings' This project): a tool of its board's or its family's
// (core/family-profile.js programmersFor), its cable; both empty: the board's default
async function setProgrammer(name, pj, { tool, cable }) {
  if (!pj.device?.part || !oneFpga(pj) || systemOnBench(pj)) throw toolError(`the project '${name}' has no FPGA of its own: no programmer to choose`);
  const { programmersFor } = await import('../core/family-profile.js');
  const { VALUE } = await import('./programmer-values.js');
  const board = pj.board ? (await devices()).resolveBoard(pj.board)?.board || null : null;
  const tools = programmersFor(board, pj.device);
  const own = { ...(pj.programmer || {}) };
  if (tool !== undefined) {
    if (tool && !tools.includes(tool)) throw toolError(`programmer_tool: one of ${tools.join(', ')} for the ${board ? board.name : deviceName(pj.device)} (or empty: the board's default)`);
    if (tool) own.tool = tool; else delete own.tool;
  }
  if (cable !== undefined) {
    if (cable && !VALUE.test(cable)) throw toolError(`cable: invalid characters in '${cable}'`);
    if (cable) own.cable = cable; else delete own.cable;
  }
  await P.updateProject(name, p => { const { programmer, ...rest } = p; return Object.keys(own).length ? { ...rest, programmer: own } : rest; });
  const data = { project: name, programmer: { tool: own.tool || null, cable: own.cable || null }, tools };
  return { text: `${name}: programmer ${own.tool || 'the board\'s default'}${own.cable ? `, cable ${own.cable}` : ''}.`, data };
}


// the device database (server/devices.js) and the toolchain package's checks, loaded on first use
// a multi-device project's Try it and Simulation Properties (#5581, #8051, core/bench-alone.js): the nodes the bench's Try it runs (none:
// every node); Simulate Bench's nodes, run time and stimulus file; in its silinx.json, as their dialogs write them
async function systemProperties(name, pj, { nodes, simulation }, others) {
  const what = nodes !== undefined ? 'try_nodes' : 'simulation';
  // (another project's Simulate: its breakpoints alone, on its VHDL and Verilog lines, #6650)
  if (!systemOnBench(pj) && nodes === undefined && simulation && typeof simulation === 'object' && Object.keys(simulation).length && Object.keys(simulation).every(k => ['breakpoints', 'seed', 'plusargs'].includes(k))) return hdlBreakpoints(name, pj, simulation, others);
  // (a lone FPGA's Try it Properties, #8118: its model)
  const own = nodes !== undefined && simulation === undefined ? (await import('./own-model.js')).ownTry(pj) : null;
  if (!own && !systemOnBench(pj)) throw toolError(`${what}: the project '${name}' has no bench of several devices${what === 'simulation' ? ' (another project\'s: { breakpoints, seed, plusargs } alone)' : ''}`);
  if (Object.values(others).some(v => v !== undefined)) throw toolError(`${what}: the bench's, given alone (its FPGAs' properties are not the project's)`);
  const files = await P.fileTree(name), f = benchFileOf(files);
  const r = own ? { system: own } : f ? readBenchModel(await P.readFile(name, f), { path: f, project: name }) : { error: 'no bench (bench.circ.json)' };
  if (r.error) throw toolError(`${what}: ${f || name}: ${r.error}`);
  let next = pj;
  // (fpga@postsynth: the node and its model, #5612; a node named alone: its RTL; null: every node, [] refused as the
  // dialog refuses no device ticked, core/bench-alone.js runRefusal, #8617)
  const ids = nodes == null ? null : nodes.map(x => String(x).split('@')[0]);
  if (nodes !== undefined) next = withEmulateNodes(next, r.system, ids);
  if (nodes !== undefined && !next.error) next = withEmulateModels(next, r.system, Object.fromEntries((nodes || []).map(x => String(x).split('@')).filter(([id, m]) => m !== undefined || r.system.nodes.some(n => n.id === id && n.kind === 'fpga')).map(([id, m]) => [id, m ?? 'rtl'])));
  if (next.error) throw toolError(`try_nodes: ${next.error}`);
  if (simulation !== undefined) {
    const s = simulation && typeof simulation === 'object' && !Array.isArray(simulation) ? simulation : null;
    const bad = s ? Object.keys(s).filter(k => !['nodes', 'ms', 'stimulus', 'breakpoints', 'triggers', 'real', 'qemu'].includes(k)) : ['?'];
    if (bad.length) throw toolError('simulation: { nodes, ms, stimulus, breakpoints, triggers, real, qemu }');
    next = withSimulateSettings(next, r.system, { ...('nodes' in s ? { nodes: s.nodes ?? null } : {}), ...('ms' in s ? { ms: s.ms } : {}), ...('stimulus' in s ? { stimulus: s.stimulus } : {}), ...('real' in s ? { real: s.real ?? [] } : {}), ...('qemu' in s ? { qemu: s.qemu ?? {} } : {}), ...('breakpoints' in s ? { breakpoints: s.breakpoints } : {}), ...('triggers' in s ? { triggers: s.triggers } : {}) }, files);
    if (next.error) throw toolError(`simulation: ${next.error}`);
  }
  await P.updateProject(name, () => next);
  // (what was given said)
  const on = emulateNodesOf(next, r.system), mods = emulateModelsOf(next, r.system), sim = simulateSettingsOf(next, r.system), said = [];
  if (nodes !== undefined) said.push(`The bench's Try it runs ${on ? on.join(', ') : 'every device'}${Object.entries(mods).map(([id, m]) => `, ${id} on its ${MODEL_NAMES[m]} model`).join('')}`);
  if (simulation !== undefined) said.push(`Simulate Bench runs ${sim.nodes ? sim.nodes.join(', ') : 'every device'} for ${sim.ms} ms${sim.stimulus ? `, its stimulus ${sim.stimulus}` : ''}${sim.breakpoints.length ? `, its breakpoints ${sim.breakpoints.map(b => `${b.file}:${b.line}`).join(', ')}` : ''}${sim.triggers.length ? `, its triggers ${sim.triggers.map(triggerText).join('; ')}` : ''}${sim.real.length ? `, its real boards ${sim.real.join(', ')}` : ''}${Object.keys(sim.qemu).length ? `, in QEMU ${Object.entries(sim.qemu).map(([id, f]) => `${id} (${f})`).join(', ')}` : ''}`);
  return { text: `${name}: ${said.join('; ')}.`, data: { project: name, ...(nodes !== undefined ? { tryNodes: on ?? runnableNodes(r.system), tryModels: mods } : {}),
    ...(simulation !== undefined ? { simulation: { nodes: sim.nodes ?? runnableNodes(r.system), ms: sim.ms, stimulus: sim.stimulus, ...(sim.breakpoints.length ? { breakpoints: sim.breakpoints } : {}), ...(sim.triggers.length ? { triggers: sim.triggers } : {}), ...(sim.real.length ? { real: sim.real } : {}), ...(Object.keys(sim.qemu).length ? { qemu: sim.qemu } : {}) } } : {}) } };
}

// a project's breakpoints on its HDL lines (#6650: Simulate stops there, as the editor's margin sets them), in its
// Simulation Properties as a System's processors' are
async function hdlBreakpoints(name, pj, { breakpoints, seed, plusargs }, others) {
  if (Object.values(others).some(v => v !== undefined)) throw toolError('simulation: given alone');
  const next = withSimulateSettings(pj, { nodes: [] }, { ...(breakpoints !== undefined ? { breakpoints } : {}), ...(seed !== undefined ? { seed } : {}), ...(plusargs !== undefined ? { plusargs } : {}) }, await P.fileTree(name));
  if (next.error) throw toolError(`simulation: ${next.error}`);
  await P.updateProject(name, () => next);
  const set = simulateSettingsOf(next, { nodes: [] }), list = set.breakpoints, said = [];
  if (breakpoints !== undefined) said.push(`Simulate ${list.length ? `stops at its breakpoints ${list.map(b => `${b.file}:${b.line}`).join(', ')}` : 'has no breakpoints'}`);
  // (its run's seed, #8695: Simulate Behavioral Model's Process Properties)
  if (seed !== undefined) said.push(set.seed ? `Simulate's random seed is ${set.seed}` : 'Simulate has no random seed of its own');
  // (its run's plusargs, #9118: $test$plusargs's and $value$plusargs's, UVM's +UVM_TESTNAME)
  if (plusargs !== undefined) said.push(set.plusargs ? `Simulate's plusargs are ${set.plusargs}` : 'Simulate has no plusargs');
  return { text: `${name}: ${said.join('; ')}.`, data: { project: name, simulation: { ...(breakpoints !== undefined ? { breakpoints: list } : {}), ...(seed !== undefined ? { seed: set.seed } : {}), ...(plusargs !== undefined ? { plusargs: set.plusargs } : {}) } } };
}

const devices = () => import('./devices.js');
const parts = () => import('../packages/silinx-fpga/src/parts.js');

const SYNTH_TOOLS = ['silinx', 'vivado', 'quartus'];   // (vivado: the Artix-7's, #3146; quartus: the Intel families', #5378; XST no more, #6940)
const OPTIMIZATIONS = ['fast', 'area', 'speed', 'maximum'];
const STARTUP_CLOCKS = { jtag: 'JtagClk', cclk: 'CCLK', user: 'UserClk' };
// the Spartan-6's Map (#3138): nextpnr's packer (the default since its parity, #3139, #3140), or Silinx's
const S6_MAPS = ['nextpnr', 'silinx'];
const XC7_SEEDS = [1, 3];

// the issues of the design on a new device (web/js/device-change.js deviceChangeMessages): the primitives its
// family lacks, the resources the design needs more of than the part has
async function deviceChangeMessages(name, pj, next) {
  const D = await devices(), R = await parts();
  const to = D.findPart(next.part);
  if (!to) return [];
  const fromPart = D.findPart(pj.device?.part);
  const from = fromPart?.family || pj.device?.family;
  let instances = [], ports = 0;
  if (pj.top) {
    try {
      const { compile, elaborate } = await import('../core/compile.js');
      const { primitiveSources } = await import('../core/unisim.js');
      const srcs = (await import('../core/device-sources.js')).nodeSources(pj, await viewSourcesOf(name, pj, false));
      const top = elaborate(compile([...primitiveSources(srcs), ...srcs]), pj.top).top;
      instances = R.primitiveInstances(top);
      ports = (top?.ports || []).reduce((n, p) => n + (p.sig?.t?.w || 1), 0);
    } catch { /* a design that does not elaborate: its report only */ }
  }
  let used = {};
  try {
    const { projectReports } = await import('./impl-routes.js');
    if (fromPart) used = R.usedOfReport(await projectReports(name), R.resourcesOf(fromPart, pj.device.package));
  } catch { /* no report */ }
  const familyName = D.findFamily(to.family)?.displayName || to.family;
  return R.deviceChangeIssues({ from, to, pkg: next.package, familyName, instances, used, ports }).messages;
}

// list_devices of one board (#5496): what it is given checked, then described (server/mcp-board-pins.js)
async function describedBoard(D, { family, board, variant, mcu }) {
  if (family !== undefined) throw toolError('board and family: give one');
  const b = mcuBoard(board), f = D.BOARDS.find((x) => x.id === board);
  if (!b && !f) throw toolError(`unknown board '${board}' (list_devices)`);
  const variants = (f?.variants ?? []).map((v) => v.id), mcus = Object.keys(b?.mcus ?? {});
  if (variant !== undefined && !variants.includes(variant)) throw toolError(variants.length ? `the ${(b ?? f).name} has no variant '${variant}' (${variants.join(', ')})` : `the ${(b ?? f).name} has no variants`);
  if (mcu !== undefined && !mcus.includes(mcu)) throw toolError(mcus.length ? `the ${b.name} takes no chip '${mcu}' (${mcus.join(', ')})` : `the ${(b ?? f).name} has no socket for another chip`);
  return (await import('./mcp-board-pins.js')).boardPins(board, { variant, mcu });
}

export const SETTINGS_TOOLS = [
  {
    name: 'list_devices', title: 'The devices and boards',
    description: 'The boards (variants, devices) and the devices (part, packages, speed grades, by family) a project can target, as Design Properties and New Project offer them, each with its class (fpga, codesign, mcu). board: that board alone, its clocks, connectors and pins (level, 5 V, functions).',
    inputSchema: { type: 'object', properties: { family: STR('Only this family\'s devices (e.g. spartan3e).'), board: STR('Only this board, described.'), variant: STR('With board: its variant.'), mcu: STR('With board: the chip in its socket (a PICDEM\'s).') }, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ family, board, variant, mcu }) {
      const D = await devices();
      if (board !== undefined) return describedBoard(D, { family, board, variant, mcu });
      if (variant !== undefined || mcu !== undefined) throw toolError(`${variant !== undefined ? 'variant' : 'mcu'}: only with board`);
      const fams = family ? [D.findFamily(family)].filter(Boolean) : D.FAMILIES;
      if (family && !fams.length) throw toolError(`unknown family '${family}' (${D.FAMILIES.map(f => f.id).join(', ')})`);
      // (an experimental family's boards and devices, #3142: listed and marked, as the dialogs show them; the 7-series' flow
      // AMD Vivado's, #1649, #3895; an Intel one's Intel Quartus Prime's, #5378, a Cyclone V part of nextpnr-mistral's the Silinx
      // toolchain's too, #5377)
      const R = await parts(), exp = o => (o ? { experimental: true } : {});
      const mark = (o, device) => (!o.experimental ? '' : R.vivadoDevice(device) ? ' [experimental: AMD Vivado\'s flow]' : R.quartusDevice(device) ? ` [experimental: Intel Quartus Prime's flow${R.openFlowDevice(device) ? '; the Silinx toolchain\'s too' : ''}]` : ' [experimental: no implementation flow yet]');
      const other = o => (o.class === 'fpga' ? '' : ` [${DEVICE_CLASSES[o.class].name}]`);   // (its class said when it is no FPGA's, #7899)
      const boards = D.BOARDS.map(b => ({ id: b.id, name: b.name, class: classOf(R.deviceFamily(D.resolveBoard(b.id).device)), device: deviceName(D.resolveBoard(b.id).device), ...exp(R.experimentalDevice(b.device)),
        variants: (b.variants || []).map(v => ({ id: v.id, label: v.label, device: deviceName(v.device), ...(v.default ? { default: true } : {}) })) }));
      const families = fams.map(f => ({ id: f.id, name: f.displayName || f.name, class: classOf(f.id), ...exp(f.experimental),
        parts: D.partsOfFamily(f.id).map(p => ({ part: p.part, packages: Object.fromEntries(Object.entries(p.packages).map(([k, v]) => [k, v.speeds || p.speeds])) })) }));
      const text = [...(family ? [] : ['Boards:', ...boards.map(b => `  ${b.id}: ${b.name} (${b.variants.length ? b.variants.map(v => `${v.id} ${v.device}${v.default ? ', the default' : ''}`).join('; ') : b.device})${other(b)}${mark(b, D.resolveBoard(b.id).device)}`), '']),
        'Devices:', ...families.flatMap(f => [`  ${f.name} (${f.id})${other(f)}${mark(f, { family: f.id })}:`, ...f.parts.map(p => `    ${p.part}: ${Object.entries(p.packages).map(([k, s]) => `${k}${s.length ? ` ${s.join(' ')}` : ''}`).join(', ')}`)])];
      // (the processor boards, #5756: a single device project's alone, new_project's board; listed last, no family)
      const { PROCESSOR_BOARDS } = await import('../core/processor-board.js');
      const processorBoards = family ? [] : PROCESSOR_BOARDS.map(b => ({ id: b.id, name: b.name, class: classOf(b.arch), mcu: b.mcu, ...(b.mcus ? { mcus: Object.keys(b.mcus) } : {}), type: mcuType(b) }));   // (its Board Type, New Project's)
      if (processorBoards.length) text.push('Processor boards (each alone on a bench: new_project board):', ...processorBoards.map(b => `  ${b.id}: ${b.mcus ? `${b.name} (${b.mcus.join(', ')})` : boardWithChip(b)}`));
      return { text: text.join('\n'), data: { ...(family ? {} : { boards, processorBoards }), families } };
    },
  },
  {
    name: 'set_design_properties', title: 'Design Properties',
    description: 'Change a project\'s target as Design Properties does: its board or device (part, package, speed), synthesis tool, Preferred Language. A new device is checked against the design (warnings). update_constraints writes a new board\'s pins for the top\'s ports into the constraints file, as Update Constraints does.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, board: STR('The board (list_devices), or none for no board.'), variant: STR('The board\'s variant (default: the board\'s default).'),
      part: STR('The device, e.g. xc3s500e; with no board. An Intel part\'s ordering code (5CEBA4F23C7: the 5CEBA4, its F23 package, its grade C7) gives its package and speed too.'), package: STR('The package, e.g. fg320.'), speed: STR('The speed grade, e.g. -4.'),
      synth_tool: { type: 'string', enum: SYNTH_TOOLS, description: 'silinx: the Silinx toolchain, the ISE families\' only; vivado: AMD Vivado, the Artix-7\'s and Zynq-7000\'s default, the Spartan-7\'s and Kintex-7\'s only; quartus: Intel Quartus Prime, the Intel FPGAs\'.' },
      toolchain: { type: 'string', enum: SYNTH_TOOLS, description: 'synth_tool\'s other name.' },
      preferred_language: { type: 'string', enum: [...LANGUAGE_IDS, 'vhdl'], description: 'vhdl: vhdl-93; systemverilog: new sources .sv, a drawing\'s HDL Verilog. The drawings with no language of their own made again in it; the VHDL standard the project\'s (its badges, Vivado, ISE).' },
      update_constraints: { type: 'boolean', description: 'With a new board: write its pins into the constraints file (default false).' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    // (all of it or nothing, #9369; `store`: change_device's, this one part of it)
    run: (args, { store } = {}) => wholeCommand(args.project, async (P) => {
      const { project: name, board, variant, update_constraints: constraints = false } = args;
      let { part, package: pkg, speed } = args;
      // (toolchain: synth_tool's other name, #6800)
      const chain = args.toolchain;
      if (chain !== undefined && args.synth_tool !== undefined && chain !== args.synth_tool) throw toolError(`toolchain ${args.toolchain} and synth_tool ${args.synth_tool}: give one`);
      const synthTool = args.synth_tool ?? chain;
      const language = args.preferred_language === undefined ? undefined : parseLanguage(args.preferred_language) ?? args.preferred_language;
      let pj = await readProject(name);
      // (no profile, kind nor design_only: no type of project, #7925 A2c; a device taken off its bench, edit_circuit, as
      // the interface's)
      const device = [board, variant, part, pkg, speed, synthTool, language, args.update_constraints].some(x => x !== undefined);
      // (a System's, or a processor board's, project: its nodes name their boards and languages; Design Properties shows
      // none of these, #6267)
      if (device && systemOnBench(pj)) {
        const mcu = processorBoardOf(pj);
        throw toolError(mcu ? `the project '${name}' is a processor board's (${mcuBoard(mcu).name}): its board and language are its device's, its part's on its bench (edit_circuit)`
          : `the project '${name}' has several devices on its bench: each names its board and language, its part on the bench (edit_circuit)`);
      }
      // (a project with no device on its bench given a board: its board placed on its bench, as edit_circuit places it, #7925
      // A3: its folder and its constraints file named, no file moved, no top; its device, synthesis tool and language then
      // given as a single device's)
      if (noDevice(pj)) {
        const later = ['part', 'package', 'speed', 'synth_tool', 'toolchain', 'preferred_language'].filter(k => args[k] !== undefined);
        if (!(board && board !== 'none') && !part) throw toolError(DESIGN_ONLY_MESSAGES.flow(name));
        if (later.length) throw toolError(`${later.join(', ')}: the project '${name}' has no device: give its board first (or place it on its bench, edit_circuit), then ${later.length > 1 ? 'these' : 'it'}`);
        return boardOnBench(name, board, variant);
      }
      const D = await devices(), R = await parts();
      if (board === undefined && variant === undefined && part === undefined && pkg === undefined && speed === undefined && synthTool === undefined && language === undefined) throw toolError('give board, part, package, speed, toolchain (synth_tool) or preferred_language');
      if (language !== undefined && !LANGUAGE_IDS.includes(language)) throw toolError('preferred_language: vhdl-93, vhdl-2008, verilog or systemverilog');
      if (board && board !== 'none' && (part || pkg || speed)) throw toolError('give a board or a device (part, package, speed), not both: a board\'s device is its own');
      let nextBoard = pj.board || null, next = { ...pj.device };
      if (board === 'none' || board === '') nextBoard = null;
      else if (board || variant) {
        const id = board || pj.board;
        if (!id) throw toolError('variant: the project has no board (give board)');
        const r = D.resolveBoard(id, { variant });
        if (!r) throw toolError(`unknown board '${id}' (list_devices)`);
        if (variant && r.variant?.id !== variant) throw toolError(`the ${r.board.name} has no variant '${variant}'`);
        nextBoard = r.board.id;
        next = r.device;
      }
      // (an Intel part's ordering code, as Quartus and its chip name it, 5CEBA4F23C7: its part, package and grade, #6876)
      const code = part && pkg === undefined && speed === undefined && !D.findPart(part) ? intelOrderingCode(part) : null;
      if (code) ({ part, package: pkg, speed } = code);
      if (part || pkg || speed) {
        if (nextBoard) throw toolError(`the project's device is its board's (${nextBoard}): give board none to choose a device`);
        // (a new part's package and speed: given, or its only one)
        const p = D.findPart(part || next.part);
        if (part && !p) throw toolError(`${D.validateDevice({ part }).join('; ')} (list_devices)`);
        const only = (list, what) => {
          if (list.length === 1) return list[0];
          throw toolError(`${what}: the ${p.part.toUpperCase()} has ${list.length ? list.join(', ') : 'none'}`);
        };
        const newPart = part && p.part !== next.part;
        const pk = String(pkg || (newPart ? only(Object.keys(p.packages), 'package') : next.package)).toLowerCase();
        const speeds = p.packages[pk]?.speeds || p.speeds;
        const sp = speed !== undefined ? String(speed) : newPart || pkg ? (speeds.length ? only(speeds, 'speed') : '') : next.speed;
        next = { family: p.family, part: p.part, package: pk, speed: sp && !sp.startsWith('-') && !/^[a-z]/i.test(sp) ? `-${sp}` : sp };   // (an Intel part's grade, c7, as it is, #5376)
      }
      const errs = D.validateDevice(next);
      if (errs.length) throw toolError(`${errs.join('; ')} (list_devices)`);
      // (an experimental family, #3142: no flow runs it yet, the synthesis tool locked as the dialog locks it)
      const experimental = R.experimentalDevice(next);
      // (the Artix-7: AMD Vivado's on this server, #1649)
      const vivado = R.vivadoDevice(next);
      // (an Intel device, #5378: Intel Quartus Prime's, as the dialog offers it; a Cyclone V part of the Silinx toolchain's, #5377,
      // its synthesis tool Silinx too)
      const quartus = R.quartusDevice(next), openIntel = quartus && R.openFlowDevice(next);
      if (quartus && synthTool === 'silinx' && !openIntel) throw toolError(`${R.noOpenFlowMessage(next)}: no Silinx synthesis tool`);
      if (quartus && synthTool && !['quartus', ...(openIntel ? ['silinx'] : [])].includes(synthTool)) throw toolError(`the ${next.part.toUpperCase()} is implemented by Intel Quartus Prime: no ${{ vivado: 'Vivado', silinx: 'Silinx synthesis tool' }[synthTool]}`);
      if (synthTool === 'quartus' && !quartus) throw toolError(`Intel Quartus Prime implements the Intel FPGAs (the MAX 10, the Cyclone IV E, the Cyclone V), not the ${next.part.toUpperCase()}`);
      if (synthTool === 'vivado' && !vivado) throw toolError(`AMD Vivado implements the 7-series devices of Vivado ML Standard (the Artix-7, the Spartan-7, the Kintex-7, the Zynq-7000), not the ${next.part.toUpperCase()}`);
      // (#3895: the Kintex-7, the Spartan-7's but the XC7S50: AMD Vivado's alone, as the dialog locks it; the Zynq-7000's PL and the XC7S50 the Silinx toolchain's too, #4680, #6842)
      const taken = synthTool === 'vivado' && (await import('../core/zynq-pl-build.js')).loneToolchainRefusal(pj, synthTool);   // (a lone Zynq's PL top, #9683)
      if (taken) throw toolError(taken);
      const vivadoOnly = vivado && !R.openFlowDevice(next);
      if (vivadoOnly && synthTool === 'silinx') throw toolError(`${R.noOpenFlowMessage(next)}: no Silinx synthesis tool`);
      // (#6940: a family of ISE's the Silinx toolchain does not implement, the Spartan-3, the Virtex-5…: XST implemented it alone,
      // which Silinx no longer runs; the device is taken, for design and simulation, with its warning)
      const { iseOnlyDevice, iseOnlyMessage } = await import('../core/family-profile.js');
      // (#3146) the Artix-7's synthesis tool: the one given, else the project's when it was one of the Artix-7's, else AMD Vivado;
      // a Vivado-only family's Vivado; another family's never Vivado (the project's, from an Artix-7: Silinx)
      const synthOf = () => (quartus ? { synthTool: openIntel && (synthTool || pj.synthTool) === 'silinx' && (synthTool || R.quartusDevice(pj.device)) ? 'silinx' : 'quartus' } : vivadoOnly ? { synthTool: 'vivado' } : vivado ? { synthTool: synthTool || (R.vivadoDevice(pj.device) && R.openFlowDevice(pj.device) && ['vivado', 'silinx'].includes(pj.synthTool) ? pj.synthTool : 'vivado') }
        : R.openOnlyDevice(next) || experimental ? { synthTool: 'silinx' } : synthTool ? { synthTool } : ['vivado', 'xst'].includes(pj.synthTool) ? { synthTool: 'silinx' } : {});
      const warnings = [];
      const deviceChanged = next.part !== pj.device?.part || next.package !== pj.device?.package;
      if (deviceChanged) for (const m of await deviceChangeMessages(name, pj, next)) warnings.push(`WARNING: ${next.part.toUpperCase()}: ${m}`);
      const changed = nextBoard !== (pj.board || null) || deviceChanged;
      if (constraints && !(changed && nextBoard && pj.top)) throw toolError(nextBoard ? (pj.top ? 'update_constraints: the board did not change' : `the project '${name}' has no top module: its constraints cannot come from a board's pins`) : 'update_constraints: the project has no board');
      // the constraints of the new device's format (UCF, the iCE40's PCF, the ECP5's LPF, the Gowin's CST, the GateMate's CCF, the 7-series' XDC)
      const ext = R.constraintsExtOf(next);
      let constraintsFile = pj.constraints;
      if (constraintsFile && !constraintsFile.toLowerCase().endsWith(ext)) {
        const old = constraintsFile;
        constraintsFile = old.replace(/\.[^./]*$/, '') + ext;
        if (fs.existsSync(path.join(P.projectDir(name), old))) warnings.push(`WARNING: this device's constraints are ${ext.slice(1).toUpperCase()}: ${constraintsFile} is the project's now, ${old} was not converted.`);
      }
      const oldChoice = languageOf(pj);
      // (an example's bench as New Project made it, #10324: made again once the constraints are the new board's)
      const E = changed && constraints ? await import('../core/board-example-bench.js') : null, example = await E?.exampleBenchOf(P, name);
      await P.updateProject(name, p => withLanguageIf({ ...p, board: nextBoard, device: next, constraints: constraintsFile, ...synthOf() }, language));
      // every drawing in the new language, its HDL file made again in it (#1477)
      const languageLines = [];
      // (VHDL-93 to VHDL-2008 or back too: their HDL made again in its standard, a VHDL-2008 one's process(all))
      if (language && language !== oldChoice) {
        const { drawingsInLanguage } = await import('./drawing-sync.js');
        const r = await drawingsInLanguage(P, name, language);
        languageLines.push(`Preferred Language: ${languageName(language)}${r.changed.length ? ` (${r.changed.length} drawing(s) now in it, their HDL made again in it)` : ''}.`, ...r.messages);
        warnings.push(...r.messages.filter(m => /^WARNING/.test(m)));
      }
      // (its device's folder renamed with its board, #7410: basys2/ to nexys2/, its drawings' links and its bench's device's
      // name with it; one the user renamed kept)
      const move = changed ? folderForTarget(pj, { board: nextBoard, device: next }, await P.fileTree(name)) : null;
      if (move) {
        if (!move.empty) { await P.renameFile(name, move.from, move.to); await followLinks(name, move.from, move.to, P); }
        else await (await import('../core/project-entries.js')).renameSettingsIn(P, name, [move]);   // (its Try it's model, #9826: with the folder else)
        const rename = move.empty ? renamedBenchPaths : renamedBenchDevice;
        const bench = (await P.fileTree(name)).includes('bench.circ.json') ? rename(await P.readFile(name, 'bench.circ.json'), move.from, move.to) : null;
        if (bench) await P.writeFile(name, 'bench.circ.json', bench);
        languageLines.push(folderMovedLine(move, !!nextBoard));
        // (the lines said before it, a constraints file's, at their new place)
        for (const [i, w] of warnings.entries()) warnings[i] = w.split(`${move.from}/`).join(`${move.to}/`);
      }
      // (vga-fpga's pixels' clock, made by the new board's PLL or its own again, #10609)
      if (changed && nextBoard && nextBoard !== (pj.board || null)) languageLines.push(...await (await import('../core/example-clock.js')).clockOfProject(P, name, D.resolveBoard(nextBoard, { part: next.part })));
      const after = await P.readProject(name);
      // (its bench's board the new one's, #6838: core/project-bench.js benchForTarget, as the dialog does)
      if (changed && (await P.fileTree(name)).includes('bench.circ.json')) {
        const b = (await import('../core/project-bench.js')).benchForTarget(await P.readFile(name, 'bench.circ.json'), after);
        const line = example ? b?.plain ?? b?.line : b?.line;
        if (b) { if (b.text !== undefined) await P.writeFile(name, 'bench.circ.json', b.text); (/^WARNING: /.test(line) ? warnings : languageLines).push(line); }
      }
      // another board: its clock and its inputs' levels as the defaults of the top's generics (#3710), as the dialog does
      // (written in the project's folder, not through the store: kept first)
      if (changed && nextBoard) for (const f of after.files ?? []) if (f.role !== 'sim' && /^(vhdl|verilog)$/.test(f.lang)) await P.keep(f.path);
      const generics = changed && nextBoard && nextBoard !== (pj.board || null) ? await P.boardGenerics(P.projectDir(name), after) : null;
      if (generics) languageLines.push(topForBoardText(generics, generics.board));
      // (gates-fpga, a schematic with no generic: its switches' inverter drawn or taken away, #9753)
      if (changed && nextBoard && nextBoard !== (pj.board || null)) {
        const g = await (await import('./example-levels.js')).boardGates(P.projectDir(name), after, { keep: (f) => P.keep(f) });
        if (g?.stimuli) await P.updateProject(name, (p) => ({ ...p, stimuli: g.stimuli }));
        if (g) languageLines.push(...(await import('../core/example-levels.js')).gatesForBoardLines(g, g.board));
      }
      const pins = [];
      if (constraints) {
        await P.keep(after.constraints || `constraints/top${ext}`);
        await P.boardConstraints(P.projectDir(name), after);
        const again = example && await E.remakeExampleBench(P, name, example);
        if (again) languageLines.push(again);
      }
      else if (changed && !nextBoard && after.constraints && fs.existsSync(path.join(P.projectDir(name), after.constraints))) pins.push(`WARNING: check the pin locations in ${after.constraints} — they must exist on the ${next.package.toUpperCase()} package.`);
      // (another board, its constraints kept: their ports on another kind's part of it said, #8356, as the dialog's No)
      else if (changed && nextBoard && after.constraints && fs.existsSync(path.join(P.projectDir(name), after.constraints))) {
        const { misplacedFileLine } = await import('../core/board-port-lines.js');
        const line = misplacedFileLine(after.constraints, await P.readFile(name, after.constraints), { device: next, board: boardOfProject(after) });
        if (line) pins.push(line);
      }
      warnings.push(...pins);
      // (after the device, as the dialog's console says it)
      const noFlow = experimental && !vivado && !quartus ? [`WARNING: ${R.noFlowMessage(next)}.`] : iseOnlyDevice(next) ? [`WARNING: ${iseOnlyMessage(next)}.`] : [];
      warnings.push(...noFlow);
      const text = [...warnings.filter(w => !pins.includes(w) && !languageLines.includes(w) && !noFlow.includes(w)), ...languageLines, `Device set to ${R.deviceLabel(next)}${nextBoard ? ` (board ${nextBoard})` : ''}; synthesis tool ${after.synthTool || 'its device\'s default'}${constraints ? `; ${after.constraints} written from the ${nextBoard}'s pins` : ''}.`, ...pins, ...noFlow];
      return { text: text.join('\n'), data: { project: name, board: nextBoard, device: next, synthTool: after.synthTool || null, preferredLanguage: hdlLanguageOf(after), language: languageOf(after), constraints: after.constraints || null, constraintsUpdated: constraints, generics: generics ? { file: generics.path, ...generics.values } : null, warnings } };
    }, store),
  },
  {
    name: 'set_project_properties', title: 'Project Properties',
    description: 'Change a project\'s own properties, as Project Properties does (#6808): its name (rename_project\'s checks). What the project is comes from its bench (#6906: a device placed or taken off, edit_circuit); its device\'s are set_design_properties\'.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, name: STR('Its new name.'),
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    async run({ project, name }) {
      if (name === undefined) throw toolError('give name');
      await readProject(project);
      const lines = [], data = { project };
      if (name !== undefined && name !== project) {
        const { renameProjectChecked } = await import('./project-rename.js');
        const { sharedHere } = await import('./mcp-collab.js');
        let r;
        try { r = await renameProjectChecked(project, name, { shared: sharedHere }); } catch (e) { throw toolError(e.message); }
        lines.push(r.message, ...(r.warning ? [r.warning] : []));
        Object.assign(data, { project: name, renamed: project, ...(r.warning && { warning: r.warning }) });
      }
      return { text: lines.join('\n') || `${project}: unchanged.`, data };
    },
  },
  {
    name: 'set_process_properties', title: 'Process Properties',
    description: 'Change a project\'s Process Properties: the Optimization (fast; area: smallest; speed: fastest, several placements tried; maximum: up to 40 placements in five minutes, iCE40, ECP5 and Gowin only), the FPGA start-up clock (jtag; cclk: from the PROM or flash; user); a Spartan-6\'s Map (s6_map); a 7-series\' Place & Route seeds (xc7_seeds: 1, or the best Fmax of seeds 1-3); its programmer (programmer_tool, cable: the board\'s when empty, #6800); the bench\'s (try_nodes: Try it Properties; simulation); Try it\'s Watch and oscilloscope (emulator).',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, node: STR('An FPGA of several on the bench, whose device they are checked for (the properties are the project\'s, every FPGA\'s).'),
      optimization: { type: 'string', enum: OPTIMIZATIONS, description: 'The Optimization.' },
      startup_clock: { type: 'string', enum: Object.keys(STARTUP_CLOCKS), description: 'The FPGA start-up clock.' },
      s6_map: { type: 'string', enum: S6_MAPS, description: 'A Spartan-6\'s Map: nextpnr (the default) or silinx.' },
      xc7_seeds: { type: 'integer', enum: XC7_SEEDS, description: 'A 7-series\' Place & Route: 1 seed (the default) or the best of 3.' },
      programmer_tool: STR('The programmer of its board or device (toolchain_info with project lists them; empty: the board\'s default).'),
      cable: STR('The programmer\'s cable (empty: the board\'s default).'),
      try_nodes: { type: ['array', 'null'], items: { type: 'string' }, description: 'Try it Properties\': the devices the bench\'s Try it runs (id@model; null: all; [] refused, as the dialog refuses none ticked).' },
      emulator: { type: 'object', description: 'Try it\'s Watch and oscilloscope for a module (the top by default): { module, watch: [led, u_u1.q], scope: { ch1, ch2 (led(0); null: none), tdiv, vdiv, vdiv2, on1, on2, pos1, pos2, source, level, edge, mode } }.' },
      simulation: { type: 'object', description: 'Simulate Bench\'s { nodes (null: all; [] refused), ms, stimulus, breakpoints: [{ file, line }], triggers, real, qemu }; another project\'s Simulate { breakpoints, seed (null: none), plusargs (\'+UVM_TESTNAME=t +X\'; null: none) }.',
        properties: { real: { type: 'array', items: { type: 'string' }, description: 'The devices that are real: each its connected board, joined by its one UART cable, the run in real time ([]: all simulated).' }, qemu: { type: 'object', description: 'ESP32s in QEMU: { esp: its flash image, esp/flash.bin }, joined as real ones ({}: none).' }, triggers: { type: 'array', items: { type: 'object' }, description: 'What stops Simulate Bench: { kind: edge, on: uno.D13 or a wire, edge: rising | falling | any }, { kind: uart, on: cable or wire, byte }, { kind: spi, on, mosi, miso }, { kind: i2c, on, addr, dir: read | write, byte }; bytes 0-255, left out: any.' } } },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run({ project: name, optimization, startup_clock: clock, s6_map: map, xc7_seeds: seeds, programmer_tool: tool, cable, try_nodes: nodes, simulation, emulator, node }) {
      const pj = await readProject(name);
      if (node !== undefined && [tool, cable, nodes, simulation, emulator].some((x) => x !== undefined)) throw toolError('node: with optimization, startup_clock, s6_map or xc7_seeds');
      // (Try it's Watch and oscilloscope, #6812)
      if (emulator !== undefined) return emulatorProperties(name, pj, emulator, { optimization, clock, map, seeds, tool, cable, nodes, simulation });
      // (a multi-device project's Try it and Simulation Properties, #5581, #8051: the nodes the bench's Try it runs; Simulate Bench's
      // nodes, time and stimulus file)
      if (nodes !== undefined || simulation !== undefined) return systemProperties(name, pj, { nodes, simulation }, { optimization, clock, map, seeds });
      if (tool !== undefined || cable !== undefined) {
        if (optimization || clock || map || seeds !== undefined) throw toolError('programmer_tool, cable: give them alone');
        return setProgrammer(name, pj, { tool, cable });
      }
      if (!optimization && !clock && !map && seeds === undefined) throw toolError('give optimization, startup_clock, s6_map, xc7_seeds, programmer_tool, cable, try_nodes or emulator');
      const { familyProfile } = await import('../core/family-profile.js');
      // (each FPGA's of the bench, #11290: a property one of them has is the project's to set)
      const devs = await fpgaDevices(name, pj, node), { deviceFamily } = await parts();
      const has = key => devs.some(d => !!familyProfile(deviceFamily(d))[key]), whose = devs.length > 1 ? `none of the bench's devices (${devs.map(deviceName).join(', ')}) is` : `the project's device (${deviceName(devs[0])}) is not`;
      const s6 = has('mapChoice');   // (a Spartan-6's Map, as Process Properties shows it)
      if (map && !S6_MAPS.includes(map)) throw toolError(`s6_map: one of ${S6_MAPS.join(', ')}`);
      if (map && !s6) throw toolError(`s6_map: ${whose} a Spartan-6`);
      // (a 7-series' seeds, #3825)
      const xc7 = has('seedsChoice');
      if (seeds !== undefined && !XC7_SEEDS.includes(seeds)) throw toolError(`xc7_seeds: one of ${XC7_SEEDS.join(', ')}`);
      if (seeds !== undefined && !xc7) throw toolError(`xc7_seeds: ${whose} a 7-series`);
      if (optimization && !OPTIMIZATIONS.includes(optimization)) throw toolError(`optimization: one of ${OPTIMIZATIONS.join(', ')}`);
      const most = has('maximumChoice');   // (Maximum, #9522, where Process Properties offers it)
      if (optimization === 'maximum' && !most) throw toolError(`optimization maximum: ${whose} an iCE40, an ECP5 or a Gowin`);
      if (clock && !STARTUP_CLOCKS[clock]) throw toolError(`startup_clock: one of ${Object.keys(STARTUP_CLOCKS).join(', ')}`);
      const { synthGoal, GOAL_IMPL } = await import('../packages/silinx-fpga/src/index.js');
      const { s6MapOf, xc7SeedsOf, maximumOf } = await parts();
      // (a place and route engine saved by an earlier version, #2136: dropped, nextpnr the one engine since #2137)
      await P.updateProject(name, p => {
        const { engine, s6Map, xc7Seeds, maximum, ...impl } = p.impl || {}, max = optimization ? optimization === 'maximum' : maximum === true;
        return { ...p, impl: { ...impl, ...(optimization ? GOAL_IMPL[max ? 'speed' : optimization] : {}), ...(max && { maximum: true }), ...(clock ? { startupClk: STARTUP_CLOCKS[clock] } : {}), ...(s6MapOf({ s6Map: map ?? s6Map }) === 'silinx' ? { s6Map: 'silinx' } : {}),
          ...(xc7SeedsOf({ xc7Seeds: seeds ?? xc7Seeds }) === 3 ? { xc7Seeds: 3 } : {}) } };
      });
      const impl = (await P.readProject(name)).impl || {};
      const data = { project: name, optimization: most && maximumOf(impl) ? 'maximum' : synthGoal(impl), startupClock: Object.keys(STARTUP_CLOCKS).find(k => STARTUP_CLOCKS[k] === (impl.startupClk || 'JtagClk')), ...(s6 ? { s6Map: s6MapOf(impl) } : {}), ...(xc7 ? { xc7Seeds: xc7SeedsOf(impl) } : {}) };
      return { text: `${name}: Optimization ${data.optimization}, FPGA start-up clock ${data.startupClock}${s6 ? `, Map ${data.s6Map === 'nextpnr' ? 'nextpnr' : 'Silinx'}` : ''}${xc7 ? `, Place & Route ${data.xc7Seeds === 3 ? 'the best of 3 seeds' : 'one seed'}` : ''}.`, data };
    },
  },
  {
    name: 'set_source_properties', title: 'Source Properties',
    description: 'Choose a source\'s language, as Source Properties does, one of five (#6801, #8034): project (following the Preferred Language), vhdl-93, vhdl-2008, verilog or systemverilog (its own, kept when the Preferred Language changes; vhdl: VHDL-93). A drawing\'s HDL file is made again in it, the other removed; a VHDL file written by hand takes its standard (project, vhdl-93 or vhdl-2008). A Verilog or SystemVerilog file written by hand (its file\'s end says it, .v or .sv), or a drawing made from its HDL, has no choice; a drawing\'s HDL is VHDL or Verilog (#8034).',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: STR('The drawing (e.g. src/traffic.fsm.json), its HDL file, or a VHDL file.'), language: { type: 'string', enum: SOURCE_LANGUAGE_VALUES, description: 'Its language: project (the Preferred Language), vhdl-93, vhdl-2008, verilog or systemverilog.' } }, required: ['project', 'path', 'language'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    async run({ project: name, path: rel, language }) {
      const pj = await readProject(name);
      const choice = parseSourceLanguage(language);
      if (choice === null) throw toolError('language: project, vhdl-93, vhdl-2008, verilog or systemverilog');
      const S = await import('./drawing-sync.js');
      // the drawing, or the drawing of an HDL file (its generatedFile)
      const tree = await P.fileTree(name);
      let drawing = null;
      if (tree.includes(rel) && await S.drawingLanguage(P, name, rel)) drawing = rel;
      else for (const f of tree.filter(f => VIEW_RE.test(f))) {
        try { if (JSON.parse(await P.readFile(name, f)).generatedFile === rel && await S.drawingLanguage(P, name, f)) { drawing = f; break; } } catch { /* not a drawing */ }
      }
      const said = (path, id) => `${path}: ${languageName(id)}${choice ? '' : ' (the project\'s Preferred Language)'}`;
      // a VHDL file written by hand: its standard (#6801)
      const entry = !drawing && (pj.files || []).find(f => f.path === rel);
      if (entry?.lang === 'vhdl') {
        if (hdlOf(choice) === 'verilog') throw toolError(`'${rel}' is VHDL written by hand: its standard only (project, vhdl-93 or vhdl-2008)`);
        const was = fileLanguage(pj, rel);
        if (was !== choice) await P.updateProject(name, p => withFileChoice(p, rel, choice));
        const id = sourceLanguageIn(pj, choice);
        return { text: `${said(rel, id)}${was !== choice ? '' : ', as it was'}.`, data: { project: name, file: rel, language: 'vhdl', id, own: !!choice, changed: was !== choice, messages: [] } };
      }
      if (!drawing) throw toolError(tree.includes(rel) ? `'${rel}' has no language to choose: Verilog written by hand, or a drawing made from its HDL` : `no file '${rel}' in the project '${name}'`);
      const r = await S.setSourceLanguage(P, name, drawing, choice);
      return { text: [...r.messages, `${said(drawing, r.id)}${r.changed ? '' : ', as it was'}.`].join('\n'), data: { project: name, drawing, language: r.language, id: r.id, own: !!choice, changed: r.changed, messages: r.messages } };
    },
  },
];
