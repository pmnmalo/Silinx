// The VHDL processes on plain numbers (#10578, packages/silinx-hdl/src/sim-fast.js): a process that waits on its signals runs as closures
// on JavaScript numbers, and whatever is not the plain case is undone and made by the interpreter. A run with it is the run without it
// ({ numbers: false }): the same waveforms, log, final values, variables and counts of deltas, events and runs. Here on small designs of each
// case that leaves the numbers (unknown and weak values, ranges, overflows, a division by 0, reports, delays, several drivers), each run
// whole, in steps, under a debugger, with coverage; on random designs (random-vhdl-lib.mjs); and on the examples' test benches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { Simulator } from '../core/simulator.js';
import { simDebugger, varsText } from '../packages/silinx-hdl/src/sim-debug.js';
import { simCoverage } from '../packages/silinx-hdl/src/sim-coverage.js';
import { fastOf } from '../packages/silinx-hdl/src/sim-fast.js';
import * as V from '../core/values.js';
import { example } from './examples-lib.mjs';
import { randomVhdl } from './random-vhdl-lib.mjs';

const text = (v) => JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? `${x}n` : x));
const severities = (list) => list.filter((x) => x.severity === 'error' || x.severity === 'warning').map((x) => x.message);
function designOf(sources, top, known = null) {   // (known: the warnings a random design may have)
  const lib = compile([...primitiveSources(sources), ...sources]), d = elaborate(lib, top);
  assert.deepEqual(severities([...lib.errors, ...d.diags]).filter((m) => !known?.test(m)), [], `${top}: no errors, no warnings`);
  return d;
}
const made = (sim) => sim.rts.reduce((n, r) => n + (r.fast?.made ?? 0), 0);

// the ways a run is made: whole, in steps that end inside the clock's period, stopped by a debugger, with a breakpoint that comes and goes, covered
const END = 1e6;
const MODES = {
  whole: (sim) => { sim.run(END); return []; },
  steps(sim) { const out = []; for (let t = 0; t <= END; t += 7001) { sim.run(t); out.push(text(sim.design.procs.map((p) => sim.frameOf(p)))); } return out; },
  debugger(sim, last) {
    const dbg = simDebugger(sim), out = [];
    dbg.setBreakpoints([{ file: 't.vhd', line: last }]);
    sim.run(END);
    for (let k = 0; sim.stopped && k < 40; k++) {
      const s = sim.stopped;
      out.push(`${s.time} ${s.delta} ${s.process} ${s.line} ${varsText(s.vars)}`);
      if (k === 25) dbg.setBreakpoints([]);
      dbg.resume({ mode: k % 3 ? 'into' : 'continue' });
      sim.run(END);
    }
    dbg.setBreakpoints([]); dbg.resume({}); sim.run(END);
    return out;
  },
  toggled(sim, last) {
    const dbg = simDebugger(sim), out = [];
    for (let t = 1; t <= 20; t++) {
      dbg.setBreakpoints(t % 3 ? [] : [{ file: 't.vhd', line: last }]);
      sim.run(t * END / 20);
      if (sim.stopped) { out.push(`${sim.stopped.time} ${varsText(sim.stopped.vars)}`); dbg.setBreakpoints([]); dbg.resume({}); sim.run(t * END / 20); }
      out.push(text(sim.design.procs.map((p) => sim.frameOf(p))));
    }
    return out;
  },
  covered(sim) { const cov = simCoverage(sim); sim.run(END); return [text(cov.result())]; },
};

