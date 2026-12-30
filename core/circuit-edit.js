// A circuit's edits (#3897, docs/CIRCUITS.md), the editor's and the MCP server's edit_circuit's: one function each, the
// same checks and messages. A place is a grid point [x, y], a breadboard's hole ('BB1.f10'), or a part's pin ('U1.3',
// 'S1.out', 'D1.A'). Each edit returns { model } (a new one) or { error }. Isomorphic module.
import { partDef, onStep, partPins, partHoles, LED_COLORS, WIRE_COLORS, CLOCK_HZ, clockMax, partDefOf, mirrorable, onboardPoints, withPinout, hundredth } from './circuit-parts.js';
import { normalizeCircuit, newId } from './circuit.js';
import { circuitNets } from './circuit-net.js';
import { clone } from './util.js';
import { LM75_TEMP } from './circuit-lm75.js';
import { PIR_HOLD } from './circuit-pir.js';
import { parseSi, formatSi, sig3 } from './circuit-analog-parts.js';
import { clockText } from './circuit-clocks.js';
import { SCOPE_PROPS, scopeSettingError, scopeValue } from './circuit-scope.js';
import { shieldFits, SNAP } from './circuit-shields.js';
import { WIRE_STYLES, isWireStyle, setWireStyle as setStyleOf } from './wire-style.js';

/** A place's grid point: [x, y] (or a board's own I/O pin's, off the grid, #9079), or { error }. */
export function pointOf(m, at) {
  if (Array.isArray(at) && at.length === 2 && at.every(Number.isInteger)) return at;
  if (Array.isArray(at) && at.length === 2 && at.every(Number.isFinite) && onboardPoints(m).has(`${hundredth(at[0])},${hundredth(at[1])}`)) return at.map(hundredth);
  const s = String(at ?? '');
  const r = /^([^.\s]+)\.([^.\s]+)$/.exec(s);
  if (!r) return { error: `'${s}': a place is a grid point [x, y], a breadboard's hole (BB1.f10) or a part's pin (U1.3, S1.out)` };
  const p = m.parts.find((x) => x.id.toLowerCase() === r[1].toLowerCase());
  if (!p) return { error: `'${s}': no part ${r[1]} in the circuit` };
  if (partDefOf(p)?.kind === 'breadboard') {
    const h = partHoles(p).find((x) => x.name.toLowerCase() === r[2].toLowerCase());
    const n = partDefOf(p).cols;   // (a full breadboard's 63, #3974)
    return h ? [h.x, h.y] : { error: `'${s}': ${p.id} has no hole ${r[2]} (a1 to j${n}, its rails tp, tn, bn, bp 1 to ${n})` };
  }
  const q = partPins(p).find((x) => String(x.n) === r[2] || x.name.toLowerCase() === r[2].toLowerCase());
  return q ? [q.x, q.y] : { error: `'${s}': ${p.id} (${p.type}) has no pin ${r[2]} (its pins: ${partPins(p).map((x) => (String(x.n) === x.name ? x.name : `${x.n} ${x.name}`)).join(', ')})` };
}

export const edit = (m, f) => { const c = clone(normalizeCircuit(m)); const e = f(c); return e ? { error: e } : { model: normalizeCircuit(c) }; };
export const partIn = (c, id) => c.parts.find((p) => p.id.toLowerCase() === String(id ?? '').toLowerCase());
// a shield's place (#6321): on the board it fits within SNAP steps of `pt`, turned as it is (its pins on the board's
// header's), else `pt`
function snapped(c, type, pt, rot = 0) {
  const d = partDef(type);
  if (d?.kind !== 'shield') return pt;
  const b = c.parts.find((x) => shieldFits(d, partDefOf(x)) && (x.rot || 0) === (rot || 0) && Math.abs(x.x - pt[0]) <= SNAP && Math.abs(x.y - pt[1]) <= SNAP);
  return b ? [b.x, b.y] : pt;
}

