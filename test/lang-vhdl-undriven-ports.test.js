// VHDL: the bits of a port that nothing drives inside its entity (a component still to be written, an inout only read) add nothing to
// the signal they are connected to, whole, by a part, bit by bit or by a slice of the port (#11179, the maintainer's rule). The values of
// a whole port, a part and a field are GHDL 6.1.0's (--std=93), its 'U' an 'X' here; bit by bit and by a formal slice GHDL gives 'U'.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';
import '../core/c-hdl-ready.js';
import { chipCheck } from '../core/chip-checks.js';
import { compile, elaborate } from '../core/compile.js';
import { coverageReport, startCoverage } from '../core/coverage.js';
import { Simulator } from '../core/simulator.js';
import { synthesisInput } from '../core/synth-front.js';
import { diffCycles } from './compiled-diff.js';
import { design, synthesizeOpen } from './synth-open-lib.mjs';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const L = 'library ieee; use ieee.std_logic_1164.all;\n';
const V2 = 'std_logic_vector(1 downto 0)';
const entity = (name, dir, body = '', init = '') => `${L}entity ${name} is port (b : ${dir} ${V2}${init && ` := "${init}"`}); end;
architecture a of ${name} is signal n : std_logic := '0'; begin ${body} end;\n`;
const over = (name, dir, under, init = '') => entity(name, dir, `u : entity work.${under} port map (b);`, init);
const HALF = "b(1) <= '1';", IDLE = "process (n) begin if n = '1' then b(0) <= '1'; end if; end process;";

// one instance of `ent` for each way to connect it, beside `other`'s driver of the same bits: { way: the bits' value }, at 1 ns and 3 ns
const WAYS = {
  whole: ['s0', 'b => s0', 's0'], part: ['s1', 'b => s1(2 downto 1)', 's1(2 downto 1)'], field: ['s2', 'b => s2.f', 's2.f'],
  bits: ['s3', 'b(1) => s3(2), b(0) => s3(1)', 's3(2 downto 1)'], slice: ['s4', 'b(1 downto 0) => s4(2 downto 1)', 's4(2 downto 1)'],
};
function values(units, ent, { other = '', init = 'ZZ', later = '' } = {}) {
  const ways = Object.entries(WAYS), v4 = `std_logic_vector(3 downto 0) := "0${init}0"`;
  const lines = outW(`${units}${L}entity tb is end; architecture a of tb is
  type rec_t is record f : ${V2}; g : std_logic; end record;
  signal s0 : ${V2} := "${init}"; signal s1, s3, s4 : ${v4}; signal s2 : rec_t := ("${init}", '0');
begin
${ways.map(([, [s, map, at]]) => `u_${s} : entity work.${ent} port map (${map}); ${other && `${at} <= "${other}";`} ${later && `process begin wait for 2 ns; ${at} <= "${later}"; wait; end process;`}`).join('\n')}
process begin for i in 0 to 1 loop wait for 1 ns; ${ways.map(([, [, , at]]) => `report to_string(${at});`).join(' ')} wait for 1 ns; end loop; wait; end process;
end;`);
  assert.equal(lines.length, 2 * ways.length);
  const at = k => { const seen = lines.slice(k * ways.length, (k + 1) * ways.length); return new Set(seen).size === 1 ? seen[0] : Object.fromEntries(ways.map(([w], i) => [w, seen[i]])); };
  return later ? [at(0), at(1)] : (assert.deepEqual(at(0), at(1)), at(0));
}