// what a run gave, all of it, a line each
function resultOf(sim, more) {
  return [...sim.design.signals.map((s) => `${s.name} ${text(s.val)} ${text(s.wave)}`), ...sim.log.map((e) => `${e.time} ${e.kind} ${e.text} ${e.file}:${e.line}`),
    `${sim.now} ${sim.finished} ${text(sim.stats)}`, ...sim.design.procs.map((p) => `${p.name} ${text(sim.frameOf(p))}`), ...more];
}
/** The design run by the interpreter and on numbers, in one of MODES: the same result; the second's simulator. */
function both(sources, top, mode = 'whole', name = top, known = null) {
  const last = sources.at(-1).text.trimEnd().split('\n').length - 1;
  const [a, b] = [false, true].map((numbers) => {
    const sim = new Simulator(designOf(sources, top, known), { numbers }), more = MODES[mode](sim, last);
    return { sim, lines: resultOf(sim, more) };
  });
  assert.equal(made(a.sim), 0, 'all by the interpreter');
  const at = a.lines.findIndex((x, k) => x !== b.lines[k]);
  assert.ok(at < 0 && a.lines.length === b.lines.length, `${name}, ${mode}: ${a.lines[at]?.slice(0, 300)}\nand on numbers\n${b.lines[at]?.slice(0, 300)}`);
  return b.sim;
}
const vhd = (body) => [{ path: 't.vhd', lang: 'vhdl', text: body }];
const bench = (decl, body) => vhd(`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is end;
architecture a of t is
  signal clk, rst : std_logic := '0';
  ${decl}
begin
  clk <= not clk after 5 ns when now < 400 ns else '0';
${body}
end;`);
const clocked = (body, vars = '') => `  process(clk) ${vars} begin if rising_edge(clk) then\n    ${body}\n  end if; end process;`;

