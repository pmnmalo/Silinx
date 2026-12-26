// A VHDL signal takes one value a delta from each of its drivers (#11131): an assignment replaces the transactions that its
// process has given the same elements at its time or later, and an inertial one those in its reject window (IEEE 1076-1993
// 8.4.1, 2008 10.5.2). Small cases with their known results, and random processes against the rule written here bit by
// bit, as the standard gives it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW, sim } from './lang-util.js';

const L = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const tb = (decls, body) => `${L}entity tb is end;\narchitecture t of tb is ${decls} begin ${body} end;`;
const lines = (decls, body) => { const r = sim(tb(decls, body), 'tb', { until: 1e8 }); return r.log.filter(l => !/^simulation /.test(l.text)).map(l => `${l.time / 1000} ${l.text}`); };
const EDGES = 'process (g) begin if rising_edge(g) then report "rise"; end if; if falling_edge(g) then report "fall"; end if; end process;';

test('#11131 the issue\'s case: a default and another value: a signal that keeps its value has no edge', () => {
  assert.deepEqual(lines(`signal g : std_logic := '0'; signal k : integer := 0;`, `process begin for i in 1 to 6 loop k <= i; wait for 10 ns; end loop; wait; end process;
  process (k) begin g <= '0'; if k > 2 and k < 5 then g <= '1'; end if; end process; ${EDGES}`), ['20 rise', '40 fall']);
});

test('#11131 per element: a slice, a bit of a variable index, an element of a memory and a field of a record keep the rest; one event for them all', () => {
  assert.deepEqual(lines(`type mem is array (0 to 3) of std_logic_vector(3 downto 0); type rec is record a : std_logic; n : integer; v : std_logic_vector(3 downto 0); end record;
  type recs is array (0 to 1) of rec; signal g : std_logic_vector(3 downto 0) := "0000"; signal m : mem := (others => "0000"); signal r : rec := ('0', 0, "0000"); signal q : recs := (others => ('0', 0, "0000"));`,
  `process variable i : integer; begin for k in 1 to 3 loop i := k / 2;
    g <= (others => '0'); g(i) <= '1'; g(3 downto 2) <= "10"; g(3) <= '0';
    m <= (others => "0000"); m(i) <= "0110"; m(i)(0) <= '1';
    r <= ('0', 0, "0000"); r.n <= i; r.n <= 7; r.v(1) <= '1';
    q(1) <= ('0', 0, "0000"); q(1).a <= '1'; q(0).v(3) <= '1'; wait for 1 ns; end loop; wait; end process;
  process begin wait on g; report "g " & to_string(g) & " was " & to_string(g'last_value); end process;
  process begin wait on m; report "m " & to_string(m(0)) & " " & to_string(m(1)); end process;
  process begin wait on r; report "r " & std_logic'image(r.a) & integer'image(r.n) & " " & to_string(r.v); end process;
  process begin wait on q; report "q " & std_logic'image(q(1).a) & " " & to_string(q(0).v); end process;`).sort(),
  ['0 g 0001 was 0000', '0 m 0111 0000', `0 q '1' 1000`, `0 r '0'7 0010`, '1 g 0010 was 0001', '1 m 0000 0111']);
});

test('#11131 wait until, \'event and \'stable of a signal given its own value again: nothing', () => {
  assert.deepEqual(lines(`signal g, h : std_logic := '1'; signal n : integer := 5;`, `process begin wait for 1 ns; g <= '0'; g <= '1'; n <= 1; n <= 5; wait for 1 ns; g <= '1'; g <= '0'; wait; end process;
  process begin wait until g = '1'; report "until"; end process; process begin wait on n; report "n"; end process;
  process (g) begin if g'event then report "event " & boolean'image(g'stable) & std_logic'image(g'last_value); end if; end process;`), ['2 event false\'1\'']);
});

