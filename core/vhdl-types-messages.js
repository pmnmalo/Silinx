// The VHDL type pass's messages (#9697): what is wrong and how to correct it, short, with the design's own names.
import { CONTROLS } from '../packages/silinx-hdl/src/vhdl/characters.js';
import { isAny, isInt, isVector } from './vhdl-types-ops.js';

const MAX = 32;

/** An expression as written, for a message; '' when it is long. */
export function written(e) {
  const list = args => args.map(a => (a.f ? `${show(a.f)} => ` : '') + (a.e ? show(a.e) : 'open')).join(', ');
  const show = (x) => {
    switch (x.k) {
      case 'int': case 'real': return String(x.v);
      case 'char': return `'${x.v}'`;
      case 'str': case 'bits': return `"${x.v}"`;
      case 'id': return x.s || x.n;
      case 'sel': return `${show(x.p)}.${x.s || x.n}`;
      case 'call': return `${show(x.p)}(${list(x.args)})`;
      case 'attr': return `${show(x.p)}'${x.a}${x.args.length ? `(${list(x.args)})` : ''}`;
      case 'paren': return `(${show(x.e)})`;
      case 'un': return /^\w/.test(x.o) ? `${x.o} ${show(x.e)}` : `${x.o}${show(x.e)}`;
      case 'chain': return x.ops.reduce((s, op) => `${s} ${op.o} ${show(op.e)}`, show(x.first));
      case 'range': return `${show(x.l)} ${x.dir} ${show(x.r)}`;
      default: return '\0';
    }
  };
  const s = e ? show(e) : '\0';
  return s.includes('\0') || s.length > MAX ? '' : s;
}

/** A set of types in words: "std_logic_vector", "character literal". */
function words(set, e) {
  while (e?.k === 'paren') e = e.e;
  if (e?.k === 'char') return 'character literal';
  if (e?.k === 'str' || e?.k === 'bits') return 'string literal';
  if (e?.k === 'agg') return 'aggregate';
  // (v & w: a std_logic_vector, before an array of two of them)
  const plain = set.filter(t => t.kind !== 'cat'), names = [...new Set((plain.length ? plain : set).map(t => t.name))];
  return names.length > 2 ? names[0] : names.join(' or ');
}
const an = w => `${/^[aeio]/i.test(w) || /^u(?!ni|se)/i.test(w) || /^unsigned/.test(w) ? 'an' : 'a'} ${w}`;
/** "v is a std_logic_vector", "this is a std_logic_vector". */
const is = (e, set) => { const w = written(e?.k === 'paren' && e.e.k === 'id' ? e.e : e); const kind = words(set, e); return `${!w ? 'this' : w} is ${an(kind)}`; };
const wantedWords = set => [...new Set(set.map(t => t.name))].slice(0, 3).join(' or ');

const logic = t => t.logic || t.name === 'bit';
const vectorOf = t => isVector(t) && t.elem.logic && /^std_u?logic_vector$/.test(t.name);
const numeric = t => isVector(t) && /^(un)?signed$/.test(t.name);
const ARITHMETIC = new Set(['+', '-', '*', '/', 'mod', 'rem', 'abs', '**']);
const RELATION = new Set(['=', '/=', '<', '<=', '>', '>=']);
const LOGICAL = new Set(['and', 'or', 'xor', 'xnor', 'nand', 'nor']);
const SHIFT = new Map([['sll', 'shift_left'], ['sla', 'shift_left'], ['srl', 'shift_right'], ['sra', 'shift_right'], ['rol', 'rotate_left'], ['ror', 'rotate_right']]);

const CONTROL = new Set(CONTROLS.map(([n]) => n));
/** Of a name that is one of VHDL's characters, si, so, can, ack (#12091), where a character does not go: a signal not declared, most often. */
function controlHint(...es) {
  const e = es.map(x => (x?.k === 'paren' ? x.e : x)).find(x => x?.k === 'id' && CONTROL.has(x.n));
  return e && `'${written(e)}' is not declared, and VHDL has a character of that name`;
}

