// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Mutation checks (#8707, the verification roadmap's phase 4, #8659): a test bench judged by the bugs it catches. Small
// changes are made to a module, one at a time (an operator swapped, a `not` dropped, a constant changed, a condition
// inverted, a state's transition dropped), and the bench is run on each: a mutant the bench fails on (or that does not
// finish) is killed, one it still passes on survived, the bench blind to that change; a bench that kills none is weak.
// Mutants are made on the lexers' tokens (VHDL and Verilog), inside the module's architecture or module only, and those
// that do not compile are left out of the score. Isomorphic: the MCP's mutation tool (server/mcp-mutation.js) gives it
// the simulation's sources.
//
//   mutantsOf(text, lang, module)   the module's mutants: [{ line, col, kind, from, to, text }]
//   benchUut(srcs, bench)           the module a test bench tests (its unit under test), or null
//   mutationCheck(ctx)              the bench run on each: { module, bench, file, mutants, killed, survived, ... }
//   mutationLines(result)           its report as text lines

import { lex } from '../packages/silinx-hdl/src/vhdl/lexer.js';
import { tokenize } from '../packages/silinx-hdl/src/verilog/lexer.js';
import { compile } from './compile.js';
import { runBench } from './regression.js';
import { uutOf } from './sim-hierarchy.js';
import { instancesOf } from './hier-order.js';

// a check's mutants, at most (spread over the module evenly when it has more); a mutant's run: 10 s at most
const MAX_MUTANTS = 100;
const MUTANT_LIMITS = { timeoutS: 10, steps: 20e6 };
const SURVIVORS_SHOWN = 20;
// the operators swapped: VHDL's (its `<=`, an assignment too, never one of them) and Verilog's
const VHDL_OPS = { and: 'or', or: 'and', nand: 'nor', nor: 'nand', xor: 'xnor', xnor: 'xor', '+': '-', '-': '+', '=': '/=', '/=': '=', '<': '>=', '>': '<=', '>=': '<' };
const VLOG_OPS = { '&': '|', '|': '&', '^': '&', '&&': '||', '||': '&&', '+': '-', '-': '+', '==': '!=', '!=': '==', '===': '!==', '!==': '===', '<': '>=', '>': '<=', '>=': '<' };
const lc = s => String(s ?? '').toLowerCase();
// a target that holds a state machine's state: a transition is an assignment to it
const STATE_RE = /state/i;

// the tokens of a source, each { kind, v (lower case for VHDL's words), at, end (offsets in the text), line, col }
// (the lexers' `end`: the column after the token, on its line)
function tokensOf(text, lang) {
  const span = t => ({ at: t.at, end: t.at + (t.end - t.col), line: t.line, col: t.col });
  if (lang === 'vhdl') return lex(text).tokens.filter(t => t.type !== 'eof').map(t => ({ kind: t.type, v: t.type === 'kw' || t.type === 'id' ? lc(t.value) : String(t.value ?? ''), ...span(t) }));
  return tokenize(text, 'x.v', []).tokens.filter(t => t.t !== 'eof').map(t => ({ kind: t.t, v: t.t === 'based' ? text.slice(t.at, span(t).end) : String(t.v ?? ''), ...span(t) }));
}

// the tokens' range [from, to) of the module's body: a VHDL architecture of the entity (after its `is`), a Verilog
// module's items (after its header); null when the text has none
function bodyOf(toks, lang, module) {
  const name = lc(module);
  for (let i = 0; i < toks.length; i++) {
    if (lang === 'vhdl' && toks[i].v === 'architecture' && toks[i + 2]?.v === 'of' && toks[i + 3]?.v === name) {
      let j = i + 4;
      while (j < toks.length && toks[j].v !== 'is') j++;
      let k = j;
      // (to its end: `end architecture` or `end <its name>`, the last `end` before the next design unit)
      while (k < toks.length && !(toks[k].v === 'end' && (toks[k + 1]?.v === 'architecture' || toks[k + 1]?.v === toks[i + 1].v))) k++;
      return [j + 1, k];
    }
    if (lang !== 'vhdl' && (toks[i].v === 'module' || toks[i].v === 'macromodule') && toks[i + 1]?.v === module) {
      let j = i + 2, depth = 0;
      for (; j < toks.length; j++) {
        if (toks[j].v === '(') depth++;
        else if (toks[j].v === ')') depth--;
        else if (toks[j].v === ';' && depth === 0) break;
      }
      let k = j;
      while (k < toks.length && toks[k].v !== 'endmodule') k++;
      return [j + 1, k];
    }
  }
  return null;
}

