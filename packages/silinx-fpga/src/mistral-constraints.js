// Silinx toolchain - the Cyclone V's constraints as nextpnr-mistral takes them (#9310-#9314): what its bitstream does not
// apply said, port by port, rather than lost. nextpnr-mistral (0.1.0, 0.2.0) reads a QSF's assignments but writes every pin as
// 3.3-V LVTTL with no weak pull-up (its bitstream.cc: "TODO: configurable pull, IO standard"), so an IO_STANDARD other than
// 3.3-V LVTTL, a WEAK_PULL_UP_RESISTOR ON and any other instance assignment (CURRENT_STRENGTH_NEW, SLEW_RATE…) change nothing:
// each is a warning naming the port and the assignment (#9310). An assignment to a whole bus (-to led) or to a pattern
// (-to led[*]) is one to each of its bits (#9311). A line the reader keeps as it is (the model's `other`) is a warning, but a
// set_global_assignment, the Quartus project's own setting (#9312). A clock asked of a name that is no port of the design is
// a warning, and asks nothing (#9314). Each clock is judged against its own period, not the fastest one's (#9313: nextpnr's
// --freq, the fastest, is the target of all, since it leaves the SDC's clock on the port's net).
import { words } from './xdc.js';

// the standard nextpnr-mistral writes every pin as
const WRITTEN = '3.3-V LVTTL';
const glob = p => new RegExp(`^${p.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\[/g, '\\[').replace(/\]/g, '\\]').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
// a line's options: { name, to, value }; null when it is not an instance assignment to one target
function instance(line) {
  let ws;
  try { ws = words(line).map(w => w.text); } catch { return null; }
  if (ws[0] !== 'set_instance_assignment') return null;
  const o = { rest: [] };
  for (let k = 1; k < ws.length; k++) {
    if (['-name', '-to', '-from', '-entity', '-section_id', '-tag'].includes(ws[k]) && k + 1 < ws.length) o[ws[k].slice(1)] = ws[++k];
    else o.rest.push(ws[k]);
  }
  return o.name && o.to && !o.from && !o.entity ? { name: o.name.toUpperCase(), to: o.to, value: o.rest.join(' ') } : null;
}

/**
 * The QSF's model (bits as nextpnr names them, led[0]) checked against the design's port bits (portBits(): [{ name }]):
 * { model, warnings }: the model with the assignments to a whole bus or a pattern given to each of its bits, its clocks on no
 * port left out; the warnings' texts (without the WARNING:Place - prefix). qsfName: the file's name, in the warnings.
 */
export function mistralConstraints(model, bits, qsfName = 'the QSF') {
  const names = bits.map(b => b.name), has = new Set(names), warnings = [];
  const busOf = n => (/[*?]/.test(n) ? names.filter(b => glob(n).test(b)) : has.has(n) ? [n] : names.filter(b => b.startsWith(`${n}[`)));
  // (#9311) an assignment to a bus or a pattern: each of its bits', a bit's own assignment first; given (bit -> the
  // assignments its targets give it, in order) for the warnings, since nextpnr-mistral applies none of them, whichever wins
  const assignments = {}, given = new Map(names.map(b => [b, []]));
  for (const [n, a] of Object.entries(model.assignments || {})) for (const b of busOf(n)) { assignments[b] = { ...a, ...assignments[b] }; given.get(b).push(a); }
  for (const [n, a] of Object.entries(model.assignments || {})) if (has.has(n)) assignments[n] = { ...assignments[n], ...a };
  const other = [];
  for (const line of model.other || []) {
    const o = instance(line);
    if (o && /[*?]/.test(o.to) && ['IO_STANDARD', 'WEAK_PULL_UP_RESISTOR'].includes(o.name)) {
      const attrs = o.name === 'IO_STANDARD' ? { iostandard: o.value.replace(/^"|"$/g, '') } : /^on$/i.test(o.value) ? { pull: 'up' } : {};
      for (const b of busOf(o.to)) { assignments[b] = { ...attrs, ...assignments[b] }; given.get(b).push(attrs); }
    } else other.push(line);
  }
  // (#9310) what nextpnr-mistral's bitstream does not apply, port by port (each value once)
  for (const b of names) {
    const said = new Set();
    for (const a of given.get(b)) {
      if (a.iostandard && a.iostandard.toUpperCase() !== WRITTEN.toUpperCase()) said.add(`the port ${b}'s IO_STANDARD "${a.iostandard}" is not applied: nextpnr-mistral writes every pin as ${WRITTEN}.`);
      if (a.pull === 'up') said.add(`the port ${b}'s WEAK_PULL_UP_RESISTOR ON is not applied: nextpnr-mistral leaves every pin's weak pull-up off.`);
    }
    warnings.push(...said);
  }
  // (#9312) the lines kept as they are: an instance assignment to a port said as the port's, another line as itself
  for (const line of other) {
    if (/^set_global_assignment\b/.test(line)) continue;
    const o = instance(line), targets = o ? busOf(o.to) : [];
    if (o && targets.length) for (const b of targets) warnings.push(`the port ${b}'s ${o.name} ${o.value} is not applied: nextpnr-mistral does not read it.`);
    else warnings.push(`${qsfName}: "${line}" is not read by the Silinx toolchain: it changes nothing.`);
  }
  // (#9314) a clock of no port
  const clocks = [];
  for (const c of model.clocks || []) {
    if (has.has(c.net)) clocks.push(c);
    else warnings.push(`the clock ${c.name || c.net} (create_clock in ${qsfName}) is on ${c.net}, which is no port of the design: it constrains nothing.`);
  }
  return { model: { ...model, assignments, clocks }, warnings };
}
