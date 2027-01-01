// Design checks (lint) for beginners, run by Check Syntax and live in the editor.
//
//   designChecks(lib, design, { lint = true, rules = true, sources = [], spare = null }) -> diagnostics (sources: those compiled,
//     the VHDL-2008 ones marked vhdl2008, core/preferred-language.js withStandards: none marked, VHDL-93's rules)
//
// It works on the elaborated design (core/elaborate.js) and reports, with file and line:
//  - rules (errors that ISE reports but the elaborator accepts): an input port assigned / an output
//    port read in VHDL-93, std_logic vs std_logic_vector (and unsigned vs std_logic_vector) type
//    errors, numeric_std / std_logic_1164 functions or types used without their use clause, the types
//    of VHDL's expressions (#9697, core/lint-vhdl-types.js: a condition, an operator's operands, a
//    call's arguments, a port map…), a
//    procedural assignment to a Verilog wire, a continuous assignment to a Verilog reg;
//  - lint warnings: latch inferred, incomplete sensitivity list, multiple drivers, combinational
//    loop, output never assigned, input never used, inout neither read nor driven, signal assigned
//    but never read, signal read but never assigned, clock used as data, logic used as clock,
//    blocking / non-blocking assignments in the wrong kind of Verilog always block, case without
//    others / default, a combinational block's variable read before it is assigned (core/lint-early-read.js), Verilog names that differ only in case, and (info) integers without a
//    range. An input bus of which only some bits are read gets the unused bit ranges
//    (Input <btn<2:1>> is never used.).
// A clocked process without a reset branch is fine and is not reported.
//
// Each diagnostic has { file, line, col, severity, message, tool, check, source: 'lint' }; `check`
// is the id used by the help texts (core/hints.js) and by the suppression comment written on the
// line of the message or on the line above it:
//     -- silinx: ignore latch          // silinx: ignore sensitivity, multi-driver
//     -- silinx: ignore                (every check on that line)
// Testbench files (role 'sim') only get the rules, not the warnings.
import * as V from './values.js';
import { clocksOf } from './schematic.js';
import { unseenReads, walk } from './bound-walk.js';
import { readsOf } from './elaborate.js';
import { simulationBranch, synthesisSkips } from './translate-off.js';
import { mountDesignRules } from './lint-design.js';
import { driverChecks } from './lint-drivers.js';
import { earlyReads } from './lint-early-read.js';
import { earlyReadText } from '../packages/silinx-hdl/src/synth-latch.js';
import { vhdlTypeRules } from './lint-vhdl-types.js';
import { outPortPlaces, waitsOnPort } from './lint-out-port.js';

export const LINT_CHECKS = ['latch', 'sensitivity', 'comb-loop', 'unassigned-output', 'unused-input', 'unused-inout', 'unused-signal',
  'unassigned-signal', 'clock-as-data', 'data-as-clock', 'blocking', 'nonblocking', 'case-default', 'name-case', 'integer-range', 'literal-choice', 'early-read'];
export const RULE_CHECKS = ['mode-in', 'mode-out', 'type-mismatch', 'missing-library', 'expression-type', 'operator-brackets', 'declared-operator', 'other-overload', 'static-choice', 'case-choices', 'aggregate-range', 'port-length', 'wire-procedural', 'reg-continuous', 'multi-driver'];

// ------------------------------------------------------------------------- tree helpers
const SKIP = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers', 'inst']);
const STMT_KINDS = new Set(['blk', 'if', 'case', 'for', 'forrange', 'while', 'repeat', 'forever', 'event', 'delay', 'fork', 'asg', 'wait', 'call', 'assert', 'report', 'ret', 'exit', 'next', 'null']);

/** Every statement of a bound body: fn(stmt, conds) with the enclosing conditions / selectors. */
export function eachStmt(s, fn, conds = []) {
  if (!s || typeof s !== 'object') return;
  if (Array.isArray(s)) { for (const x of s) eachStmt(x, fn, conds); return; }
  switch (s.k) {
    case 'blk': eachStmt(s.stmts, fn, conds); return;
    case 'if': {   // (an elsif / else if chain followed in a loop, its conditions in one array: thousands of branches, #2577)
      const cs = [...conds];
      for (let n = s; ;) {
        fn(n, cs);
        cs.push(n.c);
        eachStmt(n.then, fn, cs);
        if (n.else?.k !== 'if') { eachStmt(n.else, fn, cs); return; }
        n = n.else;
      }
    }
    case 'case': fn(s, conds); for (const it of s.items) eachStmt(it.body, fn, [...conds, s.sel]); eachStmt(s.def, fn, [...conds, s.sel]); return;
    case 'for': fn(s, conds); eachStmt(s.init, fn, conds); eachStmt(s.body, fn, [...conds, s.cond]); eachStmt(s.step, fn, conds); return;
    case 'forrange': case 'while': case 'repeat': case 'forever': fn(s, conds); eachStmt(s.body, fn, [...conds, s.cond || s.count].filter(Boolean)); return;
    case 'event': case 'delay': fn(s, conds); eachStmt(s.stmt, fn, conds); return;
    case 'fork': eachStmt(s.branches, fn, conds); return;
    default: fn(s, conds);
  }
}

