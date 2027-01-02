// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's try_it (#7785, #2674): Try it runs whatever it is started on, as the interface's Try it does, through
// the same functions. A drawing (`file`: an ASM chart, a state diagram, a schematic, a circuit) stepped as its Try it
// steps it (server/mcp-simulate-drawing.js); a processor program's routine or function called (`file` and `routine`,
// server/mcp-try-routine.js); a device (`device`: a bench's FPGA or microcontroller, a single device project's own) run
// on its board, its controls set at their times, what its board shows said (server/mcp-bench-sim.js, as the device's
// Try it opens it: web/js/device-try.js, a processor board's with its bench); the whole bench (`bench`, or its file: the
// bench's Try it on its drawing runs it whole, its devices too, #7785: web/js/circuit-try-bench.js), every device the
// Try it Properties tick. A register map (`file` a .regs.json, #8654): its transactions stepped (server/mcp-try-regmap.js).
// A part package (`file`, .silinx-part.json) run alone, as its editor's Try it (#8643).
// A truth table or a Boolean algebra, a Petri net, an HDL module's RTL schematic (#9243): server/mcp-try-model.js.
import { toolError, PROJECT, STR } from './mcp-util.js';
import * as P from './projects.js';
import { MAX_CYCLES, tryDrawing } from './mcp-simulate-drawing.js';
import { tryProgram } from './mcp-try-routine.js';
import { PART_FILE, tryPart } from './mcp-try-part.js';
import { TRY_CYCLES } from '../core/try-routine.js';
import { TRY_PY_MS } from '../core/try-python.js';
import { systemOnBench, noDevice } from '../core/project-devices.js';
import { BENCH_PATH, benchFileOf, isNodePart } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';
import { isFpga } from '../core/bench-constraints.js';
import { MODEL_NAMES, nodeModels } from '../core/bench-models.js';
import { bareChipRefusal } from '../core/project-bench-model.js';
import { hdlLangOf } from '../core/file-kinds.js';
import { VIEW_RE as DRAWING, TABLE_RE as TABLE } from '../core/drawing-kinds.js';

// a drawing's file (its Try it steps it), else a program's (a routine called)
const PETRI = /\.pn\.json$/i;
const PROGRAM = /\.(asm|s|S|c|ino|cpp|cc|cxx|py)$/;
// the parameters of each target, those of another refused
// the kinds of node that are devices, run on their boards
const DEVICE_KINDS = ['fpga', 'mcu'];
const OWN = {
  'HDL module': ['cycles', 'module'],
  drawing: ['cycles', 'ngspice', 'transactions'],
  program: ['routine', 'arguments', 'registers', 'max_cycles', 'max_ms'],
  board: ['controls', 'type', 'time_ns', 'pause', 'debug', 'model', 'vga_image', 'engines', 'timing', 'watch', 'scopes'],
};

// the project's System and the file it is read from: a multi-device project's bench, else a single device project's own
// (its project file's, no bench: core/project-bench-model.js)
async function systemOfProject(name) {
  const pj = await P.readProject(name);
  if (systemOnBench(pj) && !pj.top) {
    const file = benchFileOf(await P.fileTree(name));
    if (!file) throw toolError(`the project '${name}' has no bench (bench.circ.json)`);
    const { projectSystemOf } = await import('./bench-plan.js');
    let model;
    try { ({ model } = await projectSystemOf(name)); } catch (e) { throw toolError(e.message); }
    return { file, model, own: false };
  }
  const { projectBenchModel } = await import('../core/project-bench-model.js');
  const r = projectBenchModel(pj);
  if (!DEVICE_KINDS.includes(r.model.nodes[0]?.kind)) throw toolError(`the project '${name}' has no device to try: its drawings are tried by their file`);
  return { file: 'silinx.json', model: r.model, own: true };
}

// the label of the bench's part `id` (its id in bench.circ.json, F1), or null: no such part, or no bench read
async function labelOfPart(name, id) {
  const text = await P.readFile(name, BENCH_PATH).catch(() => null);
  if (text == null) return null;
  const { benchDevices } = await import('../core/bench-shape.js');
  let doc;
  try { doc = JSON.parse(text); } catch { return null; }
  const d = benchDevices(doc).find(x => x.id === id);
  return d ? d.label ?? d.id : null;
}

