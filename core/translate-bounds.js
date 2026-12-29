// Silinx - the bounds of what a VHDL function's parameter with no range is given, for its translation to Verilog
// (core/translate-to-verilog.js, #11339): as the elaborator's (packages/silinx-hdl/src/elab-bounds.js), a signal's or a
// slice's are its own, a literal's, a concatenation's and an aggregate's go from 0 up, those of `x and y` are x's own. Isomorphic ES module.
import { intOf, walk } from './translate-util.js';

const up = n => ({ left: 0, right: n - 1, dir: 'to' });
/** The bounds of a vector of n bits, n - 1 downto 0. */
export const down = n => ({ left: n - 1, right: 0, dir: 'downto' });
const OWN = new Set(['std_logic_vector', 'std_ulogic_vector', 'unsigned', 'signed']);   // (type conversions: the operand's bounds)
const numeric = mark => /^(un)?signed$/.test(mark ?? '');

// the type mark of an operand, as far as its bounds need it: numeric_std's, or the one it is expected to be of
function markOf(e, mark, typeOf) {
  if (e.op === 'binary') return numeric(markOf(e.a, mark, typeOf)) ? 'unsigned' : markOf(e.b, mark, typeOf);
  if (e.op === 'unary') return markOf(e.a, mark, typeOf);
  if (e.op === 'apply' && OWN.has(e.name)) return e.name;
  if (e.op === 'apply' && /^(resize|to_unsigned|to_signed)$/.test(e.name)) return 'unsigned';
  const R = typeOf(e);
  return R?.k === 'vec' ? (R.num ? 'unsigned' : numeric(mark) ? 'std_logic_vector' : mark) : mark;
}

const own = e => (e.op === 'qualified' ? own(e.expr) : !['lit', 'concat', 'aggregate'].includes(e.op));

/** The bounds { left, right, dir } of the VHDL expression e, of the type `mark`; null when they are not known. typeOf(e): its type in
 *  the translation; widthOf(e): its width. */
export function boundsOf(e, mark, { typeOf, widthOf }) {
  const of = (x, m = mark) => boundsOf(x, m, { typeOf, widthOf }), w = widthOf(e);
  switch (e.op) {
    case 'lit': case 'concat': case 'aggregate': return w ? up(w) : null;
    case 'qualified': return of(e.expr);
    case 'unary': case 'binary':
      // (a logic operator: the left operand's own bounds, a literal and an & having none, as XST)
      if (!numeric(markOf(e, mark, typeOf)) && (e.op === 'unary' ? e.o === '~' : /^~?[&|^]$/.test(e.o))) { if (!own(e.a)) break; return of(e.a); }
      // (std_logic_unsigned's s + 1: s's)
      if (!numeric(markOf(e, mark, typeOf)) && w && e.op === 'binary' && /^[+-]$/.test(e.o)) { if (e.b.op === 'int') return of(e.a); if (e.a.op === 'int') return of(e.b); }
      break;
    case 'apply': if (OWN.has(e.name) && e.args?.length === 1) return of(e.args[0], markOf(e.args[0], null, typeOf) ?? 'std_logic_vector'); // falls through
    case 'ref': case 'index': case 'slice': {
      const R = typeOf(e), r = R?.range, left = intOf(r?.left), right = intOf(r?.right);
      if (R?.bounds) return R.bounds;   // (a parameter's, a result's, with no range)
      if (left != null && right != null) return { left, right, dir: r.dir };
    }
  }
  return w ? down(w) : null;
}

/** The bounds that all of `all` have; null when they differ or one is not known. */
export const sameBounds = all => (all.length && all.every(b => b && b.left === all[0].left && b.right === all[0].right && b.dir === all[0].dir) ? all[0] : null);

/** The bounds as a range of the VHDL tree. */
export const asRange = ({ left, right, dir }) => ({ left: { op: 'int', value: String(left) }, right: { op: 'int', value: String(right) }, dir });

/** Whether what the function f does depends on the bounds of its parameter `name`: one of its bits by a number, a part of it, 'left…
 *  Not a loop over its 'range whose variable is an index of it alone, nor 'length. */
export function readsBounds(f, name) {
  const mine = x => x?.op === 'ref' && x.name === name, turns = new Set(), others = new Map();
  let reads = false;
  walk([f.body, f.decls], n => { if (n.kind === 'forrange' && mine(n.range?.of)) turns.add(n.var); });
  const seen = (v, k) => others.set(v, (others.get(v) ?? 0) + k);
  walk([f.body, f.decls], n => {
    if (n.op === 'ref' && turns.has(n.name)) seen(n.name, 1);
    if (n.op === 'attr' && mine(n.prefix) && n.attr !== 'length') reads = true;
    if (n.op === 'slice' && mine(n.base)) reads = true;
    if (n.kind !== 'forrange' && mine(n.range?.of)) reads = true;   // (a variable of its 'range)
    if ((n.op === 'apply' && n.name === name) || (n.op === 'index' && mine(n.base))) {
      const i = n.op === 'apply' ? n.args[0] : n.index;
      if (i?.op === 'ref' && turns.has(i.name)) seen(i.name, -1); else reads = true;
    }
  });
  return reads || [...others.values()].some(k => k !== 0);
}
