// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// SystemVerilog's constraint syntax (IEEE 1800 §18.5), the subset #8689 takes, parsed to core/rand-expr.js's tree: what
// a constraint block holds, without its braces.
//
//   a inside {[0:15], 20};  b != 0;  op == 3 -> b < 8;  if (mode) { a > b; } else a == 0;
//   a dist { 0 := 1, [1:9] :/ 8 };  solve op before b;
//
// Numbers: 12, 8'hFF, 'b1010, 4'd9 (underscores allowed; no x or z: a random value has none). Operators, from the
// tightest: unary ! ~ - +; * / %; + -; << >>; < <= > >= inside; == !=; &; ^; |; &&; ||; ?:. Comments // and /* */.

const KEYWORDS = new Set(['inside', 'dist', 'if', 'else', 'solve', 'before']);
const OPS = ['->', '&&', '||', '==', '!=', '<=', '>=', '<<', '>>', ':=', ':/', '<', '>', '+', '-', '*', '/', '%', '&', '|', '^',
  '!', '~', '?', ':', '(', ')', '{', '}', '[', ']', ',', ';'];

function where(text, at) {
  const before = text.slice(0, at), line = before.split('\n').length, col = at - before.lastIndexOf('\n');
  return text.includes('\n') ? `line ${line}, column ${col}` : `column ${col}`;
}

function lex(text) {
  const toks = [];
  let i = 0;
  const fail = (msg, at = i) => { throw new Error(`constraint: ${where(text, at)}: ${msg}`); };
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    if (text.startsWith('//', i)) { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (text.startsWith('/*', i)) { const e = text.indexOf('*/', i + 2); if (e < 0) fail('a comment not closed'); i = e + 2; continue; }
    const num = /^(\d[\d_]*)?'([sS]?)([bBoOdDhH])([0-9a-fA-F_xXzZ?]+)|^\d[\d_]*/.exec(text.slice(i));
    if (num) {
      let v;
      if (num[3]) {
        const digits = num[4].replace(/_/g, '');
        if (/[xXzZ?]/.test(digits)) fail(`${num[0]}: a random value has no x or z`);
        const base = { b: 2, o: 8, d: 10, h: 16 }[num[3].toLowerCase()];
        if (![...digits.toLowerCase()].every(d => parseInt(d, 16) < base)) fail(`${num[0]}: not a number of base ${base}`);
        v = base === 10 ? BigInt(digits) : BigInt(`0${{ 2: 'b', 8: 'o', 16: 'x' }[base]}${digits}`);
      } else v = BigInt(num[0].replace(/_/g, ''));
      toks.push({ t: 'num', v, at: i, end: i + num[0].length });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_][\w$]*/.exec(text.slice(i));
    if (id) { toks.push({ t: KEYWORDS.has(id[0]) ? id[0] : 'id', v: id[0], at: i, end: i + id[0].length }); i += id[0].length; continue; }
    const op = OPS.find(o => text.startsWith(o, i));
    if (!op) fail(`unexpected '${c}'`);
    toks.push({ t: op, at: i, end: i + op.length });
    i += op.length;
  }
  toks.push({ t: 'eof', at: text.length, end: text.length });
  return toks;
}

/** A constraint block's items (SystemVerilog's syntax) as core/rand-expr.js's constraints; an Error naming where it fails. */
export function parseConstraints(text) {
  const toks = lex(text);
  let p = 0;
  const peek = (t) => toks[p].t === t;
  const fail = (msg) => { throw new Error(`constraint: ${where(text, toks[p].at)}: ${msg}`); };
  const shown = (tk) => (tk.t === 'eof' ? 'the end' : `'${text.slice(tk.at, tk.end)}'`);
  const take = (t) => { if (!peek(t)) fail(`expected '${t}', found ${shown(toks[p])}`); return toks[p++]; };
  const accept = (t) => (peek(t) ? toks[p++] : null);

  const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '<=', '>', '>=', 'inside'], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  function primary() {
    const tk = toks[p];
    if (accept('num')) return { k: 'num', v: tk.v };
    if (accept('id')) return { k: 'id', name: tk.v };
    if (accept('(')) { const e = expr(); take(')'); return e; }
    for (const op of ['!', '~', '-', '+']) if (accept(op)) return { k: 'un', op, a: primary() };
    return fail(`expected a value, found ${shown(tk)}`);
  }
  function range() {
    if (accept('[')) { const lo = expr(); take(':'); const hi = expr(); take(']'); return { lo, hi }; }
    const v = expr();
    return { lo: v, hi: v };
  }
  function binary(level) {
    if (level === LEVELS.length) return primary();
    let a = binary(level + 1);
    for (;;) {
      const op = LEVELS[level].find(o => peek(o));
      if (!op) return a;
      p++;
      if (op === 'inside') {
        take('{');
        const set = [range()];
        while (accept(',')) set.push(range());
        take('}');
        a = { k: 'inside', a, set };
      } else a = { k: 'bin', op, a, b: binary(level + 1) };
    }
  }
  function expr() {
    const c = binary(0);
    if (!accept('?')) return c;
    const a = expr();
    take(':');
    return { k: 'cond', c, a, b: expr() };
  }
  function names() {
    const out = [take('id').v];
    while (accept(',')) out.push(take('id').v);
    return out;
  }
  function block() {
    if (!accept('{')) return [item()];
    const out = [];
    while (!accept('}')) { if (peek('eof')) fail("expected '}'"); out.push(item()); }
    return out;
  }
  function item() {
    const start = toks[p].at, src = () => text.slice(start, toks[p - 1].end).trim();
    if (accept('solve')) {
      const first = names();
      take('before');
      const then = names();
      take(';');
      return { k: 'before', first, then, src: src() };
    }
    if (accept('if')) {
      take('(');
      const c = expr();
      take(')');
      const then = block(), els = accept('else') ? block() : [];
      return { k: 'if', c, then, else: els, src: src() };
    }
    const e = expr();
    if (accept('->')) { const body = block(); return { k: 'impl', c: e, body, src: src() }; }
    if (accept('dist')) {
      take('{');
      const items = [];
      do {
        const { lo, hi } = range();
        const each = accept(':=') ? true : accept(':/') ? false : fail("expected ':=' or ':/'");
        const w = take('num').v;
        items.push({ lo, hi, w, each });
      } while (accept(','));
      take('}');
      take(';');
      return { k: 'dist', e, items, src: src() };
    }
    take(';');
    return { k: 'expr', e, src: src() };
  }

  const out = [];
  while (!peek('eof')) out.push(item());
  return out;
}