for (const dir of ['out', 'inout']) {
  test(`#11179 an ${dir} port that nothing drives, beside another driver: the driver's value, however it is connected, through two levels too`, () => {
    const units = entity('st', dir) + over('st2', dir, 'st') + entity('sd', dir, '', '00') + over('sd2', dir, 'sd', '00');
    for (const ent of ['st', 'st2', 'sd', 'sd2']) for (const other of ['01', '1Z']) assert.equal(values(units, ent, { other }), other, `${ent} beside ${other}`);
  });

  test(`#11179 an ${dir} port of which one bit is driven: that one alone counts, the other bit is the other driver's`, () => {
    const units = entity('half', dir, HALF) + over('half2', dir, 'half') + entity('hd', dir, HALF, '00');
    for (const ent of ['half', 'half2', 'hd']) {
      assert.equal(values(units, ent, { other: '01' }), 'X1', ent);
      assert.equal(values(units, ent, { other: '1Z' }), '1Z', ent);
    }
  });

  test(`#11179 an ${dir} port that nothing drives, with no other driver: X, or its default, not the signal's own value`, () => {
    const units = entity('st', dir) + over('st2', dir, 'st') + entity('sd', dir, '', '01') + entity('half', dir, HALF) + entity('hd', dir, HALF, '00');
    for (const init of ['00', 'ZZ']) {
      assert.equal(values(units, 'st', { init }), 'XX');
      assert.equal(values(units, 'st2', { init }), 'XX');
      assert.equal(values(units, 'sd', { init }), '01');
      assert.equal(values(units, 'half', { init }), '1X');
      assert.equal(values(units, 'hd', { init }), '10');
    }
  });

  test(`#11179 an ${dir} port with a process that has not assigned it yet: a driver, from its port's default, the signal's others from its own value`, () => {
    const units = entity('idle', dir, IDLE) + over('idle2', dir, 'idle') + entity('id', dir, IDLE, '00') + entity('st', dir) + entity('sd', dir, '', '11');
    for (const ent of ['idle', 'idle2']) { assert.equal(values(units, ent), 'XX', ent); assert.equal(values(units, ent, { other: '01' }), '0X', ent); }
    assert.equal(values(units, 'id'), '00');
    assert.equal(values(units, 'id', { other: '1Z' }), '10');
    // (the bench's driver, whose first assignment is at 2 ns: the signal's own value until then)
    for (const ent of ['st', 'sd']) assert.deepEqual(values(units, ent, { later: '01' }), ['ZZ', '01'], ent);
  });
}

test('#11179 a buffer port that nothing drives: X, or its default', () => {
  const units = entity('st', 'buffer') + entity('sd', 'buffer', '', '01') + entity('half', 'buffer', HALF);
  assert.deepEqual(['st', 'sd', 'half'].map(ent => values(units, ent)), ['XX', '01', '1X']);
});

const tb = (units, decls, body, ...show) => outW(`${units}${L}entity tb is end; architecture a of tb is ${decls} begin ${body}
process begin wait for 1 ns; ${show.map(s => `report ${s};`).join(' ')} wait; end process; end;`);

test('#11179 two such ports on overlapping bits; a component inside reads what is driven outside, X where nothing is', () => {
  const read = `${L}entity rd is port (b : inout ${V2}; o : out ${V2}); end; architecture a of rd is begin o <= b; end;\n`;
  const deep = `${L}entity rd2 is port (b : inout std_logic_vector(2 downto 0); o : out ${V2}); end; architecture a of rd2 is begin i : entity work.rd port map (b(2 downto 1), o); end;\n`;
  for (const dir of ['out', 'inout']) {
    assert.deepEqual(tb(entity('st', dir), 'signal v : std_logic_vector(3 downto 0) := "0000";', "u : entity work.st port map (v(1 downto 0)); w : entity work.st port map (v(2 downto 1)); v(2) <= '1';", 'to_string(v)'), ['01XX']);
  }
  assert.deepEqual(tb(read, `signal v : std_logic_vector(3 downto 0) := "ZZZZ"; signal o : ${V2};`, "u : entity work.rd port map (v(1 downto 0), o); v(0) <= '1';", 'to_string(v)', 'to_string(o)'), ['ZZX1', 'X1']);
  assert.deepEqual(tb(read + deep, `signal v : std_logic_vector(3 downto 0) := "ZZZZ"; signal o : ${V2};`, "u : entity work.rd2 port map (v(2 downto 0), o); v(1) <= '1';", 'to_string(v)', 'to_string(o)'), ['ZX1X', 'X1']);
});

