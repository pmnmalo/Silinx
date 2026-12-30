// Random VHDL designs (#10578). randomVhdl(seed) is always the same text; its entity is `t`: two clocked processes, one of them with a
// reset, and one that waits on any of the signals, which assign, compare, shift, convert, index and loop over signals and variables of
// every scalar and vector type, with some unknown and weak values, delays and signals of several drivers.
// test/sim-fast.test.js runs each in two ways, which must agree.
const WIDTHS = [1, 2, 3, 5, 8, 9, 16, 31, 32, 33];
const TYPES = { u: 'unsigned', s: 'signed', v: 'std_logic_vector', i: 'integer', b: 'boolean', z: 'std_logic' };
const isVec = (t) => 'usv'.includes(t);

let state = 0;
const rnd = (n) => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return Math.floor((state >>> 8) / 2 ** 24 * n); };
const pick = (a) => a[rnd(a.length)];
const one = (makers) => pick(makers)();   // (one of the alternatives, made)
const BITWISE = ['and', 'or', 'xor', 'nand', 'nor', 'xnor'], ORDER = ['=', '/=', '<', '<=', '>', '>='];

/** The design number `seed`; late: one assignment in so many has a delay. */
export function randomVhdl(seed, { late = 60 } = {}) {
  state = (seed * 1000003 + 7919) >>> 0;
  const signals = [], variables = [['vi', 'i', 0], ['vu', 'u', 8], ['vs', 's', 5], ['vb', 'b', 0]].map(([n, t, w]) => ({ n, t, w }));
  for (let i = 0; i < 9; i++) { const t = pick(['u', 'u', 's', 's', 'v', 'b', 'i', 'z']); signals.push({ n: `${t}${i}`, t, w: isVec(t) ? pick(WIDTHS) : 0 }); }
  // (one of each at least, so that every expression has something to read)
  signals.push(...[['i90', 'i', 0], ['b91', 'b', 0], ['z92', 'z', 0], ['u93', 'u', 8], ['s94', 's', 8], ['zz', 'z', 0], ['vv', 'v', 8]].map(([n, t, w]) => ({ n, t, w })));
  const named = (t, w) => { const all = [...signals, ...variables].filter((s) => s.t === t && (w === undefined || s.w === w)); return all.length ? pick(all).n : null; };
  const vectors = (min) => signals.filter((s) => isVec(s.t) && s.w >= min);

  // expressions, k levels deep: of a vector type t and width w, of an integer, a boolean, a std_logic
  const vec = (t, w, k) => {
    const T = TYPES[t], a = () => vec(t, w, k - 1);
    if (k <= 0) {
      const same = named(t, w);
      return same && rnd(4) ? same : `${T}'("${Array.from({ length: w }, () => (rnd(60) ? pick('01') : pick('XZLH-'))).join('')}")`;
    }
    const joined = () => { const c = 1 + rnd(w - 1); return `${T}'(${vec(t, c, k - 1)} & ${vec(t, w - c, k - 1)})`; };
    const sliced = (x, lo) => `${x.n}(${lo + w - 1} downto ${lo})`, wider = signals.filter((s) => s.t === t && s.w > w), least = w > 3 ? 7 : 1;
    const logical = [
      () => `(${a()} ${pick(BITWISE)} ${a()})`, () => `(${a()} ${pick(BITWISE)} ${a()})`, () => `(not ${a()})`,
      () => (w < 2 ? a() : joined()),
      () => { const x = wider.length ? pick(wider) : null; return x ? sliced(x, rnd(x.w - w + 1)) : a(); },
      () => `${T}(${vec(pick('usv'), w, k - 1)})`,
    ];
    if (t === 'v') return one(logical);
    return one([...logical,
      () => `(${a()} ${pick('+-')} ${a()})`, () => `(${a()} ${pick('+-')} ${a()})`, () => `(${a()} ${pick('+-')} ${rnd(least)})`,
      () => (t === 'u' ? `to_unsigned(abs(${int(k - 1)}) mod ${2 ** Math.min(w, 20)}, ${w})` : `to_signed(${int(k - 1)} mod ${2 ** Math.min(w - 1, 20)}, ${w})`),
      () => `${pick(['shift_left', 'shift_right', 'rotate_left', 'rotate_right'])}(${a()}, ${rnd(w + 2)})`,
      () => `resize(${vec(t, pick(WIDTHS), k - 1)}, ${w})`, () => `resize(${a()} * ${vec(t, pick([2, 3, 5, 8]), k - 1)}, ${w})`,
      () => (t === 's' ? `(-${a()})` : `(${a()} ${pick(['/', 'mod', 'rem'])} ${1 + rnd(least)})`),
    ]);
  };
  const int = (k) => {
    if (k <= 0) return rnd(3) ? named('i') : String(rnd(30));
    const a = () => int(k - 1), narrow = (t) => vec(t, pick([3, 5, 8, 16]), k - 1);
    return one([
      () => `(${a()} + ${a()})`, () => `(${a()} - ${a()})`, () => `(${a()} * ${rnd(9)})`, () => `(${a()} ${pick(['mod', 'rem', '/'])} ${pick([3, 7, 16, '(-5)'])})`,
      () => `to_integer(${narrow('u')})`, () => `to_integer(${narrow('s')})`, () => `abs(${a()})`, () => `f(${a()}, ${vec('u', 8, k - 1)})`, () => int(0),
    ]);
  };
  const bool = (k) => {
    if (!rnd(9)) return `${pick(signals).n}'event`;
    if (k <= 0) return rnd(3) ? named('b') : pick(['true', 'false']);
    const numbers = () => { const t = pick('us'), w = pick(WIDTHS); return `(${vec(t, w, k - 1)} ${pick(ORDER)} ${rnd(3) ? vec(t, pick([w, w, 8]), k - 1) : rnd(3)})`; };
    return one([
      () => `(${bool(k - 1)} ${pick(['and', 'or', 'nand', 'nor', 'xor'])} ${bool(k - 1)})`, () => `(not ${bool(k - 1)})`,
      () => `(${int(k - 1)} ${pick(ORDER)} ${int(k - 1)})`, () => `(${int(k - 1)} ${pick(ORDER)} ${int(k - 1)})`, numbers, numbers,
      () => { const w = pick(WIDTHS); return `(${vec('v', w, k - 1)} ${pick(['=', '/='])} ${vec('v', w, k - 1)})`; }, () => `(${bit(k - 1)} = '${pick('0101X')}')`,
    ]);
  };
  const bit = (k) => {
    if (k <= 0) return rnd(3) ? named('z') : `'${rnd(20) ? pick('01') : pick('XZLH-')}'`;
    return one([
      () => `(${bit(k - 1)} ${pick(BITWISE)} ${bit(k - 1)})`, () => `(not ${bit(k - 1)})`, () => { const x = pick(vectors(1)); return `${x.n}(${rnd(x.w)})`; },
      // (now and then an index one past the vector's end)
      () => { const x = pick(vectors(8)); return `${x.n}(abs(${int(0)}) mod ${rnd(12) ? 8 : x.w + 1})`; }, () => `m(abs(${int(0)}) mod 4)(${rnd(8)})`,
    ]);
  };
  const valueOf = ({ t, w }, k) => (isVec(t) ? vec(t, w, k) : t === 'i' ? (rnd(12) ? `(${int(k)}) mod 1000` : int(k)) : t === 'b' ? bool(k) : bit(k));

  // statements of the process that drives the signals `own`, `deep` levels of them
  const assign = (own, k) => {
    if (!rnd(4)) { const v = pick(variables); return `${v.n} := ${valueOf(v, k)};`; }
    const s = pick(own);
    if (isVec(s.t) && s.w > 1 && !rnd(4)) {
      if (rnd(2)) return `${s.n}(${rnd(s.w)}) <= ${bit(k)};`;
      const lo = rnd(s.w), hi = lo + rnd(s.w - lo);
      return `${s.n}(${hi} downto ${lo}) <= ${vec(s.t, hi - lo + 1, k)};`;
    }
    return rnd(late) ? `${s.n} <= ${valueOf(s, k)};` : `${s.n} <= ${rnd(2) ? 'transport ' : ''}${valueOf(s, k)} after ${rnd(4) * 5} ns;`;
  };
  const statement = (own, deep) => {
    const k = 1 + rnd(3), body = () => statements(own, deep - 1), plain = () => assign(own, k);
    if (deep <= 0) return plain();
    const branch = () => `if ${bool(k)} then ${body()}${rnd(2) ? ` elsif ${bool(k)} then ${body()}` : ''}${rnd(2) ? ` else ${body()}` : ''} end if;`;
    return one([
      branch, branch, plain, plain,
      () => `case ${int(1)} is when 0 | 2 => ${body()} when 3 to 9 => ${body()} when others => ${body()} end case;`,
      () => `for q in ${rnd(3)} to ${rnd(6)} loop vi := (vi + q) mod 999; ${pick(['exit', 'next'])} when ${bool(1)}; ${body()} end loop;`,
      () => { const w = pick([2, 3]); return `case u${w}_t'(${vec('u', w, 1)}) is when "${'0'.repeat(w)}" => ${body()} when "${'1'.repeat(w)}" => ${body()} when others => ${body()} end case;`; },
      () => (rnd(6) ? plain() : `assert ${bool(k)} report "said" severity note;`),
    ]);
  };
  const statements = (own, deep) => Array.from({ length: 1 + rnd(3) }, () => statement(own, deep)).join('\n    ');

  const typeOf = ({ t, w }) => (isVec(t) ? `${TYPES[t]}(${w - 1} downto 0)` : TYPES[t]);
  const first = ({ t, w }) => (!rnd(5) && t !== 'i' && t !== 'b' ? '' : ` := ${({ i: String(rnd(50)), b: 'false', z: "'0'" })[t] ?? `"${Array.from({ length: w }, () => pick('01')).join('')}"`}`);
  const locals = variables.map((v) => `variable ${v.n} : ${typeOf(v)}${first(v)};`).join(' ');
  const [p1, p2, p3] = [0, 1, 2].map((k) => signals.filter((_, i) => i % 3 === k)), again = pick(signals.filter((s) => s.t === 'z')).n;
  const waits = ['clk', ...signals.map((s) => s.n)].filter(() => rnd(2)).join(', ') || 'clk';
  return `library ieee; use ieee.std_logic_1164.all;
entity pad is port (e : in boolean; i : in std_logic; io : inout std_logic); end;
architecture r of pad is begin io <= i when e else 'Z'; end;
library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is end;
architecture a of t is
  signal clk, rst : std_logic := '0'; subtype u2_t is unsigned(1 downto 0); subtype u3_t is unsigned(2 downto 0);
  type mem is array (0 to 3) of unsigned(7 downto 0); signal m : mem := (others => (others => '0'));
  ${signals.map((s) => `signal ${s.n} : ${typeOf(s)}${first(s)};`).join('\n  ')}
  function f(a : integer; b : unsigned(7 downto 0)) return integer is variable k : integer := 0;
  begin
    for j in b'range loop if b(j) = '1' then k := k + 1; end if; if k > 5 then return a mod 77; end if; end loop;
    return k;
  end;
begin
  clk <= not clk after 5 ns; rst <= '1' after 33 ns, '0' after 47 ns;
  process(clk) ${locals} begin if rising_edge(clk) then
    ${statements(p1, 2)}
    m(abs(vi) mod 4) <= ${vec('u', 8, 1)};
  end if; end process;
  process(clk, rst) ${locals} begin if rst = '1' then
    ${statements(p2, 0)}
  elsif rising_edge(clk) then
    ${statements(p2, 2)}
  end if; end process;
  process(${waits}) ${locals} begin if clk = '1' then
    ${statements(p3, 2)}
  end if; end process;
  ${again} <= ${pick(['clk', "'Z'", 'rst', "'H'"])};
  g1: entity work.pad port map (b91, z92, zz); g2: entity work.pad port map (true, zz, vv(2)); g3: entity work.pad port map (b91, zz, zz);
end;
`;
}