// the index of the token closing the parenthesis opened at `i`
function closing(toks, i, to) {
  for (let d = 0, j = i; j < to; j++) {
    if (toks[j].v === '(') d++;
    else if (toks[j].v === ')' && --d === 0) return j;
  }
  return -1;
}

// a bit string's or a one-bit literal's last bit flipped ("0011" → "0010", 1'b0 → 1'b1), a sized decimal or hexadecimal
// one changed by one; null when it is not one
function flipped(t, lang) {
  if (lang === 'vhdl') {
    if (t.kind === 'char' && (t.v === '0' || t.v === '1')) return `'${t.v === '0' ? 1 : 0}'`;
    if (t.kind === 'str' && /^[01]+$/.test(t.v)) return `"${t.v.slice(0, -1)}${t.v.at(-1) === '0' ? 1 : 0}"`;
    return null;
  }
  const m = t.kind === 'based' && /^(\d*)\s*'([sS]?[bB])\s*([01_]+)$/.exec(t.v);
  if (m) return `${m[1]}'${m[2]}${m[3].slice(0, -1)}${m[3].at(-1) === '0' ? 1 : 0}`;
  // (a decimal or hexadecimal one: one more, or one less at its width's top)
  const d = t.kind === 'based' && /^(\d+)\s*'([sS]?)([dDhH])\s*([0-9a-fA-F_]+)$/.exec(t.v);
  if (!d) return null;
  const hex = /h/i.test(d[3]);
  const v = parseInt(d[4].replace(/_/g, ''), hex ? 16 : 10);
  const w = Math.min(+d[1], 52);
  const to = v + 1 < 2 ** w ? v + 1 : v - 1;
  return to < 0 || !Number.isFinite(v) ? null : `${d[1]}'${d[2]}${d[3]}${to.toString(hex ? 16 : 10)}`;
}

// an integer's mutant: one more ("9" → "10"); none in a range (`3 downto 0`, `[3:0]`: a type's, not a value) nor an
// index (`sw(3)`: out of its range, any bench's run would fail, as Verilog's `sw[3]`, never mutated)
const RANGE_WORDS = new Set(['downto', 'to', 'range', ':']);
function counted(t, prev, next) {
  if (t.kind !== 'int' || !/^\d+$/.test(t.v) || RANGE_WORDS.has(prev?.v) || RANGE_WORDS.has(next?.v) || (prev?.v === '(' && next?.v === ')')) return null;
  return String(Number(t.v) + 1);
}

/** The mutants of `module` in a source `text` of `lang` ('vhdl' | 'verilog'), in the text's order: [{ line, col,
 *  kind: operator | not dropped | constant | condition inverted | transition dropped, from, to, text (the source
 *  mutated) }]; [] when the text does not hold the module's body. */
