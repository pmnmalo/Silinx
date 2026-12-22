// What to replace in a text to make it another one (#9374): the parts that differ, found by lines (core/text-diff.js) and
// each cut to the characters that differ, so that a shared text (core/collab-doc.js) keeps what lies between two changes,
// where others may be typing. Isomorphic.
//   textSpans(old, text) -> [{ at (in old), del (characters), ins (text) }], in their order, none overlapping
import { diffLines } from './text-diff.js';

const CELLS = 5e6;   // (the most the search by lines keeps: past it, one part)
const HIGH = /[\uD800-\uDBFF]/, LOW = /[\uDC00-\uDFFF]/;

// the changed middle of two texts, their common ends left out (a pair of surrogates never cut)
function middle(old, text, at) {
  let a = 0, b = 0;
  const n = Math.min(old.length, text.length);
  while (a < n && old.charCodeAt(a) === text.charCodeAt(a)) a++;
  if (a > 0 && HIGH.test(old[a - 1])) a--;
  while (b < n - a && old.charCodeAt(old.length - 1 - b) === text.charCodeAt(text.length - 1 - b)) b++;
  if (b > 0 && LOW.test(old[old.length - b])) b--;
  return { at: at + a, del: old.length - a - b, ins: text.slice(a, text.length - b) };
}

// where each line starts, and the text's end
function starts(t) {
  const out = [0];
  for (let i = t.indexOf('\n'); i !== -1; i = t.indexOf('\n', i + 1)) out.push(i + 1);
  if (out.at(-1) !== t.length) out.push(t.length);
  return out;
}

export function textSpans(old, text) {
  if (old === text) return [];
  // (an end mark on the last line: a final newline only one has is a difference)
  const ops = diffLines(`${old}\0`, `${text}\0`, { cells: CELLS });
  if (!ops) return [middle(old, text, 0)];
  const A = starts(`${old}\0`), B = starts(`${text}\0`), out = [];
  let i = 0, j = 0;
  for (let k = 0; k < ops.length;) {
    if (ops[k].op === '=') { i++; j++; k++; continue; }
    const i0 = i, j0 = j;
    for (; k < ops.length && ops[k].op !== '='; k++) if (ops[k].op === '-') i++; else j++;
    out.push(middle(old.slice(A[i0], A[i]), text.slice(B[j0], B[j]), A[i0]));
  }
  return out.filter(s => s.del || s.ins);
}
