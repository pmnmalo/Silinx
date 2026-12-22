// Test helper (#9399): the texts a JavaScript source gives to a call or a property that shows them (`toast(…)`,
// `title: …`), however they are written: a string, a template, texts joined with +, a choice (a ? b : c, a || b), and
// these inside one another. messagesOf(src, sinks) gives [{ parts, line }], a text's static parts around what it
// interpolates (as test/js-literals.js's templates), one for each choice; what holds no text of its own (a variable, a
// call) is a hole. Enough for this repository's sources, not a full parser.

const OPEN = { '(': ')', '[': ']', '{': '}' };
const MAX = 24;   // (the most texts one expression makes: a choice in a choice…)
const unescape = s => s.replace(/\\(?:u\{([0-9a-f]+)\}|u([0-9a-f]{4})|x([0-9a-f]{2})|(\r?\n)|([\s\S]))/gi, (m, a, b, c, nl, d) =>
  (a || b || c ? String.fromCodePoint(parseInt(a || b || c, 16)) : nl ? '' : { n: '\n', t: '\t' }[d] ?? d));

// the position after the string, template, comment or regular expression at `i`, or `i` when none starts there. `prev`: the
// last significant character before it (a '/' after an operator starts a regular expression)
function skip(src, i, prev) {
  const c = src[i], d = src[i + 1];
  if (c === '/' && d === '/') { const e = src.indexOf('\n', i); return e < 0 ? src.length : e; }
  if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); return e < 0 ? src.length : e + 2; }
  if (c === "'" || c === '"') { let j = i + 1; while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1; return j + 1; }
  if (c === '`') {
    let j = i + 1;
    while (j < src.length && src[j] !== '`') j = src[j] === '\\' ? j + 2 : src[j] === '$' && src[j + 1] === '{' ? closing(src, j + 1) + 1 : j + 1;
    return j + 1;
  }
  if (c === '/' && (!prev || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev))) {
    let j = i + 1, cls = false;
    while (j < src.length && (cls || src[j] !== '/') && src[j] !== '\n') { if (src[j] === '\\') j++; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j++; }
    return j + 1;
  }
  return i;
}

// the last significant character before `i`: a keyword's (return, typeof, case) reads as an operator's
const before = (src, i) => { const s = src.slice(Math.max(0, i - 12), i).trimEnd(); return /\b(?:return|typeof|case)$/.test(s) ? '(' : s.slice(-1); };

// the position of the bracket that closes the one at `i`
function closing(src, i) {
  for (let j = i + 1; j < src.length;) {
    const k = skip(src, j, before(src, j));
    if (k > j) { j = k; continue; }
    if (OPEN[src[j]]) { j = closing(src, j) + 1; continue; }
    if (/[)\]}]/.test(src[j])) return j;
    j++;
  }
  return src.length;
}

// the expression that starts at `i`: to the comma, semicolon or closing bracket that ends it
function expressionAt(src, i) {
  let j = i;
  while (j < src.length) {
    const k = skip(src, j, before(src, j));
    if (k > j) { j = k; continue; }
    if (OPEN[src[j]]) { j = closing(src, j) + 1; continue; }
    if (/[,;)\]}]/.test(src[j])) break;
    j++;
  }
  return src.slice(i, j);
}

// `e` cut at the operators `ops` outside its brackets and texts: [piece, …] and the operators between them
function cut(e, ops) {
  const out = [], at = [];
  let from = 0;
  for (let j = 0; j < e.length;) {
    const k = skip(e, j, before(e, j));
    if (k > j) { j = k; continue; }
    if (OPEN[e[j]]) { j = closing(e, j) + 1; continue; }
    const op = ops.find(o => e.startsWith(o, j));
    if (e.startsWith('?.', j) || e.startsWith('=>', j) || e.startsWith('++', j) || (op === '?' && (e[j + 1] === '?' || e[j - 1] === '?'))) { j += 2; continue; }
    if (op) { out.push(e.slice(from, j)); at.push(op); j += op.length; from = j; continue; }
    j++;
  }
  out.push(e.slice(from));
  return { pieces: out, at };
}

const HOLE = [['', '']];
const join = (a, b) => [...a.slice(0, -1), a.at(-1) + b[0], ...b.slice(1)];
const product = lists => lists.reduce((acc, l) => acc.flatMap(a => l.map(b => join(a, b))).slice(0, MAX), [['']]);