// each: its declarations and processes, and the messages of its run (or a test of them)
const CASES = {
  'a value out of its signal\'s range': [bench('signal n : integer range 0 to 9 := 0; signal m : integer range 0 to 20 := 0;', clocked('v := v + 1; m <= v; n <= n + 1;', 'variable v : integer := 0;')), (l) => l.length === 1 && /out of range/.test(l[0])],
  'an integer that overflows': [bench('signal n : integer := 2147483640;', clocked('n <= n + 1;')), (l) => l.length > 0],
  'a division by 0': [bench('signal n : integer := 3; signal q : integer;', clocked('n <= n - 1; q <= 100 / n;')), (l) => l.length === 1 && /division by zero/.test(l[0])],
  'an index past an array\'s end': [bench('type mem is array (0 to 3) of unsigned(7 downto 0); signal r : mem; signal i : integer := 0; signal o : unsigned(7 downto 0);', clocked('i <= i + 1; r(i) <= to_unsigned(i, 8); o <= r(i);')), (l) => l.length === 1 && /index 4/.test(l[0])],
  'reports and assertions': [bench('signal c : unsigned(3 downto 0) := "0000";', clocked(`k := k + 1; c <= c + 1; if c(1 downto 0) = "10" then report "k " & integer'image(k); end if; assert c /= 7 report "seven" severity warning;`, 'variable k : integer := 0;')), (l) => l.includes('seven') && l.includes('k 3')],
  'unknown values that come and go': [bench('signal u : unsigned(3 downto 0); signal s, z : std_logic; signal k : integer := 0;', clocked(`k <= k + 1; s <= u(0); if k = 4 then u <= "0011"; end if; if k > 6 then v := u + 1; u <= v; end if; if k = 12 then u(2) <= 'X'; end if;
    if u = 5 then z <= 'Z'; elsif u < 3 then z <= 'L'; else z <= '-'; end if;`, 'variable v : unsigned(3 downto 0);')), null],
  'weak values and several drivers': [bench('signal b : std_logic; signal k : integer := 0; signal w : std_logic_vector(3 downto 0);', `${clocked(`k <= k + 1; if k mod 3 = 0 then b <= 'L'; w <= "LLHZ"; elsif k mod 3 = 1 then b <= '0'; w <= "0010"; else b <= '0'; w(1) <= '1'; end if;`)}
  b <= 'H' when k mod 4 = 1 else 'Z'; w(0) <= '0'; process(k) begin if k mod 5 = 0 then w(3) <= '1'; else w(3) <= 'Z'; end if; end process;`), []],
  'a weak value compared: its warning, once': [bench('signal h : std_logic := \'H\'; signal n, k : integer := 0;', clocked(`k <= k + 1; if k = 3 then h <= '1'; elsif k = 6 then h <= 'H'; end if; if h = '1' then n <= n + 1; end if; case h is when '1' => n <= n + 2; when 'H' => n <= n + 3; when others => null; end case;`)), (l) => l.length > 0 && l.every((m) => /weak value 'H' of h/.test(m))],
  'an assignment replaced in its delta': [bench('signal g : std_logic := \'0\'; signal n, k : integer := 0;', `${clocked('k <= k + 1;')}
  process(k) begin g <= '0'; if k > 3 then g <= '1'; end if; end process; process(g) begin if rising_edge(g) then n <= n + 1; report "edge"; end if; end process;`), ['edge']],
  'an asynchronous reset, unknown for a while': [bench('signal q : unsigned(3 downto 0); signal e : std_logic;', `  process begin wait for 12 ns; rst <= '1'; wait for 21 ns; rst <= '0'; wait for 52 ns; rst <= 'X'; wait for 11 ns; rst <= '1'; wait until rising_edge(clk); rst <= '0'; wait; end process;
  process(clk, rst) begin if rst = '1' then q <= (others => '0'); report "reset"; elsif falling_edge(clk) then q <= q + 1; end if; end process;
  process(clk, rst) begin if rst = '1' then e <= '0'; elsif clk'event and clk = '1' then e <= q(0); end if; end process;`), (l) => l.length > 2 && l.every((m) => m === 'reset')],
  'the order in which processes report': [bench('signal a, b, c : integer := 0;', `  p1: process(clk) begin if rising_edge(clk) then a <= a + 1; report "p1"; end if; end process; p2: process(clk) begin report "p2"; b <= b + 1; end process;
  p3: process(clk, a) begin if falling_edge(clk) then c <= c + 1; report "p3"; end if; end process; p4: process(clk) begin if rising_edge(clk) then report "p4"; end if; end process;
  p5: process begin wait on clk; report "p5"; end process;`), (l) => ['p1', 'p2', 'p3', 'p4', 'p5'].every((m) => l.includes(m))],
  'signed arithmetic': [bench('signal s : signed(7 downto 0) := x"80"; signal t, u, v, w : signed(7 downto 0); signal l : signed(15 downto 0); signal i, j, m : integer; signal g : signed(3 downto 0);', clocked(`s <= s + 7; t <= -s; u <= abs(s); v <= shift_right(s, 2); w <= shift_left(s, 3); l <= s * s; i <= to_integer(s) / 7; j <= to_integer(s) rem 7; m <= to_integer(s) mod 7; g <= resize(s, 4);
    assert s < 100 report "big " & integer'image(to_integer(s)) severity note;`)), (l) => l.includes('big 103')],
  'functions, loops left and gone on with': [bench('signal a : unsigned(7 downto 0) := x"01"; signal p : std_logic; signal n : integer;', clocked('a <= a(6 downto 0) & (a(7) xor a(3)); p <= par(a); n <= ones(a) + ones(not a);', `function par(x : unsigned) return std_logic is variable r : std_logic := '0'; begin for i in x'range loop r := r xor x(i); end loop; return r; end;
    function ones(x : unsigned(7 downto 0)) return integer is variable k : integer := 0; begin for i in 0 to 7 loop next when x(i) = '0'; k := k + 1; exit when k = 4; end loop; return k; end;`)), []],
  'an enumeration\'s case, a variable of it': [bench('signal k : integer := 0; type st is (idle, run, stop); signal s : st;', clocked(`k <= k + 1; case s is when idle => if k = 3 then s <= run; end if; when run => old := s; if k > 8 then s <= stop; report st'image(old); end if; when others => s <= idle; k <= 0; end case;`, 'variable old : st := idle;')), (l) => l.length > 0 && l.every((m) => m === 'run')],
  'a combinational loop: the delta limit': [bench('signal x : std_logic := \'0\';', '  process(clk, x) begin if clk = \'1\' then x <= not x; end if; end process;'), (l) => l.length === 1 && /delta cycle limit \(10000\) exceeded/.test(l[0])],
  'waits on a bit, a slice, an element and a record\'s field': [bench(`signal u : unsigned(7 downto 0) := x"00"; type mem is array (0 to 1) of unsigned(3 downto 0); signal m : mem := (others => "0000");
  type rec is record a : std_logic; b : unsigned(3 downto 0); end record; signal r : rec := ('0', "0000"); signal n1, n2, n3, n4 : integer := 0;`, `${clocked('u <= u + 1; m(1) <= u(4 downto 1); r.b <= u(5 downto 2); r.a <= u(1);')}
  process(u(3)) begin n1 <= n1 + 1; end process; process(u(6 downto 2)) begin n2 <= n2 + 1; end process; process(m(1)) begin n3 <= n3 + 1; end process; process(r.a) begin n4 <= n4 + 1; end process;`), []],
  'a clock kept in a record': [bench(`type rec is record c : std_logic; n : unsigned(3 downto 0); end record; signal r : rec := ('0', "0000"); signal q : integer := 0;`, `  r.c <= clk; ${clocked('r.n <= r.n + 1;').trim()}
  process(r) begin if rising_edge(r.c) then q <= q + 1; end if; end process;`), []],
  'std_logic\'s positions and values': [bench('signal k, n : integer := 0; signal s, p : std_logic := \'0\'; signal b : bit;', clocked(`k <= k + 1; s <= std_logic'val(k mod 9); n <= std_logic'pos(s); b <= bit'val(k mod 2);
    if k < 8 then p <= std_logic'succ(std_logic'val(k)); end if;`)), null],
  'std_logic_signed: a literal and bits joined, read as signed': [vhd(`library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_signed.all;
entity t is end;
architecture a of t is signal clk : std_logic := '0'; signal v, w, x : std_logic_vector(3 downto 0) := "0000"; signal n : integer := 0;
begin
  clk <= not clk after 5 ns when now < 400 ns else '0';
${clocked('v <= v + "1111"; w <= v - "01"; x <= not "1001" xor v; if v < "1100" then n <= n + 1; end if; if v > (v(0) & v(3)) then n <= n + 2; end if;')}
end;`), []],
  'an aggregate\'s choices, a parameter\'s bounds (#11617)': [bench('signal s : std_logic_vector(3 downto 0) := "0001"; signal y : std_logic_vector(7 downto 0); signal l, h, k : integer := 0;', clocked(`k <= k + 1; s <= s(2 downto 0) & (s(3) xor s(2)); y <= f((3 => s(0), 2 => s(1), 4 => '1')); l <= at((5 => s(3), 6 => s(0))); h <= at(std_logic_vector'(3 downto 1 => s(2)));
    if k = 3 then report integer'image(l) & " " & integer'image(h) & " " & integer'image(to_integer(unsigned(y))); end if;`, `function f(x : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(7 downto 0) := (others => '0'); begin for i in x'range loop r(i) := x(i); end loop; return r; end;
    function at(x : std_logic_vector) return integer is variable n : integer := 0; begin for i in x'range loop if x(i) = '1' then n := n + i; end if; end loop; return x'left * 100 + n; end;`)), ['500 106 16']],
  'delays, on a signal also assigned at once': [bench('signal a, b : std_logic := \'0\'; signal k : integer := 0;', clocked('k <= k + 1; a <= not a after 3 ns; if k mod 4 = 0 then b <= \'1\'; else b <= \'0\' after 12 ns; end if;')), []],
};
for (const [name, [sources, said]] of Object.entries(CASES)) test(`#10578 ${name}: the same on numbers as by the interpreter`, () => {
  for (const mode of Object.keys(MODES)) {
    const sim = both(sources, 't', mode, name), log = sim.log.map((e) => e.text).filter((m) => !/^simulation finished/.test(m));
    if (Array.isArray(said)) assert.deepEqual(log, said, mode);
    else if (said) assert.ok(said(log), `${mode}: ${log.slice(0, 4).join(' | ')}`);
    else assert.deepEqual(log.filter((m) => !/metavalue|unknown/i.test(m)), [], mode);
  }
});