/** The expressions of one statement (not its sub-statements). */
export function exprsOf(s) {
  switch (s.k) {
    case 'asg': return [s.value, ...targetIndexExprs(s.target)];
    case 'if': return [s.c];
    case 'case': return [s.sel, ...s.items.flatMap(it => it.choices.flatMap(c => (c.range ? [c.range.lo, c.range.hi] : [c])))];
    case 'for': return [s.cond];
    case 'while': return [s.cond];
    case 'repeat': return [s.count];
    case 'forrange': return [s.from, s.to];
    case 'wait': return [s.until, s.forT].filter(Boolean);
    case 'call': return [...(s.args || []), ...(s.sigReads || [])].filter(Boolean);
    case 'assert': return [s.c, s.msg].filter(Boolean);
    case 'report': return [s.msg];
    case 'ret': return s.value ? [s.value] : [];
    case 'exit': case 'next': return s.c ? [s.c] : [];
    default: return [];
  }
}
export function targetIndexExprs(L, out = []) {
  if (!L || typeof L !== 'object') return out;
  if (L.k === 'cat') { L.parts.forEach(p => targetIndexExprs(p, out)); return out; }
  for (const key of ['index', 'start', 'left', 'right']) if (L[key] && typeof L[key] === 'object') out.push(L[key]);
  if (L.base) targetIndexExprs(L.base, out);
  return out;
}

// (with walk's stack, as an expression of thousands of operators nests as deep, #3375)
function contains(n, pred) {
  let found = false;
  walk(n, x => { if (found || pred(x)) { found = true; return false; } }, SKIP);
  return found;
}
export const hasEdgeOf = (n, sig) => contains(n, x => (x.k === 'edge' || x.k === 'event') && (!sig || x.sig === sig));

const isC = n => n && n.k === 'c' && n.val && typeof n.val === 'object' && 'w' in n.val;
/** Constant selection of a signal -> { sig, bits: Set } (positions; 'e<i>' for array elements). */
function selBits(n) {
  if (!n || !n.base || n.base.k !== 'sig') return null;
  const t = n.base.t || n.base.sig.t;
  if (n.k === 'bit' && isC(n.index)) {
    const i = V.toNum(n.index.val);
    return { sig: n.base.sig, bits: new Set([t.desc ? i - t.right : t.right - i]) };
  }
  if (n.k === 'slice' && typeof n.lo === 'number') {
    const bits = new Set();
    for (let k = 0; k < n.t.w; k++) bits.add(n.lo + k);
    return { sig: n.base.sig, bits };
  }
  if (n.k === 'elem' && isC(n.index)) return { sig: n.base.sig, bits: new Set([`e${V.toNum(n.index.val)}`]) };
  return null;
}
export function rootSig(L) {
  let r = L;
  while (r && r.base) r = r.base;
  return r && r.k === 'sig' ? r.sig : null;
}
/** Assignment target -> [{ sig, bits: Set | null (all) }] */
export function targetBits(L, out = []) {
  if (!L) return out;
  if (L.k === 'cat') { L.parts.forEach(p => targetBits(p, out)); return out; }
  if (L.k === 'sig') { out.push({ sig: L.sig, bits: null }); return out; }
  const sel = selBits(L);
  if (sel) { out.push(sel); return out; }
  const s = rootSig(L);
  if (s) out.push({ sig: s, bits: null });
  return out;
}
export const addBits = (m, sig, bits) => {
  if (!m.has(sig)) { m.set(sig, bits ? new Set(bits) : null); return; }
  const cur = m.get(sig);
  if (cur === null) return;
  if (!bits) { m.set(sig, null); return; }
  for (const b of bits) cur.add(b);
};
/** Signals (and bits) read by an expression. */
export function readBits(n, out = new Map()) {
  walk(n, x => {
    const sel = selBits(x);
    if (sel) { addBits(out, sel.sig, sel.bits); return false; }
    if ((x.k === 'sig' || x.k === 'edge' || x.k === 'event') && x.sig) addBits(out, x.sig, null);
    if (x.k === 'call' && x.fn) { try { for (const s of readsOf({ k: 'call', fn: x.fn, args: [] })) addBits(out, s, null); } catch { /* ignore */ } }
  }, SKIP);
  return out;
}
// The parts of signals in a sensitivity list (#11319). A part is [from, to) in its signal's scalars, a record's fields and an array's
// elements one after another.
export const scalars = t => (t.fields ? t.fields.reduce((a, f) => a + scalars(f.t), 0) : t.kind === 'array' ? (t.len ?? 0) * scalars(t.elem) : Math.max(t.w || 0, 1));
const MAX_PARTS = 4096;
/** The parts that n reads of its signal, [[from, to)…]; null when they are not known. values(index): what a changing index can be, or null. */
export function partsRead(n, values = () => null) {
  if (n.k === 'sig') return [[0, scalars(n.sig.t)]];
  const base = partsRead(n.base, values), t = n.base.t;
  if (!base) return null;
  const at = list => (base.length * list.length > MAX_PARTS ? null : base.flatMap(([a, b]) => list.map(([k, len]) => [Math.max(a, a + k), Math.min(b, a + k + len)]).filter(([x, y]) => x < y)));
  const place = i => (t.desc ? i - t.right : t.right - i), num = x => (isC(x) && !x.val.x ? V.toNum(x.val) : null);
  if (n.k === 'elem' || n.k === 'bit') {
    const all = num(n.index) !== null ? [num(n.index)] : values(n.index);
    if (!all || (n.k === 'elem' && t.kind !== 'array')) return null;
    if (n.k === 'bit') return at(all.map(i => [place(i), 1]));
    return at(t.fields ? all.map(i => [t.fields.slice(0, i).reduce((a, f) => a + scalars(f.t), 0), scalars(n.t)]) : all.map(i => [(i - (t.lo ?? 0)) * scalars(t.elem), scalars(t.elem)]));
  }
  if (n.k === 'slice' && typeof n.lo === 'number') return at([[n.lo, n.t.w]]);
  if (n.k === 'pslice' && num(n.start) !== null) return at([[place(num(n.start)) - ((n.dir === '+') === !!t.desc ? 0 : n.t.w - 1), n.t.w]]);
  if (n.k === 'dslice' && num(n.left) !== null && num(n.right) !== null) return at([[Math.min(place(num(n.left)), place(num(n.right))), Math.abs(num(n.left) - num(n.right)) + 1]]);
  if (n.k === 'aslice') return at([[n.off * scalars(t.elem), n.t.len * scalars(t.elem)]]);
  return null;
}
/** The values that an index of the process can be, those of a loop's constant bounds or of its own subtype or width, plus or less a constant;
 *  null when they are not known, or when what it is of is used for more than an index (a condition may keep some of them from it). */
