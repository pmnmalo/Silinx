// Silinx - the Gowin's routed design as Silinx's models of its cells take it (#4362): nextpnr-himbaechel-gowin's --write JSON
// names some cells and pins as the chip does, not as synth_gowin wrote them (packages/silinx-hdl/src/gowin-prims.js models
// those):
//   - a vector pin is a pin a bit (a block RAM's AD0 … AD13, a multiplier's A0 … A17): gathered again into the model's
//     vector, an open bit an unknown (an input) or a net of its own (an output), a vector with no bit connected left open
//     (its default);
//   - the block RAMs are SP, DP, SDP and ROM whatever their width: SPX9, DPX9B, SDPX9B and pROMX9 again when their BIT_WIDTH is
//     9, 18 or 36, else SP, DPB, SDPB and pROM (#10585);
//   - their data pins are the chip's 36, of which a port of 16 or 32 bits leaves every ninth out (its bit 8 is pin 9), and an SDP's or
//     a ROM's word of less than 32 bits is read from pin 18 on; such a ROM is read by port B;
//   - a single port of 32 or 36 bits is the chip's two ports: its byte enables AD2 and AD3 are port B's ADB0 and ADB1;
//   - cells that configure the chip and do nothing in the design (the GW5A's PINCFG, the GW1NZ's BANDGAP): left out;
//   - pins the chip has and the model has not, all of them tied to a constant or a copy of the model's own: the single-port
//     RAM's port B (its port A's), the distributed RAM's CE (1), an output buffer's BOTTOM_IO_PORT_A / B (0): left out.
//
// Isomorphic ES module (browser + Node), no DOM.
import { highestBit } from './compiled-helpers.js';
import { GOWIN_VHDL } from './gowin-prims.js';
import { vhdlModels } from './vhdl-models.js';

const text = (v) => (typeof v === 'string' ? v : new TextDecoder().decode(v));

// the models' ports: name -> Map(port -> its width, 0 a scalar), from their VHDL
let PORTS = null;
function ports() {
  if (PORTS) return PORTS;
  PORTS = new Map([...vhdlModels(GOWIN_VHDL)].map(([name, m]) => [name, m.ports]));
  return PORTS;
}

// a parameter as a number (Yosys's JSON: a string of its 32 bits, or a number)
const num = (v) => (typeof v === 'number' ? v : /^[01]+$/.test(String(v)) ? parseInt(v, 2) : Number(v));
const NO_BEHAVIOUR = new Set(['PINCFG', 'BANDGAP']);
const X9 = new Set([9, 18, 36]);
// a block RAM's kinds by its routed type: its model, of 8-bit units and of 9-bit ones, and its first width's parameter
const BSRAM = { SP: ['SP', 'SPX9', 'BIT_WIDTH'], DP: ['DPB', 'DPX9B', 'BIT_WIDTH_0'], SDP: ['SDPB', 'SDPX9B', 'BIT_WIDTH_0'], ROM: ['pROM', 'pROMX9', 'BIT_WIDTH'] };
// the width of the port each of its data pins is of
const WIDTH = { SP: () => 'BIT_WIDTH', ROM: () => 'BIT_WIDTH', DP: (p) => (p.endsWith('A') ? 'BIT_WIDTH_0' : 'BIT_WIDTH_1'), SDP: (p) => (p === 'DI' ? 'BIT_WIDTH_0' : 'BIT_WIDTH_1') };

// what a routed cell is as a model: its type, the routed name of a pin, and of a bit of a vector
function asModel({ type, parameters }) {
  const ram = BSRAM[type];
  if (!ram) return { type, pin: (p) => p, bit: (p, i) => `${p}${i}` };
  const width = (p) => num(parameters?.[WIDTH[type](p)]), portB = type === 'ROM' && width('DO') < 32;
  const pin = (p) => (type !== 'ROM' || p === 'DO' ? p : portB ? `${p}B` : p === 'AD' ? 'ADA' : p);
  const bit = (p, i) => {
    if (type === 'SP' && p === 'AD' && (i === 2 || i === 3) && width(p) >= 32) return `ADB${i - 2}`;
    if (!/^D[IO]/.test(p)) return `${pin(p)}${i}`;
    const w = width(p), at = i + (w === 16 || w === 32 ? i >> 3 : 0);
    return `${p}${(type === 'SDP' || type === 'ROM') && p === 'DO' && w < 32 ? (at + 18) % 36 : at}`;
  };
  return { type: ram[X9.has(num(parameters?.[ram[2]])) ? 1 : 0], pin, bit };
}

/** nextpnr-himbaechel-gowin's routed design (its JSON) with its cells as Silinx's models take them; returns the JSON's text. */
export function gowinRoutedCells(routedJson) {
  const j = JSON.parse(text(routedJson)), models = ports();
  for (const m of Object.values(j.modules || {})) {
    let next = Math.max(1, highestBit({ netnames: m.netnames })) + 1;
    for (const [name, c] of Object.entries(m.cells || {})) {
      if (NO_BEHAVIOUR.has(c.type)) { delete m.cells[name]; continue; }
      const { type, pin, bit } = asModel(c), model = models.get(type);
      if (!model) continue;
      if (c.type === 'ROM') delete c.parameters.BLK_SEL;   // (the packer's own: a pROM is always selected)
      c.type = type;
      const conns = {}, dirs = {};
      for (const [p, w] of model) {
        if (pin(p) in c.connections) { conns[p] = c.connections[pin(p)]; dirs[p] = c.port_directions?.[pin(p)] || 'input'; continue; }
        if (!w) continue;
        const bits = Array.from({ length: w }, (_, i) => c.connections[bit(p, i)]?.[0]);
        if (bits.every((b) => b === undefined)) continue;
        const out = c.port_directions?.[bit(p, bits.findIndex((b) => b !== undefined))] === 'output';
        conns[p] = bits.map((b) => (b !== undefined ? b : out ? next++ : 'x'));
        dirs[p] = out ? 'output' : 'input';
      }
      if (globalThis.process?.env?.GW_DEBUG) for (const k of Object.keys(c.connections)) if (!(k in conns) && !Object.keys(conns).some((p) => new RegExp(`^${p}\\d+$`).test(k)) && c.connections[k].length) console.log('DROP', type, k, c.connections[k].join(','));
      c.connections = conns;
      c.port_directions = dirs;
    }
  }
  return JSON.stringify(j);
}