// a device of the project run on its board (`id`), on its model `model` (an FPGA's); or the whole bench
async function tryBoard(name, { device, bench, controls = [], type, time_ns: timeNs, pause = false, debug = [], model, vga_image: vgaImage, engines = {}, timing = {}, watch = {}, scopes = null }) {
  if (!Array.isArray(controls)) throw toolError('controls: a list of { node, control, on | value, at_ns }');
  const ms = timeNs != null ? timeNs / 1e6 : undefined;
  const { simulateSystem } = await import('./mcp-bench-sim.js');
  // (the bench by its file; a System document of before is no bench: only its migration reads it, #7925)
  if (typeof bench === 'string') {
    if (model != null) throw toolError('model: a device\'s (device), each bench\'s FPGA its Try it Properties\' (set_process_properties try_nodes)');
    return simulateSystem(name, bench, { check: true, ms, type, controls, pause, debug, vgaImage, engines, timing, watch, scopes, as: 'Try it: bench' });
  }
  const s = await systemOfProject(name);
  if (bench) {
    if (model != null) throw toolError('model: a device\'s (device), each bench\'s FPGA its Try it Properties\' (set_process_properties try_nodes)');
    if (s.own) {
      // (a single FPGA project's bench, its board on it: its own System, as the interface's bench's Try it, #7785)
      const own = await singleBench(name);
      const d = s.model.nodes[0];
      // (a device with no board whose bench holds not its chip, #8049: as its device's Try it says)
      if (!own) throw toolError(!d.board ? `bench: ${bareChipRefusal(d.id)}` : `bench: the project '${name}' is a single device's with no board on its bench: try_it device ${d.id}`);
      return simulateSystem(name, BENCH_PATH, { check: true, ms, type, controls, pause, debug, vgaImage, engines, timing, watch, scopes, as: 'Try it: bench', system: { file: BENCH_PATH, system: own }, models: await ownModelsOf(name, own) });
    }
    return simulateSystem(name, s.file, { check: true, ms, type, controls, pause, debug, vgaImage, engines, timing, watch, scopes, as: 'Try it: bench' });
  }
  // (a device by its label, as the bench shows it, or by its part's id there, F1, #9166: the same device)
  if (!s.model.nodes.some(x => x.id === device)) device = await labelOfPart(name, device) ?? device;
  const n = s.model.nodes.find(x => x.id === device);
  if (!n) throw toolError(`device: no device '${device}' in the project '${name}' (${s.model.nodes.filter(x => DEVICE_KINDS.includes(x.kind)).map(x => x.id).join(', ') || 'none'})`);
  if (!DEVICE_KINDS.includes(n.kind)) throw toolError(`device: ${device} is a ${n.kind}, no device: its Try it is its file's (try_it file)`);
  if (model != null) {
    // (a lone FPGA's: those its project's flow makes, #8118)
    const ok = ['rtl', ...(s.own ? (await import('./own-model.js')).ownModelsMade(await P.readProject(name)) : nodeModels(n))];
    if (!ok.includes(model)) throw toolError(`model: ${device}'s models are ${ok.join(', ')}`);
  }
  const as = `Try it: ${device}`;
  // (a device with no board, its own chip on the bench, #8049: its Try it the bench's, the chip with the circuit around it)
  if (!n.board) {   // (a microcontroller's chip keeps its board, #7662)
    const own = s.own ? await singleBench(name) : null;
    if (s.own && !own) throw toolError(bareChipRefusal(device));
    return simulateSystem(name, s.own ? BENCH_PATH : s.file, { check: true, ms, type, controls, pause, debug, vgaImage, engines, timing, watch, scopes, as, ...(own ? { system: { file: BENCH_PATH, system: own }, models: await ownModelsOf(name, own, model) } : { models: model == null ? null : model === 'rtl' ? {} : { [device]: model } }) });
  }
  if (s.own) {
    // (on its bench, with the parts there, as the page's Try it, #11629; its project with no bench: its board alone)
    const own = await singleBench(name), sys = own ?? s.model, file = own ? BENCH_PATH : s.file;
    return simulateSystem(name, `${file}#${own?.nodes.find(isFpga).id ?? device}`, { check: true, ms, type, controls, pause, debug, vgaImage, engines, timing, watch, scopes, as, system: { file, system: sys }, models: await ownModelsOf(name, sys, model) });
  }
  // (a processor board's with its bench, as the interface's: core/processor-shield.js)
  const { withShield } = await import('../core/processor-shield.js');
  return simulateSystem(name, `${s.file}#${withShield(s.model, device).join(',')}`, { check: true, ms, type, controls, pause, debug, vgaImage, engines, timing, watch, scopes, as, models: model == null ? null : model === 'rtl' ? {} : { [device]: model } });
}

// a lone FPGA's models on its System `sys` (#8118): `model`, else its Try it Properties' (server/own-model.js)
const ownModelsOf = async (name, sys, model = null) => (await import('./own-model.js')).ownModels(await P.readProject(name), sys, model);

// a single FPGA project's bench as its System (core/project-bench-model.js singleBenchSystem), or null: none, or neither its
// board nor its chip on it
export async function singleBench(name) {
  const pj = await P.readProject(name).catch(() => null);
  let m;
  try { m = JSON.parse(await P.readFile(name, BENCH_PATH)); } catch { return null; }
  const { singleBenchSystem } = await import('../core/project-bench-model.js');
  return pj ? singleBenchSystem(pj, m, BENCH_PATH) : null;
}

