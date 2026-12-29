// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What core/constraints-edit.js and core/constraints-edit-lines.js share to edit a constraints file in place (#10805): a pin's
// properties, the statement that gives each, the lines a format writes, and a statement's or a line's place in the text.
// Isomorphic module.
import { ucfPattern } from '../packages/silinx-fpga/src/parts.js';
import { writePins } from './constraints-format.js';
import { uncommented } from './constraints-units.js';

export const PROPS = ['loc', 'iostandard', 'pull', 'drive', 'slew', 'clockDedicatedRoute'];

export const put = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });

// a pin's properties, one way of writing each; none of the empty ones
export function propsOf(a) {
  const out = {};
  for (const k of PROPS) {
    const v = a?.[k];
    if (v === undefined || v === null || v === '') continue;
    out[k] = k === 'loc' || k === 'iostandard' ? String(v).toUpperCase() : k === 'drive' ? parseInt(v, 10) : k === 'slew' ? String(v).toLowerCase() : v;
  }
  return out;
}

/** Does the name `name` of the file give its properties to the net `net` too: one with wildcards, or an XDC's whole bus? */
export function covers(format, name, net) {
  if (name === net) return false;
  if (format === 'pcf') return false;   // (each name a port's own)
  if (/[*?]/.test(name)) return format === 'ucf' ? ucfPattern(name, 'i').test(net) : ucfPattern(name).test(net.replace(/<(\d+)>$/, '[$1]'));
  return format !== 'ucf' && net.startsWith(`${name}<`);
}

/** The properties the statements give the net, the last that sets each winning: { k: { value, by (the statement's index), general } }; a
 *  QSF's own over its bus's; a bus's pin nobody's but in a UCF and an XDC (core/constraints-edit-lines.js). */
export function given(format, statements, net) {
  const out = {}, ordered = ['ucf', 'xdc'].includes(format);
  statements.forEach((s, by) => {
    const general = s.net !== net;
    if (general && !covers(format, s.net, net)) return;
    // (an explicit none, PULLMODE=NONE, over a bus's)
    if (!ordered && s.attrs.pull === null && !(format === 'qsf' && general && out.pull && !out.pull.general)) out.pull = { value: undefined, by, general };
    for (const [k, value] of Object.entries(propsOf(s.attrs))) {
      if (!ordered && general && (k === 'loc' || (format === 'qsf' && out[k] && !out[k].general))) continue;
      out[k] = { value, by, general };
    }
  });
  return out;
}
export const values = g => Object.fromEntries(Object.entries(g).map(([k, x]) => [k, x.value]));

// the board's I/O standard for a pin, an XDC's pin with none (Vivado has no default)
export function boardStandard(board, loc) {
  const r = board?.resources?.find(x => x.pins.some(p => String(p).toUpperCase() === loc));
  return r?.pinIostandards?.[loc] || r?.iostandard || null;
}

// the lines the format writes of a model, no heading nor comment
export const linesOf = (device, model) => writePins(device, { header: '', ...model }).split('\n').filter(l => l.trim() && (!l.startsWith('#') || /^# create_clock /.test(l)));

// a new text for the statement at u: alone on its lines, or among others (`parts`: one line each)
export function replacement(src, u, parts, eol, format) {
  const { ls, le } = u, alone = !src.slice(ls, u.start).trim() && !/[^\s;]/.test(uncommented(format, src.slice(u.end, le)));
  if (parts.length) return [{ from: u.start, to: u.end, text: parts.join(alone ? eol : u.sep) }];
  let to = u.end;
  if (u.sep !== ' ') { const semi = /^[ \t]*;/.exec(src.slice(to, le)); if (semi) to += semi[0].length; }
  const rest = src.slice(to, le);
  if (!alone || rest.trim()) return [{ from: u.start, to: to + /^[ \t]*/.exec(rest)[0].length, text: '' }];
  // (the whole line goes, with its end; the last one with no end, with the one before it)
  const next = /^\r?\n/.exec(src.slice(le));
  return [next ? { from: ls, to: le + next[0].length, text: '' } : { from: ls - (/\r?\n$/.exec(src.slice(0, ls))?.[0].length ?? 0), to: le, text: '' }];
}

export function stop(u, why) { throw new Error(`line ${u?.line ?? 1}: ${why}`); }

// new lines after the statement u's line (null: at the end of the file)
export function insertion(src, units, u, lines, eol) {
  let p = u ? u.le : src.length;
  // (a statement that starts on that line and ends on another: after it)
  for (const x of units) if (x.start < p && x.end > p) p = x.le;
  if (p >= src.length) {
    const open = src && !/\n$/.test(src);
    return { from: src.length, to: src.length, text: `${open ? eol : ''}${lines.join(eol)}${open ? '' : eol}` };
  }
  return { from: p, to: p, text: lines.map(l => `${eol}${l}`).join('') };
}
