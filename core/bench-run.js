// Silinx - Simulate Bench (#4701, docs/SPECIFICATION.md): a multi-device project's System made ready to run, then its run said,
// one set of steps and messages for the System's simulation view (web/js/bench-sim-view.js) and the MCP server's
// simulate of a System (server/mcp-bench-sim.js). Ready: the plan (core/bench-build.js), each FPGA node's module compiled for the compiled engine
// (`netlist(module)`: its word-level netlist, by Yosys, the caller's), each microcontroller's firmware read
// (`firmware(path)`); said: each wire's decoded bytes, the terminals' text, the nodes' and the decoders' warnings.
// Isomorphic ES module, no DOM.
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';
import { systemPlan, buildSystem, wireFrames, undrivenClocks } from './bench-build.js';
import { compiledNodeModel, recordedPins } from './bench-sim-compiled.js';
import { compileNetlist } from './compiled-sim.js';
import { eventDesign } from './bench-engines.js';
import { isUsbTerminal, usbSerialOf, usbCaption, usbCdcCaption } from './bench-usb-serial.js';
import { BrokerNode, messageText } from './bench-mqtt.js';
import { CircuitNode } from './bench-sim-circuit.js';
import { engineOf } from './bench-contract.js';
import { esp32Engines, esp32EngineText } from './bench-sim-esp32.js';
import { loadKinds } from './bench-kinds.js';
import { mcuBoard } from './bench-doc.js';
import { RUNTIME_NAMES } from './rp2040-firmware.js';
import { relInNode } from './bench-layout.js';
import { isNodeFile } from './micropython-files.js';
import { listedCode } from './listed-code.js';
import { programDebug } from './program-vars.js';
import { nodeBreaks } from './bench-breaks.js';
import { termsSince } from './bench-report-delta.js';
import { linkTraffic, usText, decodeSpi, spiWarnings, decodeI2c, i2cWarnings, wiredAnd } from './bench-decode.js';
import { regAccesses, accessText } from './regmap-decode.js';
import { normalizeCircuit } from './circuit.js';
import { withCableLinks, withoutBareBenches } from './circuit-cables.js';
import { partDef } from './circuit-parts.js';
import { openReal } from './bench-real.js';
import { readRegmap } from './regmap.js';
import { nodePs } from './zynq-ps-clocks.js';
import { psNodeId } from './zynq-ps-map.js';
import { isNodePart } from './bench-doc.js';
import { pyVariables } from './micropython-vars.js';
import { stm32NodeDebug } from './stm32-debug.js';
import { msp430NodeDebug } from './msp430-debug.js';
import { isCByChoice, isMsp430, isPic32 } from './bench-plan.js';

import { sdText } from './circuit-sd.js';
import { psBuilt } from './zynq-ps-compile.js';
import { psNodeDebug } from './zynq-ps-debug.js';
import { displayText } from './circuit-shields.js';

export { esp32EngineText };   // (the views' console lines, #5658)

/** A run's time as Simulate Bench says it: ms or s. */
/** The bench's Try it's ready line: the System's nodes the scheduler runs, not a board's own USB serial terminal (a node
 *  of the scheduler, `<id>_usb`, #5885, #6201), and the boards drawn; `name` the run's (the bench's Try it's, #7785). */
export function readyText(nodes, sys, boards, name = 'Try it: bench') {
  const ids = new Set((sys?.nodes || []).map(nd => nd.id));
  return `${name}: ${nodes.filter(id => ids.has(id)).join(', ')} ready, ${boards} board(s).`;
}

/** A node still starting when the run ended (#8606: a Pico's CircuitPython boots in about 270 ms, past the run's 100 ms by
 *  default), as Simulate Bench says it: its id, its firmware's boot time `s` (an engine's starting(): { firmware, ms }), the
 *  run's time `now` (ps), and a length to run that sees it started, its boot time and 100 ms more, in hundreds of ms. */
export function startingText(id, s, now) {
  const boot = s.ms == null ? '' : ` (its ${s.firmware} firmware boots in about ${Math.round(s.ms / 10) * 10} ms)`;
  const run = s.ms == null ? 'run it for longer' : `run it for ${Math.ceil((s.ms + 100) / 100) * 100} ms or more`;
  return `${id} was still starting when the run ended at ${runTimeText(now)}${boot}: ${run}`;
}

export const runTimeText = ps => (ps >= 1e12 ? `${+(ps / 1e12).toFixed(3)} s` : `${+(ps / 1e9).toFixed(3)} ms`);