/** A part added: its type, its pin 1 at `at` (a breadboard's: its hole a1), turned `rot` quarter turns; { model, id }. A
 *  shield near a board it fits goes onto it (#6321). */
export function addPart(m, { type, at, rot = 0, label, id, props = null } = {}) {
  const d = partDef(type);
  if (!d) return { error: `no part '${type}' in the library` };
  let pid = null;
  const r = edit(m, (c) => {
    const at0 = pointOf(c, at ?? [0, 0]);
    if (at0.error) return at0.error;
    const pt = snapped(c, type, at0, rot);
    pid = id || newId(c, type);
    if (partIn(c, pid) || c.wires.some((w) => w.id.toLowerCase() === pid.toLowerCase())) return `${pid}: the circuit has a part or a wire named so`;
    // (`props`: a device's own settings it is added with, its language, #7192: core/device-languages.js partLanguage)
    const p = withPinout({ id: pid, type, x: pt[0], y: pt[1], ...(rot ? { rot } : {}), ...(label ? { label } : {}), ...(props && typeof props === 'object' ? props : {}) });
    c.parts.push(p);
    return null;
  });
  return r.error ? r : { ...r, id: pid };
}

// ------------------------------------------------------------------ moves that keep the connections (#4059, #4065)
// a part and what it carries: a breadboard's, the parts with a pin in one of its holes; a board's, the shields on it (#6321)
export function carried(c, p) {
  if (partDefOf(p)?.kind === 'board') return [p, ...c.parts.filter((x) => shieldFits(partDefOf(x), partDefOf(p)) && x.x === p.x && x.y === p.y && (x.rot || 0) === (p.rot || 0))];
  if (partDefOf(p)?.kind !== 'breadboard') return [p];
  const holes = new Set(partHoles(p).map((q) => `${q.x},${q.y}`));
  return [p, ...c.parts.filter((x) => x !== p && partDefOf(x)?.kind !== 'breadboard' && partPins(x).some((q) => holes.has(`${q.x},${q.y}`)))];
}
// the parts `ps` moved by f (a grid point's new place), `rot` quarter turns more (or `rot(p)` their orientation changed: a
// mirror's, #8554); the wires' ends on their pins and holes
// follow when `keep` (a wire with both ends there moved whole, its bends too, kept or not: it goes with them; so is a wire
// of `whole`, a selection's, #7518)
export function carry(c, ps, f, rot, keep, whole = null) {
  const on = new Set(ps.flatMap((p) => [...partPins(p), ...partHoles(p)]).map((q) => `${q.x},${q.y}`));
  for (const p of ps) { [p.x, p.y] = f([p.x, p.y]); if (typeof rot === 'function') rot(p); else if (rot) p.rot = (((p.rot || 0) + rot) % 4 + 4) % 4; }
  for (const w of c.wires) {
    const ends = [w.points[0], w.points[w.points.length - 1]].map(([x, y]) => on.has(`${x},${y}`));
    if ((ends[0] && ends[1]) || whole?.has(w)) w.points = w.points.map(f);
    else if (keep && ends[0]) w.points[0] = f(w.points[0]);
    else if (keep && ends[1]) w.points[w.points.length - 1] = f(w.points[w.points.length - 1]);
  }
}

