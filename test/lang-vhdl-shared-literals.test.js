// VHDL's enumeration literals that more than one type has (#11944), `idle` of two state machines: the one of the type that the context asks for,
// in the simulation, the synthesis and Check Syntax. The values are GHDL 6.1.0's (--std=93; --std=08 where the test says so).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runCells } from './diff-synth.js';
import { hdlText } from '../web/js/i18n-hdl.js';

const USE = 'library ieee; use ieee.std_logic_1164.all;';
// (x2 and idle are of both, at other positions: e's, declared first, are what took f's)
const TYPES = 'type e is (x1, x2, idle); type f is (idle, x2, x3, x4, x5);';
const bench = ({ d = '', s = '', c = '', units = '', use = '' }) => `${units ? `${USE}\n${units}\n` : ''}${USE} ${use}
entity tb is end;
architecture a of tb is ${TYPES} ${d}
begin
${c}
process variable v : e; variable w : f; begin ${s} wait; end process;
end;`;
// what the bench reports, with no message of any kind besides
const said = (o) => {
  const r = simulate([{ path: 't.vhd', text: bench(o) }], 'tb', { until: 1e6 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(x => x.message), []);
  assert.deepEqual(r.sim.log.filter(l => l.kind === 'warning').map(l => l.text), []);
  return r.sim.log.map(l => l.text.trim());
};
const errors = (o) => hdlCheck({ path: 't.vhd', sources: [{ path: 't.vhd', lang: 'vhdl', text: bench(o) }], lint: false }).diags.map(x => `${x.severity}: ${x.message}`);
const say = (...x) => `report ${x.join(' & ')};`, int = x => `integer'image(${x})`, yes = c => `if ${c} then report "T"; else report "F"; end if;`;
const both = "'idle' is a value of more than one type (f, e), and nothing here says of which: write f'(idle)";

test('#11944 a first value, a constant, a variable and an assignment take the literal of their type', () => {
  assert.deepEqual(said({
    d: 'signal a, a2 : e := x2; signal b : f := x2; constant c : e := idle;',
    s: `${say("e'image(a)", "f'image(b)", "e'image(c)", int("e'pos(a)"), int("f'pos(b)"))} v := idle; w := idle; a <= idle; a2 <= x2; wait for 1 ns; ${say("e'image(a)", "e'image(a2)", int("e'pos(v)"), int("f'pos(w)"))}`,
  }), ['x2x2idle11', 'idlex220']);
});

test('#11944 either side of a comparison, and two such literals with one type in common', () => {
  assert.deepEqual(said({ d: 'signal a : e := idle;', s: [yes('a = idle'), yes('idle = a'), yes('a /= x2'), yes('x2 < a'), yes('idle > x1'), yes('x3 > idle'), yes('idle < x1')].join(' ') }),
    ['T', 'T', 'T', 'T', 'T', 'T', 'F']);
});

test("#11944 a case's choices and its ranges", () => {
  assert.deepEqual(said({
    d: 'signal a : e := idle;',
    s: `case a is when x2 => report "x2"; when idle => report "idle"; when others => report "o"; end case; w := x2;
      case w is when idle => report "idle"; when x2 => report "x2"; when others => report "o"; end case; case a is when x2 to idle => report "r"; when others => report "o"; end case;`,
  }), ['idle', 'x2', 'r']);
});

test('#11944 the elements of an aggregate, a record\'s fields and an & of an array', () => {
  assert.deepEqual(said({
    d: `type ae is array (natural range <>) of e; type rc is record p : e; q : f; end record; signal a : ae(0 to 2) := (x1, x2, idle); signal b : ae(0 to 3);
      signal r : rc := (idle, x2); signal r2 : rc := (q => idle, p => x2);`,
    c: 'b <= a & idle;',
    s: `wait for 1 ns; ${say("e'image(a(1))", "e'image(a(2))", "e'image(b(1))", "e'image(b(3))", "e'image(r.p)", "f'image(r.q)", "e'image(r2.p)", "f'image(r2.q)")}`,
  }), ['x2idlex2idleidlex2x2idle']);
});

test("#11944 an array's indexes: its choices, its ranges, two dimensions, a target", () => {
  assert.deepEqual(said({
    d: `type t is array (e) of integer; type u is array (e range <>) of integer; type m is array (e, f) of integer; signal a : t := (x2 => 5, idle => 7, others => 1);
      signal b : u(x2 to idle) := (x2 => 4, idle => 2); signal g : m := (others => (idle => 1, x2 => 2, others => 3));`,
    s: `${say(int('a(x1)'), int('a(x2)'), int('a(idle)'), int('b(x2)'), int('b(idle)'), int("b'length"), int('g(idle, idle)'), int('g(x2, x2)'), int('g(idle, x3)'))}
      a(idle) <= 9; g(idle, x2) <= 8; wait for 1 ns; ${say(int('a(x1)'), int('a(x2)'), int('a(idle)'), int('g(idle, x2)'), int('g(x2, x2)'))}`,
  }), ['157422123', '15982']);
});

test("#11944 'pos, 'image, 'succ and their like, and a qualified expression", () => {
  assert.deepEqual(said({
    d: "signal a : e := e'(idle);",
    s: say(int("e'pos(idle)"), int("f'pos(idle)"), int("e'pos(x2)"), int("e'pos(e'(idle))")) + say("e'image(idle)", "f'image(x2)", "e'image(e'pred(idle))", "f'image(f'succ(idle))", "e'image(e'rightof(x2))") + yes("e'(idle) = a"),
  }), ['2012', 'idlex2x2x2idle', 'T']);
});

test('#11944 the ranges of loops and of subtypes', () => {
  assert.deepEqual(said({
    d: 'subtype s is e range x2 to idle; type t is array (e) of integer; signal a : t := (1, 2, 3); signal b : s;',
    s: `for i in e range x2 to idle loop ${say("e'image(i)")} if i = idle then report "last"; end if; end loop; for i in x3 downto idle loop ${say(int("f'pos(i)"))} end loop;
      for i in t'range loop if i /= idle then ${say(int('a(i)'))} end if; end loop; ${say("e'image(b)", "e'image(s'right)")}`,
  }), ['x2', 'idle', 'last', '2', '1', '0', '1', '2', 'x2idle']);
});

test("#11944 a subprogram's arguments, their defaults, its result, and the overload that the literal fits", () => {
  assert.deepEqual(said({
    d: `function g(x : e; y : f) return integer is begin return e'pos(x) * 10 + f'pos(y); end; function h(x : integer) return e is begin if x = 1 then return idle; end if; return x2; end;
      function k(x : e) return integer is begin return 100 + e'pos(x); end; function k(x : f; y : integer) return integer is begin return 200 + f'pos(x); end;
      procedure p(x : e; variable y : out f; z : f := idle) is begin if x = idle then y := x2; else y := z; end if; end;`,
    s: `${say(int('g(idle, x2)'), int('g(y => idle, x => idle)'), "e'image(h(1))", "e'image(h(0))", int('k(idle)'), int('k(idle, 1)'))} p(idle, w); ${say("f'image(w)")} p(x2, w); ${say("f'image(w)")}`,
  }), ['2120idlex2102200', 'x2', 'idle']);
});

test('#11944 types of packages, and a generic and a port of one', () => {
  assert.deepEqual(said({
    units: `package p is type pe is (y0, y1, y2, idle); constant k : pe := idle; end;
      package q is type qe is (z0, idle); end;
      use work.p.all; entity c is generic (g : pe := idle); port (i : in pe; o : out integer); end; architecture r of c is begin o <= pe'pos(g) * 10 + pe'pos(i); end;`,
    use: 'use work.p.all; use work.q.all;',
    d: 'signal a : pe := idle; signal b : qe := idle; signal c : e := idle; signal n : integer;',
    c: 'u : entity work.c generic map (g => idle) port map (i => idle, o => n);',
    s: `wait for 1 ns; ${say(int("pe'pos(a)"), int("qe'pos(b)"), int("e'pos(c)"), int("pe'pos(k)"), int('n'), int("pe'pos(work.p.idle)"))} ${yes('a = idle and b = idle and c = idle')}`,
  }), ['3123333', 'T']);
});

test("#11944 a package's type is one type in every entity: ports of one instantiated twice, by entity and by component, a deferred constant, two architectures' own types beside it", () => {
  assert.deepEqual(said({
    units: `package p is type st is (run, load, idle); constant d : st; type stv is array (natural range <>) of st; function nxt(s : st) return st; end;
      package body p is constant d : st := idle; function nxt(s : st) return st is begin if s = idle then return run; elsif s = run then return load; end if; return idle; end; end;
      use work.p.all; entity c is generic (g : st := idle); port (i : in st; o : out st; n : out integer; same : out boolean); end;
      architecture r of c is type own is (idle, busy, run); signal l : own := run; signal k : st := idle; begin
        o <= nxt(i); same <= i = idle and l = run and k = d and g = idle; n <= st'pos(i) * 10 + own'pos(l); l <= idle when i = load else busy when i = run else run; end;
      use WORK.P.ALL; entity m is port (i : in st; o : out st); end; architecture r of m is signal x : st; begin
        a : entity work.c port map (i => i, o => x, n => open, same => open); b : entity work.c generic map (g => load) port map (i => x, o => o, n => open, same => open); end;`,
    use: 'use work.p.all;',
    d: `component c is generic (g : st := idle); port (i : in st; o : out st; n : out integer; same : out boolean); end component;
      signal s, o1, o2, o3 : st; signal n1, n2 : integer; signal b1, b2 : boolean; signal pair : stv(0 to 1) := (idle, d); signal z : e := idle;`,
    c: `u1 : c port map (i => s, o => o1, n => n1, same => b1); u2 : entity work.c generic map (g => idle) port map (i => idle, o => o2, n => n2, same => b2); u3 : entity work.m port map (i => o1, o => o3);`,
    s: `s <= idle; wait for 1 ns; ${say("st'image(o1)", "st'image(o2)", "st'image(o3)", int('n1'), int('n2'), "boolean'image(b1)", "boolean'image(b2)")}
      s <= run; wait for 1 ns; ${say("st'image(o1)", "st'image(o3)", int('n1'), "boolean'image(b1)")} ${yes("o2 = run and s /= idle and pair(0) = d and pair(1) = idle and z = idle and nxt(idle) = run")}`,
  }), ['runrunidle2222truetrue', 'loadrun1false', 'T']);
});

test('#11944 an inner declaration: a constant hides the literals, a type adds its own', () => {
  assert.deepEqual(said({
    d: 'signal a : e := idle;',
    c: `p2 : process constant idle : integer := 7; variable q : e := x2; begin ${say(int('idle'), "e'image(q)")} wait; end process;
      p3 : process type h is (x9, x8, x7, idle); variable q : h := idle; begin wait for 1 ns; ${say(int("h'pos(q)"), int("e'pos(idle)"))} ${yes('a = idle and q = idle')} wait; end process;`,
  }), ['7x2', '32', 'T']);
});

test('#11944 the conditions of generates, a selected assignment, an alias of a literal', () => {
  assert.deepEqual(said({
    d: 'constant m : e := idle; signal n, k : integer := 0; signal b : e; type iv is array (0 to 2) of integer; signal z : iv := (others => 0); alias rest is idle [return e];',
    c: `g1 : if m = idle generate n <= 4; end generate; with m select b <= x2 when idle, idle when others; k <= 5 when idle = m else 6;
      g3 : for i in e generate g4 : if i = idle generate z(e'pos(i)) <= 4; end generate; end generate;`,
    s: `wait for 1 ns; ${say(int('n'), int('k'), "e'image(b)", int('z(0)'), int('z(2)'), "e'image(rest)")}`,
  }), ['45x204idle']);
});

test('#11944 a character literal of two types, on either side', () => {
  assert.deepEqual(said({ d: "type h is ('A', 'B', 'C'); type j is ('B', 'A'); signal a : h := 'B'; signal b : j := 'B';", s: `${yes("a = 'B'")} ${yes("'B' = b")} ${yes("'B' = a")} ${say(int("h'pos('B')"), int("j'pos('B')"))}` }), ['T', 'T', 'T', '10']);
});

test('#11944 VHDL-2008: minimum, maximum and a case generate', () => {
  assert.deepEqual(said({ d: 'signal a : e := idle; signal n : integer := 0;', c: 'g : case e\'(idle) generate when x2 => n <= 4; when idle => n <= 5; when others => n <= 6; end generate;', s: `wait for 1 ns; ${say("e'image(minimum(a, x2))", "e'image(maximum(x2, a))", int('n'))}` }), ['x2idle5']);
});

test('#11944 a literal whose type nothing says is an error that names the types, in Check Syntax too', () => {
  assert.deepEqual(errors({ s: yes('idle > x2') }), [`error: ${both}`]);
  assert.deepEqual(errors({ s: 'for i in idle to x2 loop report "i"; end loop;' }), [`error: ${both}`]);
  assert.deepEqual(errors({ d: 'type h is (h0, h1); signal a : h;', s: 'a <= idle;' }), ["error: 'idle' is a value of the types f, e, and not of h"]);
  assert.deepEqual(errors({ d: "function g(x : e) return integer is begin return 1; end; function g(x : f) return integer is begin return 2; end;", s: say(int('g(idle)')) }),
    ["error: the call of 'g' fits more than one declaration of it, as its literal is a value of more than one type: write the literal with its type, type'(literal)"]);
  assert.deepEqual(errors({ d: 'signal a : e := idle;', s: yes('a = idle') }), []);
});

test('#11944 the errors in Portuguese', () => {
  assert.equal(hdlText(both), "'idle' é um valor de mais de um tipo (f, e), e nada aqui diz de qual: escreva f'(idle)");
  assert.equal(hdlText("'idle' is a value of the types f, e, and not of h"), "'idle' é um valor dos tipos f, e, e não de h");
  assert.match(hdlText("the call of 'g' fits more than one declaration of it, as its literal is a value of more than one type: write the literal with its type, type'(literal)"), /^a chamada de 'g' serve a mais de uma declaração/);
});

// the issue's two state machines: GHDL's busy and tx after each edge, go at 1 before the third
const TWO = `${USE}
entity two is port (clk, go : in std_logic; busy, tx : out std_logic); end two;
architecture rtl of two is
  type rx_t is (idle, run);
  type tx_t is (load, idle);
  signal r : rx_t := idle; signal s : tx_t := idle;
begin
  process (clk) begin
    if rising_edge(clk) then
      case r is when idle => if go = '1' then r <= run; end if; when run => r <= idle; end case;
      case s is when idle => s <= load; when load => s <= idle; end case;
    end if;
  end process;
  busy <= '1' when r = run else '0';
  tx <= '1' when s = load else '0';
end rtl;`;
const netlist = async (text, top) => {
  const lines = [], syn = await synthesizeOpen(elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text }]), top), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  return readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top });
};