/**
 * What the run needs, read where the System is (the page, the MCP server): { system (the System run: its benches' cables
 * among its links, #6328), plan, netlists: { id: { json, top } }, firmware: { id: { name, data } }, regmaps: { id: map } },
 * or { error } (a node that cannot be simulated, a module that
 * does not compile, a firmware not read). ports: { module: [{ name, dir, width }] }; regmap(module): the register map
 * the module is made from or instances (core/regmap.js regmapFor), or null (#5288: its link's accesses said); circuit(path):
 * a circuit node's .circ.json's text (#5215); nodeFiles(id): the paths of a node's folder (a CircuitPython node's other
 * files, read with `firmware` into its firmware's `files`, its drive's, #5697; projectFiles(): the project's paths, where the
 * drawings a MicroPython node lists are, #7388, nodeFiles' when none; an assembly program's source, its
 * firmware's `vars`, `debug` and `breaks`, #6558, #6565); breakpoints: the Simulation Properties' [{ file, line }]; debug:
 * a run that may be paused with no breakpoint (Emulate Bench's, the MCP's pause or steps: a Pico's MicroPython hooked, #6649);
 * written: { node: the clock (Hz) its design is written for } (core/bench-own-clock.js writtenHz, #11163);
 * yosys: Yosys's run (core/compiled-sim.js netlistOf's), for a Zynq's program's function in the PL (#9246), or plFns: { id: { fn, netlist } }, the functions
 * made already (core/grade-zynq.js prepareFunction, #9996: where the run is, nothing is compiled).
 */
