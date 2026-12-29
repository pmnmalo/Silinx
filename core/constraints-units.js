// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A constraints text's statements with their places in it, for core/constraints-edit.js's edits in place (#10805): a UCF's and
// an XDC's, split as their readers split them (packages/silinx-fpga/src/ucf-syntax.js, xdc.js). Isomorphic module.
import { statementsAt } from '../packages/silinx-fpga/src/parts.js';

// Silinx's own line of a port with no pin: # NET "led<0>" LOC = "" ;  # unassigned
const UNASSIGNED = /^[ \t]*(#[ \t]*NET[ \t]+"([^"\r\n]*)"[ \t]+LOC[ \t]*=[ \t]*""[ \t]*;[ \t]*#[ \t]*unassigned)(?=[ \t]*(?:#[^\r\n]*)?\r?$)/gmi;

/**
 * The units of a text, in order: [{ start, end (its ';' in a UCF; before it in an XDC), text (no comments, no ';'), line, ls and le
 * (the start and the end of the lines it is on, no line end), sep (what separates two on one line), blank (the net of an
 * unassigned line, a comment: no statement) }].
 */
export function unitsOf(format, src) {
  const units = format === 'ucf' ? ucfUnits(src) : xdcUnits(src);
  units.sort((a, b) => a.start - b.start);
  let line = 1, p = 0;
  for (const u of units) {
    for (; p < u.start; p++) if (src[p] === '\n') line++;
    u.line = line;
    u.ls = src.lastIndexOf('\n', u.start - 1) + 1;
    const nl = src.indexOf('\n', Math.max(u.start, u.end - 1));
    u.le = nl < 0 ? src.length : src[nl - 1] === '\r' ? nl - 1 : nl;
  }
  return units;
}

function ucfUnits(src) {
  const units = statementsAt(src).list.map(s => ({ start: s.start, end: s.terminated ? s.end + 1 : s.start + s.text.trimEnd().length, text: s.text.trim(), sep: ' ' }));
  for (const m of src.matchAll(UNASSIGNED)) {
    const start = m.index + m[0].indexOf('#');
    units.push({ start, end: start + m[1].length, text: m[1], sep: ' ', blank: m[2] });
  }
  return units;
}

// (a line that ends in a backslash goes on in the next, a comment's too; a '#' starts a comment at a command's start)
function xdcUnits(src) {
  const units = [];
  let p = 0;
  while (p < src.length) {
    let end = p;
    for (;;) {
      const nl = src.indexOf('\n', end);
      end = nl < 0 ? src.length : nl;
      if (nl < 0 || !/(^|[^\\])(\\\\)*\\$/.test(src.slice(src.lastIndexOf('\n', nl - 1) + 1, nl).replace(/\r$/, ''))) break;
      end = nl + 1;
    }
    let q = p;
    for (const part of src.slice(p, end).split(';')) {
      // (a backslash at a line's end is a space)
      const lead = /^(?:\s|\\\r?\n)*/.exec(part)[0].length, text = part.slice(lead).trimEnd();
      if (text.startsWith('#')) break;
      if (text) units.push({ start: q + lead, end: q + lead + text.length, text, sep: '; ' });
      q += part.length + 1;
    }
    p = end + 1;
  }
  return units;
}
