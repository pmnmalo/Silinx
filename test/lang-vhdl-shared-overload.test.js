// VHDL's literals of more than one enumeration where the first correction (#11944) did not reach: a call of an overloaded function whose
// arguments are of several types is of the function that gives the type wanted (#12047, #12067), and an array indexed by an enumeration takes its
// literals wherever the other enumeration is declared (#12053). The values are GHDL 6.1.0's (--std=93; --std=08 where the test says so).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runCells } from './diff-synth.js';

const USE = 'library ieee; use ieee.std_logic_1164.all;', W3 = 'std_logic_vector(2 downto 0)';
const bench = (d, s) => `${USE}\nentity tb is end;\narchitecture a of tb is\n${d}\nbegin\nprocess begin ${s} wait; end process;\nend;`;
const source = (text, std) => [{ path: 't.vhd', lang: 'vhdl', text, ...(std && { std, vhdl2008: std === '2008' }) }];
// what the bench reports, with no message of any kind besides, Check Syntax's too
const said = (d, s, std) => {
  const src = source(bench(d, s), std), r = simulate(src, 'tb', { until: 1e6 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(x => x.message), []);
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: src, lint: false }).diags.map(x => x.message), []);
  assert.deepEqual(r.sim.log.filter(l => l.kind === 'warning').map(l => l.text), []);
  return r.sim.log.map(l => l.text.trim());
};
const errors = (d, s) => hdlCheck({ path: 't.vhd', sources: source(bench(d, s)), lint: false }).diags.map(x => `${x.severity}: ${x.message}`);
const int = x => `integer'image(${x})`, say = (...x) => `wait for 1 ns; report ${x.join(' & ')};`;
const bits = x => [2, 1, 0].map(k => `std_logic'image(${x}(${k}))(2)`).join(' & ');

const E = 'type e0 is (idle, run, stop); type e1 is (stop, idle, load);';
const nxt = e => `function nxt(x : ${e}) return ${e} is begin if x = ${e}'right then return ${e}'left; end if; return ${e}'succ(x); end;`;
const sel = t => `function sel(c : boolean; x, y : ${t}) return ${t} is begin if c then return x; end if; return y; end;`;
const orders = (...f) => [f.join(' '), [...f].reverse().join(' ')];
const which = f => `error: the call of '${f}' fits more than one declaration of it, as its literal is a value of more than one type: write the literal with its type, type'(literal)`;

test('#12047 a call with a literal of two enumerations is of the function that gives the type wanted, whichever is declared first', () => {
  const D = 'signal p : e0; signal q : e1; signal b : boolean;', PQ = say(int("e0'pos(p)"), int("e1'pos(q)"), "boolean'image(b)");
  for (const f of orders(nxt('e0'), nxt('e1'))) {
    for (const [x, want] of [['p <= nxt(idle); q <= nxt(idle);', '12false'], ['q <= nxt(x => idle);', '02false'], ['q <= nxt(nxt(idle));', '00false'], ['b <= nxt(idle) = q;', '00false'], ['b <= nxt(idle) /= p;', '00true'],
      ['if nxt(idle) = p then b <= true; end if;', '00false'], ["q <= e1'(nxt(idle));", '02false']]) assert.deepEqual(said(`${E} ${f} ${D}`, x + PQ), [want], x);
  }
  for (const f of orders(`${nxt('e0')} ${sel('e0')}`, `${nxt('e1')} ${sel('e1')}`)) {
    assert.deepEqual(said(`${E} ${f} ${D}`, `p <= sel(b, idle, stop); q <= sel(b, stop, idle);${PQ}`), ['21false']);
    assert.deepEqual(said(`${E} ${f} ${D}`, `q <= sel(b, nxt(idle), idle);${PQ}`), ['01false'], 'one call in another');
  }
});

