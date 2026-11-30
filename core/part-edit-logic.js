// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package's state machine, module of HDL and drawing edited (#6394, phase 4c: the Part editor's; core/part-edit.js
// edits the rest, core/part-check-logic.js checks them). Pure edits of a draft, each returning a new one: a state
// machine or a module to start from, made of the part's pins (its clock and reset guessed by their names, a module's
// ports its inputs and outputs in lower case, its outputs 0); a behaviour's fields set; a state set (its name changed in
// the transitions and the initial state too), added or removed; a transition set, added or removed; the drawing set or
// removed. Isomorphic module.

const clone = (x) => JSON.parse(JSON.stringify(x));
const ins = (d) => (d.pins ?? []).filter((p) => p.dir === 'in').map((p) => p.name);
const outs = (d) => (d.pins ?? []).filter((p) => p.dir === 'out').map((p) => p.name);

/** A state machine to start from: its clock and reset the inputs named so (CLK, CK, CLOCK; RST, RESET, CLR), else the
 *  first two; two states, S0 and S1, its outputs 0 in both; no transition. */
export function fsmOf(d) {
  const i = ins(d);
  const clock = i.find((n) => /^(clk|ck|clock)$/i.test(n)) ?? i[0] ?? '';
  const reset = i.find((n) => n !== clock && /^(rst|reset|clr|clear)$/i.test(n)) ?? i.find((n) => n !== clock) ?? '';
  const zero = Object.fromEntries(outs(d).map((n) => [n, '0']));
  return { kind: 'fsm', delay: 10, clock, reset: { pin: reset, active: 'high', sync: true }, initial: 'S0', states: [{ name: 'S0', outputs: zero }, { name: 'S1', outputs: { ...zero } }], transitions: [] };
}

/** A module of HDL to start from (`language` vhdl or verilog): its ports the part's inputs and outputs in lower case,
 *  its outputs 0. */
export function hdlOf(d, language = 'verilog') {
  const id = d.id || 'part', i = ins(d).map((n) => n.toLowerCase()), o = outs(d).map((n) => n.toLowerCase());
  if (language === 'verilog') {
    const ports = [...i.map((n) => `input ${n}`), ...o.map((n) => `output ${n}`)].join(', ');
    return { kind: 'hdl', delay: 10, language, module: id, source: `module ${id}(${ports});\n${o.map((n) => `  assign ${n} = 1'b0;`).join('\n')}\nendmodule\n` };
  }
  const ports = [...i.map((n) => `${n} : in std_logic`), ...o.map((n) => `${n} : out std_logic`)].join(';\n    ');
  return { kind: 'hdl', delay: 10, language, module: id,
    source: `library ieee;\nuse ieee.std_logic_1164.all;\n\nentity ${id} is\n  port (\n    ${ports}\n  );\nend entity ${id};\n\narchitecture rtl of ${id} is\nbegin\n${o.map((n) => `  ${n} <= '0';`).join('\n')}\nend architecture rtl;\n` };
}

/** The draft's behaviour with its fields set (a state machine's clock, reset, encoding, initial, delay; a module's
 *  language, module, source, delay): an undefined one removed. */
export function setBehaviour(draft, fields) {
  const d = clone(draft), b = { ...d.behaviour, ...clone(fields) };
  for (const [k, v] of Object.entries(fields)) if (v === undefined) delete b[k];
  return { ...d, behaviour: b };
}

/** The draft's state `k` set ({ name, outputs }; k past its last: added); `state` null: removed (its transitions too). A
 *  state renamed: its transitions and the initial state follow. */
export function setState(draft, k, state) {
  const d = clone(draft), b = d.behaviour, old = b.states?.[k]?.name;
  b.states ??= [];
  b.transitions ??= [];
  if (state == null) {
    b.states.splice(k, 1);
    b.transitions = b.transitions.filter((t) => t.from !== old && t.to !== old);
    if (b.initial === old) b.initial = b.states[0]?.name ?? '';
    return d;
  }
  b.states[Math.min(k, b.states.length)] = { name: state.name, outputs: { ...(state.outputs ?? {}) } };
  if (old != null && old !== state.name) {
    for (const t of b.transitions) { if (t.from === old) t.from = state.name; if (t.to === old) t.to = state.name; }
    if (b.initial === old) b.initial = state.name;
  }
  return d;
}

/** The draft's transition `k` set ({ from, to, cond, outputs }; k past its last: added); null: removed. An empty
 *  condition or outputs left out. */
export function setTransition(draft, k, t) {
  const d = clone(draft), list = (d.behaviour.transitions ??= []);
  if (t == null) { list.splice(k, 1); return d; }
  list[Math.min(k, list.length)] = { from: t.from, to: t.to, ...(t.cond ? { cond: t.cond } : {}), ...(t.outputs && Object.keys(t.outputs).length ? { outputs: { ...t.outputs } } : {}) };
  return d;
}

/** The draft with its drawing (an SVG's text, rebuilt by the check when it is read), or none (null). */
export function setDrawing(draft, svg) {
  const d = clone(draft);
  if (svg == null) delete d.drawing; else d.drawing = svg;
  return d;
}