export function indexValues(body) {
  const other = new Set(), loops = new Map(), key = x => (x.k === 'sig' ? x.sig : `${x.up ?? ''}.${x.i}`);
  const look = n => walk(n, x => {
    if (x.k === 'forrange') {
      const [a, b] = [x.from, x.to].map(y => (isC(y) && !y.val.x ? V.toNum(y.val) : null)), id = `.${x.var}`;
      loops.set(id, a === null || b === null || loops.has(id) ? null : [Math.min(a, b), Math.max(a, b)]);
    }
    if (x.k === 'sig' || x.k === 'loc') other.add(key(x));
    if (!x.base) return true;
    look(x.base);
    return false;
  }, SKIP);
  look(body);
  const range = n => {
    if (isC(n)) return n.val.x ? null : [V.toNum(n.val), V.toNum(n.val)];
    if (n.k === 'conv') { const r = range(n.a); return r && r[0] >= 0 && (n.t.kind === 'int' || r[1] < 2 ** n.t.w) ? r : null; }
    if (n.k === 'bin' && (n.o === '+' || n.o === '-') && isC(n.b)) { const a = range(n.a), b = range(n.b); return a && b && n.t.kind === 'int' ? a.map(x => (n.o === '+' ? x + b[0] : x - b[0])) : null; }
    if ((n.k !== 'sig' && n.k !== 'loc') || other.has(key(n))) return null;
    if (n.loop) return loops.get(key(n)) ?? null;
    if (n.t.kind === 'int') return n.t.rlo != null && n.t.rhi != null ? [n.t.rlo, n.t.rhi] : null;
    return n.t.kind === 'logic' && !n.t.s && n.t.w <= 12 ? [0, 2 ** n.t.w - 1] : null;
  };
  return n => { const r = range(n); return r && r[1] - r[0] < MAX_PARTS ? Array.from({ length: r[1] - r[0] + 1 }, (_, k) => r[0] + k) : null; };
}
/** The signals of which `triggers` lists parts alone -> those parts, joined where they meet. */
function listedParts(triggers) {
  const parts = new Map();
  for (const t of triggers) {
    if (!t.sig || parts.get(t.sig) === null) continue;
    if (t.pos == null && !t.of) { parts.set(t.sig, null); continue; }
    const at = t.of ? partsRead(t.of) : [[t.pos, t.pos + 1]];
    parts.set(t.sig, at && [...(parts.get(t.sig) ?? []), ...at]);
  }
  for (const [sig, list] of parts) {
    if (!list) { parts.delete(sig); continue; }
    const joined = [];
    for (const [from, to] of list.sort((a, b) => a[0] - b[0])) {
      const last = joined.at(-1);
      if (last && from <= last[1]) last[1] = Math.max(last[1], to); else joined.push([from, to]);
    }
    parts.set(sig, joined);
  }
  return parts;
}
/** The signals of `parts` of which expression n reads what is not listed (what a function reads of them by itself is not looked at). */
function unlistedReads(n, parts, values) {
  const out = new Set();
  if (!parts.size) return out;
  const read = (x, sig) => {
    if (partsRead(x, values)?.some(([from, to]) => !parts.get(sig).some(([a, b]) => a <= from && to <= b))) out.add(sig);
  };
  walk(n, x => {
    if (x.k === 'sig') { if (parts.has(x.sig)) read(x, x.sig); return false; }
    const sig = x.base ? rootSig(x) : null;
    if (!sig) return true;
    if (parts.has(sig)) read(x, sig);
    for (let b = x; b.base; b = b.base) for (const key of ['index', 'left', 'right', 'start']) if (b[key]?.k) for (const s of unlistedReads(b[key], parts, values)) out.add(s);
    return false;
  }, SKIP);
  return out;
}
export const sameBits = (a, b) => (a === null && b === null) || (a !== null && b !== null && a.size === b.size && [...a].every(x => b.has(x)));
export const short = s => s.name.split('.').pop();
/** Bit positions (0 = the rightmost) of a vector that are not in `read` -> its unused index ranges
 *  in XST's style, in the declaration's direction: ['2:1', '5'] (sw<2:1>, sw<5>). */