test('#12047 where nothing says which function it is: an error, not the first declared', () => {
  for (const f of orders(nxt('e0'), nxt('e1'))) {
    assert.deepEqual([...new Set(errors(`${E} ${f}`, 'case nxt(idle) is when run => null; when others => null; end case;'))], [which('nxt')]);
    assert.deepEqual([...new Set(errors(`${E} ${f} signal b : boolean;`, 'b <= nxt(idle) = nxt(idle);'))], [which('nxt')]);
  }
});

test('#12067 an aggregate with an enumeration\'s choices is of the array that they index, or of the one wanted', () => {
  const D = `${E} type t0 is array (e0) of ${W3}; type t1 is array (e1) of ${W3}; type ti is array (0 to 2) of ${W3}; signal s : t1; signal z : t0;`;
  const S = say(bits('s(stop)'), bits('s(idle)'), bits('s(load)'));
  for (const [f, only] of [...orders(sel('t0'), sel('t1')).map(f => [f, false]), ...orders(sel('ti'), sel('t1')).map(f => [f, true])]) {
    assert.deepEqual(said(`${D} ${f}`, `s <= sel(true, (load => "101", stop => "011", others => "110"), (idle => "000", others => "111"));${S}`), ['011110101'], 'load is of e1 alone');
    assert.deepEqual(said(`${D} ${f}`, `s <= sel(true, (idle => "101", stop => "011", others => "110"), (idle => "000", others => "111"));${S}`), ['011101110'], 'both literals are of both');
    assert.deepEqual(said(`${D} ${f}`, `s <= sel(true, (stop to idle => "101", load => "011"), (idle | stop => "000", others => "111"));${S}`), ['101101011'], 'a range');
    if (!only) assert.deepEqual(said(`${D} ${f}`, `z <= sel(true, (idle => "101", stop => "011", others => "110"), (others => "111"));${say(bits('z(idle)'), bits('z(run)'), bits('z(stop)'))}`), ['101110011']);
  }
});

test('#12067 an & of vectors is an array of them where the function that gives the array is wanted', () => {
  const D = 'type w2 is array (natural range <>) of std_logic_vector(1 downto 0); signal a : std_logic_vector(7 downto 0) := "10110100"; signal s : w2(0 to 1); signal v : std_logic_vector(3 downto 0);';
  const two = x => `std_logic'image(${x}(1))(2) & std_logic'image(${x}(0))(2)`;
  for (const f of orders(sel('std_logic_vector'), sel('w2'))) {
    for (const x of ['a(6 downto 5) & a(3 downto 2)', '(a(6 downto 5), a(3 downto 2))']) assert.deepEqual(said(`${D} ${f}`, `s <= sel(true, a(6 downto 5) & a(3 downto 2), ${x});${say(two('s(0)'), two('s(1)'))}`), ['0101'], x);
    assert.deepEqual(said(`${D} ${f}`, `s(0 to 1) <= sel(true, a(6 downto 5) & a(3 downto 2), a(1 downto 0) & a(1 downto 0));${say(two('s(0)'), two('s(1)'))}`), ['0101'], 'a slice as the target');
    assert.deepEqual(said(`${D} ${f}`, `v <= sel(true, a(6 downto 5) & a(3 downto 2), a(3 downto 0));${say(bits('v'), "std_logic'image(v(3))(2)")}`), ['1010'], 'the vector\'s own');
  }
});

