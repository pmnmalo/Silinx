// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A monostable's pulse (#9237, core/circuit-model-monostables.js): its length from the circuit's own resistor and
// capacitor, by its data sheet's formula. The resistor: what the resistors, potentiometers, LDRs and thermistors between
// its Rext/Cext pin and the supply's + come to (in series, in parallel, its own Rint among them); the capacitor: those
// between its Cext and Rext/Cext pins (or to the supply's −, where its Cext is the chip's ground). One missing, or outside
// what the data sheet takes: no length, said by Check Circuit (pulseWarnings), the outputs X. In the engine, pulsedCore
// keeps the time of a chip's core; in the circuit's HDL, vhdlPulse and verilogPulse's process does. Isomorphic module.
import { partDefOf } from './circuit-parts.js';
import { netSupply } from './circuit-net.js';
import { resistiveLinks, ldrOhms, ntcOhms, formatSi } from './circuit-analog-parts.js';

// a resistive part's ohms between its pins x and y (`sense(prop, otherwise)`: what it senses now)
function ohmsOf(p, end, sense) {
  if (p.type === 'ldr') return ldrOhms(sense('lux', 100));
  if (p.type === 'thermistor') return ntcOhms(sense('temp', 25));
  if (p.type !== 'potentiometer') return p.ohms ?? 1000;
  const f = sense('pos', 50) / 100;
  return Math.max(0.5, (p.ohms ?? 10e3) * (end === 0 ? f : 1 - f));
}

// the resistance from the net `from` to the supply's + through the links [{ a, b, ohms }]: Infinity none, NaN one that
// reaches what is driven otherwise (the supply's −, an output)
function toSupply(nets, links, from) {
  const up = (i) => netSupply(nets.nets[i]).vcc, held = (i) => netSupply(nets.nets[i]).gnd || nets.nets[i].pins.some((q) => ['out', 'oc', 'weak', 'sw', 'board'].includes(q.dir));
  const at = new Map(), queue = [from];
  let reached = false;
  if (up(from) || held(from)) return NaN;
  while (queue.length) {
    const i = queue.shift();
    if (at.has(i)) continue;
    at.set(i, at.size);
    for (const l of links) {
      const to = l.a === i ? l.b : l.b === i ? l.a : null;
      if (to == null) continue;
      if (up(to)) reached = true; else if (held(to)) return NaN; else queue.push(to);
    }
  }
  if (!reached) return Infinity;
  // (one ampere into `from`, the supply at 0: its volts the resistance, by elimination, the first node last)
  const n = at.size, g = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const l of links) for (const [x, y] of [[l.a, l.b], [l.b, l.a]]) if (at.has(x)) { g[at.get(x)][at.get(x)] += 1 / l.ohms; if (at.has(y)) g[at.get(x)][at.get(y)] -= 1 / l.ohms; }
  for (let k = n - 1; k > 0; k--) for (let i = 0; i < k; i++) { const f = g[i][k] / g[k][k]; for (let j = 0; j <= k; j++) g[i][j] -= f * g[k][j]; }
  return 1 / g[0][0];
}

/**
 * The timing of the unit `u` (d.pulse.units') of the monostable `p`: { ohms, farads, ns (its pulse's length), hold (ns: a
 * trigger ignored so long), why: [what keeps its length unknown] } (ns null then). `sensed(id, prop)`: what a part senses
 * while running, else as saved.
 */
