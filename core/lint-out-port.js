// Silinx design checks - an output port read by a process or a concurrent statement, which VHDL-93 refuses: which readings
// are said and where (#11591). The elaborated statements know where they start, not where they name the port: that is found
// in the source's text.
import { namesIn } from './schdoc-hdl-block.js';

const ENDS = new Set([';', 'then', 'loop', 'generate']);
/** The place { line, col } of an index of text. */
const placeOf = (text, at) => { const before = text.slice(0, at); return { line: before.split('\n').length, col: at - before.lastIndexOf('\n') }; };
/** The index of a place of text. */
function indexOf(text, { line, col = 1 }) {
  let at = 0;
  for (let k = 1; k < line; k++) { at = text.indexOf('\n', at) + 1; if (!at) return text.length; }
  return at + col - 1;
}
// (comments and strings blanked, the positions kept)
const code = text => text.replace(/--[^\n]*|"[^"\n]*"/g, m => ' '.repeat(m.length));
/** The end of the statement that starts at `at`: an if's and a loop's condition alone, a case's expression. */
function endOf(text, at) {
  const words = /;|\b[a-z]\w*\b/gi;
  words.lastIndex = at;
  const first = words.exec(text)?.[0].toLowerCase();
  for (let m; (m = words.exec(text));) { const w = m[0].toLowerCase(); if (ENDS.has(w) || (first === 'case' && w === 'is')) return m.index; }
  return text.length;
}
const readIn = (text, from, to, name) => {
  const use = namesIn(text.slice(from, to), name)?.find(u => u.use === 'read');
  return use ? placeOf(text, from + use.at) : null;
};
/** Where the statement at `loc` of the source reads the port `name`: { line, col }, or null. */
function statementReads(source, loc, name) {
  if (!source || !loc?.line) return null;
  const text = code(source), at = indexOf(text, loc);
  return readIn(text, at, endOf(text, at), name);
}
/** Where the sensitivity list of the process at `loc` of the source names the port `name`: { line, col }, or null. */
function listReads(source, loc, name) {
  if (!source || !loc?.line) return null;
  const text = code(source), at = indexOf(text, loc), open = /(?:[^\s:]+\s*:\s*)?(?:postponed\s+)?process\s*\(/iy;   // (its label first)
  open.lastIndex = at;
  if (!open.test(text)) return null;
  let to = open.lastIndex;
  for (let depth = 1; to < text.length && depth; to++) if (text[to] === '(') depth++; else if (text[to] === ')') depth--;
  return readIn(text, open.lastIndex - 1, to, name);
}
// the name an expression of a sensitivity list starts with, as in q, q(1), q.x, in lower case; null when it has none
function rootName(e) {
  while (e?.base) e = e.base;
  return e?.op === 'ref' || e?.op === 'apply' ? String(e.name).toLowerCase() : null;
}
/** Whether a statement is a wait whose sensitivity list names the output port, as in wait on q. */
export const waitsOnPort = (s, port, source) => s.k === 'wait' && !!s.triggers?.some(t => t.sig === port.sig) && !!statementReads(source, s.loc, port.name);
/**
 * Where the process or concurrent statement `p` reads the output port `port` of its unit: [{ line, col }], its sensitivity
 * list's reading (HDLParsers:1401 in XST) and the first of its statements', one place for each line. `stmt`: that first
 * statement, null when none reads it; `source`: the text p is of.
 */
export function outPortPlaces(p, port, stmt, source) {
  const out = [], name = String(port.name).toLowerCase();
  if (Array.isArray(p.sens) && p.triggers?.some(t => t.sig === port.sig) && p.sens.some(s => rootName(s.expr) === name)) {
    out.push(listReads(source, p.loc, port.name) ?? { line: p.loc?.line ?? 1 });
  }
  if (stmt) {
    const at = statementReads(source, stmt.loc, port.name) ?? { line: stmt.loc?.line ?? p.loc?.line ?? 1 };
    if (!out.some(o => o.line === at.line)) out.push(at);
  }
  return out;
}
