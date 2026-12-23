// Random VHDL entities of Synopsys's packages for the writers' comparison (#9759, test/corpus/README.md): std_logic_arith,
// std_logic_unsigned and std_logic_signed, alone or std_logic_arith with one of the other two, translated to Verilog and
// simulated. One output, as writers-vhdl-gen.mjs's (numeric_std's). What is of these packages: an unsigned beside a
// signed (a signed result, one bit more), a std_logic in a sum, a std_logic_vector that is a number, its sign the
// package's, and its comparisons, the predefined ones with no such package (element by element, from the left).
//
// Every expression is legal: its type and width are kept with its text, by the packages' own text. std_logic_arith's
// operators give an unsigned / signed or a std_logic_vector: where the place does not say which (a comparison, a type
// conversion, conv_integer's argument), the expression is qualified (unsigned'(a + b)).
//
// The simulator does not know every std_logic_vector of std_logic_signed for a signed one (#9955: a logical operator's
// result, a negation's), gives a longer unsigned the wrong bits (conv_unsigned, conv_signed) and sxt's result a sign
// (#10049). So a design has a second text, its `reference`, that says the same without them: std_logic_arith's operators
// on signed(x), and conv_std_logic_vector. That one is simulated, and the design itself is translated. The marks below, in
// an expression's text, are where the two differ.
//
// The values expected are the simulator's: what it and the translator both get wrong gives no difference here. The
// packages' comparisons have cases worked out by hand in test/writers-synopsys.test.js.
import { designOfDraws } from './writers-lib.mjs';
import { checkTranslation } from './writers-translate.mjs';

const TYPE = { u: 'unsigned', s: 'signed', v: 'std_logic_vector' };
const PACKAGES = [['arith'], ['unsigned'], ['signed'], ['arith', 'unsigned'], ['arith', 'signed']];
const ARITH_INS = [['a', 8, 'u'], ['b', 6, 'u'], ['c', 5, 's'], ['d', 13, 's'], ['i', 3, 'u'], ['e', 8, 'v'], ['f', 11, 'v'], ['w', 24, 'v']];
const MAX = 40;
// a std_logic_vector read as a number; a number's operator's result; conv_unsigned / conv_signed of an unsigned; sxt
const NUM = ['\u0001', '\u0002'], RES = ['\u0003', '\u0004'], CONV = ['\u0005', '\u0006', '\u0007'], SXT = ['\u000e', '\u000f', '\u0010'];
const written = (t) => t.replace(/[\u0001-\u0004]/g, '').replace(/\u0005(\w+)\u0006/g, 'conv_$1(').replace(/\u0007/g, ')')
  .replace(/\u000e/g, 'sxt(').replace(/\u000f/g, '').replace(/\u0010/g, ')');
const spelledOut = (t) => t.replace(/\u0001/g, 'signed(').replace(/\u0002/g, ')').replace(/\u0003/g, "std_logic_vector(signed'(").replace(/\u0004/g, '))')
  .replace(/\u0005(\w+)\u0006/g, '$1(conv_std_logic_vector(').replace(/\u0007/g, '))')
  .replace(/\u000e/g, 'std_logic_vector(conv_signed(signed(').replace(/\u000f/g, ')').replace(/\u0010/g, '))').replace('use ieee.std_logic_signed.all;\n', (use) => (t.includes('std_logic_arith') ? '' : use.replace('signed', 'arith')));
const int = (v) => (v < 0 ? `(${v})` : String(v));