// the parts not moved whose leads the parts `ps` moved by f land on (#5162): a moved lead on another part's lead, or a
// moved breadboard's hole under it, a contact the move would make (a lead in a breadboard's hole not moved is how a part
// goes on it); none when a lead stays where it was; a shield's pin on its board's header pin of the same name is how it
// goes on the board (#6321)
export function landsOn(c, ps, f) {
  const lead = (p) => partDefOf(p)?.kind === 'breadboard' ? partHoles(p) : partPins(p);
  const at = new Map();   // a moved lead's new point -> { part, pin }
  for (const p of ps) for (const q of lead(p)) { const n = f([q.x, q.y]); if (n[0] !== q.x || n[1] !== q.y) at.set(n.join(','), { p, q }); }
  const header = (a, qa, b, qb) => qa.name === qb.name && (shieldFits(partDefOf(a), partDefOf(b)) || shieldFits(partDefOf(b), partDefOf(a)));
  return c.parts.filter((x) => !ps.includes(x) && partDefOf(x)?.kind !== 'breadboard' && partPins(x).some((q) => { const o = at.get(`${q.x},${q.y}`); return o && !header(o.p, o.q, x, q); })).map((x) => x.id);
}
// the parts `ps` carried by f, refused when they land on other parts' leads: the message, or null
function carryOff(c, p, f, rot, keep, what) {
  const ps = carried(c, p), hit = landsOn(c, ps, f);
  if (hit.length) return `${p.id} cannot be ${what}: it would land on the leads of ${hit.join(', ')}, joining them`;
  carry(c, ps, f, rot, keep);
  return null;
}

/** A part moved: its pin 1 to `at`; a breadboard with the parts on it, a board with its shield (#6321); `keep` (default):
 *  its wires' ends with it. Refused when it would land on the leads of other parts (#5162); a shield near a board it fits
 *  goes onto it. */
export const movePart = (m, id, at, { keep = true } = {}) => edit(m, (c) => {
  const p = partIn(c, id);
  if (!p) return `no part ${id} in the circuit`;
  const at0 = pointOf(c, at);
  if (at0.error) return at0.error;
  const pt = snapped(c, p.type, at0, p.rot);   // (a shield onto a board, #6321)
  const dx = pt[0] - p.x, dy = pt[1] - p.y;
  return carryOff(c, p, ([x, y]) => [x + dx, y + dy], 0, keep, 'moved there');
});

/** A part turned a quarter clockwise (`by` quarter turns), about its pin 1; a breadboard with the parts on it; `keep`
 *  (default): its wires' ends with it. Refused when it would land on the leads of other parts (#5162). */
export const rotatePart = (m, id, by = 1, { keep = true } = {}) => edit(m, (c) => {
  const p = partIn(c, id);
  if (!p) return `no part ${id} in the circuit`;
  const k = ((by % 4) + 4) % 4, ox = p.x, oy = p.y;
  const f = ([x, y]) => { let dx = x - ox, dy = y - oy; for (let i = 0; i < k; i++) [dx, dy] = [-dy, dx]; return [ox + dx, oy + dy]; };
  return carryOff(c, p, f, k, keep, 'turned');
});

/** A part's orientation mirrored as seen on the grid (#8554), as a schematic symbol's (#2209): flipped along its own x
 *  axis, its turn the other way (horizontally: left and right swapped; `vertical`: top and bottom). */
export const flipped = (vertical = false) => (p) => { p.mirror = !p.mirror; p.rot = (((vertical ? 2 : 0) - (p.rot || 0)) % 4 + 4) % 4; };
/** The parts of `ps` that are never mirrored (a board, a shield, a breadboard: they turn, #8554), as a message, or null. */
export function unmirrorable(ps) {
  const no = ps.filter((p) => partDefOf(p) && !mirrorable(partDefOf(p))).map((p) => p.id);
  return no.length ? `${no.join(', ')} cannot be mirrored: a board, a shield or a breadboard turns but is never flipped over, as on a real bench` : null;
}

/** A part mirrored (#8554) about its pin 1, horizontally (left and right swapped) or `vertical` (top and bottom); a board, a
 *  shield and a breadboard refused (they turn); `keep` (default): its wires' ends with it. Refused when it would land on
 *  the leads of other parts (#5162). */
export const mirrorPart = (m, id, { vertical = false, keep = true } = {}) => edit(m, (c) => {
  const p = partIn(c, id);
  if (!p) return `no part ${id} in the circuit`;
  const no = unmirrorable(carried(c, p));
  if (no) return no;
  const ox = p.x, oy = p.y, f = vertical ? ([x, y]) => [x, 2 * oy - y] : ([x, y]) => [2 * ox - x, y];
  return carryOff(c, p, f, flipped(vertical), keep, 'mirrored');
});

