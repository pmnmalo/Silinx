// A circuit placed as a chip of another circuit, run by the circuit simulation itself (#7195, the project model #7189's
// phase 7): its generated module's ports are its switches, buttons and clocks (its inputs) and its lamps (its outputs);
// the chip's input pins' levels set its inputs, its lamps lit drive its output pins. Its own chips run by the same
// runner (a sub-circuit's sub-circuits, to any depth); a circuit holding itself through others is refused by its Check
// (core/circuit-check.js circuitCycle) and never run here. No generated HDL needed. Isomorphic module.
import { normalizeCircuit, circuitPorts } from './circuit.js';
import { circuitErrors } from './circuit-check.js';
import { createCircuitSim } from './circuit-sim.js';
import { setCircuitChips } from './circuit-live-model.js';

const lc = (s) => String(s).toLowerCase();

/**
 * The circuit `model` (its JSON's object) as a live model, as core/circuit-live-model.js's chips: run(inputs) →
 * outputs ({ port: level }, the ports in lower case), or { reason } (a circuit with errors, or one holding a circuit
 * that holds it: `holding`, the circuits' names of the chips being made). `runner`: its own chips' runners.
 */
export function circuitChipModel(model, runner = null, holding = []) {
  let m;
  try { m = normalizeCircuit(model); } catch (e) { return { reason: e.message }; }
  if (holding.includes(lc(m.name))) return { reason: `${m.name} holds itself` };
  const errs = circuitErrors(m);
  if (errs.length) return { reason: errs[0].message };
  const inner = runner && ((name) => runner(name, [...holding, lc(m.name)]));
  let sim;
  try { sim = createCircuitSim(m, { runner: inner }); } catch (e) { return { reason: e.message }; }
  const { inputs, outputs } = circuitPorts(m);
  sim.run();
  return {
    run(levels) {
      for (const x of inputs) {
        const on = levels[lc(x.name)] === '1';
        if (sim.inputs()[x.part] !== undefined && [sim.inputs()[x.part]].flat()[x.index] !== on) sim.set(x.part, on, x.index);
      }
      sim.run();
      const lit = sim.leds(), out = {};
      for (const x of outputs) {
        const s = [lit[x.part]].flat()[x.index];
        out[lc(x.name)] = s === 'on' ? '1' : s === 'x' ? 'X' : '0';
      }
      return out;
    },
    stopped: () => null,
  };
}

// (the circuits' chips' runners, core/circuit-live-model.js withDrawingModels: this model, once the circuit simulation loads)
setCircuitChips(circuitChipModel);