test('#11179 a port that is a record or an array: field by field, element by element; one that a procedure or a run-time index drives is driven', () => {
  const P = `${L}package p is type rec_t is record f : ${V2}; g : std_logic; end record; type arr_t is array (natural range <>) of ${V2}; end;\n`;
  const ent = (dir, type, body) => `${P}${L}use work.p.all;\nentity d is port (b : ${dir} ${type}); end; architecture a of d is ${body} end;\n`;
  const run = (unit, decls, body, ...show) => outW(`${unit}${L}use work.p.all;\nentity tb is end; architecture a of tb is ${decls} begin ${body} process begin wait for 1 ns; ${show.map(s => `report ${s};`).join(' ')} wait; end process; end;`);
  assert.deepEqual(run(ent('out', 'rec_t', "begin b.g <= '1';"), `signal v : rec_t := ("ZZ", 'Z');`, 'u : entity work.d port map (v); v.f <= "01";', 'to_string(v.f)', 'to_string(v.g)'), ['01', '1']);
  assert.deepEqual(run(ent('inout', 'rec_t', "begin b.f(0) <= '1';"), `signal v : rec_t := ("ZZ", 'Z');`, 'u : entity work.d port map (v);', 'to_string(v.f)', 'to_string(v.g)'), ['X1', 'X']);
  // (a slice of an array as the actual: GHDL has none, its value is the rule's)
  for (const dir of ['out', 'inout']) assert.deepEqual(run(ent(dir, 'arr_t(0 to 1)', 'begin b(1) <= "11";'), 'signal v : arr_t(0 to 3) := (others => "ZZ");', 'u : entity work.d port map (v(1 to 2)); v(1) <= "01";',
    ...[0, 1, 2, 3].map(k => `to_string(v(${k}))`)), ['ZZ', '01', '11', 'ZZ']);
  const calls = `${L}entity d is port (b : out ${V2}); end; architecture a of d is procedure q(signal x : out std_logic) is begin x <= '1'; end; begin q(b(1)); end;\n`;
  assert.deepEqual(tb(calls, 'signal v : std_logic_vector(3 downto 0);', 'u : entity work.d port map (v(1 downto 0)); v(1 downto 0) <= "Z0";', 'to_string(v(1 downto 0))'), ['10']);
  const index = `${L}entity d is port (b : out ${V2}); end; architecture a of d is signal k : integer range 0 to 1 := 1; begin process (k) begin b(k) <= '1'; end process; end;\n`;
  assert.deepEqual(tb(index, 'signal v : std_logic_vector(3 downto 0);', 'u : entity work.d port map (v(1 downto 0)); v(1 downto 0) <= "Z0";', 'to_string(v(1 downto 0))'), ['1X']);
});

test('#11179 a procedure declared in a process and never called does not make the process a driver (the maintainer\'s rule: GHDL gives 0XX0)', () => {
  const p = body => tb('', 'signal p : std_logic_vector(3 downto 0) := "0110";', `pp : process procedure never is begin p <= "1111"; end; begin ${body} wait; end process; p <= "0000";`, 'to_string(p)');
  assert.deepEqual(p(''), ['0000']);
  assert.deepEqual(p("if p(0) = '1' then never; end if;"), ['0XX0']);   // (called by a statement never reached: a driver)
});

