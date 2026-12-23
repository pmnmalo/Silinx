// Silinx - which declaration each operator and each call of a VHDL unit is (#9759, #9992), for its translation to Verilog
// (core/translate-to-verilog.js): asked of the type pass (core/vhdl-types-of.js) once for the whole unit, from each
// statement down, as VHDL's own rules go: an operand is wanted as the parameter it is given to. Isomorphic ES module.

const OPERATIONS = new Set(['binary', 'unary', 'apply', 'concat']);
const NONE = [];

/**
 * The unit's operators and calls: Map(expression -> { base, overload }), core/vhdl-types-of.js's `chosen`; not in it: not
 * known. units: [{ unit, file }], the unit and the packages it uses; types: vhdlTypes of their sources.
 */
export function chosenOf(units, types) {
  const list = [];
  for (const { unit, file } of units) collect(unit, file, types, list);
  const out = new Map();
  const ask = (n, wanted) => { try { return types.chosen(n.e, n.place, wanted); } catch (e) { if (e instanceof RangeError) return null; throw e; } };
  // the operands before the operator, as the pass keeps each one's types: no expression is read deeper than itself (#3375)
  for (let i = list.length - 1; i >= 0; i--) ask(list[i], null);
  for (const n of list) {
    const wanted = wantedOf(n, out), r = ask(n, wanted) ?? ask(n, null);
    // (a when … else is no expression: its values are wanted as it is)
    n.base = n.e.op === 'cond' ? wanted : r?.base ?? null;
    if (r?.overload && OPERATIONS.has(n.e.op)) out.set(n.e, r);
  }
  return out;
}

// what the place of an expression wants: its parent's parameter, its statement's target
function wantedOf({ parent, role, wanted }, out) {
  if (!parent) return wanted?.() ?? null;
  if (role === 'same') return parent.base;
  return role == null ? null : out.get(parent.e)?.overload.params[role] ?? null;
}

// the expressions of an IR tree, each after the one it is in, with the place of its statement (a stack of its own: a chain
// of thousands of operators nests as deep)
function collect(root, file, types, list) {
  const stack = [{ x: root, place: { file, line: 1, col: 1 }, parent: null, role: null, wanted: null }];
  const push = (x, more) => { if (x && typeof x === 'object') stack.push({ parent: null, role: null, wanted: null, ...more, x }); };
  while (stack.length) {
    const { x, place: up, parent, role, wanted, ret = null } = stack.pop();
    if (Array.isArray(x)) { for (let i = x.length - 1; i >= 0; i--) push(x[i], { place: up, ret, parent, wanted }); continue; }
    const place = x.loc?.line ? { file, line: x.loc.line, col: x.loc.col } : up;
    if (x.op) {
      const n = { e: x, place, parent, role, wanted };
      list.push(n);
      const sub = (y, r = null) => push(y, { place, parent: n, role: r });
      switch (x.op) {
        case 'binary': sub(x.b, 1); sub(x.a, 0); break;
        case 'unary': sub(x.a, 0); break;
        case 'apply': x.args.forEach((a, i) => sub(a?.named !== undefined ? a.value : a, a?.named !== undefined ? null : i)); break;
        case 'concat': x.parts.forEach(p => sub(p, 'same')); break;
        case 'cond': sub(x.else, 'same'); sub(x.then, 'same'); sub(x.cond); break;
        case 'qualified': sub(x.expr, 'same'); break;
        default: for (const [k, v] of Object.entries(x)) if (k !== 'loc') sub(v);
      }
      continue;
    }
    const base = e => () => types.chosen(e, place)?.base;
    const each = (more = {}) => { for (const [k, v] of Object.entries(x)) if (k !== 'loc' && !(k in more)) push(v, { place, ret }); for (const [k, m] of Object.entries(more)) push(x[k], { place, ret, ...m }); };
    if (x.kind === 'function') { const f = types.functionAt(x.name, place); each({ body: { ret: () => f?.ret } }); }
    else if (x.kind === 'assign') each({ value: { wanted: base(x.target) } });
    else if (x.kind === 'return') each({ value: { wanted: ret } });
    else if (x.kind === 'signal' && x.init) each({ init: { wanted: base({ op: 'ref', name: x.name }) } });
    else if (x.kind === 'const') each({ value: { wanted: base({ op: 'ref', name: x.name }) } });
    else each();
  }
}

/** The function declarations of the units, those of one name told apart: call(e) -> the declaration a call is of (null:
 *  not known), several(name) -> more than one has it. */
export function functionsOf(units, chosen, types) {
  const byName = new Map();
  for (const { unit, file } of units) {
    const lists = [unit.decls || NONE, ...(unit.items || NONE).filter(i => i.kind === 'process').map(p => p.decls || NONE)];
    for (const d of lists.flat()) if (d.kind === 'function') byName.set(d.name, [...(byName.get(d.name) || []), { d, file }]);
  }
  const alike = (f, o) => f && f.ret === o.ret && f.params.length === o.params.length && f.params.every((p, i) => p === o.params[i]);
  return {
    several: name => (byName.get(name)?.length ?? 0) > 1,
    call(e) {
      const list = byName.get(e.name) || NONE, o = chosen.get(e)?.overload;
      if (list.length < 2) return list[0]?.d ?? null;
      return (o && list.find(({ d, file }) => d.loc && alike(types.functionAt(d.name, { file, line: d.loc.line, col: d.loc.col }), o))?.d) ?? null;
    },
  };
}