/** The expressions of a design that uses `pkgs`: { expr, cond, sized, kinds, ins, index }. */
function language(d, pkgs) {
  const arith = pkgs.includes('arith'), number = pkgs.find((p) => p !== 'arith');   // (number: a std_logic_vector is one)
  const kinds = arith ? ['u', 's', 'v'] : ['v'];
  const ins = ARITH_INS.map(([n, w, k]) => [n, w, arith ? k : 'v']);
  const num = (t) => (number === 'signed' ? `${NUM[0]}${t}${NUM[1]}` : t), res = (t) => (number === 'signed' ? `${RES[0]}${t}${RES[1]}` : t);
  const index = number === 'signed' && !arith ? `conv_integer(${num('i')}) + 4` : 'conv_integer(i)';   // (0 to 7)
  // an expression whose type its place does not give
  const alone = (x) => (x.op ? `${TYPE[x.k]}'(${x.t})` : x.t);

  const atom = (k) => {
    const [name, w] = d.pick(ins.filter((x) => x[2] === k)), q = d(6);
    if (q === 4) { const n = 2 + d(w - 2), lo = d(w - n + 1); return { t: `${name}(${lo + n - 1} downto ${lo})`, w: n, k }; }
    if (q === 5) { const n = 2 + d(12), lo = d(24 - n + 1), s = `w(${lo + n - 1} downto ${lo})`; return { t: k === 'v' ? s : `${TYPE[k]}(${s})`, w: n, k }; }
    return { t: name, w, k };
  };
  // the operators' other operand: a number, a std_logic
  const small = (x, k) => (d(3) ? int(d(20) * (k === 's' && d(2) ? -1 : 1)) : d.pick(['z', 'e(0)']));

  const conv = (x, k, w) => (x.k === 'u' ? `${CONV[0]}${TYPE[k]}${CONV[1]}${x.t}, ${w}${CONV[2]}` : `conv_${TYPE[k]}(${x.t}, ${w})`);
  const numeric = (k, depth) => {   // std_logic_arith's, k = 'u' or 's'
    const ex = (kind = k) => expr(kind, depth - 1), q = d(12);
    if (q < 5) {
      const mixed = k === 's' && d(2) === 1, o = q < 4 ? d.pick(['+', '-']) : '*';
      let x = ex(mixed ? 'u' : k), y = ex();
      const w = o === '*' ? x.w + y.w + (mixed ? 1 : 0) : Math.max(x.w + (mixed ? 1 : 0), y.w);
      if (w > MAX) return y;
      if (mixed && d(2)) [x, y] = [y, x];
      return { t: `(${x.t} ${o} ${y.t})`, w, k, op: true };
    }
    if (q < 7) { const x = ex(); return x.w < 6 ? x : { t: `(${x.t} ${d.pick(['+', '-'])} ${small(x, k)})`, w: x.w, k, op: true }; }
    if (q < 9) { const x = ex(d.pick(['u', 's'])), w = Math.max(2, Math.min(MAX, x.w + d(12) - 3)); return { t: conv(x, k, w), w, k }; }
    if (q < 10 && k === 's') { const x = ex(); return { t: `(${d.pick(['-', 'abs '])}${x.t})`, w: x.w, k, op: true }; }
    const x = ex(d.pick(k === 's' ? ['u', 'v'] : ['s', 'v']));
    return { t: `${TYPE[k]}(${alone(x)})`, w: x.w, k };
  };
  const vector = (depth) => {   // a std_logic_vector's
    const k = 'v', ex = () => expr(k, depth - 1), q = d(12);
    if (number && q < 5) {
      const x = ex(), y = ex(), o = q < 4 ? d.pick(['+', '-']) : '*', w = o === '*' ? x.w + y.w : Math.max(x.w, y.w);
      return w > MAX ? x : { t: res(`(${num(x.t)} ${o} ${num(y.t)})`), w, k };
    }
    if (number && q < 7) { const x = ex(); return x.w < 6 ? x : { t: res(`(${num(x.t)} ${d.pick(['+', '-'])} ${small(x, k)})`), w: x.w, k }; }
    if (number === 'signed' && q < 8) { const x = ex(); return { t: res(`(${d.pick(['-', 'abs '])}${num(x.t)})`), w: x.w, k }; }
    if (q < 9) { const x = ex(); return { t: `(not ${x.t})`, w: x.w, k }; }
    if (arith && q < 10) { const x = expr(d.pick(['u', 's']), depth - 1), w = Math.max(2, Math.min(MAX, x.w + d(8) - 3)); return { t: `conv_std_logic_vector(${x.t}, ${w})`, w, k }; }
    if (arith && q < 11) { const x = expr(d.pick(['u', 's']), depth - 1); return { t: `std_logic_vector(${alone(x)})`, w: x.w, k }; }
    const x = ex(), y = ex(), w = Math.max(x.w, y.w);
    return { t: `(${to(x, w)} ${d.pick(['and', 'or', 'xor', 'nand', 'nor', 'xnor'])} ${to(y, w)})`, w, k };
  };
  const expr = (k, depth) => d.span(() => (depth <= 0 || d(8) < 1 ? atom(k) : k === 'v' ? vector(depth) : numeric(k, depth)));

  // brought to w bits: conv_ / ext / sxt of std_logic_arith; with no such function, 0s on the left or another atom
  function to(x, w) {
    if (x.w === w) return x.t;
    if (x.k !== 'v') return conv(x, x.k, w);
    if (arith) return d(2) ? `${SXT[0]}${x.t}${SXT[1]}, ${w}${SXT[2]}` : `ext(${x.t}, ${w})`;
    return x.w < w ? `("${'0'.repeat(w - x.w)}" & ${x.t})` : `w(${w - 1} downto 0)`;
  }
  const sized = (k, w, depth) => to(expr(k, depth), w);

  const cond = (depth) => d.span(() => {
    const q = depth <= 0 ? 0 : d(6), k = d.pick(kinds);
    if (q === 4) return `(${cond(depth - 1)} ${d.pick(['and', 'or', 'xor'])} ${cond(depth - 1)})`;
    if (q === 5) return `not (${cond(depth - 1)})`;
    const x = expr(k, depth), o = d.pick(['=', '/=', '<', '<=', '>', '>=']);
    if (k === 'v' && !number) return `(${x.t} ${o} ${sized('v', x.w, depth)})`;   // (the predefined ones)
    const side = (z) => (z.k === 'v' ? num(z.t) : alone(z));
    if (d(3) === 0) return `(${side(x)} ${o} ${int(k === 'u' || number === 'unsigned' ? d(20) : d(20) - 10)})`;
    return `(${side(x)} ${o} ${side(expr(k === 'v' ? 'v' : d.pick(['u', 's']), depth))})`;
  });
  return { expr, cond, sized, kinds, ins, index };
}