test('#10578 random designs: the same on numbers as by the interpreter, most of their runs on numbers', () => {
  let numbers = 0, all = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const sim = both(vhd(randomVhdl(seed, { late: seed % 4 ? 60 : 5 })), 't', 'whole', `design ${seed}`, /^index \d+ out of range for '\w+'$/);
    numbers += made(sim); all += sim.stats.procRuns;
  }
  assert.ok(numbers > 10000, `${numbers} runs on numbers of ${all}`);
  assert.equal(randomVhdl(7), randomVhdl(7), 'a seed gives one text');
  assert.notEqual(randomVhdl(7), randomVhdl(8));
});

// (the share of their runs made on numbers: a field of the bound nodes that sim-fast.js does not know leaves the processes that have it to the interpreter)
for (const [name, until, least] of [['stopwatch-fpga', 5e7, 0.5], ['micro80-fpga', 1e7, 0.5], ['uart-fpga', 1e8, 0.5], ['vga-fpga', 5e7, 0.5], ['isqrt-fpga', 5e7, 0.3], ['selftest-fpga', 5e7, 0.3]]) test(`#10578 ${name}'s test bench: the same on numbers, and most of it on numbers`, () => {
  const ex = example(name, 'vhdl'), sources = [...ex.design, ...ex.sim].map((f) => ({ path: f.path, lang: f.lang, text: f.text }));
  const [a, b] = [false, true].map((numbers) => { const sim = new Simulator(designOf(sources, ex.project.simTop), { numbers }); sim.run(until); return sim; });
  assert.deepEqual(resultOf(b, []), resultOf(a, []));
  const share = made(b) / b.stats.procRuns;
  assert.ok(share >= least, `${Math.round(share * 100)} % of its runs on numbers`);
});