test('#11944 two state machines that share idle: the circuit gives GHDL\'s values, with no warning', async () => {
  const stim = [0n, 1n, 0n, 0n, 0n, 0n].map(go => ({ go })), out = runCells(await netlist(TWO, 'two'), { clocks: ['clk'], sim: {}, stim, outs: ['busy', 'tx'] });
  assert.deepEqual(out.map(o => `${o.busy.v}${o.tx.v}`), ['01', '00', '11', '00', '01', '00']);
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: [{ path: 't.vhd', lang: 'vhdl', text: TWO }] }).diags, []);
});

test('#11944 a table by state and a function of it, in the circuit', async () => {
  const text = `${USE}
entity t is port (clk : in std_logic; q : out std_logic_vector(3 downto 0); m : out std_logic); end;
architecture a of t is
  type e is (x1, x2, idle); type f is (idle, x2, x3); type rom is array (e) of std_logic_vector(3 downto 0);
  constant c : rom := (idle => "1001", x2 => "0110", others => "0011");
  function after_it(s : e) return e is begin case s is when idle => return x1; when x1 => return x2; when others => return idle; end case; end;
  signal s : e := idle; signal z : f := x2;
begin
  process (clk) begin if rising_edge(clk) then s <= after_it(s); if z = idle then z <= x2; else z <= idle; end if; end if; end process;
  q <= c(s); m <= '1' when idle = z else '0';
end;`;
  const out = runCells(await netlist(text, 't'), { clocks: ['clk'], sim: {}, stim: Array(5).fill({}), outs: ['q', 'm'] });
  assert.deepEqual(out.map(o => `${o.q.v.toString(2).padStart(4, '0')} ${o.m.v}`), ['0011 1', '0110 0', '1001 1', '0011 0', '0110 1']);
});
