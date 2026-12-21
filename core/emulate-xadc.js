// Silinx - the Board Emulator's analog inputs (#5385, the analog and digital roadmap #5387): a design's XADC instances
// (its 7-series model, packages/silinx-hdl/src/unisim-xc7.js) and the values of their analog inputs, set as the board's
// would be: the die temperature (°C), VP / VN and VAUX0..15 (V, 0 to 1 V: a potentiometer on the board's analog header, a
// Basys 3's JXADC). The model's signals forced (temp_mc, vp_mv, vaux<k>_mv), as `simulate`'s forces of the MCP server can.
// On the compiled engine (#9252: core/compiled-prims-xadc.js) its values are registers of the netlist a run sets
// (CompiledSim.poke): xadcNets.
//
// Isomorphic ES module (browser + Node), no DOM.
import * as V from './values.js';

export const XADC_TEMP = { min: -40, max: 125, default: 25 };
const XADC_VOLTS = { min: 0, max: 1 };

/** A design's XADC instances: [{ path (its instance's, as the Watch box says it), temp, vp, vaux: [16 signals] }]. */
export function xadcInputs(design) {
  const by = new Map();
  for (const s of design.signals || []) {
    const m = /^(?:(.*)[./])?(temp_mc|vp_mv|vaux(\d+)_mv)$/.exec(s.path || s.name);
    if (!m) continue;
    const key = m[1] ?? '';
    if (!by.has(key)) by.set(key, { path: key, temp: null, vp: null, vaux: [] });
    const x = by.get(key);
    if (m[2] === 'temp_mc') x.temp = s; else if (m[2] === 'vp_mv') x.vp = s; else x.vaux[Number(m[3])] = s;
  }
  return [...by.values()].filter((x) => x.temp && x.vp && x.vaux.filter(Boolean).length === 16);
}

/** A compiled model's XADC instances (#9252): [{ path (its instance's path in the netlist, below the top: `adc`), temp,
 *  vp, vaux: [16 nets] }], each a net's name of the registers a run sets (model.pokes). */
export function xadcNets(model) {
  const by = new Map();
  for (const name of model.pokes?.keys() ?? []) {
    const m = /^(?:(.*)\.)?(temp_mc|vp_mv|vaux(\d+)_mv)$/.exec(name);
    if (!m) continue;
    const key = m[1] ?? '';
    if (!by.has(key)) by.set(key, { path: key, temp: null, vp: null, vaux: [] });
    const x = by.get(key);
    if (m[2] === 'temp_mc') x.temp = name; else if (m[2] === 'vp_mv') x.vp = name; else x.vaux[Number(m[3])] = name;
  }
  return [...by.values()].filter((x) => x.temp && x.vp && x.vaux.filter(Boolean).length === 16);
}

/** An XADC's input set now: `what` 'temp' (°C) or 'vp' or 'vaux<k>' (V), in its range; force(sig, value) the engine's. */
export function setXadcInput(x, what, value, force) {
  const n = Number(value);
  if (what === 'temp') {
    if (!Number.isFinite(n) || n < XADC_TEMP.min || n > XADC_TEMP.max) throw new Error(`the die temperature: from ${XADC_TEMP.min} to ${XADC_TEMP.max} °C`);
    return force(x.temp, V.fromInt(BigInt(Math.round(n * 1000)), 32));
  }
  const m = /^vaux(\d+)$/.exec(what);
  const sig = what === 'vp' ? x.vp : m && Number(m[1]) < 16 ? x.vaux[Number(m[1])] : null;
  if (!sig) throw new Error(`no XADC input '${what}' (temp, vp, vaux0 to vaux15)`);
  if (!Number.isFinite(n) || n < XADC_VOLTS.min || n > XADC_VOLTS.max) throw new Error(`${what}: from ${XADC_VOLTS.min} to ${XADC_VOLTS.max} V`);
  return force(sig, V.fromInt(BigInt(Math.round(n * 1000)), 32));
}

/**
 * A board's analog header on its FPGA's XADC (#9268, core/bench-analog.js fpgaAdc: { <package pin>: { ch, side } }): each
 * pin's voltage as a circuit sets it; set(pin, volts) gives the VAUX channel it moves and that channel's VAUXP − VAUXN
 * (a free side at 0 V), held to the XADC's unipolar range (0 to 1 V: below reads 000h, above FFFh), or null (no pin of it).
 */
export class XadcHeader {
  constructor(adc = {}) {
    this.adc = adc;
    this.volts = new Map();
  }

  /** Its package pins. */
  get pins() { return Object.keys(this.adc); }

  /** The pins of an input ('vaux6') a circuit's cable sets (its voltage given since the run's start), [] none. */
  wired(what) { return this.pins.filter((k) => `vaux${this.adc[k].ch}` === what && this.volts.has(k)); }

  set(pin, volts) {
    const a = this.adc[pin];
    if (!a) return null;
    this.volts.set(pin, Number.isFinite(volts) ? volts : 0);   // (a floating pin at 0 V)
    const side = (s) => this.volts.get(this.pins.find((k) => this.adc[k].ch === a.ch && this.adc[k].side === s)) ?? 0;
    return { what: `vaux${a.ch}`, volts: Math.min(Math.max(side('p') - side('n'), XADC_VOLTS.min), XADC_VOLTS.max) };
  }
}