// ------------------------------------------------------------------ copy and paste (#4066)
/** What a copy of the part `id` holds: { parts, wires } (a breadboard's: the parts on it and the wires between them). */
export function copyParts(m, id) {
  const c = clone(normalizeCircuit(m)), p = partIn(c, id);
  if (!p) return { error: `no part ${id} in the circuit` };
  const ps = carried(c, p);
  const on = new Set(ps.flatMap((x) => [...partPins(x), ...partHoles(x)]).map((q) => `${q.x},${q.y}`));
  const wires = c.wires.filter((w) => [w.points[0], w.points[w.points.length - 1]].every(([x, y]) => on.has(`${x},${y}`)));
  return { parts: ps, wires };
}

/** A copy pasted, moved by [dx, dy] (default: 2 steps right and down), each part and wire a new id, a label taken left
 *  out: { model, ids, wireIds } (the parts' new ids, the wires'). */
export function pasteParts(m, clip, by = [2, 2]) {
  if (!Array.isArray(clip?.parts) || !clip.parts.length) return { error: 'nothing to paste' };
  const ids = [], wireIds = [];
  const r = edit(m, (c) => {
    if (!Array.isArray(by) || by.length !== 2 || !by.every(Number.isInteger)) return 'by: a move [dx, dy] in grid steps';
    for (const q of clip.parts) {
      if (!partDefOf(q)) return `no part '${q.type}' in the library`;
      const p = { ...clone(q), id: newId(c, q.type), x: q.x + by[0], y: q.y + by[1] };
      // (a label another part has left out: its ports named by its id)
      if (p.label && c.parts.some((x) => String(x.label ?? '').toLowerCase() === p.label.toLowerCase())) delete p.label;
      c.parts.push(p);
      ids.push(p.id);
    }
    for (const w of clip.wires || []) { const id = newId(c, 'wire'); c.wires.push({ ...clone(w), id, points: w.points.map(([x, y]) => [x + by[0], y + by[1]]) }); wireIds.push(id); }
    return null;
  });
  return r.error ? r : { ...r, ids, wireIds };
}

/** A part, a wire, a cable (#6328) or an MQTT link (a broker part's, #6701) deleted: a part's wires stay, as on the bench;
 *  its cables and its MQTT links, which name it, go with it (#11685; said by cablesGoneText). */
export const deleteItem = (m, id) => edit(m, (c) => {
  const links = () => c.parts.reduce((k, p) => k + (p.links?.length ?? 0), 0);
  const count = () => c.parts.length + c.wires.length + (c.cables?.length ?? 0) + links(), n = count(), is = (x) => x.id.toLowerCase() === String(id).toLowerCase();
  const name = (p) => String(p.label || p.id).toLowerCase(), cut = c.parts.filter(is).map(name);
  c.parts = c.parts.filter((p) => !is(p));
  c.wires = c.wires.filter((w) => !is(w));
  if (c.cables) c.cables = c.cables.filter((x) => !is(x));
  c.parts = c.parts.map((p) => (p.links?.some(is) ? { ...p, links: p.links.filter((l) => !is(l)) } : p));
  if (count() === n) return `no part, wire or cable ${id} in the circuit`;
  const gone = new Set(cut.filter((x) => !c.parts.some((p) => name(p) === x)));
  if (!gone.size) return null;
  const stays = (l) => ![l.a, l.b].some((e) => gone.has(String(e ?? '').split('.')[0].toLowerCase()));
  if (c.cables) c.cables = c.cables.filter(stays);
  c.parts = c.parts.map((p) => (p.links?.every(stays) === false ? { ...p, links: p.links.filter(stays) } : p));
  return null;
});

/** A circuit's cables and its brokers' MQTT links, one list. */
export const linksIn = (m) => [...(m.cables ?? []), ...(m.parts ?? []).flatMap((p) => p.links ?? [])];
/** What the deletion of the items `ids` of the circuit `m`, `next` now, took with its parts, said: the cables and MQTT links
 *  not among `ids` (#11685); null when none. */
