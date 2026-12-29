// Silinx ASM charts - the expression language (#405: out of core/asm.js): its tokenizer and parser, conditions and
// actions, and an expression written back.
import {
  bits
} from './asm.js';
import { MAX_NESTING } from './util.js';
import { overlineToSlash } from './overline.js';
export { overlineToSlash };

// ---------------------------------------------------------------------------------------
// Expression language: tokenizer + parser
// ---------------------------------------------------------------------------------------

const OPS = ['&&', '||', '==', '!=', '/=', '<<', '>>', '<=', '>=', ':=', '<', '>', '!', '~', '&', '|', '^', '+', '-', '(', ')', '[', ']', ':', '='];
const WORD_OPS = { and: '&&', or: '||', not: '!', xor: '^' };

// (pos: the offending character's index in the text, when known: the error's column)
class ExprError extends Error { constructor(msg, pos) { super(msg); this.pos = pos; } }

// The deepest a drawing's expression nests (#3559: an ASM chart's, a state diagram's, a Petri net's condition or action,
// a truth table's expression): parentheses, unary operators, and the operators of a chain (a & b & c: each one a level).
// The parser and every pass after it (the checks, the generators, the simulation) recurse once per level. Half the HDL
// front end's MAX_NESTING (#3395): the HDL generated from it nests up to twice as deep (a Verilog NOT and its
// parentheses), and compiles. A deeper one is the box's (the cell's) error.
export const DRAWING_NESTING = MAX_NESTING / 2;
export const DRAWING_NESTING_MESSAGE = `expression nested more than ${DRAWING_NESTING} levels deep (parentheses, operators)`;
// whether an expression's tree (kids(node): its operands) is more than DRAWING_NESTING levels deep, without recursing
// (the truth tables' expressions too, core/logic.js)
export function deeperThanLimit(ast, kids) {
  const stack = [[ast, 0]];   // (the levels of operators above an operand)
  while (stack.length) {
    const [e, d] = stack.pop();
    if (d > DRAWING_NESTING) return true;
    for (const x of kids(e)) stack.push([x, d + 1]);
  }
  return false;
}
const operands = (e) => (e.k === 'un' ? [e.a] : e.k === 'bin' ? [e.a, e.b] : []);

function parseBased(widthStr, base, digits, src) {
  const clean = digits.replace(/_/g, '');
  const b = base.toLowerCase();
  if (/[xz?]/i.test(clean)) throw new ExprError(`x/z digits are not supported in literal ${src}`);
  const radix = { b: 2, o: 8, d: 10, h: 16 }[b];
  const valid = { b: /^[01]+$/, o: /^[0-7]+$/, d: /^[0-9]+$/, h: /^[0-9a-f]+$/i }[b];
  if (!valid.test(clean)) throw new ExprError(`invalid digits in literal ${src}`);
  let v = 0n;
  for (const ch of clean.toLowerCase()) v = v * BigInt(radix) + BigInt(parseInt(ch, 16));
  let w = widthStr ? parseInt(widthStr, 10) : (b === 'd' ? null : clean.length * { b: 1, o: 3, h: 4 }[b]);
  if (w === 0) throw new ExprError(`zero-width literal ${src}`);
  return { k: 'lit', v, w, base: b };
}

// the tokens' patterns, sticky: each one read at the current position (#3559: in a time linear in the text's length)
const T_BIT = /'([01])'/y;
const T_BASED = /(\d+)?\s*'[sS]?([bBoOdDhH])\s*([0-9a-fA-F_xXzZ?]+)/y;
const T_HEX = /0[xX]([0-9a-fA-F_]+)/y;
const T_BIN = /0[bB]([01_]+)/y;
const T_DEC = /\d[\d_]*/y;
const T_BITS = /"([01_]*)"/y;
const T_BADBITS = /"[^"]*"?/y;
const T_ID = /[A-Za-z_][A-Za-z0-9_]*/y;