export async function systemInputs(sys, { ports = {}, nodePorts = {}, netlist, firmware, regmap = null, circuit = null, nodeFiles = null, projectFiles = null, breakpoints = [], debug: pausable = false, chips = null, engines = {}, written = {}, generics = {}, rtl = null, fallback = false, yosys = null, plFns = {} }) {
  let circuits = {};
  for (const n of sys.nodes.filter(x => x.kind === 'circuit' && x.circuit)) {
    try { circuits[n.id] = normalizeCircuit(JSON.parse(await circuit(n.circuit))); } catch (e) { return { error: `${n.id}: its circuit ${n.circuit} cannot be read: ${e.message}` }; }
  }
  // (a Zynq node's PS–PL register map, its psMap: its registers between its PS and its module, #4689)
  const psMaps = {};
  for (const n of sys.nodes.filter(x => x.kind === 'fpga' && x.ps && x.psMap && !x.real)) {
    let r;
    try { r = readRegmap(await firmware(n.psMap)); } catch (e) { return { error: `${n.id}: its PS–PL register map ${n.psMap} cannot be read: ${e.message}` }; }
    if (r.error) return { error: `${n.id}: its PS–PL register map ${n.psMap}: ${r.error}` };
    if (r.regmap.irq && n.psEngine !== 'arm') return { error: `${n.id}: its register map ${n.psMap} has an interrupt (${r.regmap.irq}), which its C interpreted cannot take: set PS program simulated as to Compiled ARM code in its Properties` };   // (#4692)
    psMaps[n.id] = r.regmap;
  }
  // (a function of its program in the PL, its psFn, #9246: made by Silinx HLS as its build makes it, its netlist its PS node's)
  const psFns = {}, netlists = {};
  for (const n of sys.nodes.filter(x => x.ps && x.psFn && nodePs(x) && !x.real)) {
    if (plFns[n.id]) { ({ fn: psFns[n.id], netlist: netlists[psNodeId(n.id)] } = plFns[n.id]); continue; }
    let text;
    try { text = await firmware(n.psFn); } catch (e) { return { error: `${n.id}: its PL function's source ${n.psFn} cannot be read: ${e.message}` }; }
    const { plFunction, runNetlist } = await import('./zynq-pl-fn.js');
    const f = plFunction(n, text);
    if (f.error) return { error: f.error };
    try { netlists[psNodeId(n.id)] = await runNetlist(f, yosys); } catch (e) { return { error: `${n.id}: its PL function ${f.name} does not compile: ${e.message}` }; }
    psFns[n.id] = f;
  }
  // (its benches' cables, the System's links, #6328: core/circuit-cables.js)
  sys = withCableLinks(sys, circuits, { isBoard: (t) => isNodePart(partDef(t)) });
  // (a bench of boards and cables alone: nothing of its own to run, #6328)
  ({ system: sys, circuits } = withoutBareBenches(sys, circuits, { isBoard: (t) => isNodePart(partDef(t)) }));
  const plan = systemPlan(sys, { ports, nodePorts, circuits, psMaps, psFns, written });
  if (plan.errors.length) return { error: plan.errors.join('; ') };
  // (a bench's chips of the project's modules, #7194: run in the run too, the project's HDL and drawings carried to where
  // it runs, core/circuit-live-model.js chipRunner; `chips()`: { hdl: [{ path, text }], drawings: { path: text } })
  if (chips && plan.circuits.some((c) => c.model.parts.some((p) => /^module:/.test(p.type)))) {
    const data = await chips();
    for (const c of plan.circuits) if (c.model.parts.some((p) => /^module:/.test(p.type))) c.chips = data;
  }
  const fw = {}, designs = {}, notes = [...plan.clockNotes ?? []];
  for (const f of plan.fpga) {
    // (its board's other clocks its module has inputs on: not driven, said, #5499)
    for (const p of undrivenClocks(sys.nodes.find(n => n.id === f.id), nodePorts[f.id] ?? ports[f.module], f.clock?.port)) {
      if (!plan.wires.some(w => w.to === `${f.id}.${p}`)) notes.push(`${f.id}: its clock ${p} is not simulated, it stays 0: a run drives one clock of the board${f.clock?.port ? `, ${f.clock.port}` : ''}`);
    }
    // (its engine, #8051: the event-driven one chosen, or with `fallback` (Try it's) the compiled one's netlist not made; its timing
    // generics, `generics`, divided: core/bench-engines.js nodeTiming)
    const gen = generics[f.id] && Object.keys(generics[f.id]).length ? generics[f.id] : null;
    if (engines[f.id] !== 'event') {
      // (the node's id too: its model's netlist, its RTL's else, #5612)
      // (Try it's: compiled here once, checked only, so what the compiled engine refuses (a combinational loop) falls back
      // too, as the Board Emulator's did, #8051 phase 6)
      try {
        const n = await netlist(f.module, f.id, gen);
        if (fallback && rtl) compileNetlist(n.json, { top: n.top, clock: f.clock?.port || false, activity: false });
        netlists[f.id] = n; continue;
      } catch (e) {
        if (!rtl || !fallback) return { error: `${f.id}: its module ${f.module} does not compile: ${e.message}` };
        notes.push(`${f.id}: the event-driven engine runs it: its module ${f.module} does not compile for the compiled engine (${e.message})`);
      }
    }
    try { designs[f.id] = { ...await rtl(f.module, f.id), generics: gen }; } catch (e) { return { error: `${f.id}: its module ${f.module} does not elaborate: ${e.message}` }; }
    f.engine = 'event';
  }
  for (const n of sys.nodes.filter(x => x.kind === 'mcu' && !x.real)) {   // (a real board's is on it, #9248)
    try { fw[n.id] = { name: n.firmware, data: await firmware(n.firmware) }; } catch (e) { return { error: `${n.id}: its firmware ${n.firmware} cannot be read: ${e.message}` }; }
    // (an assembly program's variables, its source's data labels: a Simulate run's waves, #6558)
    // (and its lines' addresses, its breakpoints on them, #6565: core/bench-breaks.js)
    // (an STM32's ELF its own debug information, #7068: core/stm32-debug.js; an MSP430's, #7071: core/msp430-debug.js)
    const debug = !nodeFiles ? null : typeof fw[n.id].data === 'string' ? await programDebug(n, await nodeFiles(n.id), firmware, fw[n.id].data)
      : /\.elf$/i.test(String(n.firmware ?? '')) ? (isMsp430(n) ? msp430NodeDebug(n, await nodeFiles(n.id), fw[n.id].data, mcuBoard(n.board).chip) : stm32NodeDebug(n, await nodeFiles(n.id), fw[n.id].data)) : null;
    if (debug) Object.assign(fw[n.id], { vars: debug.vars, debug: { file: debug.file, code: debug.code, lines: debug.lines, data: debug.data, routines: debug.routines }, breaks: nodeBreaks(debug, breakpoints) });   // (its data and routines: the debugger's memory and call stack, #6609)
    // (a MicroPython program's breakpoints: its lines, #6619, its engine stopping there itself)
    else if (/\.py$/i.test(String(n.firmware ?? ''))) Object.assign(fw[n.id], { vars: typeof fw[n.id].data === 'string' ? pyVariables(fw[n.id].data) : [], breaks: breakpoints.filter(b => b?.file === n.firmware).map(b => Number(b.line)), ...(pausable ? { debug: true } : {}) });   // (debug: a run that may be paused, a Pico's program hooked, #6649)
    // (a PIC32's .hex made elsewhere, XC32's, or before its sources changed: no line to stop at, #12187)
    const unused = !debug && isPic32(n) && breakpoints.find(b => relInNode(String(b?.file ?? ''), n.id) != null);
    if (unused) notes.push(`${n.id}: its breakpoints (${unused.file}:${unused.line}) are not used: its firmware ${n.firmware} is not its Build's of the sources as they are, so their lines are not known`);
    // (a Python node's other files: CircuitPython's drive's, #5697; MicroPython's file system's, #6098)
    const mine = isCByChoice(n) ? null : n.runtime === 'circuitpython' ? p => /\.(py|toml|txt|json|csv)$/i.test(p) && !/^build\//i.test(p) : mcuBoard(n.board)?.langs?.includes('micropython') ? isNodeFile : null;
    if (mine && nodeFiles) {
      const files = fw[n.id].files = [];
      for (const p of (await nodeFiles(n.id)).filter(p => p !== n.firmware && relInNode(p, n.id) != null && mine(relInNode(p, n.id)))) {
        try { files.push({ name: relInNode(p, n.id), data: await firmware(p) }); } catch (e) { return { error: `${n.id}: its file ${p} cannot be read: ${e.message}` }; }
      }
      // (the drawn modules it lists from outside its folder, #7388: their MicroPython beside its files, as on its board)
      if (n.modules?.length) {
        const listed = await listedCode(n, await (projectFiles ?? nodeFiles)(n.id), firmware);
        if (listed.errors.length) return { error: listed.errors.map(e => e.replace(/^ERROR: /, '')).join('; ') };
        for (const u of listed.units) if (!files.some(f => f.name === u.file)) files.push({ name: u.file, data: u.text });
      }
    }
  }
  // (a Zynq's PS's program, #4689)
  for (const q of plan.ps ?? []) {
    // (its compiled program, #4690: the ELF Compile PS Program made of the sources as they are now)
    if (q.engine === 'arm') {
      const n = sys.nodes.find(x => x.id === q.node), files = await (projectFiles ?? nodeFiles)?.(q.node) ?? [], r = await psBuilt(n, files, firmware);
      if (r.error) return { error: r.error };
      const debug = psNodeDebug(n, files, r.data);   // (its lines, its globals, its breakpoints: an STM32's)
      fw[q.id] = debug ? { ...r, vars: debug.vars, debug, breaks: nodeBreaks(debug, breakpoints) } : r;
      continue;
    }
    // (its breakpoints: the compiled program's alone)
    const own = q.program.slice(0, q.program.lastIndexOf('/') + 1), lost = breakpoints.find(b => String(b?.file ?? '').startsWith(own));
    if (own && lost) notes.push(`${q.node}: the breakpoints of its PS's program (${lost.file}:${lost.line}) are not used: its C is interpreted. Set PS program simulated as to Compiled ARM code in its Properties`);
    try { fw[q.id] = { name: q.program, data: await firmware(q.program) }; } catch (e) { return { error: `${q.node}: its PS's program ${q.program} cannot be read: ${e.message}` }; }
  }
  const regmaps = {};
  for (const f of plan.fpga) { const m = regmap ? await regmap(f.module, f.id) : null; if (m) regmaps[f.id] = m; }
  return { system: sys, plan, netlists, firmware: fw, regmaps, designs, notes };
}