export function cablesGoneText(m, next, ids) {
  const asked = new Set(ids.map((x) => String(x).toLowerCase())), left = new Set(linksIn(next).map((l) => l.id));
  const cut = linksIn(m).filter((l) => !left.has(l.id) && !asked.has(l.id.toLowerCase()));
  if (!cut.length) return null;
  const ends = new Set(cut.flatMap((l) => [l.a, l.b]).map((e) => String(e).split('.')[0].toLowerCase()));
  const of = m.parts.filter((p) => asked.has(p.id.toLowerCase()) && ends.has(String(p.label || p.id).toLowerCase())).map((p) => p.label || p.id);
  return `${of.join(', ')}: its cables deleted with it: ${cut.map((l) => l.id).join(', ')}`;
}

// what a wire's net is joined to (#4932, #4933): the supply's + or −, an IC's VCC (VDD) or GND (VSS) pin, a + or − rail
const RAIL = { vcc: /^(tp|bp)\d+$/i, gnd: /^(tn|bn)\d+$/i };
const joins = (net, dir) => net.pins.some((q) => q.dir === dir) || net.holes.some((h) => RAIL[dir].test(h.name));

/** A wire's colour by default (#4932, #4933): red when its net is joined to VCC (an IC's VCC or VDD pin, the supply's +, a
 *  + rail), black to GND (GND, VSS, −); blue otherwise, or joined to both (a short). */
export function wireColorOf(m, id) {
  const net = circuitNets(m).nets.find((n) => n.wires.includes(id));
  const vcc = !!net && joins(net, 'vcc'), gnd = !!net && joins(net, 'gnd');
  return vcc && !gnd ? 'red' : gnd && !vcc ? 'black' : 'blue';
}

/** A wire added from a place to a place, through `via` bends (grid points); its colour, when none is given, its net's
 *  (wireColorOf: red to VCC, black to GND, else blue); { model, id }. */
export function addWire(m, { from, to, via = [], color, id } = {}) {
  let wid = null;
  const r = edit(m, (c) => {
    const a = pointOf(c, from), b = pointOf(c, to);
    if (a.error) return a.error;
    if (b.error) return b.error;
    if (!Array.isArray(via) || !via.every((q) => Array.isArray(q) && q.length === 2 && q.every(Number.isInteger))) return 'via: the bends, a list of grid points [[x, y], …]';
    if (a[0] === b[0] && a[1] === b[1] && !via.length) return 'a wire joins two different places';
    if (color != null && !WIRE_COLORS.includes(color)) return `color: one of ${WIRE_COLORS.join(', ')}`;
    wid = id || newId(c, 'wire');
    if (partIn(c, wid) || c.wires.some((w) => w.id.toLowerCase() === wid.toLowerCase())) return `${wid}: the circuit has a part or a wire named so`;
    const w = { id: wid, points: [a, ...via, b], color: color ?? 'blue' };
    c.wires.push(w);
    if (color == null) w.color = wireColorOf(c, wid);
    return null;
  });
  return r.error ? r : { ...r, id: wid };
}

/**
 * A part's properties set: its label (its ports' name), an LED's or a display's colour, a switch's position as saved (`on`:
 * a DIP switch's list of its levers, or { lever: k, on }), a clock's frequency (`hz`, in real time), a temperature sensor's
 * temperature (`temp`, °C, #5342), a part's sensed values (its `sense`'s props: an ultrasonic sensor's `cm`, #5456), a
 * motion sensor's hold time (`hold`, s) and jumper (`retrigger`, #5463), an analog part's values (its `values`' props: a
 * resistor's `ohms`, a capacitor's `farads`, #5382), an oscilloscope's settings (`tdiv`, `vdiv`, `vdiv2`, `on1`, `on2`, `pos1`, `pos2`, `source`, `level`, `edge`, `mode`, #5383,
 * #8799: its front panel's keys on the bench too).
 */