// a call of a function declared for two vector types, given a literal that says neither
const vec = (a, r, k) => `function g(x : ${a}) return ${r} is begin return ${r === 'integer' ? k : r === 'boolean' ? 'true' : `${r}'(x'length - 1 downto 0 => '${k % 2}')`}; end;`;
test('#12047 a vector\'s literal given to a function of two vector types: an error where VHDL calls another than Silinx would, nothing where it is the one', () => {
  const D = "signal b : std_logic := '1'; signal i : integer; signal c : boolean; signal s : signed(2 downto 0); signal v : std_logic_vector(2 downto 0);", N = 'use ieee.numeric_std.all;';
  const got = (decl, body) => hdlCheck({ path: 't.vhd', sources: source(bench(decl, body).replace('entity tb', `${N}\nentity tb`)), lint: false }).diags.map(x => `${x.severity} ${x.message}`);
  const said = (called, first) => `error This is a call of ${called}, declared at line 5, and Silinx would call ${first}, declared at line 5: give one of them another name.`;
  const F = [vec('unsigned', 'integer', 1), vec('std_logic_vector', 'boolean', 2)], G = ['g(unsigned) return integer', 'g(std_logic_vector) return boolean'];
  for (const f of orders(...F)) for (const x of ['"010"', 'b"010"', 'b & b', '"01" & b']) {
    assert.deepEqual(got(`${D} ${f}`, `i <= g(${x});`), [], `the one called: ${x}`);
    assert.deepEqual(got(`${D} ${f}`, `c <= g(${x});`), [said(G[1], G[0])], x);
  }
  // (an aggregate: the first declared)
  assert.deepEqual(got(`${D} ${F.join(' ')}`, 'i <= g((b, b));'), []);
  assert.deepEqual(got(`${D} ${[...F].reverse().join(' ')}`, 'i <= g((b, b));'), [said(...G)]);
  // (arguments that say their type, and a function of one vector type alone)
  assert.deepEqual(got(`${D} ${F.join(' ')}`, 'c <= g(v); i <= g(unsigned(v));'), []);
  assert.deepEqual(got(`${D} ${F[1]}`, 'c <= g("010") and g(b & b);'), []);
  // the design's own resize and the package's, a literal wanted as signed
  const R = 'function resize(x : std_logic_vector; n : natural) return std_logic_vector is begin return x; end;';
  assert.deepEqual(got(`${D} ${R}`, 'v <= resize("010", 3);'), []);
  assert.match(got(`${D} ${R}`, 's <= resize("010", 3);').join('|'), /^error This is a call of resize\(signed, .*\) return signed, of an IEEE package, and Silinx would call resize\(std_logic_vector, /);
});

const S1 = `type s1 is (idle, run, last); type tab is array (s1 range idle to run) of ${W3};`, S2 = 'type s2 is (idle, load);';
test('#12053 a table indexed by an enumeration, declared before another with the same literal', () => {
  const both = say(bits('k(idle)'), bits('k(run)'));
  for (const d of [`${S1} ${S2}`, `${S2} ${S1}`]) {
    assert.deepEqual(said(`${d} constant k : tab := (idle => "101", run => "011"); signal q : s2;`, both), ['101011']);
    assert.deepEqual(said(`${d} signal k : tab;`, `k(idle) <= "110"; k(run) <= "010";${both}`), ['110010'], 'an index');
    assert.deepEqual(said(`${d} signal k : tab;`, `k <= (idle to run => "010");${both}`), ['010010'], 'a range of choices');
    assert.deepEqual(said(`${d} signal k : tab;`, `for i in k'range loop if i = idle then k(i) <= "011"; else k(i) <= "100"; end if; end loop;${both}`), ['011100'], "the array's range");
  }
  for (const t of [`type s1 is (idle, run); type tab is array (s1) of ${W3};`, `type s1 is (idle, run, last); subtype part is s1 range idle to run; type tab is array (part) of ${W3};`,
    `type s1 is (idle, run); type t0 is array (s1) of bit; type tab is array (t0'range) of ${W3};`]) assert.deepEqual(said(`${t} ${S2} constant k : tab := (idle => "101", run => "011");`, both), ['101011'], t);
});

test('#12053 the array in a package, the second enumeration in the architecture or in a process: the simulation and the circuit, with no warning', async () => {
  const text = `${USE}
package pk is type s1 is (run, idle); type tab is array (s1) of ${W3}; end;
${USE} use work.pk.all;
entity t is port (clk : in std_logic; q : out ${W3}; m : out std_logic); end;
architecture a of t is
  type s2 is (idle, load);
  constant k : tab := (idle => "101", run => "011");
  signal s : s1 := idle; signal z : s2 := idle;
begin
  process (clk) type s3 is (load, run, idle); variable w : s3 := idle; begin
    if rising_edge(clk) then
      if s = idle then s <= run; else s <= idle; end if;
      if w = idle then w := load; z <= load; elsif w = load then w := run; else w := idle; z <= idle; end if;
    end if;
  end process;
  q <= k(s); m <= '1' when z = idle else '0';
end;`;
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: source(text) }).diags, []);
  const lines = [], syn = await synthesizeOpen(elaborate(compile(source(text)), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: ['clk'], sim: {}, stim: Array(5).fill({}), outs: ['q', 'm'] });
  assert.deepEqual(out.map(o => `${o.q.v.toString(2).padStart(3, '0')} ${o.m.v}`), ['011 0', '101 0', '011 1', '101 0', '011 0']);
});

