// Silinx toolchain - how many outputs of a Cyclone V PLL nextpnr-mistral routes, by the pin its reference comes from (#9614).
// Each output used takes a counter of the PLL that reaches a global clock multiplexer: on the 5CSEBA6's and the 5CSEMA5's die
// (the sx120f) four of the PLLs at the chip's left side have, eight of the one at its bottom right corner; on the 5CEBA4's (the
// e50f) eight of every one; and a pin reaches some PLLs only. Quartus Prime takes nine (the ninth, and more from the other pins,
// on regional clocks and on links nextpnr-mistral has not). Measured, a design built from each pin with the outputs below and with
// one more (nextpnr-mistral 0.2.0, the last two parts 0.4.0); a part or a pin not here is left to nextpnr-mistral to judge.
import { portBitName } from './nextpnr-ports.js';

const PIN_OUTPUTS = {
  '5CSEBA6U23I7': { V11: 4, V12: 4, E11: 4, D12: 4, Y13: 8, Y15: 8, W21: 8, Y24: 8 },
  '5CSEMA5F31C6': { AF14: 4, K14: 4, AA16: 8, Y26: 8 },
  '5CEBA4F23C7': { M9: 8, H13: 8, E10: 8, V15: 8 },
};

/** The most outputs of a PLL the Silinx toolchain routes from a pin ('PIN_V11', 'V11') of a part (as Quartus names it), or null. */
export const pllPinOutputs = (model, pin) => PIN_OUTPUTS[model]?.[String(pin || '').toUpperCase().replace(/^PIN_/, '')] ?? null;

/** The clock pins of a board that take a PLL's reference: [{ port, pin, outputs }], its main clock first; a device's model and
 *  its board's description (resources). */
export const boardPllClocks = (model, board) => (board?.resources || []).filter(r => r.group === 'Clock')
  .map(r => ({ port: r.name, pin: r.pins?.[0], outputs: pllPinOutputs(model, r.pins?.[0]) })).filter(c => c.outputs);

/**
 * The PLLs of a synthesized netlist (Yosys's JSON) with more outputs used than the toolchain routes from their pins: a message
 * each. pins: the QSF's assignments by port bit ({ clk: { loc: 'PIN_V11' } }).
 */
export function pllOutputErrors(netlist, top, model, pins) {
  if (!PIN_OUTPUTS[model]) return [];
  const m = JSON.parse(netlist).modules?.[top], cells = Object.entries(m?.cells || {}), out = [];
  const plls = cells.filter(([, c]) => c.type === 'altera_pll');
  if (!plls.length) return out;
  const ports = new Map(), through = new Map(), used = new Set();
  for (const [n, p] of Object.entries(m.ports || {})) p.bits.forEach((b, i) => { if (p.direction === 'output') used.add(b); else ports.set(b, portBitName(n, p, i)); });
  for (const [, c] of cells) {
    const { PAD, O, A, Q } = c.connections || {};
    if (c.type === 'MISTRAL_IB') through.set(O?.[0], PAD?.[0]);
    if (c.type === 'MISTRAL_CLKBUF') through.set(Q?.[0], A?.[0]);
    if (c.type !== 'altera_pll') for (const bits of Object.values(c.connections || {})) for (const b of bits) used.add(b);
  }
  for (const [name, c] of plls) {
    let b = c.connections?.refclk?.[0];
    for (let k = 0; k < 4 && !ports.has(b) && through.has(b); k++) b = through.get(b);   // (the pin's input buffer, a clock buffer)
    const port = ports.get(b), loc = pins?.[port]?.loc, most = pllPinOutputs(model, loc);
    const n = (c.connections?.outclk || []).filter(x => typeof x === 'number' && used.has(x)).length;
    if (most && n > most) out.push(`the PLL ${name}: ${n} of its outputs are used, and from its reference's pin ${loc} (${port}) the Silinx toolchain routes ${most} at most on the ${model}`);
  }
  return out;
}