export function unusedRanges(t, read) {
  const idx = k => (t.desc ? t.right + k : t.right - k);
  const runs = [];
  for (let k = t.w - 1; k >= 0; k--) {
    if (read.has(k)) continue;
    const last = runs[runs.length - 1];
    if (last && last.lo === k + 1) last.lo = k; else runs.push({ hi: k, lo: k });
  }
  // from the left index to the right one, as the vector is declared
  return runs.map(({ hi, lo }) => (hi === lo ? `${idx(hi)}` : `${idx(hi)}:${idx(lo)}`));
}

// ------------------------------------------------------------------------- suppression
const IGNORE_RE = /(?:--|\/\/)\s*silinx\s*:\s*ignore\b([^\n]*)/i;
/** Is `check` suppressed on `line` (1-based) of text (comment on that line or the line above)? */
export function suppressed(text, line, check) {
  if (!text || !line) return false;
  const lines = text.split('\n');
  for (const l of [lines[line - 1], lines[line - 2]]) {
    const m = l && IGNORE_RE.exec(l);
    if (!m) continue;
    const ids = m[1].split(/[\s,;]+/).map(x => x.toLowerCase()).filter(x => /^[a-z][\w-]*$/.test(x));
    if (!ids.length || ids.includes(check) || ids.includes('all')) return true;
  }
  return false;
}

// ------------------------------------------------------------------------- VHDL use clauses
const NUMERIC_FNS = ['to_unsigned', 'to_signed', 'to_integer', 'unsigned', 'signed', 'resize', 'shift_left', 'shift_right', 'rotate_left', 'rotate_right'];
function stripVhdl(text) {
  // comments and string / character literals blanked (positions kept)
  return text.replace(/--[^\n]*/g, m => ' '.repeat(m.length)).replace(/"[^"\n]*"/g, m => ' '.repeat(m.length));
}
function posOf(text, idx) {
  const before = text.slice(0, idx);
  const line = before.split('\n').length;
  return { line, col: idx - before.lastIndexOf('\n') };
}
function libraryChecks(file, text) {
  const out = [];
  const src = stripVhdl(text);
  const has1164 = /\bieee\s*\.\s*std_logic_1164\b/i.test(src);
  const hasNum = /\bieee\s*\.\s*(numeric_std|numeric_bit|std_logic_arith|std_logic_unsigned|std_logic_signed)\b/i.test(src) || /\bieee\s*\.\s*numeric_std_unsigned\b/i.test(src);
  if (!has1164) {
    const m = /\bstd_u?logic(_vector)?\b/i.exec(src);
    if (m) out.push({ file, ...posOf(src, m.index), name: m[0], pkg: 'std_logic_1164' });
  }
  if (!hasNum) {
    const re = new RegExp(`\\b(${NUMERIC_FNS.join('|')})\\b`, 'ig');
    let m;
    while ((m = re.exec(src))) {
      // (a function of that name declared in the file itself is fine)
      if (new RegExp(`\\b(function|type|subtype)\\s+${m[1]}\\b`, 'i').test(src)) continue;
      out.push({ file, ...posOf(src, m.index), name: m[1], pkg: 'numeric_std' });
      break;
    }
  }
  return out;
}

// ------------------------------------------------------------------------- types
function vhdlTypeName(t, n) {
  if (!t) return '?';
  if (t.kind === 'bool') return 'boolean';
  if (t.kind === 'int') return 'integer';
  if (t.kind === 'logic') {
    if (t.scalar) return 'std_logic';
    if (n && n.k === 'c' && n.strText !== undefined) return 'string literal';
    return t.mark || (t.s ? 'signed' : 'unsigned');
  }
  return t.name || t.kind;
}
const CMP = new Set(['==', '!=', '<', '<=', '>', '>=', '=', '/=']);
/** VHDL assignment type error (target type, value) -> [current, expected] or null. */
function vhdlTypeError(target, value) {
  const tt = target.t, vt = value.t;
  if (!tt || !vt || tt.kind !== 'logic') return null;
  if (tt.scalar) {
    if (vt.kind === 'bool' && value.k === 'bin' && CMP.has(value.o)) return ['boolean', 'std_logic'];
    if (vt.kind === 'logic' && !vt.scalar && (value.k === 'sig' || value.k === 'slice' || value.k === 'cat' || (value.k === 'c' && value.strText !== undefined)))
      return [vhdlTypeName(vt, value), 'std_logic'];
    return null;
  }
  const expected = vhdlTypeName(tt);
  if (vt.kind === 'logic' && vt.scalar && (value.k === 'sig' || value.k === 'bit')) return ['std_logic', expected];
  if (vt.kind === 'int' && (value.k === 'sig' || (value.k === 'c' && !value.fillBit))) return ['integer', expected];
  if (target.k === 'sig' && value.k === 'sig' && vt.kind === 'logic' && !vt.scalar && vhdlTypeName(vt) !== expected) return [vhdlTypeName(vt), expected];
  return null;
}

