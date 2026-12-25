// Silinx HLS: the brackets of a C or C++ source, matched before the passes that rewrite its tokens (core/c-struct.js,
// core/cpp-*.js), which look for each one's other end: with one never closed, or closed by another's, they started again
// from the file's first token, for ever. Isomorphic ES module.

import { closing } from './cpp-template.js';

const CLOSE = { __proto__: null, '(': ')', '[': ']', '{': '}' };
const OPEN = { __proto__: null, ')': '(', ']': '[', '}': '{' };
export const unclosedMessage = (o) => `'${o}' is never closed: '${CLOSE[o]}' expected before the end of the file`;
export const unopenedMessage = (c) => `'${c}' closes no '${OPEN[c]}'`;
export const mismatchMessage = (o, c, line) => `'${CLOSE[o]}' expected, to close the '${o}' of line ${line}, not '${c}'`;

export const UNCLOSED_ANGLE = "'<' is never closed: '>' expected";
// (the '<' of a template's parameters or of a library type's arguments, not a comparison's: template <, std::x<, hls::x<, vector<)
const angle = (toks, k) => {
  const p = toks[k - 1], q = toks[k - 2], n = toks[k - 3];
  return p?.t === 'id' && (p.v === 'template' || p.v === 'vector' || (q?.t === 'op' && q.v === '::' && n?.t === 'id' && (n.v === 'std' || n.v === 'hls')));
};

/** The first bracket of the tokens that matches none, { at (its token), message }, or null when all do (cpp: C++'s '<' too). */
export function unmatchedBracket(toks, cpp = false) {
  const open = [];
  for (const t of toks) {
    if (t.t !== 'op') continue;
    if (CLOSE[t.v]) open.push(t);
    else if (OPEN[t.v]) {
      const o = open.pop();
      if (!o) return { at: t, message: unopenedMessage(t.v) };
      if (o.v !== OPEN[t.v]) return { at: t, message: mismatchMessage(o.v, t.v, o.line) };
    }
  }
  const o = open.at(-1);
  if (o) return { at: o, message: unclosedMessage(o.v) };
  const a = cpp ? toks.findIndex((t, k) => t.t === 'op' && t.v === '<' && angle(toks, k) && closing(toks, k) < 0) : -1;
  return a < 0 ? null : { at: toks[a], message: UNCLOSED_ANGLE };
}
