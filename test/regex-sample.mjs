// A sample text a regular expression matches (#6273): each translation pattern's own sample, to check that the
// pattern t() takes first for it is that one (an earlier catch-all would hide it). The shortest text of each part: a
// group's first alternative, a class's first character, a quantifier's least count (one for * and ?, so an optional
// part is in the sample: the specific pattern's text, not a shorter one an earlier pattern may take).

const ESC = { d: '3', w: 'a', s: ' ', S: 'a', D: 'a', W: ' ', n: '\n', t: '\t', r: '\r', b: '', B: '' };
const CANDIDATES = ['a', 'x', '3', ' ', 'Z', '_', '-', '.', 'é'];

// parse a class [..] at i (after '['): its sample character and the index after ']'
function classSample(src, i) {
  let neg = false;
  if (src[i] === '^') { neg = true; i++; }
  const items = [];   // [lo, hi] ranges or escapes
  let first = true;
  while (i < src.length && (src[i] !== ']' || first)) {
    first = false;
    let c = src[i++];
    if (c === '\\') { const e = src[i++]; items.push(ESC[e] !== undefined && /[dwsSDW]/.test(e) ? { esc: e } : { lo: unescape1(e), hi: unescape1(e) }); continue; }
    if (src[i] === '-' && src[i + 1] !== ']' && i + 1 < src.length) { let hi = src[i + 1]; i += 2; if (hi === '\\') hi = unescape1(src[i++]); items.push({ lo: c, hi }); continue; }
    items.push({ lo: c, hi: c });
  }
  const inSet = ch => items.some(it => it.esc ? new RegExp(`\\${it.esc}`, 'u').test(ch) : ch >= it.lo && ch <= it.hi);
  let ch;
  if (neg) ch = CANDIDATES.find(c => !inSet(c));
  else ch = items.map(it => (it.esc ? ESC[it.esc] : it.lo)).find(c => c.trim()) ?? (items[0].esc ? ESC[items[0].esc] : items[0].lo);   // a visible one first
  return [ch ?? 'a', i + 1];
}
const unescape1 = e => ({ n: '\n', t: '\t', r: '\r' })[e] ?? e;

/** A text `re` matches, or null when the generator cannot make one (a lookahead, a backreference it cannot follow). */
export function sampleOf(re) {
  const src = re.source;
  const groups = [];
  let i = 0;
  // an alternation: its first branch
  function alt() {
    const out = seq();
    while (src[i] === '|') { i++; seq(); }
    return out;
  }
  function seq() {
    let out = '';
    while (i < src.length && src[i] !== '|' && src[i] !== ')') {
      let atom = item();
      if (atom === null) return null;
      // quantifier
      let q = src[i];
      if (q === '*' || q === '+' || q === '?') { i++; if (src[i] === '?') i++; }
      else if (q === '{' && /^\{\d+(,\d*)?\}/.test(src.slice(i))) {
        const m = src.slice(i).match(/^\{(\d+)(,\d*)?\}/); i += m[0].length; if (src[i] === '?') i++;
        atom = atom.repeat(Math.max(1, +m[1]));
      }
      out += atom;
    }
    return out;
  }
  function item() {
    const c = src[i++];
    if (c === '^' || c === '$') return '';
    if (c === '.') return 'a';
    if (c === '[') { const [ch, j] = classSample(src, i); i = j; return ch; }
    if (c === '\\') {
      const e = src[i++];
      if (/\d/.test(e)) { const g = groups[+e - 1]; return g ?? null; }
      if (e === 'u' && src[i] === '{') { const j = src.indexOf('}', i); const cp = parseInt(src.slice(i + 1, j), 16); i = j + 1; return String.fromCodePoint(cp); }
      if (e === 'u') { const cp = parseInt(src.slice(i, i + 4), 16); i += 4; return String.fromCharCode(cp); }
      if (e === 'x') { const cp = parseInt(src.slice(i, i + 2), 16); i += 2; return String.fromCharCode(cp); }
      return ESC[e] ?? e;
    }
    if (c === '(') {
      let capture = true;
      if (src[i] === '?') {
        if (src[i + 1] === ':') { i += 2; capture = false; }
        else if (src[i + 1] === '<' && src[i + 2] !== '=' && src[i + 2] !== '!') { i = src.indexOf('>', i) + 1; }
        else if (src[i + 1] === '=' || src[i + 1] === '!') { i += 2; const save = groups.length; alt(); i++; groups.length = save; return ''; }   // a lookahead: nothing (the sample is tested)
        else return null;   // a lookbehind
      }
      const idx = capture ? groups.push(undefined) - 1 : -1;
      const out = alt();
      i++;   // ')'
      if (out === null) return null;
      if (capture) groups[idx] = out;
      return out;
    }
    return c;
  }
  const out = alt();
  return out !== null && re.test(out) ? out : null;
}