/** The run built from its inputs (systemInputs'), where it runs (a Web Worker, the MCP server): { plan, sim, terminals,
 *  wires }, or { error }. `record`: a Simulate run's, its FPGA nodes' every output watched for its waves (#6651:
 *  recordedPins), not only those its links read. */
export function systemFromInputs(sys, { system = null, plan, netlists, firmware, regmaps = {}, designs = {} }, { record = false, real = {}, clock = null } = {}) {
  sys = system ?? sys;   // (the System run: its benches' cables among its links, #6328)
  const fpga = {};
  for (const f of plan.fpga) {
    // (an event-driven node's design, elaborated here from its sources, a new one for each engine: #8051)
    if (f.engine === 'event') {
      const d = designs[f.id];
      const pins = record ? [...new Set([...f.pins, ...eventOutputs(eventDesign(d), f.clock.port)])] : f.pins;
      fpga[f.id] = { design: () => eventDesign(d), pins, board: f.board ? { assignments: f.board.assignments, res: f.board.res } : null };
      continue;
    }
    const n = netlists[f.id];
    const pins = record ? recordedPins(n.json, n.top, f.pins, f.clock.port) : f.pins;
    try { fpga[f.id] = compiledNodeModel(n.json, { top: n.top, clock: f.clock.port, pins, board: f.board ?? null }); } catch (e) { return { error: `${f.id}: ${e.message}` }; }
  }
  const psFns = {};   // (a PS node's function in the PL, #9246)
  for (const q of (plan.ps ?? []).filter(x => x.pl?.fn)) {
    try { psFns[q.id] = compiledNodeModel(netlists[q.id].json, { top: netlists[q.id].top, clock: 'clk' }); } catch (e) { return { error: `${q.node}: its PL function ${q.pl.fn.name} does not compile: ${e.message}` }; }
  }
  // (a Simulate run's MicroPython programs' variables watched, #7070: a Pico's hooked for it, core/bench-sim-rp2040.js)
  if (record && firmware) firmware = Object.fromEntries(Object.entries(firmware).map(([id, f]) => [id, f?.vars?.length && /\.py$/i.test(String(f.name ?? '')) ? { ...f, watch: true } : f]));
  try { return { plan, regmaps, ...buildSystem(sys, plan, { fpga, psFns, firmware, real, clock }) }; } catch (e) { return { error: e.message }; }
}