/** An entity t of one output, y. */
export function synopsysEntity(d) {
  const pkgs = d.pick(PACKAGES), L = language(d, pkgs);
  const stmt = (k, w, depth) => d.span(() => {
    const st = () => stmt(k, w, depth - 1), q = depth <= 0 ? 0 : d(7);
    if (q < 3) return `t := ${L.sized(k, w, 2)};`;
    if (q < 4) return `t(${d(w)}) := ${d.pick(['a(0)', "'1'", `e(${L.index})`, 'not b(3)'])};`;
    if (q < 6) return `if ${L.cond(1)} then ${st()} else ${st()} end if;`;
    return `case ${d.pick(['i(1 downto 0)', 'a(3 downto 2)'])} is when "00" => ${st()} when "01" | "10" => ${st()} when others => ${st()} end case;`;
  });
  const kind = d(3), k = d.pick(L.kinds);
  let w, body;
  if (kind === 0) {
    const x = L.expr(k, 3);
    w = x.w;
    body = `  y <= ${x.t}${d(2) ? ` when ${L.cond(2)} else ${L.sized(k, w, 2)}` : ''};`;
  } else {
    w = d.pick([8, 12, 17]);
    const lines = d.many(1, 3, () => stmt(k, w, 2)).map((s) => `${kind === 2 ? '      ' : '    '}${s}`).join('\n');
    const T = `${TYPE[k]}(${w - 1} downto 0)`;
    body = kind === 1 ? `  process (a, b, c, d, e, f, i, w, z)\n    variable t : ${T};\n  begin\n    t := ${L.sized(k, w, 1)};\n${lines}\n    y <= t;\n  end process;`
      : `  process (clk)\n    variable t : ${T};\n  begin\n    if rising_edge(clk) then\n      t := q;\n${lines}\n      if rst = '1' then q <= (others => '0'); else q <= t; end if;\n    end if;\n  end process;\n  y <= q;`;
  }
  const ins = [...L.ins, ['z', 0]].filter(([n]) => new RegExp(`\\b${n}\\b`).test(body));
  const ports = [...(kind === 2 ? ['clk : in std_logic', 'rst : in std_logic'] : []), ...ins.map(([n, m, t]) => `${n} : in ${t ? `${TYPE[t]}(${m - 1} downto 0)` : 'std_logic'}`), `y : out ${TYPE[k]}(${w - 1} downto 0)`];
  const text = `library ieee;\nuse ieee.std_logic_1164.all;\n${pkgs.map((p) => `use ieee.std_logic_${p}.all;\n`).join('')}\nentity t is\n  port (\n    ${ports.join(';\n    ')}\n  );\nend t;\n
architecture r of t is\n${kind === 2 ? `  signal q : ${TYPE[k]}(${w - 1} downto 0) := (others => '0');\n` : ''}begin\n${body}\nend r;\n`;
  return { lang: 'vhdl', path: 't.vhd', top: 't', text: written(text), reference: spelledOut(text), clock: kind === 2 ? 'clk' : null, reset: kind === 2 ? 'rst' : null };
}

export const synopsys = {
  name: 'synopsys', title: 'VHDL of std_logic_arith, _signed, _unsigned to Verilog', known: [],
  design: (seed) => designOfDraws(synopsysEntity, { seed }),
  check: checkTranslation,
};