export function mutantsOf(text, lang, module) {
  const vhdl = lang === 'vhdl';
  const toks = tokensOf(text, lang);
  const body = bodyOf(toks, lang, module);
  if (!body) return [];
  const [from, to] = body;
  const out = [];
  const put = (t, kind, a, b, by, was = text.slice(a, b)) => out.push({ line: t.line, col: t.col, kind, from: was, to: by, text: text.slice(0, a) + by + text.slice(b), at: a });
  const ops = vhdl ? VHDL_OPS : VLOG_OPS;
  // (where a process or an always block is: a transition is a statement of one)
  let inProc = false, brackets = 0;
  for (let i = from; i < to; i++) {
    const t = toks[i], prev = toks[i - 1], next = toks[i + 1];
    if (vhdl && t.v === 'process') inProc = !(prev?.v === 'end');
    if (!vhdl && (t.v === 'always' || t.v === 'always_ff' || t.v === 'always_comb' || t.v === 'initial')) inProc = true;
    if (!vhdl && (t.v === 'assign' || t.v === 'wire' || t.v === 'reg')) inProc = t.v === 'reg' ? inProc : false;
    if (t.v === '[') brackets++;
    if (t.v === ']') brackets--;
    const op = (vhdl ? t.kind === 'kw' || t.kind === 'op' : t.kind === 'op') && Object.hasOwn(ops, t.v) ? ops[t.v] : null;
    // (a sign, not an operator: `- 1` after an operator or a parenthesis, an index's or a range's arithmetic)
    const unary = (t.v === '-' || t.v === '+') && (!prev || ['op', 'kw'].includes(prev.kind) && !(prev.v === ')' || prev.v === ']'));
    if (op && !unary && brackets === 0) put(t, 'operator', t.at, t.end, op);
    if ((vhdl ? t.v === 'not' : t.v === '~' || t.v === '!') && brackets === 0) put(t, 'not dropped', t.at, t.end, vhdl ? '' : '', text.slice(t.at, t.end));
    const flip = brackets === 0 ? flipped(t, lang) ?? counted(t, prev, next) : null;
    if (flip) put(t, 'constant', t.at, t.end, flip);
    if (vhdl && (t.v === 'if' || t.v === 'elsif') && prev?.v !== 'end') {
      // (to its `then`, an if-generate's `generate`; never past its statement's end)
      let j = i + 1;
      while (j < to && toks[j].v !== 'then' && toks[j].v !== 'generate' && toks[j].v !== ';') j++;
      if (j < to && toks[j].v !== ';' && j > i + 1) put(t, 'condition inverted', toks[i + 1].at, toks[j - 1].end, `not (${text.slice(toks[i + 1].at, toks[j - 1].end)})`);
    }
    if (!vhdl && t.v === 'if' && next?.v === '(') {
      const j = closing(toks, i + 1, to);
      if (j > 0) put(t, 'condition inverted', next.end, toks[j].at, `!(${text.slice(next.end, toks[j].at)})`);
    }
    // (a transition: a state's assignment in a process, the whole statement made a null one)
    const assign = vhdl ? next?.v === '<=' : next?.v === '<=' || next?.v === '=';
    const starts = !prev || [';', 'begin', 'then', 'else', '=>', ':', 'loop'].includes(prev.v) || (!vhdl && prev.v === ')');
    if (inProc && t.kind === 'id' && STATE_RE.test(t.v) && assign && starts) {
      let j = i + 2;
      while (j < to && toks[j].v !== ';') j++;
      if (j < to) put(t, 'transition dropped', t.at, toks[j].end, vhdl ? 'null;' : ';');
    }
  }
  return out.sort((a, b) => a.at - b.at).map(({ at, ...m }) => m);
}

// at most `max` of the mutants, spread evenly over them
function spread(list, max) {
  if (list.length <= max) return list;
  return Array.from({ length: max }, (_, k) => list[Math.floor(k * list.length / max)]);
}

/** The module the test bench `bench` tests (the Simulation tab's unit under test, core/sim-hierarchy.js): a module of
 *  the design (`srcs`' that are not simulation files) it instantiates; null when it instantiates none. */
export function benchUut(srcs, bench, lib = compile(srcs)) {
  const sims = new Set(srcs.filter(s => s.role === 'sim').map(s => s.path));
  const byName = new Map([...lib.modules.values()].map(m => [lc(m.name), m]));
  const u = uutOf(byName.get(lc(bench))?.name ?? bench, {
    instancesOf: (n, arch) => (byName.has(lc(n)) ? instancesOf(byName.get(lc(n)), arch) : null),
    isDesign: n => { const m = byName.get(lc(n)); return !!m && m.kind !== 'package' && !sims.has(m.file); },
  });
  return u ? byName.get(lc(u.module)).name : null;
}

/** A mutation check: the test bench `bench` run on the design `srcs` ([{ path, lang, text, role }]), then on each
 *  mutant of `module` (none: the module the bench tests, benchUut) (at most `max`). `seed`, `timeNs`, `end`, `files`: the bench's run, as the regression's; a
 *  mutant's run lasts twice the design's at most. `onMutant(m)` after each (awaited). { module, bench, file, design: the bench's
 *  run on the design, mutants (each with its status: killed | survived | stillborn (it does not compile), and why),
 *  counts: { mutants, killed, survived, stillborn, made (before `max`) }, score (killed of those that compile, 0 to 1,
 *  null with none), weak }; `error` (and no mutants) when the module is none or the bench fails on the design. */