// ------------------------------------------------------------------------- case coverage
/** Whether a VHDL expression is of bit or of a bit_vector (an operation on them has no mark of its own), whose values are 0 and 1 alone. */
const ofBits = n => !!n && (!!n.t?.bit || n.t?.mark === 'bit_vector' || (!n.t?.mark && [n.a, n.b, n.base].some(ofBits)));

function caseComplete(n) {
  const t = n.sel.t;
  if (!t) return false;
  // (VHDL's: an enumeration's or an integer's subtype has its own values, #11789)
  const all = t.kind === 'enum' ? [t.rleft ?? 0, t.rright ?? t.names.length - 1].sort((a, b) => a - b)
    : t.kind === 'int' && n.ss === undefined ? [t.rlo, t.rhi]
      : t.kind === 'bool' ? [0, 1] : t.kind === 'logic' && t.w <= 16 ? [0, 2 ** t.w - 1] : [];
  if (all[0] == null || all[1] == null) return false;
  const given = [];
  for (const c of n.items.flatMap(it => it.choices)) {
    const ends = c.range ? [c.range.lo, c.range.hi] : [c, c];
    if ((c.range && n.ss !== undefined) || ends.some(e => !isC(e) || e.val.x)) return false;   // (x / z / ? choices, casez / casex: not counted)
    given.push(ends.map(e => (t.kind === 'logic' ? Number(V.toBig(e.val)) : V.toNum(e.val))).sort((a, b) => a - b));
  }
  let next = all[0];   // (the first value with no choice yet)
  for (const [lo, hi] of given.sort((a, b) => a[0] - b[0])) if (lo <= next) next = Math.max(next, hi + 1);
  return next > all[1];
}

