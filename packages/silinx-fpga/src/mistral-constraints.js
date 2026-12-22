// Silinx toolchain - the Cyclone V's constraints as nextpnr-mistral takes them (#9310-#9314, #9320): given to it port bit by
// port bit, and what it does not apply said rather than lost. Since 0.3.0 nextpnr-mistral sets a pin's weak pull-up, its
// standard, 3.3-V LVTTL or 3.3-V LVCMOS, and an output's current strength at them (STRENGTHS); an IO_STANDARD of another
// voltage, another CURRENT_STRENGTH_NEW and any other instance assignment (SLEW_RATE…) are a warning naming the port and the
// assignment (#9310), and are left out of the QSF it is given, since it would warn of them again. An assignment to a whole bus
// (-to led) or to a pattern (-to led[*]) is one to each of its bits, a bit's own first (#9311). A line the reader keeps as it
// is (the model's `other`) is a warning, but a set_global_assignment, the Quartus project's own setting (#9312). A clock asked
// of a name that is no port of the design is a warning, and asks nothing (#9314). Each clock is judged against its own period,
// not the fastest one's (#9313: nextpnr's --freq, the fastest, is the target of all, since it leaves the SDC's clock on the port's net).
import { words } from './xdc.js';

// the standards nextpnr-mistral takes and the current strengths of each (mA), the first an output's default
const STRENGTHS = { '3.3-V LVTTL': [16, 8, 4], '3.3-V LVCMOS': [2] };
const DEFAULT = '3.3-V LVTTL';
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
 * { model, warnings }: the model as nextpnr-mistral is given it, the assignments to a whole bus or a pattern given to each of its
 * bits, those it does not apply and the clocks on no port left out, its `other` the current strengths; the warnings' texts (without the WARNING:Place - prefix). qsfName: the file's name, in the warnings.
 */
export function mistralConstraints(model, bits, qsfName = 'the QSF') {
  const names = bits.map(b => b.name), has = new Set(names), alias = new Map(bits.filter(b => b.bit).map(b => [b.bit, b.name])), warnings = [];
  const busOf = n => (/[*?]/.test(n) ? names.filter(b => glob(n).test(b)) : has.has(n) ? [n] : alias.has(n) ? [alias.get(n)] : names.filter(b => b.startsWith(`${n}[`)));
  // (#9311) an assignment to a bus or a pattern: each of its bits', a bit's own assignment first, then the bus's, a pattern's last
  const assignments = {}, given = Object.entries(model.assignments || {}), other = [];
  const own = given.filter(([n]) => has.has(n)), buses = given.filter(([n]) => !has.has(n)), patterns = [];
  for (const line of model.other || []) {
    const o = instance(line), value = o?.value.replace(/^"|"$/g, '');
    const attrs = !o || !busOf(o.to).length ? null : o.name === 'CURRENT_STRENGTH_NEW' ? { current: value }
      : !/[*?]/.test(o.to) ? null : o.name === 'IO_STANDARD' ? { iostandard: value } : o.name === 'WEAK_PULL_UP_RESISTOR' ? { pull: /^on$/i.test(value) ? 'up' : null } : null;
    if (!attrs) other.push(line);
    else (/[*?]/.test(o.to) ? patterns : has.has(o.to) || alias.has(o.to) ? own : buses).push([o.to, attrs]);
  }
  // (the last of a port's own statements stands, as the reader's)
  for (const list of [patterns, buses, own]) for (const [n, a] of list) for (const b of busOf(n)) assignments[b] = { ...assignments[b], ...a };
  // (#9310, #9320) what nextpnr-mistral does not apply, port by port, and left out of what it is given
  const lines = [];
  for (const b of names) {
    const a = assignments[b];
    if (!a) continue;
    const { current, ...rest } = a, asked = rest.iostandard && Object.keys(STRENGTHS).find(x => x === rest.iostandard.toUpperCase());
    if (rest.iostandard && !asked) {
      warnings.push(`the port ${b}'s IO_STANDARD "${rest.iostandard}" is not applied: nextpnr-mistral takes ${Object.keys(STRENGTHS).join(' and ')} only; the pin is built as ${DEFAULT}.`);
      rest.iostandard = DEFAULT;
    }
    assignments[b] = rest;
    if (current === undefined) continue;
    const standard = asked || DEFAULT, all = STRENGTHS[standard], ma = /^(\d+)\s*mA$/i.exec(current);
    if (ma && all.includes(+ma[1])) lines.push(`set_instance_assignment -name CURRENT_STRENGTH_NEW ${+ma[1]}MA -to ${b}`);
    else warnings.push(`the port ${b}'s CURRENT_STRENGTH_NEW ${current} is not applied: nextpnr-mistral takes ${[...all].reverse().join(', ')} mA at ${standard}; the pin drives at ${all[0]} mA.`);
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
  return { model: { ...model, assignments, clocks, other: lines }, warnings };
}