/** The texts the expression `e` can be: [[part, part, …]], a hole between two parts. */
export function textsOf(e) {
  let s = e.trim();
  while (/^(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)/.test(s)) s = s.replace(/^(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)\s*/, '');
  if (!s || /^(?:async\b|function\b)/.test(s)) return HOLE;
  // a ? b : c
  const q = cut(s, ['?']);
  if (q.pieces.length > 1) {
    const rest = s.slice(q.pieces[0].length + 1);
    let depth = 0, at = -1;
    const c = cut(rest, ['?', ':']);
    for (let i = 0, pos = 0; i < c.at.length; i++) { pos += c.pieces[i].length; if (c.at[i] === '?') depth++; else if (depth-- === 0) { at = pos; break; } pos++; }
    if (at < 0 || /=>/.test(q.pieces[0])) return HOLE;
    return [...textsOf(rest.slice(0, at)), ...textsOf(rest.slice(at + 1))].slice(0, MAX);
  }
  if (cut(s, ['=>']).pieces.length > 1 || /^(?:\([^()]*\)|\w+)\s*=>/.test(s)) return HOLE;
  const or = cut(s, ['||', '??']);
  if (or.pieces.length > 1) return or.pieces.flatMap(textsOf).slice(0, MAX);
  const and = cut(s, ['&&']);
  if (and.pieces.length > 1) return textsOf(and.pieces.at(-1));
  if (cut(s, ['===', '!==', '==', '!=', '<', '>']).pieces.length > 1) return HOLE;
  const plus = cut(s, ['+']);
  if (plus.pieces.length > 1) return product(plus.pieces.map(textsOf));
  if (s[0] === '(' && closing(s, 0) === s.length - 1) return textsOf(s.slice(1, -1));
  // ([line, …].join('\n'): its lines, one text each; a line of its own list, ...(a ? [b] : []), too)
  if (s[0] === '[') {
    const end = closing(s, 0);
    if (!/^(?:\.join\('(?:\\n)*'\))?$/.test(s.slice(end + 1))) return HOLE;
    const out = [];
    for (let i = 1; i < end;) { const e = expressionAt(s.slice(0, end), i); out.push(...textsOf(e.trim().replace(/^\.\.\./, ''))); i += e.length + 1; }
    return out;
  }
  if (/^['"]/.test(s) && skip(s, 0) === s.length) return [[unescape(s.slice(1, -1))]];
  if (s[0] === '`' && skip(s, 0) === s.length) {
    const lists = [];
    let from = 1, j = 1;
    while (j < s.length - 1) {
      if (s[j] === '\\') { j += 2; continue; }
      if (s[j] === '$' && s[j + 1] === '{') { const k = closing(s, j + 1); lists.push([[unescape(s.slice(from, j))]], textsOf(s.slice(j + 2, k))); j = from = k + 1; continue; }
      j++;
    }
    return product([...lists, [[unescape(s.slice(from, -1))]]]);
  }
  return HOLE;
}

/** The texts of the source `src` at its `sinks`: [{ parts, line }]. A sink: { re (what comes before the expression, global),
 *  nth (its argument, the first 0 when not given), last (every argument from nth) }. */
export function messagesOf(src, sinks) {
  // (what is in a comment or a text is no code)
  const code = [];
  for (let j = 0, from = 0; j <= src.length;) {
    const k = j < src.length ? skip(src, j, before(src, j)) : j;
    if (k > j || j === src.length) { if (k > j && src[j] !== '/') code.push([from, j + 1]); else code.push([from, j]); if (j === src.length) break; if (src[j] === '`') code.push(...holes(src, j)); from = j = k; continue; }
    j++;
  }
  const isCode = i => code.some(([a, b]) => i >= a && i < b);
  const lineAt = i => src.slice(0, i).split('\n').length;
  const out = [];
  for (const { re, nth = 0, last = false } of sinks) {
    for (const m of src.matchAll(re)) {
      if (!isCode(m.index)) continue;
      let i = m.index + m[0].length;
      for (let n = 0; ; n++) {
        const e = expressionAt(src, i);
        if (n === nth || (last && n > nth)) for (const parts of textsOf(e)) out.push({ parts, line: lineAt(i), at: i });
        i += e.length;
        if (src[i] !== ',' || (n >= nth && !last)) break;
        i++;
      }
    }
  }
  return out;
}

// the code inside a template's ${…}: its ranges
function holes(src, i) {
  const out = [], end = skip(src, i);
  for (let j = i + 1; j < end - 1;) {
    if (src[j] === '\\') { j += 2; continue; }
    if (src[j] === '$' && src[j + 1] === '{') { const k = closing(src, j + 1); out.push([j + 2, k]); j = k + 1; continue; }
    j++;
  }
  return out;
}
