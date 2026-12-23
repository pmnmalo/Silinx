// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A chip's switches in a circuit's HDL (#9237, core/circuit-model-switches.js): the nets its switches (and the buttons and
// levers among them) join. A switch has no direction, so a net's level is that of what drives it itself and of what drives
// each net it reaches through closed switches: one line per path, its condition every switch along it closed; so two
// switches in series, and a bus joined either way, need no rule of their own. A path that asks one control for two levels
// (two channels of one multiplexer) is none; a path ends at a supply's rail, whose level no switch changes. The simulation's model (core/circuit-hdl.js) and the synthesis's
// (core/circuit-digital.js). Isomorphic module.
import { partDefOf } from './circuit-parts.js';
import { partInputs, portRef } from './circuit-io.js';
import { netSupply, netText } from './circuit-net.js';
import { poweredHdl } from './circuit-supply.js';

const MAX_PATHS = 4096;

/** The nets a chip's switches join: { has(net), joins(contact), pairs: [[net, net]], paths(net): [{ to, by: [contact] }] },
 *  or null: no such chip. */
export function switchNets(nets) {
  const all = nets.contacts.filter((c) => c.a !== c.b), next = new Map(), inside = new Set();
  for (const c of all) for (const [x, y] of [[c.a, c.b], [c.b, c.a]]) (next.get(x) ?? next.set(x, []).get(x)).push([y, c]);
  const todo = all.filter((c) => c.on).flatMap((c) => [c.a, c.b]);
  if (!todo.length) return null;
  while (todo.length) { const i = todo.pop(); if (inside.has(i)) continue; inside.add(i); todo.push(...next.get(i).map(([j]) => j)); }
  const rail = (i) => { const s = netSupply(nets.nets[i]); return s.vcc || s.gnd; };
  let count = 0;
  const paths = (i) => {
    const out = [], seen = new Set([i]), need = new Map(), by = [];
    const walk = (k) => {
      for (const [j, c] of next.get(k)) {
        if (seen.has(j)) continue;
        const asks = c.on ?? [[`${c.part}:${c.input}`, c.when]];
        if (asks.some(([n, v]) => need.has(n) && need.get(n) !== v)) continue;
        const added = asks.filter(([n]) => !need.has(n));
        for (const [n, v] of added) need.set(n, v);
        seen.add(j); by.push(c);
        if (++count > MAX_PATHS) throw new Error(`The circuit's switches join its nets in more than ${MAX_PATHS} ways: too many for its HDL (Try it runs it)`);
        out.push({ to: j, by: [...by] });
        if (!rail(j)) walk(j);
        by.pop(); seen.delete(j);
        for (const [n] of added) need.delete(n);
      }
    };
    if (!rail(i)) walk(i);
    return out;
  };
  return { has: (i) => inside.has(i), joins: (c) => inside.has(c.a) && c.a !== c.b, pairs: all.filter((c) => inside.has(c.a)).map((c) => [c.a, c.b]), paths };
}

/**
 * Of the contacts that close onto a net, [{ from (the net each copies), c (the contact) }], those from open collector
 * lines, when two of different lines may be closed at once (two keys of a keypad's row): the net is low while any of them
 * is, a wired AND (#9945). None otherwise: one contact's level at a time, or outputs that would fight.
 */
export function wiredContacts(nets, list) {
  const open = list.filter((x) => { const q = nets.nets[x.from].pins; return q.some((p) => p.dir === 'oc') && !q.some((p) => p.dir === 'out' || p.supply || p.name === '+' || p.name === '-'); });
  // (a slide switch's two throws: never both closed)
  const apart = (x, y) => x.c.part === y.c.part && x.c.input === y.c.input && !!x.c.when !== !!y.c.when;
  return open.some((x) => open.some((y) => x.from !== y.from && !apart(x, y))) ? open : [];
}

/**
 * The simulation model's lines of the switched nets: { signals, assigns: [[target, expression, comment]] }. name(i) the
 * signal net i is read by (none: not read), own(i) the signal of what drives it itself (none: nothing), pulls(i) its
 * pulls' levels, pinNet(part, pin) the signal a pin reads, fresh(name) a name not used.
 */