// A condition's Boolean-algebra notations (#3907): AND as a point, a middle dot or ∧ (a.b, a·b), NOT as ¬, a prefix slash
// (/a) or a postfix apostrophe (a'), OR as ∨ or a plus (a + b, OR but in a comparison's operand: boolPlus). They are
// the logical operators (&&, ||, !): the same tree, the same HDL, as the C-style form.
const AND_DOTS = ['.', '\u00b7', '\u22c5'];
// logic's signs (¬a, a ∧ b, a ∨ b, a ⊕ b)
const LOGIC_SIGNS = { '\u00ac': '!', '\u2227': '.', '\u2228': '||', '\u2295': '^' };
// whether a token ends an operand (a postfix apostrophe follows one: a', (a+b)', a[2]')
const endsOperand = (tk) => tk && (tk.t === 'id' || tk.t === 'lit' || (tk.t === 'op' && [')', ']', "'"].includes(tk.v)));

function tokenize(src, cond = false) {
  const toks = [];
  let i = 0;
  const at = (re) => { re.lastIndex = i; return re.exec(src); };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    let m;
    if (cond && c === "'" && endsOperand(toks[toks.length - 1])) {
      toks.push({ t: 'op', v: "'", pos: i });
      m = [c];
    } else if (cond && AND_DOTS.includes(c)) {
      if (c === '.' && /\d/.test(src[i - 1] ?? '') && /\d/.test(src[i + 1] ?? '')) {
        throw new ExprError(`a condition has no real numbers ('.' is AND: a.b)`, i);
      }
      toks.push({ t: 'op', v: '.', pos: i });
      m = [c];
    } else if (cond && LOGIC_SIGNS[c]) {
      toks.push({ t: 'op', v: LOGIC_SIGNS[c], pos: i });
      m = [c];
    } else if (cond && c === '/' && src[i + 1] !== '=') {
      toks.push({ t: 'op', v: '/', pos: i });
      m = [c];
    } else if ((m = at(T_BIT))) {
      toks.push({ t: 'lit', v: { k: 'lit', v: BigInt(m[1]), w: 1, base: 'b' }, pos: i });
    } else if ((m = at(T_BASED))) {
      toks.push({ t: 'lit', v: parseBased(m[1], m[2], m[3], m[0]), pos: i });
    } else if ((m = at(T_HEX))) {
      toks.push({ t: 'lit', v: parseBased(null, 'h', m[1], m[0]), pos: i });
    } else if ((m = at(T_BIN))) {
      toks.push({ t: 'lit', v: parseBased(null, 'b', m[1], m[0]), pos: i });
    } else if ((m = at(T_DEC))) {
      toks.push({ t: 'lit', v: { k: 'lit', v: BigInt(m[0].replace(/_/g, '')), w: null, base: 'd' }, pos: i });
    } else if ((m = at(T_BITS))) {
      const bits = m[1].replace(/_/g, '');
      if (!bits) throw new ExprError('empty bit-string literal ""');
      toks.push({ t: 'lit', v: { k: 'lit', v: BigInt('0b' + bits), w: bits.length, base: 'b' }, pos: i });
    } else if ((m = at(T_BADBITS))) {
      throw new ExprError(`bit-string literal ${m[0]} may only contain 0, 1 and _`);
    } else if ((m = at(T_ID))) {
      const low = m[0].toLowerCase();
      if (WORD_OPS[low]) toks.push({ t: 'op', v: WORD_OPS[low], pos: i, ...(low === 'and' ? { bool: true } : {}) });
      else if (low === 'true' || low === 'false') toks.push({ t: 'lit', v: { k: 'lit', v: low === 'true' ? 1n : 0n, w: 1, base: 'b' }, pos: i });
      else toks.push({ t: 'id', v: m[0], pos: i });
    } else {
      const op = OPS.find((o) => src.startsWith(o, i));
      if (!op) throw new ExprError(cond && c === "'" ? "unexpected ' (NOT after an operand: a')" : `unexpected character '${c}'`, i);
      toks.push({ t: 'op', v: op, pos: i });
      m = [op];
    }
    i += m[0].length;
    Object.assign(toks[toks.length - 1], { end: i, text: m[0] });
  }
  toks.push({ t: 'eof', v: '', pos: src.length });
  if (cond) boolPlus(toks);
  return toks;
}

