// Silinx HLS (#11078): a stream's read that may not run (in an operand of ?:, after && or ||) made where it runs. The
// hardware takes an expression's reads out of it (core/c-fifo.js), whatever its conditions: such a read is here made
// before the statement, in an if of its condition, into a variable the expression then reads. Only the reads move: the
// expression keeps its operators, so its type is C's.
//
//   q.write(c ? p.read() : 0);   ->   bool r = c; int t; if (r) t = p.read(); q.write(r ? t : 0);
//
//   condReads(body, elem, report) -> the body so written, itself when it has none (elem(e): the type of the values of the
//   stream e reads, null if e is no stream's read). Isomorphic ES module.

const walk = (x, f) => {
  if (!x || typeof x !== 'object') return;
  if (Array.isArray(x)) { x.forEach((y) => walk(y, f)); return; }
  if (f(x) === false) return;
  for (const [k, v] of Object.entries(x)) if (k !== 'loc' && k !== 'type') walk(v, f);
};
const has = (x, p) => { let hit = false; walk(x, (n) => { hit ||= p(n); return !hit; }); return hit; };
const BOOL = { kind: 'int', name: 'bool', bits: 1, signed: false };
const logic = (n) => n.kind === 'binary' && (n.op === '&&' || n.op === '||');
const effect = (n) => n.kind === 'assign' || n.kind === 'postfix' || (n.kind === 'unary' && (n.op === '++' || n.op === '--'));

export function condReads(body, elem, report) {
  const reads = (x) => has(x, (n) => elem(n) != null);
  /** Whether a read of x may not run. */
  const may = (x) => has(x, (n) => (logic(n) && reads(n.r)) || (n.kind === 'cond' && (reads(n.a) || reads(n.b))));
  if (!may(body)) return body;
  let fresh = 0;
  const id = (name, loc) => ({ kind: 'id', name, loc });
  const not = (e) => ({ kind: 'unary', op: '!', e, loc: e.loc });
  const set = (name, r, loc) => ({ kind: 'expr', e: { kind: 'assign', op: '=', l: id(name, loc), r, loc }, loc });
  const block = (items, loc) => (items.length === 1 ? items[0] : { kind: 'block', items, loc });

  /** e with its reads made before it, in C's order: into pre, their variables declared in decls. */
  function expr(e, pre, decls) {
    const local = (type, loc) => { const name = `ap_cond_${fresh++}`; decls.push({ kind: 'decl', vars: [{ kind: 'var', name, type, init: null, loc }], loc }); return name; };
    const go = (x, out) => {
      if (!x || typeof x !== 'object' || !reads(x)) return x;
      if (Array.isArray(x)) return x.map((y) => go(y, out));
      const loc = x.loc;
      const type = elem(x);
      if (type) { const t = local(type, loc); out.push(set(t, x, loc)); return id(t, loc); }
      const [c, arms] = logic(x) ? ['l', ['r']] : x.kind === 'cond' ? ['c', ['a', 'b']] : [];
      if (arms?.some((k) => reads(x[k]))) {
        // (the condition kept: computed once)
        const r = local(BOOL, loc);
        out.push(set(r, not(not(go(x[c], out))), loc));
        const [yes, no] = [[], []];
        const made = Object.fromEntries(arms.map((k) => [k, go(x[k], (x.kind === 'cond' ? k === 'a' : x.op === '&&') ? yes : no)]));
        out.push(yes.length ? { kind: 'if', cond: id(r, loc), then: block(yes, loc), else: no.length ? block(no, loc) : null, loc }
          : { kind: 'if', cond: not(id(r, loc)), then: block(no, loc), else: null, loc });
        return { ...x, [c]: id(r, loc), ...made };
      }
      return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'loc' || k === 'type' ? v : go(v, out)]));
    };
    return go(e, pre);
  }
  /** The statement s with what must run before it; e, the expression whose reads move, back in by put. */
  function before(s, e, put) {
    // (a side effect beside the read, but the statement's own assignment: its order is the source's to say)
    if (has(e, effect)) { report(s.loc, "a stream's read that may not run (after && / || / ?:) with another side effect beside it (++, --, an assignment): write them as statements of their own"); return [s]; }
    const pre = [], decls = [];
    const made = expr(e, pre, decls);
    return [...decls, ...pre, put(made)];
  }
  const stmts = (items) => items.flatMap(stmt);
  const one = (s) => { if (!s) return s; const r = stmt(s); return block(r, s.loc); };
  function stmt(s) {
    if (!s || typeof s !== 'object' || !may(s)) return [s];
    switch (s.kind) {
      case 'block': return [{ ...s, items: stmts(s.items) }];
      case 'label': return [{ ...s, stmt: one(s.stmt) }];
      case 'if': {
        const inner = { ...s, then: one(s.then), else: one(s.else) };
        return may(s.cond) ? before(s, s.cond, (cond) => ({ ...inner, cond })) : [inner];
      }
      case 'switch': {
        const inner = { ...s, body: one(s.body) };
        const key = s.e ? 'e' : 'cond';
        return may(s[key]) ? before(s, s[key], (e) => ({ ...inner, [key]: e })) : [inner];
      }
      case 'for': case 'while': case 'do':
        if ([s.init, s.cond, s.step].some(may)) { report(s.loc, "a stream's read that may not run (after && / || / ?:) in a loop's header: read it in the loop's body"); return [s]; }
        return [{ ...s, body: one(s.body) }];
      case 'decl': return s.vars.flatMap((v) => (may(v.init) ? before(s, v.init, (init) => ({ ...s, vars: [{ ...v, init }] })) : [{ ...s, vars: [v] }]));
      case 'expr': {
        const a = s.e.kind === 'assign' ? s.e : null;
        if (!a) return before(s, s.e, (e) => ({ ...s, e }));
        return before(s, [a.l, a.r], ([l, r]) => ({ ...s, e: { ...a, l, r } }));
      }
      case 'return': return before(s, s.e, (e) => ({ ...s, e }));
      default: return [s];
    }
  }
  return { ...body, items: stmts(body.items) };
}