test('#11131 with a delay: a later assignment at an earlier or the same time replaces, a slice its own bits alone; one of this delta and one with a delay', () => {
  const g = (body, init = '"0000"') => lines(`signal g : std_logic_vector(3 downto 0) := ${init};`, `process variable i : integer := 2; variable d : time := 5 ns; begin wait for 10 ns; ${body} wait; end process;
    process (g) begin if now > 0 ns then report to_string(g); end if; end process;`);
  assert.deepEqual(g('g <= "1111" after 5 ns; g(i) <= \'0\' after d;'), ['15 1011'], 'a bit of a variable index and time');
  assert.deepEqual(g('g <= "1111" after 9 ns; g(i) <= \'0\' after 5 ns;'), ['19 1011'], 'an earlier one takes the bit out of the later one');
  assert.deepEqual(g('g(i) <= \'1\' after 5 ns; g <= transport "0011" after 9 ns;'), ['15 0100', '19 0011'], 'transport keeps the earlier');
  assert.deepEqual(g('g(i) <= \'1\' after 5 ns; g <= "0011" after 9 ns;'), ['19 0011'], 'inertial rejects it');
  assert.deepEqual(g('g(i) <= \'1\' after 5 ns; g <= "0111" after 9 ns;'), ['15 0100', '19 0111'], 'but one of the same value');
  assert.deepEqual(g('g <= "1111"; g <= "0011" after 5 ns;'), ['10 0011'], 'the bits of this delta that are not the later value\'s are rejected');
  assert.deepEqual(g('g <= "1111"; g <= transport "0011" after 5 ns;'), ['10 1111', '15 0011'], 'none by transport');
  assert.deepEqual(g('g <= "1111" after 5 ns; g(0) <= \'0\';'), ['15 1110'], 'one of this delta replaces its bit');
  assert.deepEqual(g('g <= "0001", "0010" after 3 ns, "0100" after 6 ns; g(1) <= reject 1 ns inertial \'1\' after 5 ns;'), ['10 0001', '13 0010', '15 0010', '16 0110'].filter((x, k, a) => !k || x.split(' ')[1] !== a[k - 1].split(' ')[1]), 'a waveform of several elements');
});

test('#11131 two processes that drive one signal are two drivers: neither replaces the other\'s, and the resolved value changes once', () => {
  assert.deepEqual(lines(`signal g : std_logic; signal s : std_logic := '0';`, `process begin wait for 10 ns; s <= '1'; wait for 10 ns; s <= '0'; wait; end process;
  process (s) begin g <= 'Z'; if s = '0' then g <= '1'; end if; end process; process (s) begin g <= 'Z'; if s = '1' then g <= '1'; end if; end process;
  process (g) begin report std_logic'image(g); end process;`), [`0 'U'`.replace('U', 'X'), `0 '1'`]);
  assert.deepEqual(lines(`signal g : std_logic;`, `process begin g <= '0'; g <= 'Z'; wait for 5 ns; g <= '1'; g <= '0'; wait; end process; process begin g <= '1'; wait for 5 ns; g <= 'Z'; wait; end process;
  process begin wait on g; report std_logic'image(g); end process;`), [`0 '1'`, `5 '0'`]);
});

test('#11131 Verilog as it was: two non-blocking assignments in one step, the last wins, each in its turn', () => {
  assert.deepEqual(outW(`module tb; reg g = 1; reg [3:0] v = 0; initial begin #1 g <= 0; g <= 1; v <= 4'hf; v[0] <= 0; #1 $display("%b %b", g, v); end always @(posedge g) $display("posedge %0t", $time); endmodule`)
    .map(l => l.trim()), ['posedge 1', '1 1110']);
});

test('#11131 Verilog\'s net delays as they were: a change before the delay ends replaces the whole pending value, not its changed bits', () => {
  // (Icarus Verilog gives the same)
  assert.deepEqual(outW(`module tb; reg [1:0] a = 0; wire [1:0] y; wire [3:0] c; assign #5 y = a; assign #5 {c[3:2], c[1:0]} = {a, ~a};
  initial $monitor("%0t %b %b", $time, y, c); initial begin #10 a = 2'b01; #3 a = 2'b11; #20 a = 2'b10; #2 a = 2'b11; end endmodule`), ['0 xx xxxx', '5 00 0011', '18 11 1100']);
});

