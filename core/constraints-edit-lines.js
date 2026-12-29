// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The pins of a PCF, an LPF, a CST, a CCF, a PDC and a QSF edited in place (#10805): their formats say a pin and its other
// properties in statements apart (LOCATE and IOBUF), so each property is changed in the statement that sets it. For
// core/constraints-edit.js editPins, which finds what changed, puts the edits in the text and reads it again.
//   - A value is changed where it is written, the rest of its line untouched; when that is not enough (a property more, one less)
//     the statement is written again as the format writes it, with its other settings.
//   - The last statement that sets a property is the one changed; the property goes from the earlier ones.
//   - Who has the last word, as Silinx's back ends read the file (nextpnr is given the result, never the file):
//       LPF, CST, CCF, PDC   in the order written, a bus's or a pattern's statement over its bits' before it, but its pin, given to
//                            none (packages/silinx-fpga/src/nextpnr-ports.js bitConstraints)
//       PCF                  in the order written, each name a port's own (open-flow-ice40.js nextpnrNames)
//       QSF                  a bit's own over its bus's, wherever they are (mistral-constraints.js)
//     so a property that a later bus's statement sets goes to a line of the pin's own after the last pin's.
// Isomorphic module.
import { PROPS, boardStandard, given, insertion, linesOf, propsOf, put, replacement, stop, values } from './constraints-edit-text.js';
import { escRegExp } from './escape.js';
import { uncommented } from './constraints-units.js';

const own = (o, k) => (Object.hasOwn(o ?? {}, k) ? o[k] : undefined);
// what a statement that sets a pin's place may also set: all (one statement a pin), or nothing
const ONE_STATEMENT = ['pcf', 'ccf'];
const PULL_WORDS = { ccf: { up: 'PULLUP', down: 'PULLDOWN', keeper: 'KEEPER' } };
const pullWord = (format, v) => (PULL_WORDS[format] ? PULL_WORDS[format][v] : { up: 'UP', down: 'DOWN', keeper: 'KEEPER' }[v] ?? 'NONE');
const word = (format, k, v) => (k === 'pull' ? pullWord(format, v) : String(v));
const LETTER = '[\\w.\\-]';

/** The edits of the pins changed (`changes`: editPins', each given its `expect`), a list for apply(). */
export function pinEdits({ device, format, src, read, units, changes, statements, assignments, board, lastPin, eol }) {
  const touched = new Map();   // unit -> Map(net -> its attributes, changed)
  const attrsAt = s => {
    if (!touched.has(s.u)) touched.set(s.u, new Map());
    const nets = touched.get(s.u);
    if (!nets.has(s.net)) nets.set(s.net, { ...s.attrs });
    return nets.get(s.net);
  };
  const near = [], late = [];
  for (const [net, c] of changes) {
    const g = given(format, statements, net), mine = statements.filter(s => s.net === net), asked = own(assignments, net) ?? {};
    const off = c.was.loc && !Object.keys(c.now).length;   // (taken off: its statements go, their other settings too)
    if (off) for (const s of mine) { const a = attrsAt(s); for (const k of Object.keys(a)) delete a[k]; }
    const wanted = { ...c.now };
    c.expect = expected(format, statements, net, c, g);
    const std = c.now.loc && !c.expect.iostandard && standardFor(format, board, c.now.loc);
    if (std) { wanted.iostandard = std; c.expect.iostandard = propsOf({ iostandard: std }).iostandard; }
    const nearLine = {}, lateLine = {};
    for (const k of off ? [] : PROPS) {
      if (c.was[k] === wanted[k]) continue;
      const holders = mine.filter(s => own(s.attrs, k) !== undefined);
      const value = k === 'loc' || (k === 'iostandard' && !std) ? asked[k] : wanted[k];
      if (wanted[k] === undefined) { offFrom(holders, k, asked[k] === null && !ONE_STATEMENT.includes(format), attrsAt); continue; }
      const over = format === 'qsf' ? -1 : statements.findLastIndex(s => s.net !== net && k !== 'loc' && given(format, [s], net)[k]);
      const hosts = holders.length ? holders : format === 'qsf' ? [] : ONE_STATEMENT.includes(format) ? mine : mine.filter(s => k !== 'loc' && own(s.attrs, 'loc') === undefined);
      const host = hosts.at(-1);
      const here = host && statements.indexOf(host) > over;
      offFrom(here ? holders.slice(0, -1) : holders, k, false, attrsAt);
      if (here) attrsAt(host)[k] = value;
      else (over > statements.indexOf(mine.at(-1)) ? lateLine : nearLine)[k] = value;
    }
    const lines = o => (Object.keys(o).length ? linesOf(device, { assignments: put({}, net, o) }) : []);
    // (beside its other statement; a pin that had none, after the last pin's)
    if (mine.length) near.push([mine.at(-1).u, lines(nearLine)]); else late.push(...lines(nearLine));
    late.push(...lines(lateLine));
  }
  const edits = [...touched].flatMap(([u, nets]) => replacement(src, u, written({ device, format, src, read, u, nets }), eol, format));
  for (const [u, lines] of near) if (lines.length) edits.push(insertion(src, units, u, lines, eol));
  if (late.length) edits.push(insertion(src, units, lastPin, late, eol));
  return edits;
}

