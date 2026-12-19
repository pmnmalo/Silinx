// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Implement in… (#7196, the project model #7189's phase 8): a chip of the bench (a module of the project, `module:<name>`)
// moved into a device of the bench, an FPGA or a microcontroller. Its module is then the device's (its source in the
// device's folder, a drawing's code in the device's language); its pins' bench wires become the device's pins: an FPGA's
// constraints get each port on the package pin of the board's pin its net reaches (a pin wired to none of the board's
// pins refused, named); a microcontroller's pins are its program's to use. A source the device cannot take is refused
// (drawings everywhere; hand-written VHDL / Verilog an FPGA; C / C++, never a chip of the bench, #7194). The device's top
// is not changed: the user instantiates the module in it. Here the plan, one for the interface and the MCP. Isomorphic.
import { partDef, partPins } from './circuit-parts.js';
import { circuitNets } from './circuit-net.js';
import { partNodeKind } from './bench-doc.js';
import { boardPinLocs } from './bench-constraints.js';

/** What each kind of device takes, by the chip's source (`drawing` a drawing's module, `hdl` a hand-written VHDL or
 *  Verilog module): the devices' kinds. */
export const IMPLEMENT_IN = Object.freeze({ drawing: ['fpga', 'mcu'], hdl: ['fpga'] });
const KIND_NAMES = { fpga: 'an FPGA', mcu: 'a microcontroller' };
const SOURCE_NAMES = { drawing: 'a drawing\'s module', hdl: 'a hand-written VHDL or Verilog module' };

// a module part's pin's port as a constraints file names it: the port, a vector's bit port<bit>
const portOf = (q) => (q.bit == null ? q.port : `${q.port}<${q.bit}>`);
const idOf = (p) => String(p.label || p.id);

/** The devices of the bench `m` a chip may be implemented in: [{ id (its node's), part, kind, board }]. */
export function benchDevices(m) {
  return m.parts.map((p) => ({ p, kind: partNodeKind(p, partDef(p.type)) })).filter((x) => IMPLEMENT_IN.drawing.includes(x.kind))
    .map(({ p, kind }) => ({ id: idOf(p), part: p.id, kind, board: partDef(p.type)?.board ?? null }));
}

/**
 * The plan of the chip `chip` (its part's id) of the bench `m` (normalized) implemented in the device `device` (its node's
 * id, or its part's): { module, device: { id, part, kind, board }, pins ({ port: package pin }, an FPGA's), model (the
 * bench without the chip and the wires on its pins), wires (their ids) }, or { error }. `source`: 'drawing' | 'hdl'.
 */
export function implementInPlan(m, chip, device, { source }) {
  const c = m.parts.find((p) => p.id === chip || String(p.label ?? '') === chip);
  if (!c || !/^module:/.test(c.type)) return { error: `${chip}: no virtual chip of a module of the project on the bench` };
  const d = partDef(c.type);
  if (!d) return { error: `${chip}: no part '${c.type}' in the library` };
  const devs = benchDevices(m), dev = devs.find((x) => x.id === device || x.part === device);
  if (!dev) return { error: `${device}: no device on the bench (${devs.map((x) => x.id).join(', ') || 'none'})` };
  if (!(IMPLEMENT_IN[source] ?? []).includes(dev.kind)) return { error: `${c.id} (${d.module}): ${SOURCE_NAMES[source] ?? source} cannot be implemented in ${KIND_NAMES[dev.kind]} (${dev.id})` };
  const pins = {};
  // (a device that takes HDL, an FPGA: each pin's net, the board's pin on it, its package pin)
  if (IMPLEMENT_IN.hdl.includes(dev.kind)) {
    const { nets, pinNet } = circuitNets(m), locs = boardPinLocs(dev.board, { io: true }), none = [];
    for (const q of d.pins) {
      const net = nets[pinNet.get(`${c.id}.${q.n}`)];
      const at = net?.pins.find((x) => x.part === dev.part && locs.has(String(x.name).toUpperCase()));
      if (at) pins[portOf(q)] = locs.get(String(at.name).toUpperCase());
      else none.push(q.name);
    }
    if (none.length) return { error: `${c.id} (${d.module}): ${none.join(', ')} ${none.length > 1 ? 'reach' : 'reaches'} no pin of ${dev.id}: wire each to one of its pins first` };
  }
  // (the chip and the wires that end on its pins left out)
  const at = new Set(partPins(c).map((q) => `${q.x},${q.y}`));
  const gone = m.wires.filter((w) => [w.points[0], w.points.at(-1)].some(([x, y]) => at.has(`${x},${y}`))).map((w) => w.id);
  const model = { ...m, parts: m.parts.filter((p) => p !== c), wires: m.wires.filter((w) => !gone.includes(w.id)) };
  return { module: d.module, file: typeof d.fromModule === 'string' ? d.fromModule : null, device: dev, pins, model, wires: gone };
}