// a register on s, a signal connected whole to a port, inside the port's entity or outside it
const registered = (side, dir, def, own) => {
  const reg = q => `process (c) begin if rising_edge(c) then ${q} <= d; end if; end process;`;
  return `${L}entity e is port (c : in std_logic; d : in ${V2}; q : ${dir} ${V2}${def && ` := "${def}"`}); end; architecture a of e is begin ${side === 'inside' ? reg('q') : ''} end;
${L}entity top is port (c : in std_logic; d : in ${V2}; y : out ${V2}); end; architecture a of top is signal s : ${V2}${own && ` := "${own}"`}; begin
  u : entity work.e port map (c, d, s); ${side === 'outside' ? reg('s') : ''} y <= s; end;\n`;
};
test('#11179 the synthesis gives a register the value that the simulation starts it with: the port\'s default inside, the signal\'s own outside', async () => {
  for (const side of ['inside', 'outside']) for (const dir of ['out', 'inout', 'buffer']) for (const def of ['', '10']) for (const own of ['', '01']) {
    if (side === 'outside' && dir === 'buffer') continue;
    const text = registered(side, dir, def, own), what = `${side} ${dir} "${def}" "${own}"`, start = side === 'inside' ? def : own;
    const { text: made } = await synthesisInput(elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text }]), 'top'));
    assert.equal(/logic \[1:0\] s( = 2'h(\d))?;/.exec(made)?.[2], start ? String(parseInt(start, 2)) : undefined, what);
    assert.deepEqual(outW(`${text}${L}entity tb is end; architecture a of tb is signal c : std_logic := '0'; signal y : ${V2}; begin u : entity work.top port map (c, "11", y);
process begin wait for 1 ns; report to_string(y); c <= '1'; wait for 1 ns; report to_string(y); wait; end process; end;`), [start || 'XX', '11'], what);
  }
});

test('#11179 the netlist does what the source does, a register behind an out port and one beside a port that nothing drives', async () => {
  for (const [side, dir] of [['inside', 'out'], ['inside', 'inout'], ['outside', 'out'], ['outside', 'inout']]) {
    const r = await diffCycles([{ path: 't.vhd', lang: 'vhdl', text: registered(side, dir, '10', '01') }], 'top', { cycles: 20, clock: 'c', inputs: k => ({ d: BigInt((k * 7 >> 1) & 3) }) });
    assert.deepEqual(r.mismatches, [], `${side} ${dir}`);
    assert.ok(r.bits >= 38, `${r.bits} bits compared`);
  }
});

// the INIT of the flip-flop behind each pad of the output bus, from the last bit
function starts(r, bus) {
  const { ports, cells } = Object.values(r.files).filter(f => f.startsWith('{')).map(f => JSON.parse(f)).find(f => f.modules).modules.top, list = Object.values(cells);
  const buffer = pad => list.find(c => c.type === 'OBUF' && c.connections.O[0] === pad).connections.I[0];
  return ports[bus].bits.map(pad => String(list.find(c => /^FD/.test(c.type) && c.connections.Q[0] === buffer(pad)).parameters.INIT).at(-1)).reverse().join('');
}
test('#11179 the whole synthesis: each flip-flop\'s INIT is where the simulation starts, no warning', { timeout: 120000 }, async () => {
  for (const [side, dir, init] of [['inside', 'out', '10'], ['inside', 'inout', '10'], ['outside', 'out', '01'], ['outside', 'inout', '01']]) {
    const r = await synthesizeOpen(design(registered(side, dir, '10', '01'), 'top'), { family: 'spartan3e', run: yosysNode });
    assert.deepEqual(r.warnings, []);
    assert.equal(starts(r, 'y'), init, `${side} ${dir}`);
  }
});

