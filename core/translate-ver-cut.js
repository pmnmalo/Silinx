// Silinx - an expression made exactly n bits in the Verilog of a VHDL unit (#11675), for core/translate-verilog-width.js. SystemVerilog has a size
// cast, 4'(x - 30); Verilog (IEEE 1364) has none, so the module gets a small function of its own, low_4(x - 30), one for each width and sign, that
// takes the low bits of what it is given or extends it; of a variable's or a loop's integer, its bits: n[3:0] (of a port's or a signal's the checks
// would say that the others are never used). The expression is text when it is cut, and the functions the module needs are known, and named, when
// all its text is: until then a mark stands for each. Isomorphic ES module.
import { isIdent } from './ident.js';
import { freeName } from './translate-starts.js';

const MARK = '\u0001', CUT = new RegExp(`${MARK}(\\d+)(s?)_(\\d+)\\(`, 'g');

// whether Verilog evaluates the text on its own whatever its context is: a name, a literal, or one { … }, $signed( … ) or function's call
function onItsOwn(c) {
  if (/^[\w']+$/.test(c)) return true;
  if (!/^(\{|\$(un)?signed\()/.test(c) && c[0] !== MARK) return false;
  let deep = 0;
  for (let i = c.search(/[({]/); i < c.length; i++) {
    if (/[({]/.test(c[i])) deep++; else if (/[)}]/.test(c[i]) && !--deep) return i === c.length - 1;
  }
  return false;
}

/** The text of r (an expression's result, core/translate-verilog-width.js) made n bits, signed or not as Verilog has r (S). A function's input is of 32
 *  bits or more, so that no tool warns of bits lost at the call: an expression that would have other low bits there is evaluated on its own. */
export function cutTo(r, n, S = r.S) {
  const V = r.V?.n;
  if (r.bits && isIdent(r.c) && V >= n) { const low = `${r.c}[${n === 1 ? '' : `${n - 1}:`}0]`; return S ? `$signed(${low})` : low; }
  const c = (V == null || V < n || r.deep) && !onItsOwn(r.c) ? `${S ? '$signed' : '$unsigned'}(${r.c})` : r.c;
  return `${MARK}${n}${S ? 's' : ''}_${Math.max(32, n, V ?? 0)}(${c})`;
}

/** A module's lines with its functions named, each a name that the unit has not: { lines, functions: their declarations }. */
export function cutFunctions(cx, lines) {
  const names = new Map(), functions = [];
  const named = lines.map(l => l.replace(CUT, (m, n, s, from) => {
    if (!names.has(m)) {
      const name = freeName(cx, `low_${n}${s && '_signed'}${from > Math.max(32, n) ? `_of_${from}` : ''}`), sign = s && 'signed ';
      names.set(m, name);
      functions.push(`function ${sign}[${n - 1}:0] ${name}(input ${sign}[${from - 1}:0] value);`, `    ${name} = value${from === n ? '' : `[${n === '1' ? '' : `${n - 1}:`}0]`};`, 'endfunction');
    }
    return `${names.get(m)}(`;
  }));
  return { lines: named, functions };
}