export function switchLines(m, V, nets, sw, { name, own, pulls, pinNet, fresh }) {
  const signals = [], assigns = [], states = new Map();
  const part = new Map(m.parts.map((p) => [p.id, p])), sig = (s) => { const n = fresh(s); signals.push(n); return n; };
  const lit = (v) => (V ? `'${v}'` : `1'b${v.toLowerCase()}`), is = (e, v) => (V ? `${e} = ${lit(v)}` : `(${e} === ${lit(v)})`);
  const AND = V ? ' and ' : ' && ', OR = V ? ' or ' : ' || ';
  const bus = nets.nets.findIndex((net, i) => sw.has(i) && net.pins.some((q) => q.io));
  if (bus >= 0) throw new Error(`A transceiver's pin is on a chip's switch (${netText(nets.nets[bus])}): the circuit's HDL has no such model (Try it runs it)`);
  // a switch's state, after its chip's delay: '1' closed, '0' open, 'X' unknown; a button's its port
  const state = (c) => {
    if (!c.on) return portRef(partInputs(part.get(c.part))[c.input].port, V);
    if (states.has(c)) return states.get(c);
    const p = part.get(c.part), d = partDefOf(p), k = nets.contacts.filter((x) => x.part === c.part).indexOf(c), t = d.contacts[k];
    const s = sig(`sw_${p.id}_${k + 1}`), pin = new Map(d.pins.map((q) => [q.n, q])), rd = ([n]) => (V ? `to_x01(${pinNet(p.id, n)})` : pinNet(p.id, n));
    const pw = poweredHdl(d, (q) => pinNet(p.id, q.n)), off = t.on.map((x) => is(rd(x), x[1] === '1' ? '0' : '1')), on = t.on.map((x) => is(rd(x), x[1]));
    const why = `${p.id} ${pin.get(t.a).name}–${pin.get(t.b).name}: on while ${t.on.map(([n, v]) => `${pin.get(n).name} = ${v}`).join(', ')}`;
    if (V) assigns.push([s, `'0' after ${d.tpd} ns when not (${pw.vhdl})${OR}${off.join(OR)} else '1' after ${d.tpd} ns when ${on.join(AND)} else 'X' after ${d.tpd} ns`, why]);
    else assigns.push([`#${d.tpd} ${s}`, `(!(${pw.verilog})${OR}${off.join(OR)}) ? 1'b0 : (${on.join(AND)}) ? 1'b1 : 1'bx`, why]);
    states.set(c, s);
    return s;
  };
  const shut = (c) => is(state(c), c.on || c.when ? '1' : '0'), opened = (c) => is(state(c), c.on || c.when ? '0' : '1');
  const pick = (c, a, b) => (V ? `${a} when ${c} else ${b}` : `(${c}) ? ${a} : ${b}`), Z = V ? "'Z'" : "1'bz", X = V ? "'X'" : "1'bx";
  const notZ = (e) => (V ? `${e} /= 'Z'` : `(${e} !== 1'bz)`);
  nets.nets.forEach((_, i) => {
    const n = sw.has(i) && name(i);
    if (!n) return;
    const paths = sw.paths(i), from = paths.filter((p) => own(p.to)), weak = [...pulls(i).map((v) => [v, null]), ...paths.flatMap((p) => pulls(p.to).map((v) => [v, p]))];
    const s = weak.length ? sig(`${n}_s`) : n;
    if (own(i)) assigns.push([s, own(i), 'what drives it itself']);
    // (a path neither open nor closed: X where nothing drives the net itself, as Try it's)
    for (const p of from) {
      const maybe = [...p.by.map((c) => (V ? `not (${opened(c)})` : `!${opened(c)}`)), ...(own(i) ? [is(own(i), 'Z')] : []), notZ(own(p.to))];
      assigns.push([s, pick(p.by.map(shut).join(AND), own(p.to), p.by.some((c) => c.on) ? pick(maybe.join(AND), X, Z) : Z), `through ${p.by.map((c) => c.part).join(', ')}`]);
    }
    if (!own(i) && !from.length) assigns.push([s, Z, 'nothing drives it']);
    if (!weak.length) return;
    const w = sig(`${n}_w`);
    for (const [v, p] of weak) assigns.push([w, p ? pick(p.by.map(shut).join(AND), lit(v), Z) : lit(v), `pulled ${v === '1' ? 'up' : 'down'}${p ? ` through ${p.by.map((c) => c.part).join(', ')}` : ''}`]);
    assigns.push([n, pick(is(s, 'Z'), w, s), 'its level, or its pull\'s']);
  });
  return { signals, assigns };
}