// ---------------- random processes against the rule, bit by bit
const rng = seed => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
// One bit's driver: the transactions { t, v } of its projected waveform, `cur` its value's own
function assign(d, now, elements, mech, reject) {
  const first = now + elements[0].d, kept = d.tx.filter(x => x.t < first), fresh = elements.map(e => ({ t: now + e.d, v: e.v }));
  if (mech === 'transport') { d.tx = [...kept, ...fresh]; return; }
  const all = [...kept, ...fresh], marked = new Set(fresh);
  for (const x of kept) if (x.t < first - (reject ?? elements[0].d)) marked.add(x);
  for (let k = kept.length - 1; k >= 0; k--) if (marked.has(all[k + 1]) && all[k + 1].v === all[k].v) marked.add(all[k]);
  d.tx = all.filter(x => marked.has(x));
}
function reference(W, runs) {
  const D = Array.from({ length: W }, () => ({ v: '0', tx: [] })), log = [];
  const word = () => D.map(d => d.v).reverse().join('');
  const step = (t) => { const was = word(); for (const d of D) { const due = d.tx.filter(x => x.t <= t); if (due.length) d.v = due.at(-1).v; d.tx = d.tx.filter(x => x.t > t); } if (word() !== was) log.push(`${t} ${word()}`); };
  const until = (t) => { for (;;) { const n = Math.min(...D.flatMap(d => d.tx.map(x => x.t))); if (n === Infinity || n > t) return; step(n); } };
  for (const { t, stmts } of runs) {
    until(t);
    for (const s of stmts) for (let b = s.lo; b <= s.hi; b++) assign(D[b], t, s.wave.map(e => ({ d: e.d, v: e.v[s.hi - b] })), s.mech, s.reject);
    step(t);
  }
  until(Infinity);
  return log;
}
test('#11131 random processes on a vector, whole, slices and bits, every kind of delay: the events are the rule\'s', () => {
  const W = 4;
  let events = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const r = rng(seed * 7919), n = k => Math.floor(r() * k), bits = w => Array.from({ length: w }, () => n(2)).join('');
    const runs = []; let t = 0;
    for (let k = 0; k < 6; k++) {
      const stmts = Array.from({ length: 1 + n(4) }, () => {
        const whole = n(3) === 0, a = n(W), b = n(W), lo = whole ? 0 : Math.min(a, b), hi = whole ? W - 1 : n(2) ? lo : Math.max(a, b);
        const wave = []; let d = n(3) ? n(9) : 0; for (let e = n(3) ? 1 : 1 + n(3); e; e--) { wave.push({ d, v: bits(hi - lo + 1) }); d += 1 + n(4); }
        const kind = n(3);
        return { lo, hi, wave, mech: kind === 1 ? 'transport' : 'inertial', reject: kind === 2 ? n(wave[0].d + 1) : null };
      });
      runs.push({ t, stmts });
      t += 1 + n(7);
    }
    const text = (s) => `${s.hi - s.lo === W - 1 ? 'g' : s.hi === s.lo ? `g(i + ${s.lo})` : `g(${s.hi} downto ${s.lo})`} <= ${s.mech === 'transport' ? 'transport ' : s.reject !== null ? `reject ${s.reject} ns inertial ` : ''}${
      s.wave.map(e => `${s.hi === s.lo ? `'${e.v}'` : `"${e.v}"`}${e.d ? ` after ${e.d} ns` : ''}`).join(', ')};`;
    const body = runs.map((x, k) => `${x.stmts.map(text).join(' ')} wait${k + 1 < runs.length ? ` for ${runs[k + 1].t - x.t} ns` : ''};`).join('\n    ');
    const want = reference(W, runs);
    assert.deepEqual(lines(`signal g : std_logic_vector(${W - 1} downto 0) := "0000";`, `process variable i : integer := 0; begin ${body} end process;
    process begin wait on g; report to_string(g); end process;`), want, `seed ${seed}\n${body}`);
    events += want.length;
  }
  assert.ok(events > 600, `${events} events compared`);
});