/** The identifiers of an expression (a condition's when `cond`, an action's else): [{ name, pos }], its literals, word
 *  operators (and, or, not, xor) and true / false not among them; null when it does not tokenize (#7644: a signal renamed
 *  in it, core/signal-rename.js). */
export function exprIdents(src, cond = false) {
  try { return tokenize(String(src ?? ''), cond).filter((tk) => tk.t === 'id').map((tk) => ({ name: tk.v, pos: tk.pos })); } catch { return null; }
}

// A condition's `+` (#3907): OR (Boolean algebra's a + b), but addition in a comparison's or a shift's operand
// (count + 1 >= max, (a + b) == c), as in the HDL. A token span between two logical operators (&&, ||, &, |, ^, AND's
// point) adds when it holds a comparison or a shift, or lies in a parenthesis that does; an OR `+` is marked `or`.
const SPLITS = new Set(['&&', '||', '&', '|', '^', '.']);
const ARITH = new Set(['==', '!=', '/=', '=', '<', '>', '<=', '>=', '<<', '>>']);
function boolPlus(toks) {
  const spans = [{ cmp: false, parent: -1 }];
  const frames = [0];        // per open parenthesis: the span it lies in
  let cur = 0;
  const plus = [];           // [token, span]
  for (const tk of toks) {
    if (tk.t !== 'op') continue;
    if (tk.v === '(' || tk.v === '[') { frames.push(cur); spans.push({ cmp: false, parent: cur }); cur = spans.length - 1; }
    else if (tk.v === ')' || tk.v === ']') { if (frames.length > 1) cur = frames.pop(); }
    else if (SPLITS.has(tk.v)) { spans.push({ cmp: false, parent: spans[cur].parent }); cur = spans.length - 1; }
    else if (ARITH.has(tk.v)) spans[cur].cmp = true;
    else if (tk.v === '+') plus.push([tk, cur]);
  }
  // (a parenthesis' spans come after the span it lies in)
  const arith = [];
  spans.forEach((sp, k) => { arith[k] = sp.cmp || (sp.parent >= 0 && arith[sp.parent]); });
  for (const [tk, k] of plus) if (!arith[k]) tk.or = true;
}

const BIN_LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-']];