test('#12047 a condition wants a boolean, and a comparison the type that both sides may be of', () => {
  const T = 'type e0 is (stop, done, idle); type e1 is (done, load, run, idle, stop); type e2 is (run, wait_a, load); signal i : integer; signal b : boolean := true;';
  const got = (decl, body) => { const r = simulate(source(bench(`${T} ${decl}`, `wait for 1 ns; ${body} wait for 1 ns; report "G" & integer'image(i);`)), 'tb', { until: 1e6 }); return [...(r.errors ?? []), ...(r.design?.diags ?? [])].map(x => x.message).concat((r.sim?.log ?? []).map(l => l.text.trim())); };
  const C = ["function c(x : e2) return std_logic is begin return '0'; end;", "function c(x : e1) return std_logic is begin return '0'; end;", 'function c(x : e2) return boolean is begin return true; end;'];
  for (const c of [C, [...C].reverse()]) {
    const f = c.join(' '), both = '; else i <= 2; end if;';
    assert.deepEqual(got(f, `if c(run) then i <= 1${both}`), ['G1']);
    assert.deepEqual(got(f, `if not c(run) then i <= 1${both}`), ['G2']);
    assert.deepEqual(got(f, `if b and c(run) then i <= 1${both}`), ['G1']);
    assert.deepEqual(got(f, `if c(run) = b then i <= 1${both}`), ['G1']);
    assert.deepEqual(got(f, 'i <= 5; while c(load) loop i <= 7; exit when c(run); end loop;'), ['G7']);
    assert.deepEqual(got(f, 'assert c(run) report "never"; i <= 1;'), ['G1']);
  }
  const sel = t => `function sel(c : boolean; x, y : ${t}) return ${t} is begin if c then return x; end if; return y; end;`;
  for (const f of orders(sel('e0'), sel('e1'))) for (const [x, k] of [['sel(b, load, stop) = stop', 2], ['stop = sel(b, stop, load)', 1], ['sel(b, load, stop) /= sel(b, stop, idle)', 1]]) assert.deepEqual(got(f, `if ${x} then i <= 1; else i <= 2; end if;`), [`G${k}`], x);
});