export async function mutationCheck({ srcs, bench, module: asked, seed = null, timeNs = null, end = null, files, max = MAX_MUTANTS, onMutant, limits = MUTANT_LIMITS }) {
  const lib = compile(srcs);
  // (none asked: the module the bench tests)
  const module = asked ?? benchUut(srcs, bench, lib) ?? '';
  if (!module) return { module: null, bench, file: null, design: null, mutants: [], counts: { mutants: 0, killed: 0, survived: 0, stillborn: 0, made: 0 }, score: null, weak: false, error: `${bench} tests no module of the design: name the module` };
  const mod = lib.modules.get(module) ?? [...lib.modules.values()].find(m => lc(m.name) === lc(module));
  const base = { module, bench, file: mod?.file ?? null, design: null, mutants: [], counts: { mutants: 0, killed: 0, survived: 0, stillborn: 0, made: 0 }, score: null, weak: false };
  if (!mod || mod.kind === 'package') return { ...base, error: `no module ${module} in the design` };
  const src = srcs.find(s => s.path === mod.file);
  if (!src || !['vhdl', 'verilog'].includes(src.lang)) return { ...base, error: `${module}'s source is not VHDL or Verilog` };
  const opts = { seed, timeNs, end, files };
  const design = runBench(srcs, bench, opts);
  if (design.status !== 'passed') return { ...base, design, error: `${bench} does not pass on the design itself (${design.status}${design.messages[0] ? `: ${design.messages[0]}` : ''}): fix it first` };
  const made = mutantsOf(src.text, src.lang, mod.name);
  // (a mutant runs twice as long as the design did; one that ended with nothing left to happen, as long as the bench may)
  const mtime = design.endedNs != null ? Math.max(2 * design.endedNs, 1000) : timeNs;
  const mutants = [];
  for (const m of spread(made, max)) {
    const r = runBench(srcs.map(s => (s === src ? { ...s, text: m.text } : s)), bench, { ...opts, timeNs: mtime, limits });
    const status = r.status === 'error' ? 'stillborn' : r.status === 'passed' ? 'survived' : 'killed';
    const why = r.status === 'failed' ? r.messages[0] ?? 'it failed' : r.status === 'timeout' ? 'it did not finish' : r.status === 'error' ? r.messages[0] ?? 'it does not compile' : null;
    const done = { line: m.line, col: m.col, kind: m.kind, from: m.from, to: m.to, status, why };
    mutants.push(done);
    await onMutant?.(done);
  }
  const n = k => mutants.filter(m => m.status === k).length;
  const counts = { mutants: mutants.length, killed: n('killed'), survived: n('survived'), stillborn: n('stillborn'), made: made.length };
  const live = counts.killed + counts.survived;
  return { ...base, design, mutants, counts, score: live ? counts.killed / live : null, weak: live > 0 && counts.killed === 0 };
}

/** A mutant's change in words: `a and b` → `a or b`, `x dropped`, `c inverted`. */
export const mutantChange = m => (m.kind === 'not dropped' ? `${m.from} dropped` : m.kind === 'transition dropped' ? `${m.from.replace(/\s+/g, ' ')} dropped` : m.kind === 'condition inverted' ? `${m.from.replace(/\s+/g, ' ')} inverted` : `${m.from} → ${m.to}`);

/** A mutation check's report: a line per surviving mutant (the first 20), the score, and its warnings. */
export function mutationLines(r) {
  if (r.error) return [r.module ? `Mutation check of ${r.module} by ${r.bench}: ${r.error}.` : `Mutation check by ${r.bench}: ${r.error}.`];
  const c = r.counts;
  const live = c.killed + c.survived;
  const lines = [];
  const surv = r.mutants.filter(m => m.status === 'survived');
  for (const m of surv.slice(0, SURVIVORS_SHOWN)) lines.push(`  survived: ${r.file}:${m.line}: ${mutantChange(m)} (${m.kind})`);
  if (surv.length > SURVIVORS_SHOWN) lines.push(`  … ${surv.length - SURVIVORS_SHOWN} more survived`);
  const of = c.made > c.mutants ? ` (${c.mutants} of its ${c.made}, spread over it)` : '';
  lines.push(`Mutation check of ${r.module} by ${r.bench}: ${c.killed} of ${live} mutant${live === 1 ? '' : 's'} killed${live ? ` (${Math.round(100 * r.score)}%)` : ''}${of}${c.stillborn ? `; ${c.stillborn} did not compile` : ''}.`);
  if (!c.mutants) lines.push(`WARNING: ${r.module} has no mutant: no operator, constant, condition or transition of its own to change.`);
  else if (r.weak) lines.push(`WARNING: ${r.bench} is weak: it kills no mutant of ${r.module}.`);
  else if (surv.length) lines.push(`WARNING: ${surv.length} mutant${surv.length === 1 ? '' : 's'} survived: ${r.bench} does not check what ${surv.length === 1 ? 'it changes' : 'they change'} (or ${surv.length === 1 ? 'it is' : 'they are'} equivalent to the design).`);
  return lines;
}