function operatorHint({ o, l, r, left, right }) {
  const has = f => l.some(f) || (r || []).some(f);
  const [vec, other] = l.some(vectorOf) ? [left, right] : [right, left];
  const v = written(vec) || 'v', w = written(other);
  const isBool = t => t.name === 'boolean';
  if (o === '&') return has(isInt) || has(isBool) || has(t => t.kind === 'phys')
    ? "a number goes in a text as integer'image(n), in a vector as to_unsigned(n, 8)" : 'both sides are of one array type, or its elements';
  if (SHIFT.has(o) && l.some(vectorOf)) return `write std_logic_vector(${SHIFT.get(o)}(unsigned(${v}), ${written(right) || 'n'}))`;
  if (ARITHMETIC.has(o) && has(vectorOf)) {
    if (!r) return `convert it, as in ${o}signed(${v})`;
    const as = (e, set) => (set.some(vectorOf) ? `unsigned(${written(e) || 'v'})` : written(e) || 'n');
    return `convert it, as in std_logic_vector(${as(left, l)} ${o} ${as(right, r)})`;
  }
  if (RELATION.has(o) && has(vectorOf) && has(isInt)) return `convert it, as in unsigned(${v}) ${o} ${w || 'n'}`;
  if (has(logic) && has(isInt)) return "a std_logic is '0' or '1', with the quotes";
  if (RELATION.has(o) && has(isBool)) {
    const e = l.some(isBool) ? left : right, k = written(e);
    if (e.k === 'un') return 'a boolean is a condition by itself, with no comparison';
    return k && k !== 'true' && k !== 'false' ? `a boolean is a condition by itself: ${k}, or not ${k}` : "compare the std_logic with '1' or '0'";
  }
  if (has(isBool) && has(t => logic(t) || isVector(t))) return `compare the ${has(logic) ? "std_logic, as in a = '1'" : 'vector, as in v = "0000"'}`;
  if (has(vectorOf) && has(numeric)) return `convert one to the other's type, as in std_logic_vector(${written(l.some(numeric) ? left : right) || 'u'})`;
  if (has(isInt) && (LOGICAL.has(o) || o === 'not')) return 'it is for std_logic, vectors and booleans; a number is compared first, as in n = 1';
  if (has(t => t.name === 'character') && controlHint(left, right)) return controlHint(left, right);
  if (!r) return 'convert it to a type that has it';
  return 'convert one of them to the type of the other';
}
/** How a value of one type is written as another's. */
function convertHint(set, e, [to]) {
  // ('0' and "00" of std_logic are std_logic_1164's: with no `use` of it, the literals are BIT's)
  const lit = e?.k === 'paren' ? e.e : e, inLogic = to.logic ? lit?.k === 'char' : isVector(to) && to.elem.logic && lit?.k === 'str';
  if (inLogic) return /^[01UXZWLH-]*$/.test(lit.v) ? "add use ieee.std_logic_1164.all, whose '0' and '1' these are" : "its characters are '0', '1', 'Z', 'X', 'U', 'W', 'L', 'H' and '-'";
  const w = written(e?.k === 'paren' ? e.e : e), got = f => set.some(f), k = e?.k === 'paren' ? e.e.k : e?.k;
  if (k === 'agg') return "an aggregate, (others => '0'), is an array's";
  if (logic(to)) {
    if (got(isInt)) return "write '0' or '1', with the quotes";
    if (got(t => t.name === 'boolean')) return `write '1' when ${w || '…'} else '0'`;
    if (k === 'str' || k === 'bits') return "write '0' or '1', with single quotes";
    if (got(t => isVector(t) && logic(t.elem))) return `take one of its bits, as in ${w && k === 'id' ? w : 'v'}(0)`;
  }
  if (to.name === 'boolean' && got(logic)) return `write ${w && k !== 'chain' ? w : `(${w || '…'})`} = '1'`;
  if (vectorOf(to)) {
    if (got(isInt)) return `write std_logic_vector(to_unsigned(${w || 'n'}, 8)), with the width wanted`;
    if (got(numeric)) return `write std_logic_vector(${w || 'u'})`;
    if (k === 'char') return 'a vector is written with double quotes, "0"';
  }
  if (numeric(to)) {
    if (got(isInt)) return `write to_${to.name}(${w || 'n'}, 8), with the width wanted`;
    if (got(vectorOf) || got(numeric)) return `write ${to.name}(${w || 'v'})`;
  }
  if (isInt(to)) {
    if (got(vectorOf)) return `write to_integer(unsigned(${w || 'v'}))`;
    if (got(numeric)) return `write to_integer(${w || 'u'})`;
  }
  if (to.name === 'string') return `write ${isInt(set[0]) ? 'integer' : set[0].name}'image(${w || '…'})`;
  return (set.some(t => t.name === 'character') && controlHint(e)) || 'convert it';
}
function conditionHint(set, e) {
  while (e.k === 'paren' && e.e.k === 'char') e = e.e;
  const w = written(e);
  if (set.some(logic)) return e.k === 'char' ? 'compare a signal with it' : `write ${w && e.k !== 'chain' ? w : `(${w || '…'})`} = '1'`;
  if (set.some(isVector)) return `compare it, as in ${w || 'v'} = "…"`;
  if (set.some(isInt)) return `compare it, as in ${w && e.k !== 'int' ? w : 'n'} = 1`;
  return 'compare it with a value';
}