test('#12047 a count, an index, a bound and an operand want a type: the function that gives it, among those of one parameter with other results', () => {
  const D = `type e0 is (run, done, idle); type e1 is (stop, done, load, idle); type tab is array (0 to 5) of integer; constant T : tab := (5, 4, 3, 2, 1, 0);
  signal i : integer; signal u : unsigned(3 downto 0); signal v : std_logic_vector(3 downto 0) := "0110"; signal b : boolean := true; signal l : std_logic;
  function sel(c : boolean; x, y : e0) return e0 is begin if c then return x; end if; return y; end; function sel(c : boolean; x, y : e1) return e1 is begin if c then return x; end if; return y; end;`;
  const C = ["function c(x : e1) return integer is begin return 1 + e1'pos(x); end;", 'function c(x : e0) return boolean is begin return x = done; end;', "function c(x : e1) return std_logic is begin if x = done then return '1'; end if; return '0'; end;", "function c(x : e1) return unsigned is begin return to_unsigned(e1'pos(x), 4); end;"];
  // (GHDL's values: c(done) is 2, '1' and "0001"; some: without the unsigned's, which has a mod too)
  const U = 'to_integer(u)', V = 'to_integer(unsigned(v))', L = "std_logic'pos(l)", then = 'then i <= 1; else i <= 0; end if;';
  const places = [['u <= to_unsigned(c(done), 4);', 2, U], ['l <= v(c(done));', 3, L], ['i <= T(c(done) + 1);', 2], ["v(c(done)) <= '0';", 2, V], ['v(c(done) downto 1) <= "00";', 0, V], ['i <= 0; for k in 1 to c(done) loop i <= k; end loop;', 2],
    ['u <= shift_left(to_unsigned(1, 4), c(done));', 4, U], ['u <= shift_left(c(done), 1);', 2, U], ['i <= to_integer(c(done));', 1], ['wait for c(done) * 1 ns; i <= 3;', 3], ["if integer'image(c(done)) = \"2\" then i <= 1; else i <= 0; end if;", 1], ['i <= c(done) + 1;', 3],
    [`if c(done) = '1' ${then}`, 1], [`if '1' = c(done) ${then}`, 1], ["l <= not c(done);", 2, L], ["i <= e0'pos(e0'val(c(sel(b, stop, done)) mod 3));", 1, 'i', true]];
  for (const f of [C, [...C].reverse()]) for (const [x, k, o = 'i', some] of places) {
    const text = bench(`${D} ${f.filter(x => !some || !x.includes('return unsigned')).join(' ')}`, `wait for 1 ns; ${x} wait for 1 ns; report "G" & integer'image(${o});`).replace('entity tb', 'use ieee.numeric_std.all;\nentity tb');
    const r = simulate(source(text), 'tb', { until: 1e7 });
    assert.deepEqual([...(r.errors ?? []), ...(r.design?.diags ?? [])].map(d => d.message), [], x);
    assert.deepEqual(r.sim.log.map(m => m.text.trim()), [`G${k}`], x);
    assert.deepEqual(hdlCheck({ path: 't.vhd', sources: source(text), lint: false }).diags.map(d => d.message), [], x);
  }
});

test('#12047 an operator of the design on an enumeration, which is not called: its operand takes no type from the result, an error and no value', () => {
  const D = `type e0 is (wait_a, stop, run); type e1 is (done, wait_a); type e2 is (done, load, stop, wait_a, idle); signal s : e0;
  function c(x : e0) return e2 is begin return idle; end; function c(x : e1) return e0 is begin return run; end; function c(x : e2) return e1 is begin return done; end;
  function "not"(x : e2) return e0 is begin return stop; end; function "and"(x : e0; y : e2) return e0 is begin return stop; end;`;
  const said = o => `The design's operator "${o}", declared at line 6, is not called: Silinx would use VHDL's own. Declare it as a function with a name, and call that.`;   // (the literal's type written gives the same, #12077)
  const got = x => [...new Set(hdlCheck({ path: 't.vhd', sources: source(bench(D, x)), lint: false }).diags.map(d => d.message))];
  for (const [o, x] of [['not', 's <= not c(wait_a);'], ['and', 's <= s and c(wait_a);'], ['and', 's <= run and c(wait_a);'], ['not', "s <= not c(e0'(wait_a));"]]) assert.deepEqual(got(x), [said(o)], x);
  assert.deepEqual(got('s <= c(wait_a);'), []);
});

