// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A constraints text's statements with their places in it, for core/constraints-edit.js's edits in place (#10805): each format's
// split as its reader splits it (packages/silinx-fpga/src/ucf-syntax.js, xdc.js, pcf.js, lpf.js, cst.js, ccf.js, pdc.js, qsf.js). Isomorphic module.
import { commandsAt, statementsAt } from '../packages/silinx-fpga/src/parts.js';

// a comment's start, where the format's reader takes one
const COMMENT = { ucf: /#/, pcf: /#/, lpf: /#|\/\//, cst: /\/\//, ccf: /#/, pdc: /#/, xdc: /#/, qsf: /#/ };
/** The text `s` (the end of a line, or lines) without its comments. */
export const uncommented = (format, s) => s.split('\n').map(l => { const m = COMMENT[format].exec(l); return m ? l.slice(0, m.index) : l; }).join('\n');

// Silinx's own line of a port with no pin: # NET "led<0>" LOC = "" ;  # unassigned
const UNASSIGNED = /^[ \t]*(#[ \t]*NET[ \t]+"([^"\r\n]*)"[ \t]+LOC[ \t]*=[ \t]*""[ \t]*;[ \t]*#[ \t]*unassigned)(?=[ \t]*(?:#[^\r\n]*)?\r?$)/gmi;

/**
 * The units of a text, in order: [{ start, end (its ';' in it, but in an XDC, a PDC and a QSF), text (no comments; a UCF's no ';'), line, ls and le
 * (the start and the end of the lines it is on, no line end), sep (what separates two on one line), blank (the net of an
 * unassigned line, a comment: no statement) }].
 */
export function unitsOf(format, src) {
  const units = format === 'ucf' ? ucfUnits(src) : format === 'xdc' ? xdcUnits(src) : format === 'pdc' || format === 'qsf' ? tclUnits(format, src) : plainUnits(format, src);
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

const xdcUnits = src => commandsAt(src).map(c => ({ ...c, sep: '; ' }));

// a PDC's and a QSF's commands; a QSF's clock, in a comment, one; a PDC's '#' after a command, with no ';' before it, its comment
function tclUnits(format, src) {
  return commandsAt(src, { comments: format === 'qsf' }).filter(c => !c.comment || CLOCK.test(c.text)).map(({ text, start, end }) => {
    const m = format === 'pdc' ? /[ \t]+#[^{}[\]\n]*$/.exec(text) : null;
    return { start, end: m ? start + m.index : end, text: m ? text.slice(0, m.index) : text, sep: '; ' };
  });
}

// a line's comment that is a clock, Silinx's own in a CST, a CCF and a QSF
const CLOCK = /^(?:#|\/\/)\s*create_clock\s/;

// a PCF's lines; a CST's statements, a line's; an LPF's and a CCF's, to their ';' whatever the lines
function plainUnits(format, src) {
  const units = [];
  let code = '';   // (the text with blanks for its comments, each character in its place)
  for (const raw of src.match(/[^\n]*\n|[^\n]+$/g) || []) {
    const t = raw.trim();
    if ((format === 'cst' || format === 'ccf') && CLOCK.test(t)) { const start = code.length + raw.indexOf(t); units.push({ start, end: start + t.length, text: t, sep: ' ' }); }
    const kept = uncommented(format, raw);
    code += kept.trimEnd().padEnd(raw.length - (raw.endsWith('\n') ? 1 : 0)) + (raw.endsWith('\n') ? '\n' : '');
  }
  for (const m of code.matchAll(format === 'pcf' ? /[^\n]+/g : format === 'cst' ? /[^;\n]+;?|;/g : /[^;]+;?|;/g)) {
    const text = m[0].trim();
    if (!text || text === ';') continue;
    const start = m.index + m[0].indexOf(text);
    units.push({ start, end: start + text.length, text, sep: ' ' });
  }
  return units;
}