export const setPartProps = (m, id, props = {}) => edit(m, (c) => {
  const p = partIn(c, id);
  if (!p) return `no part ${id} in the circuit`;
  const d = partDefOf(p);
  const levels = (d?.inputs || []).filter((x) => x.kind === 'level').length;
  const has = ['label', ...(d?.kind === 'output' && !d.kicad ? ['color'] : []), ...(levels ? ['on'] : []), ...(d?.type === 'clock' ? ['hz'] : []), ...(d?.kind === 'sensor' ? ['temp'] : []), ...(d?.sense || []).map((s) => s.prop), ...(d?.values || []).map((s) => s.prop), ...(d?.choices || []).map((s) => s.prop), ...(d?.type === 'oscilloscope' ? SCOPE_PROPS : []), ...(d?.kind === 'pir' ? ['hold', 'retrigger'] : []), ...(d?.fromModule ? ['generics'] : [])];
  for (const [k, v] of Object.entries(props)) {
    const named = d?.inputs || d?.lamps || d?.kind === 'probe';   // (a probe's label: its row's name in the waveforms)
    if (!has.includes(k) || (k === 'label' && !named)) return `${p.id} (${p.type}) has no property '${k}' (${has.filter((x) => x !== 'label' || named).join(', ') || 'none'})`;
    if (k === 'label') { if (v == null || v === '') delete p.label; else p.label = String(v); }
    // (a module's instance's parameters, #7194: { NAME: integer }, a value null or '' its default again)
    else if (k === 'generics') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return 'generics: { NAME: an integer } (its module\'s generics or parameters)';
      const bad = Object.entries(v).find(([g, x]) => !/^[A-Za-z]\w*$/.test(g) || (x != null && x !== '' && !Number.isInteger(Number(x))));
      if (bad) return `generics: ${bad[0]}: an integer, not '${bad[1]}'`;
      const g = { ...(p.generics ?? {}) };
      for (const [n, x] of Object.entries(v)) { if (x == null || x === '') delete g[n]; else g[n] = Number(x); }
      if (Object.keys(g).length) p.generics = g; else delete p.generics;
    }
    else if (k === 'color') { if (!LED_COLORS.includes(v)) return `color: one of ${LED_COLORS.join(', ')}`; p.color = v; }
    else if (d?.sense?.some((s) => s.prop === k)) {   // (a sensed value, #5456: in its range, a step's multiple)
      const s = d.sense.find((x) => x.prop === k), n = Number(v);
      if (!Number.isFinite(n) || n < s.min || n > s.max) return `${k}: ${s.label.replace(/ \(.*\)$/, '').toLowerCase()} from ${s.min} to ${s.max} ${s.unit}`;
      p[k] = onStep(n, s.step);
    } else if (d?.values?.some((s) => s.prop === k)) {   // (an analog part's value, #5382: "4.7k", "100n", or a number, in its range)
      const s = d.values.find((x) => x.prop === k), n = parseSi(v);
      if (!Number.isFinite(n) || n < s.min || n > s.max) return `${k}: ${s.label.replace(/ \(.*\)$/, '').toLowerCase()} from ${formatSi(s.min, s.unit)} to ${formatSi(s.max, s.unit)} (a number, or as 4.7k, 100n)`;
      p[k] = sig3(n);
    } else if (d?.choices?.some((c) => c.prop === k)) {   // (a choice, #5384: a generator's wave)
      const c = d.choices.find((x) => x.prop === k);
      if (!c.options.includes(v)) return `${k}: ${c.options.join(', ')}`;
      p[k] = v;
    } else if (d?.type === 'oscilloscope' && SCOPE_PROPS.includes(k)) {   // (an oscilloscope's settings, #5383)
      const e = scopeSettingError(k, v);
      if (e) return e;
      p[k] = scopeValue(k, v);
    } else if (k === 'hold') { const h = Number(v); if (!Number.isFinite(h) || h < PIR_HOLD.min || h > PIR_HOLD.max) return `hold: a time from ${PIR_HOLD.min} to ${PIR_HOLD.max} s`; p.hold = Math.round(h); }
    else if (k === 'retrigger') p.retrigger = !!v;
    else if (k === 'temp') { const t = Number(v); if (!Number.isFinite(t) || t < LM75_TEMP.min || t > LM75_TEMP.max) return `temp: a temperature from ${LM75_TEMP.min} to ${LM75_TEMP.max} °C`; p.temp = Math.round(t * 2) / 2; }
    // (above 50 Hz where an FPGA is, whose own clock it is then, #11163)
    else if (k === 'hz') {
      const hz = parseSi(v), max = clockMax(c.parts);
      if (!Number.isFinite(hz) || hz < CLOCK_HZ.min || hz > max) return max > CLOCK_HZ.max ? `hz: a frequency from ${CLOCK_HZ.min} Hz to ${clockText(max)}` : `hz: a frequency from ${CLOCK_HZ.min} to ${CLOCK_HZ.max} Hz`;
      p.hz = hz;
      if (hz === CLOCK_HZ.max && max > hz) p.hzSet = true; else delete p.hzSet;
    }
    else if (levels === 1) p.on = !!v;
    else if (Array.isArray(v)) { if (v.length !== levels) return `on: a list of ${levels} levers' positions`; p.on = v.map(Boolean); }
    else if (v && typeof v === 'object' && Number.isInteger(v.lever) && v.lever >= 1 && v.lever <= levels) { p.on = [...(p.on || [])]; p.on[v.lever - 1] = !!v.on; }
    else return `on: a list of ${levels} levers' positions, or { lever: 1 to ${levels}, on }`;
  }
  return null;
});