test('#12047 a function of the design with a name of a package is no choice between literals: the call that takes its result keeps its error', () => {
  const N = 'use ieee.numeric_std.all;', D = `type e0 is (stop, idle); type e1 is (idle, run); signal i : integer; function to_unsigned(x : e0; n : natural) return unsigned is begin return to_unsigned(e0'pos(x), n); end;
  function cv(x : unsigned) return std_logic_vector is begin return std_logic_vector(x); end; function cv(x : unsigned) return integer is begin return to_integer(x) - 1; end;`;
  const said = hdlCheck({ path: 't.vhd', sources: source(bench(D, 'i <= cv(to_unsigned(idle, 1));').replace('entity tb', `${N}\nentity tb`)), lint: false }).diags.map(x => `${x.severity} ${x.message}`);
  assert.deepEqual(said, ['error This is a call of cv(unsigned) return integer, declared at line 6, and Silinx would call cv(unsigned) return std_logic_vector, declared at line 6: give one of them another name.']);
});

// two state machines as a student writes them: a door and its motor, each with its type, its table of outputs and its next state's function
const DOOR = `type door_t is (idle, opening, open_s, closing);
  type door_tab is array (door_t) of std_logic_vector(1 downto 0);
  constant leds : door_tab := (idle => "00", opening => "01", open_s => "11", closing => "10");
  function nxt(s : door_t) return door_t is
  begin
    case s is
      when idle => return opening;
      when opening => return open_s;
      when open_s => return closing;
      when others => return idle;
    end case;
  end;`;
// (run and opening at different places: the other type's function would give another state)
const MOTOR = `type motor_t is (stop, idle, run);
  type motor_tab is array (motor_t) of std_logic_vector(1 downto 0);
  constant drive : motor_tab := (idle => "01", run => "11", others => "00");
  function nxt(s : motor_t) return motor_t is
  begin
    if s = idle then return run; elsif s = run then return stop; else return idle; end if;
  end;`;
const two = (first, second) => `${USE}
entity gate is port (clk, go : in std_logic; led, mot : out std_logic_vector(1 downto 0); busy : out std_logic); end gate;
architecture rtl of gate is
  ${first}
  ${second}
  signal door : door_t := idle;
  signal motor : motor_t := idle;
begin
  process (clk) begin
    if rising_edge(clk) then
      case door is
        when idle => if go = '1' then door <= nxt(idle); end if;
        when others => door <= nxt(door);
      end case;
      case motor is
        when idle => if door = opening then motor <= nxt(idle); end if;
        when run => motor <= nxt(motor);
        when stop => motor <= idle;
      end case;
    end if;
  end process;
  led <= leds(door); mot <= drive(motor);
  busy <= '0' when door = idle and motor = idle else '1';
end rtl;`;
const TB = `${USE}
entity tb is end tb;
architecture a of tb is
  signal clk, go, busy : std_logic := '0'; signal led, mot : std_logic_vector(1 downto 0);
begin
  u : entity work.gate port map (clk, go, led, mot, busy);
  process begin
    for i in 0 to 7 loop
      if i = 0 or i = 5 then go <= '1'; else go <= '0'; end if;
      wait for 5 ns; clk <= '1'; wait for 5 ns; clk <= '0';
      report std_logic'image(led(1))(2) & std_logic'image(led(0))(2) & " " & std_logic'image(mot(1))(2) & std_logic'image(mot(0))(2) & " " & std_logic'image(busy)(2);
    end loop;
    wait;
  end process;
end a;`;
const GATE = ['01 01 1', '11 11 1', '10 00 1', '00 01 0', '00 01 0', '01 01 1', '11 11 1', '10 00 1'];
test('#12047 #12053 two state machines with idle, a table, a function and a case by each, in both orders: the simulation and the circuit, with no message', async () => {
  for (const text of [two(DOOR, MOTOR), two(MOTOR, DOOR)]) {
    const all = [{ path: 'gate.vhd', lang: 'vhdl', text }, { path: 'tb.vhd', lang: 'vhdl', text: TB }], r = simulate(all, 'tb', { until: 1e6 });
    assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(x => x.message), []);
    assert.deepEqual(r.sim.log.map(l => l.text.trim()), GATE);
    assert.deepEqual(hdlCheck({ path: 'gate.vhd', sources: all }).diags, []);
    const lines = [], syn = await synthesizeOpen(elaborate(compile([all[0]]), 'gate'), { run: yosysNode, onLine: l => lines.push(l) });
    assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
    // (an input of runCells is there at the edge after its own)
    const stim = GATE.map((_, i) => ({ go: i === 0 || i === 4 ? 1n : 0n })), b2 = x => x.v.toString(2).padStart(2, '0');
    const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: ['clk'], sim: {}, stim, outs: ['led', 'mot', 'busy'] });
    assert.deepEqual(out.map(o => `${b2(o.led)} ${b2(o.mot)} ${o.busy.v}`), GATE);
  }
});