function makeParser(toks, condMode) {
  let p = 0, nest = 0;
  const peek = () => toks[p];
  const opv = (tk) => {
    if (tk.t !== 'op') return null;
    if (tk.v === '.') return '&&';
    if (tk.or) return '||';
    if (condMode && tk.v === '=') return '==';
    if (tk.v === '/=') return '!=';
    return tk.v;
  };
  // a token as it is said: a literal as it was written (its v is its value, #10816)
  const said = (tk) => (tk.t === 'lit' ? tk.text : tk.v);
  const expect = (v) => {
    const tk = toks[p];
    if (opv(tk) !== v) throw new ExprError(`expected '${v}' ${tk.t === 'eof' ? 'at end' : `near '${said(tk)}'`}`, tk.pos);
    p++;
  };
  // an operand and its postfix NOTs (a', a'': #3907)
  function primary() {
    let e = operand();
    while (peek().t === 'op' && peek().v === "'") {
      p++;
      e = { k: 'un', op: '!', a: e };
    }
    return e;
  }
  function operand() {
    const tk = toks[p];
    if (tk.t === 'lit') { p++; return tk.v; }
    if (tk.t === 'id') {
      p++;
      // bit / slice selection: name[i], name[h:l], name(i), name(h downto l)
      const open = opv(peek());
      if (open !== '[' && open !== '(') return { k: 'id', name: tk.v };
      p++;
      const close = open === '[' ? ']' : ')';
      const idx = () => {
        const n = toks[p];
        if (n.t !== 'lit' || n.v.w != null) throw new ExprError(`bit index of '${tk.v}' must be a decimal number`, n.pos);
        p++;
        return Number(n.v.v);
      };
      const hi = idx();
      let lo = hi;
      if (open === '[' && opv(peek()) === ':') { p++; lo = idx(); }
      else if (open === '(' && peek().t === 'id' && peek().v.toLowerCase() === 'downto') { p++; lo = idx(); }
      expect(close);
      if (lo > hi) throw new ExprError(`slice ${tk.v}[${hi}:${lo}]: the left index must be the higher one`);
      return { k: 'sel', name: tk.v, hi, lo };
    }
    const o = opv(tk) === '/' ? '!' : opv(tk);   // (a condition's prefix slash: NOT, #3907)
    if ((o === '(' || o === '!' || o === '~' || o === '-') && ++nest > DRAWING_NESTING) throw new ExprError(DRAWING_NESTING_MESSAGE);
    if (o === '(') { p++; const e = binary(0); expect(')'); nest--; return e; }
    if (o === '!' || o === '~' || o === '-') { p++; const e = { k: 'un', op: o, a: primary() }; nest--; return e; }
    if (tk.t === 'eof') throw new ExprError('unexpected end of expression', tk.pos);
    throw new ExprError(unexpected(tk), tk.pos);
  }
  const unexpected = (tk) => (tk.v === '/' ? "unexpected '/' (a condition has no division: '/' before an operand is NOT, /a)"
    : tk.v === "'" ? "unexpected ' (NOT after an operand: a')" : `unexpected '${said(tk)}'`);
  function binary(level) {
    if (level >= BIN_LEVELS.length) return primary();
    let a = binary(level + 1);
    for (;;) {
      const o = opv(peek());
      if (!o || !BIN_LEVELS[level].includes(o)) return a;
      p++;
      a = { k: 'bin', op: o, a, b: binary(level + 1) };
    }
  }
  return {
    expr() {
      const e = binary(0);
      if (peek().t !== 'eof') {
        const tk = peek();
        // two operands side by side (a b, a'b): not an AND, names having several letters (#3907)
        throw new ExprError(tk.t === 'id' || tk.t === 'lit' || opv(tk) === '(' ? `unexpected '${said(tk)}' (an operator missing before it: a && b, a.b)` : unexpected(tk), tk.pos);
      }
      if (deeperThanLimit(e, operands)) throw new ExprError(DRAWING_NESTING_MESSAGE);
      return e;
    },
    toks, get pos() { return p; }, set pos(v) { p = v; },
  };
}

/** Parse a condition. Returns { ast } or { error, column } (column: 1 for the text's first character, when known). */
export function parseCondition(src) {
  try {
    if (!String(src ?? '').trim()) return { error: 'empty condition' };
    // (the overbar, a̅, read as /(a): #3915)
    return { ast: makeParser(tokenize(overlineToSlash(String(src)), true), true).expr() };
  } catch (e) {
    if (e instanceof ExprError) return e.pos == null ? { error: e.message } : { error: e.message, column: e.pos + 1 };
    throw e;
  }
}

/** A valid condition's warnings (#10820): an XOR or a | that is, with no parentheses, an operand of an AND in the Boolean
 *  notation (. · ∧ and), looser here than it is in a truth table: a ^ b.c is (a ^ b).c in a condition, and a ^ (b.c) in a
 *  truth table. && and & are read as in C and Verilog: not said. A message for each chain of ANDs, with both readings of its
 *  text. cond false: an action's value (its only Boolean AND the word). */