export function pulseTiming(m, nets, p, u, sensed = null) {
  const d = partDefOf(p), t = d.pulse, net = (id, n) => nets.pinNet.get(`${id}.${n}`), rc = net(p.id, u.rc), cx = net(p.id, u.cx);
  const parts = new Map(m.parts.map((x) => [x.id, x])), pin = (n) => { const q = d.pins.find((x) => x.n === n); return `pin ${q.kicadN ?? n} (${q.name})`; }, why = [];
  const links = resistiveLinks(m, nets.pinNet).map((l) => { const x = parts.get(l.part); return { ...l, ohms: ohmsOf(x, l.end, (prop, other) => sensed?.(x.id, prop) ?? x[prop] ?? other) }; });
  if (u.rint != null && net(p.id, u.rint) !== rc) links.push({ a: net(p.id, u.rint), b: rc, ohms: t.rint });
  const ohms = toSupply(nets, links, rc);
  let farads = 0;
  for (const x of m.parts.filter((y) => y.type === 'capacitor')) {
    const ends = [net(x.id, 1), net(x.id, 2)], other = ends[0] === rc ? ends[1] : ends[1] === rc ? ends[0] : null;
    if (other != null && other !== rc && (other === cx || (t.ground && netSupply(nets.nets[other]).gnd))) farads += x.farads ?? 1e-6;
  }
  const range = ([lo, hi], unit) => (hi == null ? `${formatSi(lo, unit)} or more` : lo ? `${formatSi(lo, unit)} to ${formatSi(hi, unit)}` : `up to ${formatSi(hi, unit)}`);
  const out = (v, [lo, hi]) => (lo != null && v < lo * (1 - 1e-9)) || (hi != null && v > hi * (1 + 1e-9));
  if (Number.isNaN(ohms)) why.push(`its ${pin(u.rc)} is driven: only its timing resistor, to the supply's +, and its capacitor go there`);
  else if (ohms === Infinity) why.push(`it has no timing resistor: one goes from its ${pin(u.rc)} to the supply's +`);
  else if (out(ohms, t.r)) why.push(`its timing resistor is ${formatSi(ohms, 'Ω')}: its data sheet takes ${range(t.r, 'Ω')}`);
  if (!farads) why.push(`it has no timing capacitor: one goes between its ${pin(u.cx)} and its ${pin(u.rc)}`);
  else if (out(farads, t.c)) why.push(`its timing capacitor is ${formatSi(farads, 'F')}: its data sheet takes ${range(t.c, 'F')}`);
  const s = (typeof t.k === 'function' ? t.k(farads || 1) : t.k) * ohms * farads;
  if (!why.length && out(s, t.t)) why.push(`its pulse would last ${formatSi(s, 's')}: its data sheet takes ${range(t.t, 's')}`);
  return { ohms, farads, ns: why.length ? null : Math.round(s * 1e9), hold: why.length || !t.hold ? 0 : Math.round(t.hold(farads, s) * 1e9), why };
}

/** Check Circuit's warnings of the monostable `p`: why a pulse of it that something reads has no length; in a device's
 *  circuit (`device`), that it has none there. */
export function pulseWarnings(m, nets, p, used, device = false) {
  const d = partDefOf(p), name = (n) => { const q = d.pins.find((x) => x.n === n); return `pin ${q.kicadN ?? n} (${q.name})`; };
  const read = d.pulse.units.filter((u) => used(u.q) || used(u.qn));
  if (device && read.length) return [`${p.id} (${d.kicad?.value ?? d.type}): a resistor and a capacitor time its pulse, and a device has neither: in it, its pulse never starts`];
  return read.flatMap((u) => pulseTiming(m, nets, p, u).why.map((w) => `${p.id}: ${w}. The length of its pulse on ${name(u.q)} is not known: it reads X`));
}

/** The live core of a monostable (core/circuit-live-model.js coreModel's `core`), its pulses timed: now() (ns), wake(at),
 *  timing(u) (pulseTiming's, as the circuit is now). */
export function pulsedCore(core, d, { now, wake, timing }) {
  if (!core.run) return core;
  const units = d.pulse.units.map((u) => ({ u, go: '0', end: null, free: 0, lost: false }));
  return { ...core, run(inputs) {
    // (over too, one started while its length was not known (`lost`), once it is: nothing else would end it)
    const t = now(), over = units.filter((x) => (x.end != null && t >= x.end) || (x.lost && timing(x.u).ns != null));
    if (over.length) {
      core.run(Object.fromEntries(over.map((x) => [`done${x.u.k}`, '1'])));
      for (const x of over) { x.end = null; x.lost = false; }
    }
    const o = core.run({ ...inputs, ...Object.fromEntries(units.flatMap((x) => [[`done${x.u.k}`, '0'], [`hold${x.u.k}`, t < x.free ? '1' : '0']])) });
    for (const x of units) {
      const { ns, hold } = timing(x.u), port = (n) => d.pins.find((q) => q.n === n).port;
      if (o[`go${x.u.k}`] !== x.go) {
        x.go = o[`go${x.u.k}`];
        x.end = ns == null ? null : t + ns;
        x.lost = ns == null;
        x.free = t + hold;
        if (ns != null) wake(x.end);
      }
      if (ns == null) o[port(x.u.q)] = o[port(x.u.qn)] = 'X';
    }
    return o;
  } };
}

