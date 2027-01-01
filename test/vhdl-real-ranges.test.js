// A VHDL real subtype keeps its range (#12175): its bounds, an object's first value, and a value out of it an error as an integer's (#11973);
// an INTEGER to a negative power is an error, and one past INTEGER's range has the warning of the other operators. The values are GHDL
// 6.1.0's (--std=93), which stops at each of the errors, and at an overflow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';

const logOf = (body, decls = '', vars = '') => {
  const sources = [{ path: 't.vhd', lang: 'vhdl', text: `entity tb is end;\narchitecture a of tb is\n${decls}\nbegin\nprocess\n${vars}\nbegin\n${body}\nwait; end process;\nend;` }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources, lint: false }).diags.map(d => d.message), []);
  const r = simulate(sources, 'tb', { until: 1e7 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(d => d.message), []);
  return r.sim.log.filter(l => !/^simulation finished/.test(l.text.trim())).map(l => `${l.kind}: ${l.text.trim().replace(/ \(in .*/, '')}`);
};
const holds = (conds, ...a) => assert.deepEqual(logOf(conds.map((c, i) => `assert ${c} report "${i}";`).join('\n'), ...a), []);

test('#12175 the bounds of a real type and subtype, ascending, descending, of a subtype, of constants', () => {
  holds(["p'left = 0.5", "p'right = 1.0", "p'low = 0.5", "p'high = 1.0", "p'ascending", "dn'left = 1.0e3", "dn'low = 1.0e-3", "dn'high = 1.0e3", "not dn'ascending", "q'left = -2.5", "q'high = 2.5", "qq'left = -0.5",
    "real'low < -1.0e300", "real'high > 1.0e300", "real'left = real'low"],
  'constant hi : real := 2.5; subtype p is real range 0.5 to 1.0; type dn is range 1.0e3 downto 1.0e-3; subtype q is real range -hi to hi; subtype qq is q range -0.5 to 0.5;');
});

test('#12175 the first value of a real: its subtype\'s left bound, in an array and a record too', () => {
  holds(['s = 0.5', "r = real'left", 'd = 3.0', 'm(1) = 0.5', 'c.x = 0.5', 'v = 0.5', 'g = 0.75'],
    `subtype p is real range 0.5 to 1.0; signal s : p; signal r : real; signal d : real range 3.0 downto 1.0; type mt is array (0 to 1) of p; signal m : mt;
type rt is record x : p; end record; signal c : rt; signal g : p := 0.75;`, 'variable v : p;');
});

test('#11973 a real out of its subtype\'s range', () => {
  const D = 'subtype p is real range 0.0 to 1.0; signal s : p; signal d : real range 2.0 downto -2.0;', vars = 'variable v : real := 1.5; variable r : p;';
  assert.deepEqual(logOf('v := 1.0; r := v; s <= 0.0; wait for 1 ns; report "in";', D, vars), ['note: in']);
  assert.deepEqual(logOf('r := v; report "past";', D, vars), ['error: value 1.5 out of range 0 to 1']);
  assert.deepEqual(logOf('s <= v; wait for 1 ns; report "past";', D, vars), ['error: value 1.5 out of range 0 to 1']);
  assert.deepEqual(logOf('d <= v; d <= v - 4.0; wait for 1 ns; report "past";', D, vars), ['error: value -2.5 out of range -2 to 2']);
});

test('#11973 an INTEGER to a power: negative an error, past its range a warning; a real to a negative one right', () => {
  holds(['2 ** n = 32', '(-2) ** 31 = integer\'left', '1 ** 1000 = 1', '0 ** 0 = 1', '2.0 ** (-m) = 0.25'], '', 'variable n : integer := 5; variable m : integer := 2;');
  const n = k => [`r := 2 ** n; report integer'image(r);`, '', `variable n : integer := ${k}; variable r : integer;`];
  assert.deepEqual(logOf(...n(-1)), ['error: an INTEGER to a negative power, -1']);
  assert.deepEqual(logOf(...n(31)), ['warning: integer overflow: 2147483648 is outside the range of INTEGER', 'note: -2147483648']);
  assert.deepEqual(logOf(...n(100)), ['warning: integer overflow: 2 ** 100 is outside the range of INTEGER', 'note: 0']);
  const bad = [{ path: 't.vhd', lang: 'vhdl', text: 'entity tb is end;\narchitecture a of tb is\nsignal k : integer := 2 ** (-1);\nbegin end;' }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: bad, lint: false }).diags.map(d => `${d.line}: ${d.message}`), ['3: an INTEGER to a negative power, -1']);
});

test('#12175 a real literal with an exponent is exact', () => {
  assert.deepEqual(logOf("report real'image(1.0e-20) & \" \" & real'image(1.1e-3) & \" \" & real'image(1.5e3);"), ['note: 1e-20 0.0011 1500.0']);
});

test('the same in Verilog is as its standard has it: 2 ** -1 is 0, no error', () => {
  const r = simulate([{ path: 't.v', lang: 'verilog', text: 'module tb; integer n; initial begin n = -1; $display("%0d", 2 ** n); end endmodule' }], 'tb', { until: 10 });
  assert.deepEqual(r.sim.log.map(l => l.text.trim()), ['0']);
});

test("#12175 a time worked out from a real not given yet, or divided by 0.0, stops the simulation and says why, in Portuguese too", async () => {
  const { hdlText } = await import('../web/js/i18n-hdl.js');
  const of = (...a) => logOf(...a).map(l => l.replace(/^error: /, ''));
  const unset = "a time out of range, worked out from a real that is not given yet: with no first value it is real'left", other = 'a time out of range, worked out from a real';
  assert.equal(of('wait for per * 1 ns; report "a";', 'signal per : real;')[0], unset);
  assert.equal(of('d := 1 ns * f;', '', 'variable f : real; variable d : time;')[0], unset);
  assert.equal(of('d := 1 ns / f;', '', 'variable f : real := 0.0; variable d : time;')[0], other);
  assert.equal(hdlText(unset), "um tempo fora dos limites, calculado a partir de um real que ainda não tem valor: sem valor inicial é real'left");
  assert.equal(hdlText(other), 'um tempo fora dos limites, calculado a partir de um real');
  assert.deepEqual(of("wait for f * 2 ns; wait for 10 ns / f; assert now = 9 ns report time'image(now);", '', 'variable f : real := 2.5;'), []);
});
