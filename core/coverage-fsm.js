// Silinx - FSM coverage of a simulation run (#8661, the verification roadmap's phase 1, #8659): a design's state machines
// found in its elaborated HDL, their states reached and their transitions taken, and a state diagram's or an ASM chart's
// states and transitions given their counts by name.
//
// A state machine is a signal (its state register) that a `case` chooses on by named constants (a VHDL enumeration's
// literals or constants, Verilog's localparams or parameters), one of whose items at least assigns it (or the signal it
// is loaded from: `state_reg <= state_next`) another of those constants: that assignment, in the item of state A, of
// state B, is a transition A → B. Its states are the enumeration's literals (VHDL), or the named constants of its cases
// and assignments. A transition is a change of state: a state staying in itself is not one (#8661's decision); the
// state at the start of the run (its initial value) counts as reached once.
import { walk } from '../packages/silinx-hdl/src/bound-walk.js';

// (a bound node's keys not walked: a constant's src is a call folded at elaboration)
const SKIP = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers', 'src']);
// a known value's key; null for one with an unknown bit
const keyOf = (v) => (v && v.v !== undefined && !v.x ? String(v.v) : null);

// the processes of the design's own (not its port connections, primitives' models or declarations' initial values)
const ownProcs = (design) => (design?.procs ?? []).filter(p => p.mode !== 'native' && p.kind !== 'glue' && !p.init && p.body && p.inst);

/** The state machines of an elaborated `design`: [{ sig, path (its instance's), module, file, line (its first case's),
 *  signal (its name), states: [{ key, name }], transitions: [{ from, to }] (keys) }], in the design's order. */
export function fsmsOf(design) {
  const procs = ownProcs(design);
  const cases = new Map();   // signal -> [{ s, p }]
  const loads = new Map();   // signal -> the signals assigned to it whole
  for (const p of procs) {
    walk(p.body, x => {
      if (x.k === 'case' && x.sel?.k === 'sig' && !x.sel.sig.t?.elem) {
        if (!cases.has(x.sel.sig)) cases.set(x.sel.sig, []);
        cases.get(x.sel.sig).push({ s: x, p });
      } else if (x.k === 'asg' && x.target?.k === 'sig' && x.value?.k === 'sig') {
        if (!loads.has(x.target.sig)) loads.set(x.target.sig, new Set());
        loads.get(x.target.sig).add(x.value.sig);
      }
    }, SKIP);
  }
  const fsms = [];
  for (const [sig, list] of cases) {
    const targets = new Set([sig, ...(loads.get(sig) ?? [])]);
    const names = new Map(), pairs = new Map();
    const named = (c) => { const k = keyOf(c.val); if (k !== null && !names.has(k)) names.set(k, c.name); return k; };
    for (const { s } of list) {
      for (const it of s.items) {
        const from = it.choices.filter(c => c.k === 'c' && c.name).map(named).filter(k => k !== null);
        if (!from.length) continue;
        walk(it.body, x => {
          if (x.k !== 'asg' || x.target?.k !== 'sig' || !targets.has(x.target.sig) || x.value?.k !== 'c' || !x.value.name) return;
          const to = named(x.value);
          for (const f of from) if (to !== null && f !== to) pairs.set(`${f}>${to}`, { from: f, to });
        }, SKIP);
      }
    }
    if (!pairs.size) continue;   // (a case on named constants whose items never change it: a decoder, not a state machine)
    const enumNames = sig.t?.kind === 'enum' ? sig.t.names : null;
    const states = enumNames ? enumNames.map((name, i) => ({ key: String(i), name })) : [...names].sort((a, b) => (BigInt(a[0]) < BigInt(b[0]) ? -1 : 1)).map(([key, name]) => ({ key, name }));   // (in their codes' order)
    const { s, p } = list[0];
    fsms.push({ sig, path: p.inst.path, module: p.inst.module, file: s.file ?? p.file, line: s.loc?.line ?? 0, signal: sig.name, states, transitions: [...pairs.values()] });
  }
  return fsms;
}

/** The state machines of the simulator's design counted by its coverage collector `cov` (sim-coverage.js): their states
 *  reached and transitions taken from then on, the counts made again at each restart (cov.clear). Returns the counter:
 *  its result() the fsms of fsmsOf with each state's and transition's count. */
export function fsmCoverage(cov, design) {
  const fsms = fsmsOf(design).map(f => ({ ...f, reached: new Map(), taken: new Map() }));
  const start = () => {
    for (const f of fsms) {
      f.reached.clear(); f.taken.clear();
      const k = keyOf(Array.isArray(f.sig.init) ? null : f.sig.init);
      if (k !== null) f.reached.set(k, 1);
    }
  };
  for (const f of fsms) {
    cov.watch(f.sig, (old, nv) => {
      const a = keyOf(old), b = keyOf(nv);
      if (b === null) return;
      f.reached.set(b, (f.reached.get(b) ?? 0) + 1);
      if (a !== null && a !== b) f.taken.set(`${a}>${b}`, (f.taken.get(`${a}>${b}`) ?? 0) + 1);
    });
  }
  start();
  (cov.onClear ??= []).push(start);
  return {
    result: () => fsms.map(f => {
      const name = new Map(f.states.map(s => [s.key, s.name]));
      const states = f.states.map(s => ({ name: s.name, count: f.reached.get(s.key) ?? 0 }));
      const transitions = f.transitions.map(t => ({ from: name.get(t.from) ?? t.from, to: name.get(t.to) ?? t.to, count: f.taken.get(`${t.from}>${t.to}`) ?? 0 }));
      return {
        path: f.path, module: f.module, file: f.file, line: f.line, signal: f.signal,
        states: { total: states.length, hit: states.filter(s => s.count).length, items: states },
        transitions: { total: transitions.length, hit: transitions.filter(t => t.count).length, items: transitions },
      };
    }),
  };
}

// a drawing's state's name as its generated HDL names it (core/fsm.js fsmEncoding, core/asm-gen.js: S_<name>), the case
// of VHDL's names ignored
const hdlName = (name) => `s_${name}`.toLowerCase();

/** A drawing's coverage from its state machine's (`fsm`, one of fsmCoverage's results, made from the drawing's generated
 *  HDL): a state diagram's (model.kind 'fsm') or an ASM chart's (its state nodes) states by id, with their counts, and
 *  a state diagram's transitions by id, with theirs (null: a self-loop, not counted). */
export function drawingCoverage(fsm, model) {
  const reached = new Map(fsm.states.items.map(s => [s.name.toLowerCase(), s.count]));
  const taken = new Map(fsm.transitions.items.map(t => [`${t.from.toLowerCase()}>${t.to.toLowerCase()}`, t.count]));
  const states = {}, transitions = {};
  const drawn = model?.kind === 'fsm' ? model.states ?? [] : (model?.nodes ?? []).filter(n => n.type === 'state');
  const byId = new Map(drawn.map(s => [s.id, s]));
  for (const s of drawn) states[s.id] = reached.get(hdlName(s.name)) ?? 0;
  if (model?.kind === 'fsm') {
    for (const t of model.transitions ?? []) {
      const a = byId.get(t.from), b = byId.get(t.to);
      transitions[t.id] = !a || !b || t.from === t.to ? null : (taken.get(`${hdlName(a.name)}>${hdlName(b.name)}`) ?? 0);
    }
  }
  return { states, transitions };
}
