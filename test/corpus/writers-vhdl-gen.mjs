// Random VHDL entities for the writers' comparisons (#9760): one output of numeric_std's types, given by a (conditional)
// assignment, by a combinational process or by a clocked one. Every expression is legal VHDL: its type (unsigned or
// signed) and its width are kept with its text (IEEE 1076.3: a sum as long as its longest operand, a product as long as
// both together). A generator of choices (test/corpus/writers-lib.mjs): vhdlEntity(d) -> { text, … }.
import { designOfDraws } from './writers-lib.mjs';

const INS = [['a', 8, 'u'], ['b', 8, 'u'], ['c', 5, 's'], ['d', 13, 's'], ['i', 4, 'u'], ['g', 16, 's'], ['w', 24, 'v']];
const TYPE = { u: 'unsigned', s: 'signed', v: 'std_logic_vector' };
const MAX = 48;
const int = (v) => (v < 0 ? `(${v})` : String(v));

/** An expression of type k ('u' or 's'): { t: its text, w: its width }. */
function expr(d, k, depth) {
  const ex = (kind = k) => expr(d, kind, depth - 1);
  return d.span(() => {
    const q = depth <= 0 ? 0 : d(18);
    if (q < 2) return atom(d, k);
    if (q < 5) { const x = ex(), o = d.pick(['+', '-']), y = ex(); return { t: `(${x.t} ${o} ${y.t})`, w: Math.max(x.w, y.w) }; }
    if (q < 7) { const x = ex(), o = d.pick(['+', '-']), v = d(30) * (k === 's' && d(2) ? -1 : 1); return x.w < 7 ? x : { t: `(${x.t} ${o} ${int(v)})`, w: x.w }; }
    if (q < 8) { const x = ex(), y = ex(); return x.w + y.w > MAX ? x : { t: `(${x.t} * ${y.t})`, w: x.w + y.w }; }
    if (q < 9) { const x = ex(), o = d.pick(['/', 'rem', 'mod']), v = (1 + d(9)) * (k === 's' && d(2) ? -1 : 1); return x.w < 6 ? x : { t: `(${x.t} ${o} ${int(v)})`, w: x.w }; }
    if (q < 11) {
      const x = ex(), o = d(12) < 11 ? d.pick(['shift_left', 'shift_right']) : d.pick(['rotate_left', 'rotate_right']);
      return { t: `${o}(${x.t}, ${d(2) ? 'to_integer(i)' : d(6)})`, w: x.w };
    }
    if (q < 13) { const x = ex(), w = Math.max(2, Math.min(MAX, x.w + d(14) - 2)); return { t: `resize(${x.t}, ${w})`, w }; }
    if (q < 14) {
      const x = ex(), o = d.pick(['and', 'or', 'xor', 'nand', 'nor', 'xnor']), y = ex(), w = Math.max(x.w, y.w);
      const at = (z) => (z.w === w ? z.t : `resize(${z.t}, ${w})`);
      return { t: `(${at(x)} ${o} ${at(y)})`, w };
    }
    if (q < 15) { const x = ex(); return { t: `(not ${x.t})`, w: x.w }; }
    if (q < 16 && k === 's') { const x = ex(); return { t: `(${d.pick(['-', 'abs '])}${x.t})`, w: x.w }; }
    const x = ex(k === 's' ? 'u' : 's');
    return { t: `${TYPE[k]}(${x.t})`, w: x.w };
  });
}
function atom(d, k) {
  const [name, w] = d.pick(INS.filter((x) => x[2] === k)), q = d(6);
  if (q === 4) { const n = 2 + d(w - 2), lo = d(w - n + 1); return { t: `${name}(${lo + n - 1} downto ${lo})`, w: n }; }
  if (q === 5) { const n = 2 + d(12), lo = d(24 - n + 1); return { t: `${TYPE[k]}(w(${lo + n - 1} downto ${lo}))`, w: n }; }
  return { t: name, w };
}
function cond(d, depth) {
  return d.span(() => {
    const q = depth <= 0 ? 0 : d(6), k = d.pick(['u', 's']);
    if (q === 4) return `(${cond(d, depth - 1)} ${d.pick(['and', 'or', 'xor'])} ${cond(d, depth - 1)})`;
    if (q === 5) return `not (${cond(d, depth - 1)})`;
    const x = expr(d, k, depth), o = d.pick(['=', '/=', '<', '<=', '>', '>=']);
    return `(${x.t} ${o} ${d(3) ? expr(d, k, depth).t : int(k === 's' ? d(20) - 10 : d(20))})`;
  });
}
/** An expression of type k brought to w bits. */
const sized = (d, k, w, depth) => { const x = expr(d, k, depth); return x.w === w ? x.t : `resize(${x.t}, ${w})`; };

function stmt(d, k, w, depth) {
  const st = () => stmt(d, k, w, depth - 1);
  return d.span(() => {
    const q = depth <= 0 ? 0 : d(7);
    if (q < 3) return `t := ${sized(d, k, w, 2)};`;
    if (q < 4) return `t(${d(w)}) := ${d.pick(['a(0)', "'1'", 'd(to_integer(i) mod 13)', 'not b(3)'])};`;
    if (q < 6) return `if ${cond(d, 1)} then ${st()} else ${st()} end if;`;
    return `case ${d.pick(['i(1 downto 0)', 'a(3 downto 2)'])} is when "00" => ${st()} when "01" | "10" => ${st()} when others => ${st()} end case;`;
  });
}

/** An entity t of one output, y. */
export function vhdlEntity(d) {
  const kind = d(3), k = d.pick(['u', 's']);
  let w, body;
  if (kind === 0) {
    const x = expr(d, k, 3);
    w = x.w;
    body = `  y <= ${x.t}${d(2) ? ` when ${cond(d, 2)} else ${sized(d, k, w, 2)}` : ''};`;
  } else {
    w = d.pick([8, 12, 17]);
    const lines = d.many(1, 3, () => stmt(d, k, w, 2)).map((s) => `${kind === 2 ? '      ' : '    '}${s}`).join('\n');
    const T = `${TYPE[k]}(${w - 1} downto 0)`;
    body = kind === 1 ? `  process (a, b, c, d, i, g, w)\n    variable t : ${T};\n  begin\n    t := ${sized(d, k, w, 1)};\n${lines}\n    y <= t;\n  end process;`
      : `  process (clk)\n    variable t : ${T};\n  begin\n    if rising_edge(clk) then\n      t := q;\n${lines}\n      if rst = '1' then q <= (others => '0'); else q <= t; end if;\n    end if;\n  end process;\n  y <= q;`;
  }
  const ins = INS.filter(([n]) => new RegExp(`\\b${n}\\b`).test(body));
  const ports = [...(kind === 2 ? ['clk : in std_logic', 'rst : in std_logic'] : []), ...ins.map(([n, m, t]) => `${n} : in ${TYPE[t]}(${m - 1} downto 0)`), `y : out ${TYPE[k]}(${w - 1} downto 0)`];
  const text = `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n\nentity t is\n  port (\n    ${ports.join(';\n    ')}\n  );\nend t;\n\narchitecture r of t is\n${kind === 2 ? `  signal q : ${TYPE[k]}(${w - 1} downto 0);\n` : ''}begin\n${body}\nend r;\n`;
  return { lang: 'vhdl', path: 't.vhd', top: 't', text, clock: kind === 2 ? 'clk' : null, reset: kind === 2 ? 'rst' : null };
}

export const vhdlDesign = (seed) => designOfDraws(vhdlEntity, { seed });
