// What to replace in a text to make it another one (#9374): the parts that differ, found by lines (core/text-diff.js) and
// each cut to the characters that differ, so that a shared text (core/collab-doc.js) keeps what lies between two changes,
// where others may be typing. Isomorphic.
//   textSpans(old, text) -> [{ at (in old), del (characters), ins (text) }], in their order, none overlapping
//   spansOver(base, mine, theirs) -> what `mine` changed in `base`, as spans of `theirs`, another text made from it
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

/** What `mine` changed in the text `base`, to be made in `theirs`, which was made from `base` too: its spans in `theirs`. Neither's
 *  text is taken off for the other's: what each put stays, `theirs` first where both put some in one place; what either deleted is
 *  deleted. What `theirs` has of it already (the same part put or deleted in the same place) is not made again (#11983). */
export function spansOver(base, mine, theirs) {
  const T = textSpans(base, theirs), out = [];
  // (where the character `p` of the base, one `theirs` kept, is in `theirs`; for what is put there: after what `theirs` put)
  const to = p => { let d = 0; for (const t of T) { if (t.at + t.del > p && t.at + t.del !== t.at) { if (t.at <= p) return t.at + d + t.ins.length; break; } if (t.at > p) break; d += t.ins.length - t.del; } return p + d; };
  for (const { at, del, ins } of textSpans(base, mine)) {
    if (T.some(t => t.at === at && t.del >= del && t.ins.includes(ins))) continue;
    // (the parts of what it deletes that `theirs` kept: cut where `theirs` changed something)
    const cuts = [];
    let from = at;
    for (const t of T) {
      if (t.at + t.del <= at && !(t.del === 0 && t.at === at)) continue;
      if (t.at >= at + del) break;
      if (t.at > from) cuts.push([from, t.at]);
      from = Math.max(from, t.at + t.del);
    }
    if (from < at + del) cuts.push([from, at + del]);
    if (ins) out.push({ at: to(at), del: 0, ins });
    for (const [a, b] of cuts) out.push({ at: to(a), del: b - a, ins: '' });
  }
  return out;
}