// an event-driven node's every output bit but its clock ('led[3]'), as recordedPins' (#6651)
const eventOutputs = (d, clock) => d.top.ports.filter(p => p.dir !== 'in' && p.name !== clock).flatMap(p => (p.sig.t.w === 1 ? [p.name] : Array.from({ length: p.sig.t.w }, (_, i) => `${p.name}[${i}]`)));

/** The engines of the System `sys` loaded here (avr8js for an Arduino; rp2040js and MicroPython's or CircuitPython's
 *  firmware for a Pico, #5494, #5697; an ESP32's MicroPython, #5495; a Zynq PS's Worker, #4689): each node kind's `load`
 *  (core/bench-kinds.js, #6197); `esp32`: an ESP32's back end forced ('worker', 'jspi', #5658), else the one it has here. */
// (SystemVerilog's interfaces' flattening too, loaded lazily (#8034): awaited before the FPGA nodes are compiled, so the
// System worker never compiles before its background load ends, #8075)
export const loadEngines = async (sys, opts) => { await loadInterfaces(); return loadKinds(sys, opts); };

/** A run's nodes' resources freed (an ESP32's Worker), the run over. */
export function disposeSystem(run) { for (const n of run?.sim?.nodes?.values() ?? []) n.dispose?.(); }

/** The System ready to run here: systemInputs, then systemFromInputs (`opts.record`: a Simulate run's, its FPGA nodes'
 *  every output watched, #6651; `opts.real(board)`: a real board's channel, opened, core/bench-real.js, #9248). */
export async function prepareSystem(sys, opts) {
  const inputs = await systemInputs(sys, opts);
  if (inputs.error) return inputs;
  try { await loadEngines(inputs.system); } catch (e) { return { error: e.message }; }
  const o = { record: !!opts?.record, clock: opts?.clock ?? null };
  const said = run => (run.error ? run : Object.assign(run, { notes: inputs.notes }));   // (its inputs' warnings)
  if (!inputs.plan.real.length) return said(systemFromInputs(inputs.system, inputs, o));
  // (its real boards' ports, #9248: opened last, the bench ready for what they send)
  let real;
  try { real = await openReal(inputs.plan.real, opts.real); } catch (e) { return { error: e.message }; }
  const run = systemFromInputs(inputs.system, inputs, { ...o, real });
  if (run.error) for (const c of Object.values(real)) c.close();
  return said(run);
}

/** A terminal's caption: its id and its UART's baud and frame (`u`: its interface); an MQTT broker's; a Pico's REPL
 *  (`<id>.repl`) its USB's, its firmware's (`sys`: the System, #5697); a board's USB serial port (`<id>.usb`) its UART's, #5885. */
export function termCaption(id, u, sys = null) {
  // (a board's USB serial port, #5885)
  if (isUsbTerminal(id)) { const n = sys?.nodes?.find(x => x.id === id.slice(0, -4)), p = n && usbSerialOf(sys, n); if (p) return usbCaption(p); const cdc = mcuBoard(n?.board)?.usbCdc; if (cdc) return usbCdcCaption(n.id, cdc); }
  if (u?.kind === 'mqtt' && !/\.repl$/.test(id)) return `${id} · MQTT broker`;
  if (!/\.repl$/.test(id)) return `${id} · ${u?.baud ?? 9600} ${u?.frame ?? '8N1'}`;
  const node = id.slice(0, -5), runtime = sys?.nodes?.find(n => n.id === node)?.runtime;
  return `${node} · ${RUNTIME_NAMES[runtime || 'micropython'] ?? runtime} REPL (USB)`;
}

/** Bytes as a terminal shows them: the printable characters, CR LF and tab as they are, the others as \xNN. */
export const bytesText = bytes => bytes.map(({ byte: b }) => (b >= 0x20 && b < 0x7f) || b === 10 || b === 13 || b === 9 ? String.fromCharCode(b) : `\\x${b.toString(16).padStart(2, '0')}`).join('');

/**
 * What a run said: { now, traffic: [{ wire, link, from, to, baud, frame, bytes }], terminals: { id: text }, circuits:
 * { id: { lamp: { on, times } } } (#5215), warnings, errors, lines } (lines: the console's, a wire's bytes as its text).
 * `since` (core/bench-report-delta.js reportState, #6247: the System's host's reports one after another): what is new
 * since the last alone, a UART wire's bytes (its frame under way in `tail`, its count in `total`, `reset` when it starts
 * again), a terminal's text added ({ id: { text, reset } }), and the lines count a wire's bytes without their text.
 */