// (what reads a signal's initial value from the design elaborated: it is the one that the simulation starts with, in a second run too)
test('#11179 the state coverage counts the state that a port\'s default starts, a signal connected whole to it', () => {
  for (const dir of ['out', 'inout', 'buffer']) for (const own of ['', ' := STOP']) {
    const d = elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
package p is type st is (IDLE, RUN, STOP); end;
library ieee; use ieee.std_logic_1164.all; use work.p.all;
entity nx is port (c : in std_logic; s : in st; q : ${dir} st := RUN); end; architecture a of nx is begin
  process (c) begin if rising_edge(c) then case s is when IDLE => q <= RUN; when RUN => q <= STOP; when STOP => q <= IDLE; end case; end if; end process; end;
library ieee; use ieee.std_logic_1164.all; use work.p.all;
entity tb is end; architecture a of tb is signal c : std_logic := '0'; signal s : st${own}; begin u : entity work.nx port map (c, s, s); c <= '1' after 1 ns; end;` }]), 'tb');
    assert.deepEqual(d.diags, []);
    for (const run of [1, 2]) {
      const sim = new Simulator(d);
      startCoverage(sim);
      sim.run(5000);
      const [f] = coverageReport(sim, []).units.flatMap(u => u.fsms);
      assert.deepEqual(f.states.items.map(x => `${x.name.toLowerCase()} ${x.count}`), ['idle 0', 'run 1', 'stop 1'], `${dir}${own}, run ${run}`);
    }
  }
});

test('#11179 Check for a Chip: a counter that makes a reset from its power-up, its register a port with a default, is refused', () => {
  for (const [dir, own] of [['out', ''], ['inout', ''], ['buffer', ''], ['inout', ' := "111"']]) {
    const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity boot is port (clk : in std_logic; n : in std_logic_vector(2 downto 0); q : ${dir} std_logic_vector(2 downto 0) := "000"); end;
architecture a of boot is begin process (clk) begin if rising_edge(clk) then if n /= "111" then q <= std_logic_vector(unsigned(n) + 1); end if; end if; end process; end;
library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity m is port (clk : in std_logic; q : out std_logic_vector(3 downto 0)); end m;
architecture a of m is signal b : std_logic_vector(2 downto 0)${own}; signal c : unsigned(3 downto 0); begin
  u : entity work.boot port map (clk, b, b); q <= std_logic_vector(c);
  process (clk) begin if rising_edge(clk) then if b /= "111" then c <= "0000"; else c <= c + 1; end if; end if; end process; end a;`;
    const r = chipCheck([{ path: 'm.vhd', lang: 'vhdl', text }], 'm');
    assert.deepEqual([r.ok, r.diags.map(d => `${d.severity} ${d.check} ${d.line}: ${d.message}`), r.notes], [false,
      ['error chip-power-up 6: Register <b> makes the reset of a register (c) by counting from its initial value, which a chip does not have: reset them from an input.'], []], `${dir}${own}`);
  }
});

test('#11179 the built circuit: a register that drives an out, an inout and a buffer port with a default of 1 has INIT 1, no warning', { timeout: 120000 }, async () => {
  const kinds = ['out', 'inout', 'buffer'];
  const units = kinds.map(dir => `${L}entity r_${dir} is port (c, d : in std_logic; q : ${dir} std_logic := '1'); end; architecture a of r_${dir} is begin process (c) begin if rising_edge(c) then q <= d; end if; end process; end;\n`);
  for (const own of ['', " := '0'"]) {
    const r = await synthesizeOpen(design(`${units.join('')}${L}entity top is port (c : in std_logic; d : in std_logic_vector(2 downto 0); y : out std_logic_vector(2 downto 0)); end;
architecture a of top is signal s0, s1, s2 : std_logic${own}; begin ${kinds.map((dir, k) => `u${k} : entity work.r_${dir} port map (c, d(${k}), s${k}); y(${k}) <= s${k};`).join(' ')} end;`, 'top'), { family: 'spartan3e', run: yosysNode });
    assert.deepEqual(r.warnings, []);
    assert.equal(starts(r, 'y'), '111', own);
  }
});

test('#11179 with #10775: a port of type bit with no default: \'0\' in the simulation; in the synthesis no value on the bits it drives, the signal\'s own on the others', async () => {
  const e = dir => `entity e is port (c : in bit; p : ${dir} bit_vector(1 downto 0)); end; architecture x of e is begin process (c) begin if c'event and c = '1' then p(0) <= '1'; end if; end process; end;`;
  for (const dir of ['out', 'inout', 'buffer']) {
    assert.deepEqual(outW(`${e(dir)} entity tb is end; architecture x of tb is signal c : bit; signal s : bit_vector(1 downto 0) := "11"; begin u : entity work.e port map (c, s);
process begin wait for 1 ns; report to_string(s); wait; end process; end;`), ['00'], dir);
  }
  const { text } = await synthesisInput(elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: `${e('inout')} entity m is port (c, d : in bit; q : out bit_vector(1 downto 0)); end; architecture x of m is signal s : bit_vector(1 downto 0) := "11"; begin u : entity work.e port map (c, s);
process (c) begin if c'event and c = '1' then s(1) <= d; end if; end process; q <= s; end;` }]), 'm'));
  assert.match(text, /logic \[1:0\] s = 2'b1x;/);
});
