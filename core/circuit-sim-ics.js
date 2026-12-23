// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An IC's outputs in a circuit's live simulation (core/circuit-sim.js), from its inputs' levels: its switches (#9237), its
// gates, and its sequential model, its core (#4397) or its table. Isomorphic module.
import { gateValue, readInput } from './circuit-parts.js';
import { switchState } from './circuit-switches.js';

/** An IC evaluated: `on`, whether it is powered; `levels`, each net's; `gates`, its switches' (contact → driver);
 *  drive(driver, value), an output's new value, after its delay. */
export function evaluateIc(ic, { on, levels, gates, drive }) {
  for (const c of ic.switches) drive(gates.get(c), switchState(c.on, ic.def.family, on, (net) => levels[net]));
  for (const x of ic.gates) {
    // (a three-state buffer, #4397: its output while all its enables are at their active level, off (Z) once one is not)
    const en = x.en.map(([net, a]) => { const r = readInput(ic.def.family, levels[net]); return r === 'X' ? 'X' : r === a ? '1' : '0'; });
    const v = !on || en.includes('0') ? 'Z' : en.includes('X') ? 'X' : gateValue(x.g.fn, x.ins.map((net) => readInput(ic.def.family, levels[net])), x.g.terms);
    drive(x.out, ic.def.oc && v === '1' ? 'Z' : v);   // (an open collector: a 0 or nothing)
  }
  // (a sequential IC, core/circuit-seq.js: each of its processes run when an input of its sensitivity changed (all at
  // first), as its HDL's, powered or not; its outputs from its state while powered)
  if (ic.def.seq) {
    const q = ic.def.seq;
    ic.state ||= q.init();
    const i = Object.fromEntries(ic.ins.map((x) => [x.port, readInput(ic.def.family, levels[x.net])]));
    Object.assign(i, q.derive?.(i));
    const p = ic.prev || {};
    for (const pr of q.procs) if (!ic.prev || pr.sens.some((k) => p[k] !== i[k])) pr.run(i, p, ic.state);
    ic.prev = i;
    const o = q.out(i, ic.state);
    for (const x of ic.outs) drive(x.d, !on ? 'Z' : x.oc && o[x.port] === '1' ? 'Z' : o[x.port]);
  } else if (ic.core) {
    // (its core's outputs from its inputs as the chip reads them, while powered; a core that cannot run: X)
    const i = Object.fromEntries(ic.ins.map((x) => [x.port, readInput(ic.def.family, levels[x.net], x.pullup)]));
    const o = ic.core.run ? ic.core.run(i) : {};
    // (three-state outputs, a 74373's: off once an enable is not at its level, X while one is unknown)
    // (an output's own section's, the 74253's; an enable one of its outputs, the 74348's GS̅: the core's level)
    const ts = ic.def.threeState;
    const offOf = (port) => {
      if (!ts?.outs.includes(port)) return null;
      const en = (ts.sections?.find((s) => s.outs.includes(port)) ?? ts).enable.map(([p, a]) => { const v = i[p] ?? o[p]; return v === 'X' || v == null ? 'X' : v === a ? '1' : '0'; });
      if (ts.any) return en.includes('1') ? null : en.includes('X') ? 'X' : 'Z';   // (one of them is enough, the 74LV8154's, #9236)
      return en.includes('0') ? 'Z' : en.includes('X') ? 'X' : null;
    };
    // (an open collector, the 74596's: a 0, or nothing)
    for (const x of ic.outs) { const v = !on ? 'Z' : (offOf(x.port) ?? o[x.port] ?? 'X'); drive(x.d, x.oc && v === '1' ? 'Z' : v); }
  } else if (ic.def.model) {
    const i = Object.fromEntries(ic.ins.map((x) => [x.port, readInput(ic.def.family, levels[x.net])]));
    const o = !on ? null : Object.values(i).includes('X') ? 'X' : ic.def.model(Object.fromEntries(Object.entries(i).map(([k, v]) => [k, Number(v)])));
    for (const x of ic.outs) {
      const v = !on ? 'Z' : o === 'X' ? 'X' : String(o[x.port]);
      drive(x.d, x.oc && v === '1' ? 'Z' : v);
    }
  }
}
