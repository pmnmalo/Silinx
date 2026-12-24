// Silinx toolchain - the DSP48A1s instantiated in a Spartan-6 design (#10414), as the device takes them. Yosys gives an
// instantiated one every input, an open one at 0, and only the parameters the source gives; an inferred one has all its
// registers' and no cascade. PCIN and CARRYIN have no wire from the logic, nor from a constant: only the DSP48A1 below
// drives them, by its PCOUT and CARRYOUT, which go nowhere else. Those wires' bits are not measured, so the cascade is
// refused (#10487).
//
//   lowerDspsS6(text) -> the netlist's text (before Map) with the registers left out at Xilinx's defaults and no net on a
//     PCIN or a CARRYIN at a constant (the same text when there is nothing to change)
//   dspProblemsS6(nl) -> what Place & Route cannot do, [{ text, cascade: whether the device could }]   (nl: netlist.js's)

/** The registers of a DSP48A1 the source leaves out: Xilinx's defaults (core/compiled-prims-s6.js's, the simulator's). */
export const DSP_REG_DEFAULTS = { A0REG: 0, A1REG: 1, B0REG: 0, B1REG: 1, CARRYINREG: 1, CARRYOUTREG: 1, CREG: 1, DREG: 1, MREG: 1, OPMODEREG: 1, PREG: 1 };
const CASCADES = [['PCIN', 'PCOUT'], ['CARRYIN', 'CARRYOUT']];
const isDsp = c => c.type === 'DSP48A1';

export function lowerDspsS6(text) {
  if (!text.includes('DSP48A1')) return text;
  const j = JSON.parse(text);
  let changed = false;
  for (const m of Object.values(j.modules)) {
    for (const c of Object.values(m.cells || {})) {
      if (!isDsp(c)) continue;
      for (const [k, v] of Object.entries(DSP_REG_DEFAULTS)) {
        if (c.parameters?.[k] !== undefined) continue;
        c.parameters = { ...c.parameters, [k]: v.toString(2).padStart(32, '0') };
        changed = true;
      }
      for (const [pin] of CASCADES) {
        if (!c.connections[pin]?.every(b => typeof b === 'string')) continue;
        delete c.connections[pin];
        if (c.port_directions) delete c.port_directions[pin];
        changed = true;
      }
    }
  }
  return changed ? JSON.stringify(j) : text;
}

/** What the DSP48A1s of the netlist lowered above ask for that no bitstream of the toolchain has: one a cell. */
export function dspProblemsS6(nl) {
  const out = [], name = c => `${c.name} (DSP48A1)`;
  const pinsOf = (c, pin) => Object.entries(c.pins).filter(([p]) => p.replace(/<\d+>$/, '') === pin);
  const constant = (c, pin) => nl.nets[c.pins[pin]]?.const ?? null;   // (0, 1, or null: a signal)
  for (const c of nl.cells) {
    if (!isDsp(c)) continue;
    const say = (text, cascade = false) => { out.push({ text: `${name(c)}: ${text}`, cascade }); };
    const driven = CASCADES.map(([pin, from]) => ({ pin, from, nets: pinsOf(c, pin) })).find(x => x.nets.length);
    if (driven) {
      const below = driven.nets.map(([, n]) => nl.nets[n].driver).find(d => d && isDsp(nl.cells[d.cell]) && d.pin.replace(/<\d+>$/, '') === driven.from);
      const use = driven.pin === 'PCIN' ? 'C' : 'OPMODE(5), with CARRYINSEL OPMODE5,';
      if (below) say(`the cascade from ${nl.cells[below.cell].name}, ${driven.from} to ${driven.pin}, is not implemented: use ${use} in place of ${driven.pin}`, true);
      else say(`only another DSP48A1 can drive its ${driven.pin}, the logic has no wire to it: use ${use} in place of ${driven.pin}`);
      continue;
    }
    // (an operation that reads a cascade input with nothing on it: the wire of the DSP48A1 below, whatever that one does)
    if (constant(c, 'OPMODE<2>') === 1 && constant(c, 'OPMODE<3>') === 0) { say('its OPMODE(3:2) = 01 adds PCIN, which nothing drives: OPMODE(3:2) = 00 adds 0'); continue; }
    if (/^CARRYIN\s*$/.test(c.params.CARRYINSEL ?? '')) { say('its CARRYINSEL = CARRYIN takes CARRYIN, which nothing drives: use OPMODE(5), with CARRYINSEL OPMODE5'); continue; }
    const other = { PCOUT: 'use P', CARRYOUT: 'use CARRYOUTF', BCOUT: 'use B' };
    for (const [pin, use] of Object.entries(other)) {
      if (!pinsOf(c, pin).some(([, n]) => nl.nets[n].port || nl.nets[n].loads.some(l => !isDsp(nl.cells[l.cell])))) continue;
      say(`its ${pin} reaches another DSP48A1 only, not the logic: ${use}`);
      break;
    }
  }
  return out;
}