// ------------------------------------------------------------------------- main
export function designChecks(lib, design, { lint = true, rules = true, sources = [], spare = null } = {}) {
  if (!design || !design.top) return [];
  if ([...(lib?.errors || []), ...(design.diags || [])].some(d => d.severity === 'error')) return [];
  const parsed = lib?.parsed || [];
  const texts = new Map(parsed.map(p => [p.file, p.text]));
  const roles = new Map(parsed.map(p => [p.file, p.role]));
  const out = [];
  const seen = new Set();
  // (a check without an XST number is Silinx's own: labelled Silinx, #16)
  const add = (check, severity, file, line, message, tool = 'Silinx', col = 1) => {
    if (!file || String(file).startsWith('<')) return;
    // (the HDL Silinx HLS makes of a C source, under the C file's name, #1759: its lines are not the C's, and what it
    // says of that HDL, registers synthesis trims, the C's author cannot act on)
    if (/\.(c|cpp|cc|cxx)$/i.test(String(file))) return;
    const key = `${file}:${line}:${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (suppressed(texts.get(file), line, check)) return;
    out.push({ file, line: line || 1, col: col || 1, severity, message, tool, check, source: 'lint' });
  };

  // instances
  const insts = [];
  const visit = (i) => { insts.push(i); for (const c of i.children || []) visit(c); };
  visit(design.top);
  const isPrim = i => !i.procs || !i.mod || String(i.mod.file || '').startsWith('<silinx>/') || i.blackbox;
  const isSimInst = i => roles.get(i.mod?.file) === 'sim' || roles.get(i.file) === 'sim';
  const sub = new Map();   // inst -> Set of the instances below it (itself included)
  const subtree = (i) => {
    if (sub.has(i)) return sub.get(i);
    const s = new Set([i]);
    for (const c of i.children || []) for (const x of subtree(c)) s.add(x);
    sub.set(i, s);
    return s;
  };

  // (a process between translate_off and translate_on is the simulation's, as a test bench's: no logic, no driver, #9692)
  const skips = new Map([...texts].map(([f, t]) => [f, synthesisSkips(t)]));
  const simOnly = p => !!skips.get(p.file || p.inst.file)?.(p.loc?.line);
  const branches = new Map([...texts].map(([f, t]) => [f, simulationBranch(t)]));
  const simModel = p => !!branches.get(p.file || p.inst.file)?.(p.loc?.line);   // (a circuit's, in Verilog: drives nothing in the device)
  const procs = design.procs.filter(p => p.inst);
  const pinfo = new Map();
  for (const p of procs) {
    const synth = p.kind === 'process' ? ['comb', 'sens', 'wait-first', 'loop'].includes(p.mode) : p.kind === 'assign';
    let ck = { clocks: new Set(), resets: new Set() };
    if (p.kind === 'process' || p.kind === 'assign') { try { ck = clocksOf(p); } catch { /* keep none */ } }
    const sim = isSimInst(p.inst) || simOnly(p);
    const clocked = ck.clocks.size > 0;
    // a process without sensitivity list and without a clock edge is testbench code
    const logic = !sim && synth && !(p.kind === 'process' && p.mode === 'loop' && !clocked) && p.mode !== 'initial';
    pinfo.set(p, { ...ck, clocked, sim, logic, comb: logic && !clocked });
  }
  const fileOf = p => p.file || p.inst?.file;
  const firstStmt = (p, pred) => { let f = null; eachStmt(p.body, (s) => { if (!f && pred(s)) f = s; }); return f; };
  // (none: the process's line; `none` instead when given, no statement matching)
  const lineOfStmt = (p, pred, none) => {
    const s = firstStmt(p, pred);
    return !s && none !== undefined ? none : s?.loc?.line ?? p.loc?.line ?? 1;
  };
  // reads of a statement; `q <= d when g = '1';` is bound with the target as its last else (the
  // value it keeps): that is not a read written by the user
  const holdless = (v, t, r) => {
    if (v && v.k === 'cond') { for (const x of readsOf(v.c)) r.add(x); holdless(v.a, t, r); holdless(v.b, t, r); return r; }
    if (v && v.k === 'sig' && v.sig === t) return r;
    for (const x of readsOf(v)) r.add(x);
    return r;
  };
  const readsStmt = (s) => {
    const r = new Set();
    for (const e of exprsOf(s)) {
      if (s.k === 'asg' && e === s.value) holdless(e, rootSig(s.target), r);
      else for (const x of readsOf(e)) r.add(x);
    }
    return r;
  };
  const readsProc = (p) => { const r = new Set(); eachStmt(p.body, s => { for (const x of readsStmt(s)) r.add(x); }); return r; };
  // whether an expression names a port: a reference of its signal by its name (#4048: an instance's input and output on
  // one net are one signal, the net's; a reference with no name, its signal's)
  const names = (e, port) => {
    if (!e || typeof e !== 'object') return false;
    if (e.k === 'sig' && e.sig === port.sig) return !e.name || String(e.name).toLowerCase() === String(port.name).toLowerCase();
    return Object.entries(e).some(([k, v]) => k !== 'sig' && k !== 't' && (Array.isArray(v) ? v.some((x) => names(x, port)) : names(v, port)));
  };
  const writesPort = (s, port) => s.k === 'asg' && targetBits(s.target).some(x => x.sig === port.sig) && names(s.target, port);
  const readsPort = (s, port) => readsStmt(s).has(port.sig) && exprsOf(s).some(e => names(e, port));

  // readers / writers of every signal
  const readers = new Map(), writers = new Map();
  const push = (m, k, v) => { let a = m.get(k); if (!a) m.set(k, a = []); if (!a.includes(v)) a.push(v); };
  for (const p of procs) {
    for (const s of p.reads || []) push(readers, s, p);
    for (const t of p.triggers || []) if (t.edge !== 'any' || p.kind === 'native') push(readers, t.sig, p);
    for (const s of p.writes || []) push(writers, s, p);
  }
  // an input of a primitive is read by it, also when its simulation model does not read it (a DCM_SP's CLKFB, a
  // PLL_BASE's CLKFBIN: the feedback the device uses, #2716)
  for (const i of insts) {
    if (!isPrim(i)) continue;
    for (const port of i.ports || []) if (port.dir === 'in' && port.sig) push(readers, port.sig, { inst: i, kind: 'native', reads: [port.sig] });
  }

  // ===================================================================== rules (errors)
  if (rules) {
    // VHDL use clauses
    // (an out port read: refused in VHDL-93, legal in VHDL-2008, IEEE 1076-2008 6.5.2, #9742)
    const vhdl2008 = new Set(sources.filter(s => s.vhdl2008).map(s => s.path));
    const files = new Set(insts.filter(i => !isPrim(i)).flatMap(i => [i.file, i.mod?.file]).filter(Boolean));
    for (const p of parsed) {
      if (p.lang !== 'vhdl' && !/\.vhdl?$/i.test(p.file || '')) continue;
      if (!files.has(p.file) || !p.text) continue;
      for (const m of libraryChecks(p.file, p.text)) add('missing-library', 'error', m.file, m.line, `<${m.name}> is not declared.`, 'HDLCompiler:69', m.col);
    }
    for (const i of insts) {
      if (isPrim(i)) continue;
      const own = i.procs.filter(p => p.kind === 'process' || p.kind === 'assign');
      if (i.lang === 'vhdl') {
        for (const port of i.ports) {
          if (port.dir === 'in') {
            for (const p of own) if (p.writes.has(port.sig) && lineOfStmt(p, s => writesPort(s, port), null) != null) {
              add('mode-in', 'error', fileOf(p), lineOfStmt(p, s => writesPort(s, port)), `Object <${port.name}> of mode IN can not be updated.`, 'HDLCompiler');
            }
          } else if (port.dir === 'out') {
            for (const p of own) if (!vhdl2008.has(fileOf(p))) {
              const text = texts.get(fileOf(p)), reads = p.reads.has(port.sig);
              const stmt = reads || p.mode === 'loop' ? firstStmt(p, s => (reads && readsPort(s, port)) || waitsOnPort(s, port, text)) : null;
              for (const at of outPortPlaces(p, port, stmt, text)) add('mode-out', 'error', fileOf(p), at.line, `Object <${port.name}> of mode OUT can not be read.`, 'HDLCompiler', at.col);
            }
          }
        }
        for (const p of own) eachStmt(p.body, (s) => {
          if (s.k !== 'asg') return;
          const e = vhdlTypeError(s.target, s.value);
          if (!e) return;
          const near = s.value.k === 'sig' ? short(s.value.sig) : s.value.k === 'c' && s.value.strText !== undefined ? `"${s.value.strText}"` : (rootSig(s.value) ? short(rootSig(s.value)) : (rootSig(s.target) ? short(rootSig(s.target)) : '?'));
          add('type-mismatch', 'error', fileOf(p), s.loc?.line ?? p.loc?.line, `Type error near ${near} ; current type ${e[0]}; expected type ${e[1]}`, 'HDLCompiler');
        });
      } else if (i.lang === 'verilog') {
        const portNet = new Map();
        for (const port of i.ports) {
          const ast = (i.mod.ports || []).find(x => x.name === port.name);
          portNet.set(port.sig, ast?.type?.kind === 'integer' ? 'reg' : (ast?.net || 'wire'));
        }
        const netOf = (sig) => (portNet.has(sig) ? portNet.get(sig) : sig.kind === 'var' ? 'reg' : sig.net === 'reg' ? 'reg' : sig.kind === 'signal' ? 'wire' : null);
        const sv = /\.sv$/i.test(i.file || '');
        // (an input driven from inside, #10415: XST's error, a test bench's module apart)
        if (!isSimInst(i)) for (const port of i.ports) if (port.dir === 'in') for (const p of own) {
          const line = p.writes.has(port.sig) && !pinfo.get(p).sim && !simModel(p) ? lineOfStmt(p, s => writesPort(s, port), null) : null;
          if (line != null) add('mode-in', 'error', fileOf(p), line, `Invalid use of input signal <${port.name}> as target.`, 'Xst:871');
        }
        for (const p of own) {
          if (p.kind === 'process') {
            eachStmt(p.body, (s) => {
              if (s.k !== 'asg') return;
              for (const { sig } of targetBits(s.target)) if (netOf(sig) === 'wire' && (sig.inst === i || portNet.has(sig)))
                add('wire-procedural', 'error', fileOf(p), s.loc?.line ?? p.loc?.line, `Procedural assignment to a non-register <${short(sig)}> is not permitted, left-hand side should be reg/integer/time/genvar`, 'HDLCompiler');
            });
          } else if (!sv) {
            for (const { sig } of targetBits(p.body.target)) if (netOf(sig) === 'reg')
              add('reg-continuous', 'error', fileOf(p), p.loc?.line, `Target <${short(sig)}> of concurrent assignment or output port connection should be a net type.`, 'HDLCompiler');
          }
        }
      }
    }
  }
  // ===================================================================== multiple drivers
  // an error, as XST's (#309, #10415: core/lint-drivers.js; checked as the other rules, not turned off with the design checks)
  // (a process of a test bench, and one that is no logic, drives nothing here)
  // (nor does a primitive that a test bench places)
  const placedBy = (i) => { while (isPrim(i) && i.parent) i = i.parent; return i; };
  if (rules) {
    driverChecks({ add, all: procs, fileOf, insts, readers, lint, spare, simulation: isSimInst(design.top), clocked: p => pinfo.get(p).clocked,
      procs: procs.filter(p => !pinfo.get(p).sim && !isSimInst(placedBy(p.inst)) && !simModel(p) && p.mode !== 'initial' && !(p.kind === 'process' && p.mode === 'loop' && !pinfo.get(p).clocked)) });
    vhdlTypeRules(lib, insts, { add, lint, sources, taken: (file, line) => out.some(d => d.file === file && d.line === line && d.severity === 'error') });   // (last: one mistake, one message)
  }

  if (!lint) return out;

  const dInsts = insts.filter(i => !isPrim(i) && !isSimInst(i));
  const logicProcs = procs.filter(p => pinfo.get(p).logic);

  // ===================================================================== latches / case without default
  const latchSigs = new Map();   // proc -> Set of latched signals
  for (const p of logicProcs) {
    const inf = pinfo.get(p);
    // VHDL: a case on a std_logic(_vector) without others is incomplete (VHDL needs it)
    if (p.kind === 'process') eachStmt(p.body, (s) => {
      if (s.k !== 'case' || s.def) return;
      if (out.some(d => d.check === 'case-choices' && d.file === fileOf(p) && d.line === s.loc?.line)) return;   // (an error already, #11789)
      const vhdlLogic = p.lang === 'vhdl' && s.sel.t?.kind === 'logic';
      if (!caseComplete(s) ? inf.comb || vhdlLogic : vhdlLogic && !ofBits(s.sel))   // (std_logic has other values than 0 and 1)
        add('case-default', 'warning', fileOf(p), s.loc?.line ?? p.loc?.line, p.lang === 'vhdl' ? `Case statement without 'when others' choice` : `Case statement without 'default' in a combinational always block`);
    });
    if (!inf.comb) continue;
    const latched = new Set();
    const report = (sig, stmt) => {
      if (latched.has(sig)) return;
      latched.add(sig);
      add('latch', 'warning', fileOf(p), stmt?.loc?.line ?? p.loc?.line, `Found ${sig.t?.w || 1}-bit latch for signal <${short(sig)}>. Latches may be generated from incomplete case or if statements.`, 'Silinx:737');
    };
    if (p.kind === 'assign') {
      // q <= d when g = '1' [else q];   assign q = g ? d : q;
      const t = rootSig(p.body.target);
      let v = p.body.value;
      while (t && v && v.k === 'cond') {
        if (rootSig(v.a) === t && v.a.k === 'sig' || rootSig(v.b) === t && v.b.k === 'sig') { report(t, p.body); break; }
        v = v.b;
      }
    } else {
      const inter = sets => new Set([...sets[0]].filter(x => sets.every(st => st.has(x))));
      const branchFlow = (stmt, branches, done) => {
        const after = branches.map(b => flow(b, new Set(done)));
        const definite = inter(after);
        for (const a of after) for (const x of a) if (!definite.has(x) && !done.has(x)) report(x, stmt);
        return definite;
      };
      // (an elsif / else if chain in a loop, as branchFlow would nest it, the same reports in the same order:
      // thousands of branches, #2577)
      const ifFlow = (n, done) => {
        const chain = [], thens = [];
        for (; n?.k === 'if'; n = n.else) { chain.push(n); thens.push(flow(n.then, new Set(done))); }
        let after = flow(n, new Set(done));
        for (let i = chain.length - 1; i >= 0; i--) {
          const branches = [thens[i], after], definite = inter(branches);
          for (const a of branches) for (const x of a) if (!definite.has(x) && !done.has(x)) report(x, chain[i]);
          after = definite;
        }
        return after;
      };
      const flow = (n, done) => {
        if (!n || typeof n !== 'object') return done;
        if (Array.isArray(n)) { for (const x of n) done = flow(x, done); return done; }
        switch (n.k) {
          case 'blk': return flow(n.stmts, done);
          case 'asg': for (const { sig } of targetBits(n.target)) done.add(sig); return done;
          case 'if': return ifFlow(n, done);
          case 'case': return branchFlow(n, [...n.items.map(it => it.body), ...(n.def ? [n.def] : caseComplete(n) ? [] : [null])], done);
          case 'for': case 'forrange': case 'while': case 'repeat': case 'forever': return flow(n.body, done);
          case 'event': case 'delay': return flow(n.stmt, done);
          default: return done;
        }
      };
      flow(p.body, new Set());
    }
    if (latched.size) latchSigs.set(p, latched);
  }

  // ===================================================================== a combinational block's variables read before they are assigned (#12165)
  for (const p of logicProcs) if (pinfo.get(p).comb) for (const { name, line } of earlyReads(p)) add('early-read', 'warning', fileOf(p), line, earlyReadText(name));

  // ===================================================================== sensitivity lists
  for (const p of logicProcs) {
    // (a Verilog block that waits for nothing, what it needs read by a task or a function that it calls alone, #11908)
    if (p.lang === 'verilog' && p.sens === 'all' && !p.triggers.length) for (const { name, reads } of unseenReads(p.body)) {
      const lost = reads.filter(s => writers.has(s) || insts.some(i => i.ports?.some(q => q.sig === s && q.dir !== 'out')));
      if (lost.length) add('sensitivity', 'warning', fileOf(p), p.loc?.line, `The always block does not run when these signals change, as only '${name}', which it calls, reads them: ${lost.map(s => `<${short(s)}>`).join(' ')}`, 'Silinx');
    }
    if (p.kind !== 'process' || !Array.isArray(p.sens)) continue;
    const inf = pinfo.get(p);
    const listed = new Set((p.triggers || []).map(t => t.sig));
    const parts = listedParts(p.triggers || []);   // (a part listed and another read: the signal is missing too, #11319)
    const values = parts.size ? indexValues(p.body) : null;
    if (p.lang === 'verilog') {
      if ((p.triggers || []).some(t => t.edge !== 'any')) continue;
      const unlisted = new Set();
      if (parts.size) eachStmt(p.body, s => { for (const e of exprsOf(s)) for (const x of unlistedReads(e, parts, values)) unlisted.add(x); });
      const missing = [...p.reads].filter(s => !listed.has(s) || unlisted.has(s));
      if (missing.length) add('sensitivity', 'warning', fileOf(p), p.loc?.line, `One or more signals are missing in the sensitivity list of always block. The missing signals are: ${missing.map(s => `<${short(s)}>`).join(' ')}`, 'Silinx:905');
      continue;
    }
    // VHDL: what is read outside the clock-edge branch must be in the list
    const firstRead = new Map();
    const walk = (s) => {
      for (;;) {   // (an elsif chain followed in a loop: thousands of branches, #2577)
        if (!s || typeof s !== 'object') return;
        if (Array.isArray(s)) { s.forEach(walk); return; }
        if (s.k === 'blk') { walk(s.stmts); return; }
        if (s.k === 'if' && inf.clocked && hasEdgeOf(s.c)) { s = s.else; continue; }
        if (STMT_KINDS.has(s.k)) for (const e of exprsOf(s)) for (const x of [...readsOf(e)].filter(x => !listed.has(x)).concat([...unlistedReads(e, parts, values)])) if (!firstRead.has(x)) firstRead.set(x, s.loc?.line);
        if (s.k === 'if') { walk(s.then); s = s.else; continue; }
        for (const key of ['then', 'else', 'body', 'stmt', 'def', 'init', 'step']) if (s[key]) walk(s[key]);
        if (s.k === 'case') s.items.forEach(it => walk(it.body));
        return;
      }
    };
    walk(p.body);
    for (const [sig, line] of firstRead)
      add('sensitivity', 'warning', fileOf(p), line ?? p.loc?.line, `${short(sig)} should be on the sensitivity list of the process`, 'HDLCompiler:92');
  }

  // ===================================================================== combinational loops (lint-design.js)
  mountDesignRules({
    add, dInsts, fileOf, latchSigs, lineOfStmt, logicProcs, pinfo, procs, push, readers, subtree, texts, writers
  });

  return out;
}
