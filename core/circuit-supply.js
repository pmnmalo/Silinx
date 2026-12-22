// An IC's supply pins (#9236, docs/CIRCUITS.md): one VCC and one GND, or more: a level shifter's second supply (the
// 4009's and 4504's VCC beside their VDD). The IC works while every VCC of it is on the supply's + (1) and every GND on
// its − (0): the same condition in Try it (core/circuit-sim.js), Check Circuit and the HDL (core/circuit-hdl-ics.js,
// core/circuit-hdl-core.js, core/circuit-digital.js). Isomorphic module.

/** An IC's supply pins: { vcc: [its VCC pins], gnd: [its GND pins] }. */
export const supplyPinsOf = (d) => ({ vcc: d.pins.filter((p) => p.dir === 'vcc'), gnd: d.pins.filter((p) => p.dir === 'gnd') });

/**
 * The conditions that an IC is powered, its supply's ports named by `port(pin)`: `vhdl` and `verilog` its simulation
 * model's; `vhdlOut` and `verilogOut` what its digital model ANDs each output with.
 */
export function poweredHdl(d, port) {
  const { vcc, gnd } = supplyPinsOf(d), V = vcc.map(port), G = gnd.map(port);
  return { vhdl: [...V.map((v) => `${v} = '1'`), ...G.map((g) => `${g} = '0'`)].join(' and '),
    verilog: [...V.map((v) => `(${v} === 1'b1)`), ...G.map((g) => `(${g} === 1'b0)`)].join(' && '),
    vhdlOut: [...V, ...G.map((g) => `not ${g}`)].join(' and '), verilogOut: [...V, ...G.map((g) => `~${g}`)].join(' & ') };
}