test('#10578 a signal forced and released, and set from outside: the same', () => {
  const run = (numbers) => {
    const sim = new Simulator(designOf(bench('signal a, b, c : unsigned(3 downto 0) := "0000";', `${clocked('a <= a + 1;')}\n  process(a) begin b <= a xor "0101"; end process; process(b) begin c <= b; end process;`), 't'), { numbers });
    const sig = (n) => sim.design.signals.find((s) => s.name === n);
    sim.run(52000); sim.force(sig('b'), V.fromInt(3, 4, false)); sim.run(93000); sim.release(sig('b')); sim.run(120000);
    sim.force(sig('a'), V.allX(4)); sim.run(150000); sim.release(sig('a')); sim.run(151000); sim.at(171000, (s) => s.setSignal(sig('a'), V.fromInt(9, 4, false))); sim.run(END);
    assert.equal(made(sim) > 0, numbers);
    return resultOf(sim, []);
  };
  assert.deepEqual(run(true), run(false));
});

test('#10578 a variable written from outside, between two runs (a power-up\'s, chip-reset.js), is what the next run reads', () => {
  const run = (numbers) => {
    const sim = new Simulator(designOf(bench('signal q : integer := 0;', clocked('v := v + 1; q <= v;', 'variable v : integer := 0;')), 't'), { numbers });
    sim.run(50000);
    const p = sim.design.procs.find((x) => x.frameInit && x.mode === 'sens' && x.varNames?.includes('v')) ?? sim.design.procs.find((x) => sim.frameOf(x)?.length), frame = sim.frameOf(p);
    assert.equal(V.toNum(frame[0]), 5);
    frame[0] = V.fromInt(100, 32, true);
    sim.run(100000);
    return [V.toNum(sim.design.signals.find((s) => s.name === 'q').val), made(sim) > 0];
  };
  assert.deepEqual([run(false), run(true)], [[105, false], [105, true]]);
});