export function systemReport({ sim, wires, terminals, regmaps = {} }, { since = null } = {}) {
  // (an MQTT link's wires: their messages are its broker's traffic, #5500)
  const traffic = linkTraffic(sim, { frames: wireFrames(wires), since: since?.links }).map((t, i) => ({ wire: t.link, link: wires[i].link, from: wires[i].from, to: wires[i].to, baud: wires[i].baud ?? null, frame: wires[i].frame ?? null, kind: t.kind, bytes: t.bytes, decoded: t.warnings, changes: t.changes, ...(since && t.kind === 'uart' ? { tail: t.tail, total: t.total, reset: t.reset } : {}), mqtt: wires[i].kind === 'mqtt' })).filter(t => !t.mqtt).map(({ mqtt, ...t }) => t);
  // (each node's engine now, behind the contract, #6189)
  const engines = [...sim.nodes].map(([id, a]) => [id, engineOf(a)]);
  const brokers = engines.filter(([, a]) => a instanceof BrokerNode), parts = engines.filter(([, a]) => a instanceof CircuitNode);
  // (an SPI link's transfers, from its four wires, #5214)
  const spi = spiTraffic(sim, wires), i2c = i2cTraffic(sim, wires);
  // (a link to an FPGA node made from a register map: its accesses, #5288)
  const regs = regTraffic(sim, wires, regmaps, spi, i2c);
  const warnings = [...sim.messages('warning'), ...traffic.flatMap(t => t.decoded), ...spi.flatMap(s => s.decoded), ...i2c.flatMap(s => s.decoded), ...regs.flatMap(r => r.warnings)];
  const errors = sim.messages('error');
  // (the stimulus's assertions in the order they were checked, #6555: core/bench-expect.js; those that did not hold are
  // errors too, the run's)
  const asserts = sim.log.filter(m => m.node === 'stimulus' && (m.kind === 'assert' || m.kind === 'error')).map(m => ({ ok: m.kind === 'assert', text: `stimulus: ${m.text}` }));
  const term = since ? Object.fromEntries(Object.entries(termsSince(terminals, since)).map(([id, x]) => [id, { text: bytesText(x.bytes), reset: x.reset }]))
    : Object.fromEntries([...terminals].map(([id, n]) => [id, bytesText(n.received)]));
  const lines = [`Simulate Bench: ${runTimeText(sim.now)} simulated${sim.finished ? `, stopped by ${sim.finished.node} (${sim.finished.why})` : ''}.`];
  // (a circuit node's wires' latency, its SPI parts', #5384)
  for (const said of new Set(wires.map(w => w.said).filter(Boolean))) lines.push(`circuit ${said}`);
  for (const t of traffic) {
    if (t.kind !== 'uart') { lines.push(`${t.wire} (${t.from} → ${t.to}): ${t.changes} change(s)`); continue; }
    if (since) { lines.push(`${t.wire} (${t.from} → ${t.to}, ${t.baud} ${t.frame}): ${t.total} byte(s)`); continue; }
    lines.push(`${t.wire} (${t.from} → ${t.to}, ${t.baud} ${t.frame}): ${t.bytes.length} byte(s)${t.bytes.length ? `, the first at ${usText(t.bytes[0].t)}: ${JSON.stringify(bytesText(t.bytes))}` : ''}`);
  }
  for (const s of spi) lines.push(`${s.link} (SPI ${s.from} → ${s.to}, ${s.hz} Hz mode ${s.mode}): ${s.transfers.length} transfer(s)${s.transfers.length ? `: MOSI ${s.transfers.slice(0, 16).map(x => hexByte(x.mosi)).join(' ')}; MISO ${s.transfers.slice(0, 16).map(x => hexByte(x.miso)).join(' ')}` : ''}`);
  for (const s of i2c) lines.push(`${s.link} (I²C ${s.from} → ${s.to}, ${s.hz} Hz): ${s.transfers.length} transfer(s)${s.transfers.length ? `: ${s.transfers.slice(0, 16).map(i2cText).join('; ')}` : ''}`);
  for (const r of regs) lines.push(`${r.link} (registers of ${r.map}): ${r.accesses.length} access(es)${r.accesses.length ? `: ${r.accesses.slice(0, 16).map(a => a.text).join('; ')}` : ''}`);
  if (!since) for (const [id, text] of Object.entries(term)) if (!brokers.some(([b]) => b === id)) lines.push(`terminal ${id}: ${JSON.stringify(text)}`);
  // (an MQTT broker's traffic, #5500: each message, its time)
  const mqtt = Object.fromEntries(brokers.map(([id, b]) => [id, b.traffic.map(e => ({ t: e.t, client: e.client, dir: e.dir, ...e.message }))]));
  for (const [id, b] of brokers) lines.push(`broker ${id}: ${b.traffic.length} message(s)${b.traffic.length ? `: ${b.traffic.slice(0, 24).map(e => `${usText(e.t)} ${messageText(e)}`).join('; ')}` : ''}`, ...b.unheard().map(u => `broker ${id}: ${u.replace(/^MQTT: /, '')}`));   // (a filter nobody published to so far: said with the run, not warned at each step of it)
  // (a circuit node's lamps: lit now or not, the times each lit, #5215)
  const circuits = Object.fromEntries(parts.filter(([, a]) => a.lamps).map(([id, a]) => [id, a.lamps()]));
  // (its character LCDs' lines, #5330)
  for (const [id, a] of parts.filter(([, x]) => x.lcds)) for (const [k, s] of Object.entries(a.lcds())) lines.push(`circuit ${id}: ${k} ${s.on ? s.lines.map((l) => `|${l}|`).join('') : 'off'}`);
  // (its part packages' serial text displays, #6504)
  for (const [id, a] of parts.filter(([, x]) => x.serials)) for (const [k, o] of Object.entries(a.serials())) for (const [b, s] of Object.entries(o)) lines.push(`circuit ${id}: ${k}.${b} ${s.lines.map((l) => `|${l}|`).join('')}`);
  // (its graphic OLEDs', #5336)
  // (its buzzers, #5454: sounding, and at what)
  for (const [id, a] of parts.filter(([, x]) => x.buzzers)) for (const [k, s] of Object.entries(a.buzzers())) lines.push(`circuit ${id}: ${k} ${s.sounding ? `sounds at ${s.hz} Hz` : 'is silent'}`);
  // (its shields, #6321: the Multi-function Shield's display as one reads it)
  for (const [id, a] of parts.filter(([, x]) => x.shields)) for (const [k, s] of Object.entries(a.shields())) lines.push(`circuit ${id}: ${k} shows |${displayText(s.digits)}|`);
  // (its stepper motors, #5476: where their shafts are)
  for (const [id, a] of parts.filter(([, x]) => x.steppers)) for (const [k, s] of Object.entries(a.steppers())) lines.push(`circuit ${id}: ${k} at ${s.steps} half steps (${s.angle}°)`);
  // (its SD cards, #5477: their state, each block written and its first bytes' text)
  for (const [id, a] of parts.filter(([, x]) => x.sds)) for (const [k, s] of Object.entries(a.sds())) lines.push(`circuit ${id}: ${k} ${s.stage}${s.written.map((n) => `; block ${n}: ${sdText(a.sdBlock(k, n))}`).join('')}`);
  // (its ultrasonic sensors, #5456: the distance, the last echo)
  for (const [id, a] of parts.filter(([, x]) => x.sonars)) for (const [k, s] of Object.entries(a.sonars())) lines.push(`circuit ${id}: ${k} ${s.cm} cm, ${s.echo == null ? 'no echo yet' : `its last echo ${s.echo} µs`}`);
  // (its motion sensors, #5463: their OUT)
  for (const [id, a] of parts.filter(([, x]) => x.pirs)) for (const [k, s] of Object.entries(a.pirs())) lines.push(`circuit ${id}: ${k} ${s.out ? 'sees movement (OUT 1)' : s.blind ? 'blind (OUT 0)' : 'sees no movement (OUT 0)'}`);
  // (its temperature and humidity sensors, #5470: what they sense, their reads answered)
  for (const [id, a] of parts.filter(([, x]) => x.dhts)) for (const [k, s] of Object.entries(a.dhts())) lines.push(`circuit ${id}: ${k} ${s.temp} °C, ${s.hum} %, ${s.reads} read(s) answered`);
  // (its servos, #5347: where their arms are)
  for (const [id, a] of parts.filter(([, x]) => x.servos)) for (const [k, s] of Object.entries(a.servos())) lines.push(`circuit ${id}: ${k} at ${Math.round(s.angle)}°${s.width == null ? '' : `, its last pulse ${+s.width.toFixed(2)} ms`}`);
  // (its temperature sensors, #5342)
  for (const [id, a] of parts.filter(([, x]) => x.sensors)) for (const [k, s] of Object.entries(a.sensors())) lines.push(`circuit ${id}: ${k} ${s.temp.toFixed(1)} °C, OS ${s.os ? 'active' : 'inactive'}`);
  for (const [id, a] of parts.filter(([, x]) => x.oleds)) for (const [k, s] of Object.entries(a.oleds())) lines.push(`circuit ${id}: ${k} ${s.on ? `on, ${s.lit} pixel(s) lit` : 'off'}`);
  for (const [id, ls] of Object.entries(circuits)) lines.push(`circuit ${id}: ${Object.entries(ls).map(([k, l]) => `${k} ${l.on ? 'on' : 'off'}${l.times ? `, lit ${l.times} time(s)` : ', never lit'}`).join('; ') || 'no lamps'}`);
  // (an ESP32's back end, #5658: the same run on both)
  for (const [id, b] of Object.entries(esp32Engines(sim))) lines.push(esp32EngineText(id, b));
  // (a node whose firmware was still starting, its program not run yet, #8606: said, with its boot time)
  const starting = engines.map(([id, a]) => [id, a?.starting?.()]).filter(([, s]) => s).map(([node, s]) => ({ node, firmware: s.firmware, boot_ms: s.ms, text: startingText(node, s, sim.now) }));
  for (const s of starting) lines.push(s.text);
  // (a Zynq's program still waiting for its function in the PL, #9246)
  const waiting = engines.map(([id, a]) => [id, a?.waitedFor?.()]).filter(([, text]) => text).map(([id, text]) => `${id}: ${text}`);
  for (const w of [...warnings, ...waiting]) lines.push(`WARNING: ${w}`);
  for (const e of errors) if (!asserts.some(a => a.text === e)) lines.push(`ERROR: ${e}`);
  for (const a of asserts) lines.push(`${a.ok ? '' : 'ERROR: '}${a.text}`);
  // (each processor's registers now, #6558: Simulate's when its run stops)
  const registers = Object.fromEntries([...sim.nodes].map(([id, a]) => [id, engineOf(a)?.registers?.()]).filter(([, r]) => r));
  // (the stopped processor's call stack and memory, #6609: the debugger's panels; none at a trigger's stop, #5497)
  const debug = sim.stopped?.node ? { node: sim.stopped.node, ...engineOf(sim.nodes.get(sim.stopped.node))?.debugState?.() } : null;
  return { now: sim.now, traffic, spi, i2c, regs, terminals: term, circuits, ...(brokers.length ? { mqtt } : {}), registers, ...(debug ? { debug } : {}), starting, waiting, warnings, errors, asserts, lines };
}