export function looseAndWarnings(src, cond = true) {
  const text = cond ? overlineToSlash(String(src ?? '')) : String(src ?? ''), out = [];
  const chain = () => ({ ands: [], ors: [], xors: [], bits: [], from: null, to: null });   // (its operators, its first and last characters)
  const paren = (s, ranges) => ranges.reduceRight((r, [a, b]) => `${r.slice(0, a)}(${r.slice(a, b)})${r.slice(b)}`, s);
  // the text between the operators `ops` of the chain c: [from, to, the operators inside]
  const parts = (c, ops) => {
    const at = [...ops].sort((a, b) => a.pos - b.pos), all = [...c.ands, ...c.ors, ...c.xors, ...c.bits];
    return Array.from({ length: at.length + 1 }, (_, k) => {
      let from = k ? at[k - 1].end : c.from, to = k < at.length ? at[k].pos : c.to;
      while (/\s/.test(text[from])) from++;
      while (/\s/.test(text[to - 1])) to--;
      return { from, to, in: all.filter((o) => o.pos >= from && o.pos < to) };
    });
  };
  const close = (c) => {
    if (!c.xors.length && !c.ors.length || !c.ands.some((o) => o.v === '.' || o.bool)) return;
    const has = (p, list) => p.in.some((o) => list.includes(o)), and = parts(c, c.ands), ops = [...c.ands].sort((a, b) => a.pos - b.pos);
    const bool = (o) => !!o && (o.v === '.' || !!o.bool);
    if (!and.some((p, k) => (has(p, c.xors) || has(p, c.ors)) && (bool(ops[k - 1]) || bool(ops[k])))) return;
    const s = text.slice(c.from, c.to), rel = (list) => list.map((p) => [p.from - c.from, p.to - c.from]);
    const read = paren(s, rel(and.filter((p) => has(p, c.xors) || has(p, c.ors))));
    const table = paren(s, rel(parts(c, [...c.ors, ...c.xors]).filter((p) => p.in.length)));
    out.push([c.from, `${s} is read as ${read} here; in a truth table it is ${table}: write the parentheses`]);
  };
  const open = [chain()];
  for (const tk of tokenize(text, cond)) {
    const c = open[open.length - 1], op = tk.t === 'op' ? tk.v : null;
    if (tk.t === 'eof' || op === ')' || op === ']' || op === '||' || tk.or) {
      close(c);
      if (op === ')' || op === ']') { open.pop(); open[open.length - 1].to = tk.end; } else open[open.length - 1] = chain();
      continue;
    }
    c.from ??= tk.pos;
    c.to = tk.end;
    if (op === '(' || op === '[') open.push(chain());
    else if (op === '&&' || op === '.') c.ands.push(tk);
    else if (op === '|') c.ors.push(tk);
    else if (op === '^') c.xors.push(tk);
    else if (op === '&') c.bits.push(tk);
  }
  return out.sort((a, b) => a[0] - b[0]).map(([, m]) => m);
}

// a bit string's characters, MSB first: { v, x, w } (X, x and - a don't care)
function bitsConst(bits) {
  let v = 0n, x = 0n;
  for (const c of bits) {
    v <<= 1n; x <<= 1n;
    if (c === '1') v |= 1n;
    else if (c !== '0') x |= 1n;
  }
  return { v, x, w: bits.length };
}

/** A don't care (#4891, an ASM chart's action #4895): the whole value's (X, -, 'X', '-', 1'bx) or some of its bits'
 *  ("1X0", "1-0", 3'b1x0, 8'hx5): { v, x, w } (its 1 bits, its don't-care bits, its width as written; w null and x -1n:
 *  the whole value, at its target's width), or null. A Verilog literal's leftmost x is extended to its width (3'bx is
 *  xxx), as Verilog's is. */