/** The message of a finding: its rule and what the pass found (core/vhdl-types*.js report). */
export function typeMessage(rule, d) {
  const e = d.at;
  switch (rule) {
    case 'condition': return `A condition is a boolean, and ${is(e, d.set)}: ${conditionHint(d.set, e)}.`;
    case 'other-overload': {
      const line = f => (f.file ? `, declared at ${f.file === d.here ? '' : `${f.file} `}line ${f.node.line}` : ', of an IEEE package');
      const shown = f => `${f.node?.s ?? f.name}${f.params.length ? `(${f.params.map(p => p.t.name).join(', ')})` : ''}${f.ret ? ` return ${f.ret.name}` : ''}${line(f)}`;
      return `This is a call of ${shown(d.called)}, and Silinx would call ${shown(d.first)}: give ${d.called.file ? 'one of them' : "the design's"} another name.`;
    }
    case 'declared-operator': return `The design's operator "${d.o}", declared at ${d.file === d.here ? '' : `${d.file} `}line ${d.line}, is not called: Silinx would use VHDL's own. Declare it as a function with a name, and call that.`;
    case 'operator': return d.r
      ? `No '${d.o}' takes ${an(words(d.l, d.left))} and ${an(words(d.r, d.right))}: ${operatorHint(d)}.`
      : `No '${d.o}' takes ${an(words(d.l, d.left))}: ${operatorHint(d)}.`;
    case 'mixed-logic': return d.ops.length > 1
      ? `'${d.ops[0]}' and '${d.ops[1]}' have the same precedence in VHDL: put brackets, as in (a ${d.ops[0]} b) ${d.ops[1]} c.`
      : `'${d.ops[0]}' does not chain in VHDL: put brackets, as in (a ${d.ops[0]} b) ${d.ops[0]} c.`;
    case 'argument-count': return `No ${d.name} takes ${d.given === 1 ? 'one argument' : `these ${d.given} arguments`}: see their number and their names in its declaration.`;
    case 'conversion-literal': case 'conversion-aggregate': return `${d.to.name}(…) does not convert ${rule === 'conversion-literal' ? 'a string literal' : 'an aggregate'}: write ${d.to.name}'(…), with an apostrophe.`;
    case 'conversion': return `${d.to.name}(…) does not convert ${an(words(d.set, e))}: ${convertHint(d.set, e, [d.to])}.`;
    case 'indexed': return `Only an array takes an index, and ${is(d.of, d.set)}: ${d.set.some(isInt) ? `convert it to a vector first, as in to_unsigned(${written(d.of) || 'n'}, 8)` : 'leave the index out'}.`;
    case 'choice-static': {
      const on = written(d.on) || 's', c = written(e) || '…', w = written(d.of);
      return `A choice is a constant value, and ${w} is a ${d.what === 'loop' ? "loop's parameter" : d.what}: compare it with an if, as in if ${e.k === 'range' ? `${on} >= …` : `${on} = ${c}`} then.`;
    }
    case 'choice-select': { const w = written(e) || written(d.of); return `ISE's XST loses the assignment of a with … select when a choice is neither a literal nor a constant with a literal${w && `, as ${w}`}: write one of the two.`; }
    case 'choice-deferred': return `ISE's XST stops at a choice with a constant whose value is in the package's body, ${written(d.of)}: write a literal, or give the constant its literal in the package.`;
    case 'choice-range': {
      const text = b => ('at' in b ? String(b.at) : `${b.left} ${b.dir} ${b.right}`);
      const { left, dir, right } = d.within, own = written(e), value = text(d.out), to = typeof d.into === 'string' ? d.into : written(d.into);
      return `Choice ${own && own !== value ? `${own}, ${value},` : value} is not in the range ${left.n} ${dir} ${right.n} of ${to || 'its target'}: an aggregate with others takes the indexes of its target.`;
    }
    case 'port-length': {
      const bits = n => `${n} ${d.unit}${n === 1 ? '' : 's'}`;
      const own = d.entity != null && d.entity !== d.port;   // (a component that is not as its entity is, too)
      return `${d.part ? `${d.part} of` : `Port ${d.param} of`} ${d.name} has ${bits(d.port)}${own ? ' in its component' : ''}, and ${written(e) || 'what is connected to it'} has ${d.actual}: connect ${bits(d.port)}${own ? `, or declare the component as the entity is, with ${d.entity}` : ''}.`;
    }
    case 'component-length': return `Port ${d.param} of ${d.name} has ${d.entity} ${d.unit}${d.entity === 1 ? '' : 's'} in its entity, and ${d.port} in its component: declare the component as the entity is.`;
    case 'range': return isAny(d.right) || words(d.set) === words(d.right) ? `A range goes over whole numbers or the values of an enumeration, not ${an(words(d.set))}.` : `A range's two bounds are of one type, and these are ${an(words(d.set))} and ${an(words(d.right))}.`;
    default: return `${place(rule, d)} ${an(wantedWords(d.wanted))}${rule === 'argument' ? ' here' : ''}, and ${is(e, d.set)}: ${convertHint(d.set, e, d.wanted)}.`;
  }
}
function place(rule, d) {
  switch (rule) {
    case 'argument': return `${d.name} takes`;
    case 'qualified': return `${d.wanted[0].name}'(…) takes`;
    case 'port': return `Port ${d.param} of ${d.name} is`;
    case 'generic': return `Generic ${d.param} of ${d.name} is`;
    case 'choice': return 'The case is on';
    case 'index': return 'An index here is';
    case 'element': return `An element of ${d.of.name} is`;
    default: return typeof d.to === 'string' ? (d.to === 'return' ? 'The function returns' : `${d.to} is`) : written(d.to) ? `${written(d.to)} is` : 'What is wanted here is';
  }
}
