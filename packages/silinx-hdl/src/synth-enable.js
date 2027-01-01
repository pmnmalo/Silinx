// VHDL's clock edge and enable in one condition (#12184):
//   if rising_edge(clk) and en = '1' then q <= d; end if;      q <= d when rising_edge(clk) and en = '1';
// written, before the module is, as the two conditions that it stands for, the circuit of a flip-flop with its enable:
//   if rising_edge(clk) then if en = '1' then q <= d; end if; end if;
// and its branches that wait for the same edge (elsif rising_edge(clk) and …) as one if inside it. The asynchronous resets before it stay there.
import * as V from './values.js';
import { walk } from './bound-walk.js';
import { bitpos } from './interp.js';
import { sameExpr } from './synth-verilog.js';   // (used inside functions only: the two modules import each other)

const isAnd = c => c?.k === 'bin' && (c.o === '&&' || c.o === '&');
const isEdge = x => x.k === 'edge' || x.k === 'event';
const conditions = c => (isAnd(c) ? [...conditions(c.a), ...conditions(c.b)] : [c]);
const only = s => { while (s?.k === 'blk' && s.stmts.length === 1) s = s.stmts[0]; return s; };

/** Whether x is the one bit that the edge e is of. */
function isClock(x, e) {
  if (e.part) return sameExpr(x, e.part);
  const bit = x.k === 'bit' && x.index?.k === 'c' ? bitpos(x.base.t, V.toNum(x.index.val)) : null, of = x.k === 'bit' ? x.base : x;
  return of.k === 'sig' && of.sig === e.sig && (x.k === 'sig' || bit !== null) && (bit ?? 0) === (e.bit ?? 0);
}
/** The level '0' or '1' that the condition c asks of the clock of e: 0, 1; null for another condition. */
function levelOf(c, e) {
  if (c.k !== 'bin' || c.o !== '==') return null;
  const [x, k] = c.b.k === 'c' ? [c.a, c.b] : [c.b, c.a];
  return k.k === 'c' && !k.val.x && isClock(x, e) ? V.toNum(k.val) : null;
}

/** The condition c as { edge, rest }: its clock edge, and the others that it is with by 'and' (null: none); { wrong } where it is in
 *  another operator; null with no edge, or where it cannot tell. */
function parted(c) {
  const all = conditions(c), edges = all.filter(isEdge);
  if (!edges.length) { let has = false; walk(c, x => { if (isEdge(x)) has = true; return !has; }); return has ? { wrong: true } : null; }
  if (edges.length > 1) return { wrong: true };
  const e = edges[0], level = e.k === 'edge' ? null : all.find(x => levelOf(x, e) !== null);
  if (e.index || (e.k === 'event' && !level)) return null;
  const at = e.k === 'edge' ? Number(e.pos !== false) : levelOf(level, e);
  const rest = all.filter(x => x !== e && levelOf(x, e) !== at);   // (the clock's level after its edge says nothing more)
  return { e, at, edge: level ? { k: 'bin', o: '&&', a: e, b: level, t: c.t } : e, rest: rest.length ? rest.reduce((a, b) => ({ k: 'bin', o: '&&', a, b, t: c.t })) : null };
}
const sameEdge = (p, q) => p.at === q.at && p.e.sig === q.e.sig && (p.e.bit ?? 0) === (q.e.bit ?? 0) && (p.e.part || q.e.part ? !!p.e.part && !!q.e.part && sameExpr(p.e.part, q.e.part) : true);

/** The statement s of a clocked process with its edge alone in its condition; s itself where it is so already. */
function apart(s, file, fail) {
  const before = [];
  let at = only(s), of = null;
  for (; at?.k === 'if'; at = only(at.else)) { of = parted(at.c); if (of) break; before.push(at); }
  if (!of) return s;
  if (of.wrong) fail("the clock's edge is in a condition with 'or', 'not' or another edge, which is no flip-flop: write it alone, or with the other conditions by 'and'", at, file);
  if (!of.rest) return s;
  const ways = [[of.rest, at.then, at]];
  let next = only(at.else), last = null;
  for (; next; next = only(next.else)) {
    const also = next.k === 'if' ? parted(next.c) : null;
    if (!also || also.wrong || !sameEdge(of, also)) fail("a condition with the clock's edge and others, and an else after it, which is no flip-flop: write 'if rising_edge(clk) then', and inside it an if with the other conditions and its else", at, file);
    if (!also.rest) { last = next.then; if (next.else) fail('statements after the clock edge branch (elsif / else after rising_edge)', next, file); break; }
    ways.push([also.rest, next.then, next]);
  }
  const inner = ways.reduceRight((rest, [c, then, n]) => ({ k: 'if', c, then, else: rest, loc: n.loc }), last);
  return before.reduceRight((rest, n) => ({ ...n, else: rest }), { ...at, c: of.edge, then: inner, else: null });
}

/** The assignment s of a chain of conditions as ifs, with none for the target's own value (q <= d when … else q). */
function asIfs(s) {
  const build = v => (v.k === 'cond' ? { k: 'if', c: v.c, then: build(v.a), else: build(v.b), loc: s.loc } : sameExpr(v, s.target) ? null : { ...s, value: v });
  return build(s.value);
}

/** The process p of a design, a clocked one's enable apart from its edge; p itself where there is nothing to part. fail: the writer's. */
export function edgeAlone(p, fail) {
  if (p.lang === 'verilog' || p.mode === 'initial' || p.mode === 'loop' || !p.body) return p;
  const s = only(p.body), from = s?.k === 'asg' && s.value?.k === 'cond' ? asIfs(s) : s, to = from && apart(from, p.file, fail);
  return to === from ? p : { ...p, body: to };
}