export function dontCareConst(text) {
  const s = String(text ?? '').trim();
  let m;
  // (a bare X upper case only: a lower case x is a name, as an input's, refused as a value)
  if (/^[X-]$/.test(s)) return { v: 0n, x: -1n, w: null };
  if ((m = /^'([xX-])'$/.exec(s))) return bitsConst(m[1]);
  if ((m = /^"([01xX_-]*[xX-][01xX_-]*)"$/.exec(s))) return bitsConst(m[1].replace(/_/g, ''));
  if ((m = /^(\d+)?\s*'([bBhH])\s*([0-9a-fA-FxX_]+)$/.exec(s))) {
    const hex = /h/i.test(m[2]), d = m[3].replace(/_/g, '');
    if (!/x/i.test(d) || !(hex ? /^[0-9a-fx]+$/i : /^[01x]+$/i).test(d)) return null;
    let bits = hex ? [...d].map((c) => (/x/i.test(c) ? 'xxxx' : parseInt(c, 16).toString(2).padStart(4, '0'))).join('') : d;
    const w = m[1] ? Number(m[1]) : bits.length;
    if (!w) return null;
    // (shorter: its leftmost x extended, else 0s; longer: as written, Check's "does not fit")
    if (bits.length < w) bits = (/x/i.test(bits[0]) ? 'x' : '0').repeat(w - bits.length) + bits;
    return bitsConst(bits);
  }
  return null;
}

/** Parse an action `target = expr` or `target`. Returns { target, ast } or { error }; a don't care (dontCareConst) is
 *  { k: 'dc', v, x, w, text } (#4895), but a bare X when isName('X') (a signal X of the chart: X read). */
export function parseAction(src, { isName } = {}) {
  const d = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:<=|:=|=)(.*)$/s.exec(String(src ?? ''));
  const rhs = d?.[2].trim();
  const dc = d && !(rhs === 'X' && isName?.('X')) && dontCareConst(rhs);
  if (dc) return { target: d[1], ast: { k: 'dc', ...dc, text: rhs } };
  try {
    const toks = tokenize(String(src ?? ''));
    if (toks[0].t !== 'id') return { error: 'an action must start with an output or register name' };
    const target = toks[0].v;
    if (toks[1].t === 'eof') return { target, ast: { k: 'lit', v: 1n, w: null, base: 'd' }, implicit: true };
    if (!(toks[1].t === 'op' && ['=', '<=', ':='].includes(toks[1].v))) {
      return { error: `expected '=' after '${target}'` };
    }
    const ps = makeParser(toks.slice(2), false);
    return { target, ast: ps.expr() };
  } catch (e) {
    if (e instanceof ExprError) return { error: e.message };
    throw e;
  }
}

/** The warnings of a valid action's value (looseAndWarnings): y = a xor b and c. A don't care ("1X0") has none. */
export function actionWarnings(src) {
  const value = /^\s*[A-Za-z_][A-Za-z0-9_]*\s*(?:<=|:=|=)(.*)$/s.exec(String(src ?? ''))?.[1].trim() ?? '';
  return dontCareConst(value) ? [] : looseAndWarnings(value, false);
}

/** Neutral-syntax text of an AST (used in comments). */
export function exprToString(ast) {
  switch (ast.k) {
    case 'id': return ast.name;
    case 'sel': return ast.hi === ast.lo ? `${ast.name}[${ast.hi}]` : `${ast.name}[${ast.hi}:${ast.lo}]`;
    case 'lit': return litNeutral(ast);
    case 'dc': return ast.text;
    case 'un': return `${ast.op}${ast.a.k === 'bin' ? `(${exprToString(ast.a)})` : exprToString(ast.a)}`;
    case 'bin': {
      const s = (x) => (x.k === 'bin' ? `(${exprToString(x)})` : exprToString(x));
      return `${s(ast.a)} ${ast.op} ${s(ast.b)}`;
    }
  }
  return '?';
}
function litNeutral(l) {
  if (l.w == null) return l.v.toString();
  if (l.base === 'h') return `${l.w}'h${l.v.toString(16).toUpperCase()}`;
  if (l.base === 'd' || l.base === 'o') return `${l.w}'d${l.v}`;
  return `${l.w}'b${bits(l.v, l.w)}`;
}