const hexByte = b => b.toString(16).toUpperCase().padStart(2, '0');
// an I²C transfer as the console says it: W 42: 05 (the address, its bytes; NACK where one was not acknowledged)
const i2cText = x => `${x.read ? 'R' : 'W'} ${hexByte(x.addr)}${x.ack ? '' : ' NACK'}${x.data.length ? `: ${x.data.map(d => `${hexByte(d.byte)}${d.ack ? '' : ' NACK'}`).join(' ')}` : ''}`;
// each SPI link's transfers (its wires `<link>_sck`…): [{ link, from, to, hz, mode, transfers, decoded }]
function spiTraffic(sim, wires) {
  const out = [];
  for (const link of new Set(wires.filter(w => w.kind === 'spi').map(w => w.link))) {
    const ws = Object.fromEntries(wires.filter(w => w.link === link).map(w => [w.line, w]));
    const sent = k => (ws[k] ? sim.links.get(ws[k].name).sent : null);
    const r = decodeSpi({ sck: sent('sck'), mosi: sent('mosi'), miso: sent('miso'), ss: sent('ss') }, { mode: ws.sck.mode });
    out.push({ link, from: ws.sck.from.split('.')[0], to: ws.sck.to.split('.')[0], hz: ws.sck.hz, mode: ws.sck.mode, transfers: r.transfers, decoded: spiWarnings(link, { hz: r.hz, declared: ws.sck.hz }) });
  }
  return out;
}