// ------------------------------------------------------------------ its HDL
// In the simulation's model, the process that ends each pulse tw<k> after its last start, and ignores the triggers of its
// first th<k> (its instance's generics: what pulseTiming gives; 0: not known, its outputs X). In the digital model nothing
// times a pulse: its outputs stay at rest.
const held = (d) => !!d.pulse.hold;
const ks = (d) => d.pulse.units.map((u) => u.k);
const outOf = (d, n) => d.pins.find((q) => q.n === n).port;

/** The entity's generic clause, behind the fence (synthesis reads none), after its `entity … is` line. */
export const pulseGenerics = (d) => ['  -- synthesis translate_off', '  -- each pulse\'s length (0: not known), and the time a new trigger is ignored for',
  `  generic (${ks(d).flatMap((k) => [`tw${k}`, ...(held(d) ? [`th${k}`] : [])]).join(', ')} : time := 0 ns);`, '  -- synthesis translate_on'];

/** VHDL: { decl, body, ports (the core's ports' map) } of the simulation's model. */
export function vhdlPulse(d) {
  const more = ks(d).flatMap((k) => [`done${k}`, ...(held(d) ? [`hold${k}`] : []), `go${k}`]);
  return { decl: [`  signal ${more.join(', ')} : std_logic := '0';`], ports: more.map((s) => `${s} => ${s}`),
    body: ks(d).flatMap((k) => [`  process (go${k})`, '  begin', `    if go${k}'event and tw${k} > 0 ns then`, `      done${k} <= '0', '1' after tw${k}, '0' after tw${k} + 1 ns;`,
      ...(held(d) ? [`      hold${k} <= '1', '0' after th${k};`] : []), '    end if;', '  end process;']) };
}
/** Verilog: the same. */
export function verilogPulse(d) {
  return { ports: ks(d).flatMap((k) => [`.done${k}(done${k})`, ...(held(d) ? [`.hold${k}(hold${k})`] : []), `.go${k}(go${k})`]),
    decl: ks(d).flatMap((k) => [`  // pulse ${k}'s length in ns (0: not known)${held(d) ? ', and the time a new trigger is ignored for' : ''}`, `  parameter [63:0] TW${k} = 0${held(d) ? `, TH${k} = 0` : ''};`,
      `  wire go${k};   // silinx: ignore unused-signal (waited for below)`, `  reg done${k} = 1'b0;`, `  reg [31:0] n${k} = 0, e${k} = 0;   // its starts, and the last one whose time is over`,
      ...(held(d) ? [`  reg [31:0] h${k} = 0;`, `  wire hold${k} = h${k} != n${k};`] : []),
      '  initial forever begin', `    @(go${k});`, `    n${k} = n${k} + 1;`, `    e${k} <= #(TW${k}) n${k};`, ...(held(d) ? [`    h${k} <= #(TH${k}) n${k};`] : []), '  end',
      '  initial forever begin', `    @(e${k});`, `    if (e${k} == n${k}) begin`, `      done${k} = 1'b1;`, `      #1 done${k} = 1'b0;`, '    end', '  end']) };
}
/** The pulse of an output pin `p` (its unit's k), when it is one. */
export const pulseOf = (d, p) => d.pulse?.units.find((u) => u.q === p.n || u.qn === p.n)?.k ?? null;

/** The digital model's outputs: Q 0, Q̅ 1. */
export const pulseAtRest = (d, V) => d.pulse.units.flatMap((u) => [[u.q, 0], [u.qn, 1]]).map(([n, v]) => (V ? `  ${outOf(d, n)} <= '${v}';` : `  assign ${outOf(d, n)} = 1'b${v};`));

/** The instance's generics: its pulses' lengths in the circuit `m` (rounded to a µs from 2 s on, a VHDL integer's). */
export function pulseMap(m, nets, p, d, V) {
  const lit = (ns) => (V ? (ns < 2e9 ? `${ns} ns` : `${Math.round(ns / 1e3)} us`) : `64'd${ns < 2e9 ? ns : Math.round(ns / 1e3) * 1e3}`);
  const g = d.pulse.units.flatMap((u) => { const t = pulseTiming(m, nets, p, u); return [[`tw${u.k}`, t.ns ?? 0], ...(held(d) ? [[`th${u.k}`, t.hold]] : [])]; });
  return V ? ` generic map (${g.map(([n, v]) => `${n} => ${lit(v)}`).join(', ')})` : ` #(${g.map(([n, v]) => `.${n.toUpperCase()}(${lit(v)})`).join(', ')})`;
}