// the properties the net has once changed: those asked, and for one taken off what another's statement gives
function expected(format, statements, net, c, g) {
  const others = values(given(format, statements.filter(s => s.net !== net), net));
  return Object.fromEntries(PROPS.map(k => [k, c.now[k] !== c.was[k] ? c.now[k] ?? others[k] : g[k]?.value]).filter(([, v]) => v !== undefined));
}

// a property taken from the statements that set it; none: said by the last (PULLMODE=NONE)
function offFrom(holders, k, none, attrsAt) {
  holders.forEach((s, i) => { if (none && i === holders.length - 1) attrsAt(s)[k] = null; else delete attrsAt(s)[k]; });
}

// the board's I/O standard for a pin with none, where the board's own file writes it (constraints-format.js writePins)
function standardFor(format, board, loc) {
  if (ONE_STATEMENT.includes(format)) return null;
  const std = boardStandard(board, String(loc).toUpperCase());
  return format === 'lpf' && std === 'LVCMOS33' ? null : std;
}

// the statement of the unit u with the nets' new attributes: [text], one a pin when it named several, none when nothing is left
function written({ device, format, src, read, u, nets }) {
  const named = Object.entries(u.m.assignments), text = src.slice(u.start, u.end);
  if (named.length === 1) {
    const [[net, was]] = named, now = nets.get(net);
    if (!Object.values(now).some(v => v !== undefined && v !== null)
      && !(format !== 'pcf' && Object.values(now).includes(null))) return [];
    if (format === 'pcf' && !now.loc) return [];
    const t = inText({ format, text, was, now, same: s => { try { return JSON.stringify(sorted(read(s).assignments[net])) === JSON.stringify(sorted(now)); } catch { return false; } } });
    if (t) return [t];
  }
  if (uncommented(format, text) !== text) stop(u, 'a comment is inside this statement: change it in the text');
  const verb = format === 'ccf' && /^\w+/.exec(text)?.[0];
  return named.flatMap(([net, a]) => linesOf(device, { assignments: put({}, net, nets.get(net) ?? a) })).map(l => (verb ? l.replace(/^NET\b/, () => verb) : l));
}
const sorted = o => Object.entries(o ?? {}).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));

// the statement's text with only the values that changed changed, or null (a property more or less, a value that is not found
// once, or a text that does not read as asked)
function inText({ format, text, was, now, same }) {
  const keys = PROPS.filter(k => was[k] !== now[k]);
  if (keys.some(k => was[k] === undefined || now[k] === undefined)) return null;
  let t = text;
  for (const k of keys) {
    const from = word(format, k, was[k]), to = word(format, k, now[k]);
    if (!from || !to) return null;
    const re = new RegExp(`(?<!${LETTER})${escRegExp(from)}(?!${LETTER})`, 'gi');
    if ((t.match(re) || []).length !== 1) return null;
    t = t.replace(re, () => to);
  }
  return same(t) ? t : null;
}

/** A clock's statement with another period, its name and the rest as they are; null when it must be written again. */
export function clockIn(text, now) {
  if (/-waveform\b/.test(text)) return null;
  const to = /-period\s+([\d.]+)/.exec(now)?.[1] ?? /([\d.]+)(?:\s*MHZ;)?\s*$/i.exec(now)?.[1];
  if (/-period\s/.test(text)) return text.replace(/(-period\s+)[\d.]+/, (m, a) => a + to);
  if (/^set_frequency\s/.test(text)) return text.replace(/[\d.]+$/, () => to);
  return /^FREQUENCY\s/i.test(text) ? text.replace(/[\d.]+\s*(?:MHZ|KHZ|HZ)(?=\s*;$)/i, () => `${to} MHZ`) : null;
}