// ---- an aggregate's choices (#12050)
const PLACES = `type e0 is (run, idle, wait_a, stop); type e1 is (off, busy); type tc is array (2 to 5) of ${W3}; type te is array (e0) of ${W3}; type tf is array (e1) of ${W3};
signal a : ${W3} := "001"; constant K : integer := 3; constant KE : e0 := idle; signal c : tc; signal e : te; signal ff : tf;`.replaceAll('\n', ' ');
const first = t => `function sel(x, y : ${t}) return ${t} is variable r : ${t}; begin r := x; return r; end;`;
const at = (x, i, j) => [i, j].map(n => [2, 1, 0].map(k => `std_logic'image(${x}(${n})(${k}))(2)`).join(' & ')).join(' & " " & ');
const CHOSEN = [['e <= sel((run => "011", others => a), (a, a, a, a));', at('e', 'run', 'idle'), '011 001'], ['e <= sel((run to idle => "011", others => a), (a, a, a, a));', at('e', 'run', 'idle'), '011 011'],
  ['e <= sel((a, a, a, a), (idle => a, others => "100"));', at('e', 'run', 'idle'), '001 001'], ['e <= sel((KE => "011", others => a), (a, a, a, a));', at('e', 'run', 'idle'), '001 011'],
  ['c <= sel((2 => "011", others => a), (a, a, a, a));', at('c', 2, 3), '011 001'], ['c <= sel((K => "011", others => a), (a, a, a, a));', at('c', 2, 3), '001 011'], ['c <= sel((2 to 3 => "011", others => a), c);', at('c', 2, 3), '011 011'],
  ['ff <= sel((off => "011", busy => a), (a, a));', at('ff', 'off', 'busy'), '011 001']];

test('#12050 an aggregate with the names of an enumeration, or with numbers, is of the array indexed by them, in every order of the functions', () => {
  const [c, e, f] = ['tc', 'te', 'tf'].map(first), body = CHOSEN.map(([s, x]) => `${s} ${say(x)}`).join(' ');
  for (const F of [[c, e, f], [f, e, c], [e, f, c]]) for (const std of ['93', '2008']) assert.deepEqual(said(`${PLACES} ${F.join(' ')}`, body, std), CHOSEN.map(x => x[2]));
});

test('#12050 the circuit calls the same function, with no message', async () => {
  const text = `${USE}
entity t is port (clk : in std_logic; q : out std_logic_vector(3 downto 0)); end;
architecture a of t is
  type e0 is (run, idle); type tc is array (2 to 3) of ${W3}; type te is array (e0) of ${W3};
  function row(x : tc) return std_logic_vector is begin return '0' & x(2); end; function row(x : te) return std_logic_vector is begin return '1' & x(idle); end;
begin process (clk) begin if rising_edge(clk) then q <= row((run => "011", others => "101")); end if; end process; end;`;
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: source(text), lint: false }).diags.map(x => x.message), []);
  const lines = [], syn = await synthesizeOpen(elaborate(compile(source(text)), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: ['clk'], sim: {}, stim: Array(3).fill({}), outs: ['q'] });
  assert.equal(out[2].q.v.toString(2), '1101');
});