/** A wire's properties set (#4121): its colour, as its Properties' Colour. */
export const setWireProps = (m, id, props = {}) => edit(m, (c) => {
  const w = c.wires.find((x) => x.id.toLowerCase() === String(id ?? '').toLowerCase());
  if (!w) return `no wire ${id} in the circuit`;
  for (const [k, v] of Object.entries(props)) {
    if (k !== 'color') return `wire ${w.id} has no property '${k}' (color)`;
    if (!WIRE_COLORS.includes(v)) return `color: one of ${WIRE_COLORS.join(', ')}`;
    w.color = v;
  }
  return null;
});

/** A circuit node's SPI clock (#5384, #6658: its SPI parts' SCK, Hz; null or '': the default 3.125 MHz), as its Properties' SPI
 *  clock and edit_circuit's set of spiHz; the System editor's node field's check (core/bench-edit.js). */
export const setCircuitSpiHz = (m, hz) => edit(m, (c) => {
  if (hz == null || hz === '') { delete c.spiHz; return null; }
  const n = Number(hz);
  if (!(n >= 1 && n <= 100e6)) return `${c.name || 'circuit'}: its SPI clock is a frequency from 1 Hz to 100 MHz, not '${hz}'`;
  c.spiHz = n;
  return null;
});

/** A part's or a wire's properties set (edit_circuit's set): setPartProps' or setWireProps'. */
export function setProps(m, id, props = {}) {
  const c = normalizeCircuit(m);
  if (partIn(c, id)) return setPartProps(m, id, props);
  if (c.wires.some((w) => w.id.toLowerCase() === String(id ?? '').toLowerCase())) return setWireProps(m, id, props);
  return { error: `no part or wire ${id} in the circuit` };
}

/** How the circuit's wires are drawn (#4064, #4080; core/wire-style.js, the schematic's, its default direct): 'direct'
 *  (straight from point to point), 'orthogonal' (horizontal and vertical segments) or 'curved' (smooth curves). */
export const setWireStyle = (m, style) => edit(m, (c) => {
  if (!isWireStyle(style)) return `style: ${WIRE_STYLES.map((s) => s.id).join(', ')}`;
  setStyleOf(c, style, 'direct');
  return null;
});