// whether `file` is the bench of the project's System holding its devices: its Try it runs the whole bench (#7785), as the
// interface's on its drawing (web/js/circuit-try.js benchRuns)
async function benchFile(name, file) {
  if (!/\.circ\.json$/i.test(file)) return false;
  const pj = await P.readProject(name).catch(() => null);
  if (pj && file === BENCH_PATH && (!systemOnBench(pj) || pj.top)) return !!await singleBench(name);   // (a single FPGA project's)
  if (!pj || !systemOnBench(pj) || pj.top || benchFileOf(await P.fileTree(name)) !== file) return false;
  let m;
  try { m = JSON.parse(await P.readFile(name, file)); } catch { return false; }
  return (m?.parts ?? []).some((p) => isNodePart(partDef(p.type)));
}

export const TRY_IT_TOOLS = [
  {
    name: 'try_it', title: 'Try it',
    description: 'The interface\'s Try it. file: a drawing stepped (an ASM chart or state diagram: per cycle its state, outputs, path; a Petri net: what fires, its marking; a truth table\'s or a schematic\'s inputs set: its outputs; an HDL module as its RTL schematic; a circuit\'s steps: LEDs, probes, meters; a register map\'s transactions), or a program\'s routine or function called (its result, what it changed, its cycles). device: a device on its board, controls set at their times: what its board shows, its links\' bytes, terminals. bench (or its file): every device (Try it Properties). An FPGA board: LEDs, digits, LCD, serial, VGA.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT,
      file: STR('A drawing (.asm/.fsm/.pn/.bool/.tt/.sch/.circ/.regs.json), a part (.silinx-part.json), an HDL source (.vhd, .v) or a program (.asm, .s, .c, .ino, .cpp, .py).'),
      module: STR('An HDL source\'s module (default: the one named as the file, else its last).'),
      device: STR('A device (an FPGA, a microcontroller), run on its board: its label, as the bench shows it (icebreaker, uno), or its part\'s id on the bench (F1).'),
      bench: { type: ['boolean', 'string'], description: 'The whole bench (true, or its file, bench.circ.json); one with no device, its circuit stepped by cycles.' },
      cycles: { type: 'array', maxItems: MAX_CYCLES, items: { type: 'object', additionalProperties: { type: ['number', 'string', 'boolean'] } }, description: 'A drawing\'s inputs per clock cycle (a circuit: per step): { name: value }, an integer or binary digits; a circuit\'s 0 or 1, a sensor by id, after_us, an oscilloscope\'s view (OSC1.tdiv: 0.002, OSC1.on2: false, OSC1.key: v2-up).' },
      transactions: { type: 'array', items: { type: 'object' }, description: 'A register map\'s: { op: write|read|set, reg|addr, value|bytes, count, wstrb }' },
      ngspice: { type: 'boolean', description: 'A circuit\'s analog parts run by ngspice too.' },
      routine: STR('A program\'s routine label or function name.'),
      arguments: { type: 'array', items: { type: ['number', 'string'] }, description: 'A function\'s arguments: numbers (C), texts or numbers (.py).' },
      registers: { type: 'object', description: 'A routine\'s input registers: { r24: 200 } (AVR), { W0: 5 } (PIC24), { R12: 5 } (MSP430), { r0: 5 } (STM32), { a0: 5 } (PIC32).' },
      max_cycles: { type: 'integer', description: `Most cycles (default ${TRY_CYCLES}).` },
      max_ms: { type: 'integer', description: `A .py function's most ms (default ${TRY_PY_MS}).` },
      controls: { type: 'array', items: { type: 'object' }, description: '[{ node, control (btn0, sw3, S1, U1 °C, R6 0-1, D2 0|1|z, micro:bit ACCEL_X mg, MAG_X nT, SHAKE, LOGO, LIGHT, SOUND, TEMP; FPGA\'s rot: value detents; rx: value a line, baud; power: on; xadc: input temp|vp|vaux6, value), on | value, at_ns }].' },
      type: { type: 'object', description: 'Terminals\' text typed at the start: { terminal: text }.' },
      time_ns: { type: 'number', description: 'The run, in ns (default 100 ms).' },
      pause: { type: 'boolean', description: 'Paused at the end: a processor\'s call stack, memory.' },
      debug: { type: 'array', items: { type: 'string' }, description: 'Steps after the pause: into, over, out, continue, cursor:N; a Zynq\'s compiled PS program\'s: instruction.' },
      model: { type: 'string', enum: Object.keys(MODEL_NAMES), description: 'An FPGA device\'s model (default: Try it Properties\').' },
      vga_image: STR('An FPGA board\'s last VGA frame as a new PNG at this path of the exchange folder.'),
      engines: { type: 'object', additionalProperties: { type: 'string', enum: ['compiled', 'event'] }, description: 'Each FPGA\'s engine: { id: engine }.' },
      timing: { type: 'object', additionalProperties: { type: 'integer', minimum: 1 }, description: 'Each FPGA\'s timing generics\' divider: { id: k }.' },
      watch: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } }, description: 'Each FPGA\'s Watch: { id: [top\'s signal names] }, their values at the end.' },
      scopes: { type: 'object', description: 'The oscilloscopes\' views for the run: the bench\'s { OSC1: { tdiv, vdiv, vdiv2, on1, on2, pos1, pos2, source, level, edge, mode } }, an FPGA\'s { id: { ch1, ch2 (top\'s one-bit signals, led(0)), …settings } }; their measurements at the end.' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run(args) {
      const { project: name, file, device, bench } = args;
      const targets = [file !== undefined, device !== undefined, !!bench].filter(Boolean).length;
      if (targets !== 1) throw toolError('file, device or bench: what is tried, one of them');
      // (a bench with no device, #8129: its circuit stepped, as the interface's Try it runs it on its drawing)
      if (bench && targets === 1 && noDevice(await P.readProject(name))) {
        const wrong = Object.keys(args).filter(k => k === 'module' || OWN.program.includes(k) || OWN.board.includes(k));
        if (wrong.length) throw toolError(`${wrong.join(', ')}: not a bench with no device's (its circuit is stepped: cycles)`);
        if (!args.cycles) throw toolError('cycles: the bench\'s inputs, one object per step (its bench holds no device: its circuit is stepped)');
        return tryDrawing(name, BENCH_PATH, args.cycles, { ngspice: args.ngspice });
      }
      // (the bench's file holding its devices: the whole bench, #7785)
      const asBench = file !== undefined && await benchFile(name, file);
      const kind = device !== undefined || bench || asBench ? 'board' : DRAWING.test(file) || PART_FILE.test(file) ? 'drawing' : PROGRAM.test(file) ? 'program' : hdlLangOf(file) ? 'HDL module' : null;
      if (!kind) throw toolError(`file: '${file}' has no Try it: a drawing (.asm.json, .fsm.json, .pn.json, .bool.json, .tt.json, .sch.json, .circ.json, .regs.json), a part (.silinx-part.json), an HDL source (.vhd, .v) or a processor's program (.asm, .s, .c, .ino, .cpp, .py)`);
      const wrong = Object.keys(args).filter(k => !OWN[kind].includes(k) && Object.values(OWN).some(ks => ks.includes(k)));
      if (wrong.length) throw toolError(`${wrong.join(', ')}: not ${kind === 'HDL module' ? 'an' : 'a'} ${kind === 'board' ? (bench || asBench ? 'bench' : 'device') : kind}'s`);
      if (kind === 'drawing' && /\.regs\.json$/i.test(file)) {
        if (args.cycles || args.ngspice != null) throw toolError(`${args.cycles ? 'cycles' : 'ngspice'}: not a register map's (its transactions)`);
        return (await import('./mcp-try-regmap.js')).tryRegmap(name, file, args.transactions);
      }
      if (args.transactions) throw toolError('transactions: a register map\'s (.regs.json); a drawing takes cycles');
      if (kind === 'drawing') {
        if (!args.cycles) throw toolError('cycles: a drawing\'s inputs, one object per clock cycle (a circuit\'s per step)');
        // (a part package, its editor's Try it, #8643: its input pins' levels per step)
        if (PART_FILE.test(file)) { if (args.ngspice !== undefined) throw toolError('ngspice: a circuit\'s'); return tryPart(name, file, args.cycles); }
        if (TABLE.test(file) || PETRI.test(file)) {
          if (args.ngspice !== undefined) throw toolError('ngspice: a circuit\'s');
          const M = await import('./mcp-try-model.js');
          return (PETRI.test(file) ? M.tryPetri : M.tryTable)(name, file, args.cycles);
        }
        return tryDrawing(name, file, args.cycles, { ngspice: args.ngspice });
      }
      if (kind === 'HDL module') {
        if (!args.cycles) throw toolError('cycles: the module\'s inputs, one object per clock cycle');
        return (await import('./mcp-try-model.js')).tryHdlModule(name, file, args.cycles, args.module);
      }
      if (kind === 'program') {
        if (!args.routine) throw toolError('routine: the label of the routine, or the name of the function, to call');
        return tryProgram(name, args);
      }
      if (asBench) { const { file: _, ...rest } = args; return tryBoard(name, { ...rest, bench: true }); }
      return tryBoard(name, args);
    },
  },
];