// each I²C link's transfers (its wires `<link>_scl`, `<link>_sda`, `<link>_sda_back`, SDA both ends'): [{ link, from, to,
// hz, transfers, decoded }]
function i2cTraffic(sim, wires) {
  const out = [];
  for (const link of new Set(wires.filter(w => w.kind === 'i2c').map(w => w.link))) {
    const ws = Object.fromEntries(wires.filter(w => w.link === link).map(w => [w.line, w]));
    const sent = k => (ws[k] ? sim.links.get(ws[k].name).sent : []);
    const r = decodeI2c({ scl: sent('scl'), sda: wiredAnd(sent('sda'), sent('sda_back')) });
    const w = ws.scl ?? ws.sda;
    out.push({ link, from: w.from.split('.')[0], to: w.to.split('.')[0], hz: w.hz, transfers: r.transfers, decoded: i2cWarnings(link, { hz: r.hz, declared: w.hz, transfers: r.transfers }) });
  }
  return out;
}

// each SPI or I²C link whose peripheral is an FPGA node made from a register map: its accesses ([{ link, map, accesses:
// [{ t, op, reg, value, partial, text }], warnings }])
function regTraffic(sim, wires, regmaps, spi, i2c) {
  const out = [];
  for (const s of [...spi.map(x => ({ ...x, kind: 'spi' })), ...i2c.map(x => ({ ...x, kind: 'i2c' }))]) {
    const m = regmaps[s.to];
    if (!m || m.bus !== s.kind) continue;
    const ss = s.kind === 'spi' ? sim.links.get(wires.find(w => w.link === s.link && w.line === 'ss')?.name)?.sent ?? null : null;
    const r = regAccesses(m, s.kind === 'spi' ? { spi: s.transfers, ss } : { i2c: s.transfers });
    out.push({ link: s.link, map: m.name, accesses: r.accesses.map(a => ({ ...a, text: accessText(m, a) })), warnings: r.warnings.map(w => `${s.link}: ${w}`) });
  }
  return out;
}