test('#10578 an elsif chain of 3000, and loops of more turns than a run on numbers makes: the interpreter\'s results', () => {
  const chain = Array.from({ length: 3000 }, (_, i) => `${i ? 'elsif' : 'if'} n = ${i} then q <= ${i * 3 % 1000};`).join('\n    ');
  const a = both(bench('signal n, q : integer := 0;', clocked(`n <= (n + 977) mod 3100; ${chain}\n    else q <= -1; end if;`)), 't');
  assert.ok(made(a) > 0);
  assert.deepEqual(a.log, []);
  const b = both(bench('signal q, k : integer := 0;', clocked('k <= k + 1; v := 0; if k mod 8 = 5 then for i in 0 to 400 loop for j in 0 to 300 loop v := (v + i + j) mod 1000; end loop; end loop; end if; q <= v;', 'variable v : integer := 0;')), 't');
  const p = b.rts.find((r) => r.fast?.back);
  assert.ok(p && p.fast.made > p.fast.back, 'the long runs undone, the others on numbers');
  assert.deepEqual(b.log, []);
});

test('#10578 functions that call functions, their closures grown by powers: past a number of them the process is the interpreter\'s', { timeout: 60000 }, () => {
  // (levels of functions, each with so many calls of the one below, which only an x > 1000 makes)
  const nested = (levels, calls) => bench(`signal n, q, m : integer := 0;
${Array.from({ length: levels }, (_, i) => `function f${i}(x : integer) return integer is begin if x > 1000 then return ${i ? Array(calls).fill(`f${i - 1}(x)`).join(' + ') : 'x + 1'}; end if; return x + ${i}; end;`).join('\n')}`,
  `${clocked(`n <= n + 1; q <= f${levels - 1}(n);`)}\n${clocked('m <= m + 2;')}`);
  const processes = (sim) => sim.rts.filter((r) => r.fast?.made).length;
  // (3 levels of 6 calls: some hundreds of closures, on numbers; 8 levels of 10: hundreds of millions, never made)
  for (const [levels, calls, onNumbers] of [[3, 6, 2], [8, 6, 1], [8, 10, 1]]) {
    const sim = both(nested(levels, calls), 't', 'whole', `${levels} levels of ${calls}`);
    assert.deepEqual([levels, calls, processes(sim), sim.log.filter((e) => !/^simulation finished/.test(e.text))], [levels, calls, onNumbers, []]);
    assert.equal(V.toNum(sim.design.signals.find((s) => s.name === 'q').val), 39 + levels - 1);
  }
});

test('#10578 a field of a statement or an expression that sim-fast.js does not know leaves it to the interpreter', () => {
  const procOf = () => designOf(bench('signal a, b : integer := 0;', '  process(a) begin if a > 3 then b <= a + 1; end if; end process;'), 't').procs.find((p) => p.body?.k === 'if' || p.body?.stmts?.[0]?.k === 'if');
  const ifOf = (p) => (p.body.k === 'if' ? p.body : p.body.stmts[0]);
  const lost = (change) => { const p = procOf(); change(ifOf(p)); return fastOf(p)?.lost ?? null; };
  assert.deepEqual(lost(() => {}), []);
  assert.deepEqual(lost((s) => { s.c.newRule = false; }), [], 'one that is not set changes nothing');
  assert.deepEqual(lost((s) => { s.c.newRule = true; }), ['if: bin with newRule']);
  assert.deepEqual(lost((s) => { s.newRule = {}; }), ['if: if with newRule']);
  const asg = (s) => (s.then.k === 'asg' ? s.then : s.then.stmts[0]);
  assert.deepEqual(lost((s) => { asg(s).value.a.newRule = 1; }), ['asg: sig with newRule']);
  assert.deepEqual(lost((s) => { asg(s).target.newRule = 1; }), ['asg: sig with newRule']);
});
