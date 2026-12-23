// The front end's expressions (packages/silinx-hdl/src/vhdl, docs/IR.md) as the VHDL type pass reads one
// (core/vhdl-types-expr.js), so that a tool that holds the first asks the pass for its type (#9759). The front end keeps
// no brackets and no ??, and gives its operators Verilog's names: what is lost changes no type (an operator beside another
// is in an expression of its own). Isomorphic.

const BINARY = { '&': 'and', '|': 'or', '^': 'xor', '~^': 'xnor', '==': '=', '!=': '/=', '<<': 'sll', '>>': 'srl', '<<<': 'sla', '>>>': 'sra' };
const UNARY = { '~': 'not', '&': 'and', '|': 'or', '^': 'xor', '~&': 'nand', '~|': 'nor', '~^': 'xnor' };
const node = (k, more) => ({ k, line: 0, col: 0, ...more });
const name = (n, pkg) => (pkg ? node('sel', { p: node('id', { n: pkg, s: pkg }), n, s: n }) : node('id', { n, s: n }));
const range = r => (r.of ? node('attr', { p: passExpr(r.of), a: r.reverse ? 'reverse_range' : 'range', args: [] })
  : node('range', { l: passExpr(r.left), dir: r.dir, r: passExpr(r.right) }));
const argument = (a) => {
  if (a == null) return { f: null, e: null, open: true };
  if (a.named === undefined) return { f: null, e: passExpr(a), open: false };
  return { f: name(a.named), e: a.value && passExpr(a.value), open: !a.value };
};
const choice = c => (c === 'others' ? node('others') : c.range ? range(c.range) : passExpr(c));

const made = new WeakMap();
/** The pass's expression of the front end's `e`: one object each, as the pass keeps what it knows by the expression. */
export function passExpr(e) {
  let x = made.get(e);
  if (!x) made.set(e, x = convert(e));
  return x;
}
function convert(e) {
  switch (e.op) {
    case 'int': return node('int', { v: e.value });
    case 'real': return node('real', { v: e.value });
    case 'phys': return node('phys', { n: e.unit });
    case 'lit': return e.scalar ? node('char', { v: e.ch ?? e.bits }) : node('str', { v: e.text ?? e.bits.toUpperCase() });
    case 'str': return node(e.char ? 'char' : 'str', { v: e.value });
    case 'ref': return name(e.name, e.pkg);
    case 'field': return node('sel', { p: passExpr(e.base), n: e.name, s: e.name });
    case 'apply': return node('call', { p: name(e.name, e.pkg), args: e.args.map(argument) });
    case 'index': return node('call', { p: passExpr(e.base), args: [argument(e.index)] });
    case 'slice': return e.base ? node('call', { p: passExpr(e.base), args: [{ f: null, e: range(e), open: false }] }) : range(e);
    case 'attr': return node('attr', { p: passExpr(e.prefix), a: e.attr, args: (e.args || []).map(argument) });
    case 'qualified': return node('qual', { p: name(e.type, e.pkg), e: e.expr.op === 'aggregate' ? passExpr(e.expr) : node('paren', { e: passExpr(e.expr) }) });
    case 'aggregate': return node('agg', { items: e.items.map(i => ({ ch: i.choices && i.choices.map(choice), e: passExpr(i.value) })) });
    case 'unary': return node('un', { o: UNARY[e.o] || e.o, e: passExpr(e.a) });
    case 'concat': return node('chain', { first: passExpr(e.parts[0]), ops: e.parts.slice(1).map(p => ({ o: '&', e: passExpr(p), line: 0, col: 0 })) });
    case 'binary': return node('chain', { first: passExpr(e.a), ops: [{ o: (e.match ? '?' : '') + (BINARY[e.o] || e.o), e: passExpr(e.b), line: 0, col: 0 }] });
    default: return node('any');   // (a construct the pass does not read: its type is not known)
  }
}
