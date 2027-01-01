// VHDL's ieee.math_real: the trigonometric and hyperbolic functions, and cbrt (#11975). The values are the C library's, by Python 3's math, to
// fifteen digits; GHDL 6.1.0's (--std=93) are the same to 1e-8, what its own series gives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { toVerilog } from '../core/synth-verilog.js';

const src = text => [{ path: 't.vhd', lang: 'vhdl', text }];
const checked = text => hdlCheck({ path: 't.vhd', sources: src(text), lint: false }).diags.map(d => `${d.line}: ${d.message}`);
const log = (body, vars = '') => {
  const text = `library ieee; use ieee.math_real.all;\nentity t is end;\narchitecture a of t is begin process\n${vars}\nbegin\n${body}\nwait; end process; end;`;
  assert.deepEqual(checked(text), []);
  const r = simulate(src(text), 't', { until: 1e7 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(d => d.message), []);
  return r.sim.log.map(l => l.text.trim());
};
const real = x => (Number.isInteger(x) ? `${x}.0` : x === 1e-5 ? '1.0e-5' : String(x));
const near = (got, want, what) => assert.ok(Math.abs(got - want) <= 1e-15 * Math.max(1, Math.abs(want)) * 4, `${what}: ${got}, expected ${want}`);

const X = [0, 0.1, 0.5, -0.5, 0.75, -1, 1, 1.5, -2, 3, 10, -7.25, 1e-5];
// (null: outside the function's domain)
const WANT = {
  sin: [0, 0.09983341664682815, 0.479425538604203, -0.479425538604203, 0.6816387600233341, -0.8414709848078965, 0.8414709848078965, 0.9974949866040544, -0.9092974268256817, 0.1411200080598672, -0.5440211108893698, -0.8230808790115055, 9.999999999833334e-06],
  cos: [1, 0.9950041652780258, 0.8775825618903728, 0.8775825618903728, 0.7316888688738209, 0.5403023058681398, 0.5403023058681398, 0.0707372016677029, -0.4161468365471424, -0.9899924966004454, -0.8390715290764524, 0.5679241732886948, 0.99999999995],
  tan: [0, 0.10033467208545054, 0.5463024898437905, -0.5463024898437905, 0.9315964599440724, -1.557407724654902, 1.557407724654902, 14.10141994717172, 2.185039863261519, -0.1425465430742778, 0.6483608274590867, -1.4492795301268253, 1.0000000000333334e-05],
  arctan: [0, 0.09966865249116204, 0.46364760900080615, -0.46364760900080615, 0.6435011087932844, -0.7853981633974483, 0.7853981633974483, 0.982793723247329, -1.1071487177940906, 1.2490457723982544, 1.4711276743037345, -1.433730152484709, 9.999999999666668e-06],
  sinh: [0, 0.10016675001984403, 0.5210953054937474, -0.5210953054937474, 0.82231673193583, -1.1752011936438014, 1.1752011936438014, 2.1292794550948173, -3.6268604078470186, 10.017874927409903, 11013.232874703393, -704.0520690151534, 1.0000000000166668e-05],
  cosh: [1, 1.0050041680558035, 1.1276259652063807, 1.1276259652063807, 1.2946832846768448, 1.5430806348152437, 1.5430806348152437, 2.352409615243247, 3.7621956910836314, 10.067661995777765, 11013.232920103323, 704.0527791895422, 1.00000000005],
  tanh: [0, 0.09966799462495582, 0.46211715726000974, -0.46211715726000974, 0.6351489523872873, -0.7615941559557649, 0.7615941559557649, 0.9051482536448664, -0.9640275800758169, 0.9950547536867305, 0.9999999958776927, -0.9999989913051835, 9.999999999666668e-06],
  arcsinh: [0, 0.09983407889920758, 0.48121182505960347, -0.48121182505960347, 0.6931471805599453, -0.881373587019543, 0.881373587019543, 1.1947632172871094, -1.4436354751788103, 1.8184464592320668, 2.99822295029797, -2.678871313462426, 9.999999999833334e-06],
  cbrt: [0, 0.4641588833612779, 0.7937005259840998, -0.7937005259840998, 0.9085602964160698, -1, 1, 1.1447142425533319, -1.2599210498948732, 1.4422495703074083, 2.154434690031884, -1.9354383203138983, 0.021544346900318843],
  arcsin: [0, 0.1001674211615598, 0.5235987755982988, -0.5235987755982988, 0.848062078981481, -1.5707963267948966, 1.5707963267948966, null, null, null, null, null, 1.0000000000166668e-05],
  arccos: [1.5707963267948966, 1.4706289056333368, 1.0471975511965976, 2.0943951023931957, 0.7227342478134157, 3.141592653589793, 0, null, null, null, null, null, 1.5707863267948965],
  arctanh: [0, 0.10033534773107558, 0.5493061443340549, -0.5493061443340549, 0.9729550745276566, null, null, null, null, null, null, null, 1.0000000000333334e-05],
  arccosh: [null, null, null, null, null, null, 0, 0.9624236501192069, null, 1.762747174039086, 2.993222846126381, null, null],
};

test('#11975 the functions of one real, of constants and of variables', () => {
  for (const [f, want] of Object.entries(WANT)) {
    const at = X.map((x, i) => [x, want[i]]).filter(([, w]) => w !== null);
    const got = log(at.map(([x]) => `v := ${real(x)}; report real'image(${f}(${real(x)})) & " " & real'image(${f}(v));`).join('\n'), 'variable v : real;');
    assert.equal(got.length, at.length);
    at.forEach(([x, w], i) => got[i].split(' ').forEach(g => near(Number(g), w, `${f}(${x})`)));
  }
});

test('#11975 arctan of y and x, in each quadrant and on the axes', () => {
  const at = [[1, 2, 0.4636476090008061], [1, -2, 2.677945044588987], [-1, -2, -2.677945044588987], [-1, 2, -0.4636476090008061], [0, -1, 3.141592653589793], [3, 0, 1.5707963267948966], [-3, 0, -1.5707963267948966], [0, 2, 0]];
  log(at.map(([y, x]) => `report real'image(arctan(${real(y)}, ${real(x)}));`).join('\n')).forEach((g, i) => near(Number(g), at[i][2], `arctan(${at[i].slice(0, 2)})`));
});

test('#11975 outside its domain, the error says the function and the value', () => {
  const bad = e => log(`report real'image(${e});`, 'variable v : real := 1.5; variable z : real := 0.0;')[0].replace(/ \(in .*/, '');
  assert.equal(bad('arcsin(v)'), 'arcsin of 1.5, out of its domain');
  assert.equal(bad('arccos(-v)'), 'arccos of -1.5, out of its domain');
  assert.equal(bad('arctanh(v - 0.5)'), 'arctanh of 1, out of its domain');
  assert.equal(bad('arccosh(z)'), 'arccosh of 0, out of its domain');
  assert.equal(bad('arctan(z, z)'), 'arctan of 0.0 and 0.0');
});

test('#11975 mod of two reals: the sign of the second', () => {
  assert.deepEqual(log("v := 2.0; report real'image(5.5 mod v) & \" \" & real'image((-5.5) mod v) & \" \" & real'image(5.5 mod (-v)) & \" \" & real'image(6.0 mod 2.0);", 'variable v : real;'), ['1.5 0.5 -0.5 0.0']);
});

test('#11975 a table of a sine for a ROM, worked out by a function: simulated and given to the synthesis', () => {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all; use ieee.math_real.all;
entity t is port (i : in unsigned(3 downto 0); q : out signed(7 downto 0)); end;
architecture a of t is type rom is array (0 to 15) of signed(7 downto 0);
  function f return rom is variable r : rom; begin for k in rom'range loop r(k) := to_signed(integer(round(127.0 * sin(2.0 * math_pi * real(k) / 16.0))), 8); end loop; return r; end;
  constant r : rom := f; begin q <= r(to_integer(i)); end;`;
  assert.deepEqual(checked(text), []);
  const design = elaborate(compile(src(text)), 't');
  assert.deepEqual(design.diags.map(d => d.message), []);
  const v = toVerilog(design).text;
  const sim = simulate([{ path: 't.v', lang: 'verilog', text: `${v}\nmodule b; reg [3:0] i; wire signed [7:0] q; integer k; t u(.i(i), .q(q)); initial for (k = 0; k < 16; k = k + 1) begin i = k; #1 $display("%0d", q); end endmodule` }], 'b', { until: 1e6 });
  assert.deepEqual(sim.sim.log.map(l => Number(l.text)), [0, 49, 90, 117, 127, 117, 90, 49, 0, -49, -90, -117, -127, -117, -90, -49]);
});

test('#11975 a design\'s own function or signal of such a name is its own', () => {
  const text = `entity t is end;\narchitecture a of t is function sin(x : integer) return integer is begin return x + 1; end; signal cos : integer := 4;
begin process begin report integer'image(sin(cos)); wait; end process; end;`;
  assert.deepEqual(checked(text), []);
  const r = simulate(src(text), 't', { until: 10 });
  assert.deepEqual(r.sim.log.map(l => l.text.trim()), ['5']);
});

test('#11975 arguments given by name, in any order, are their parameters\': arctan, log, and numeric_std\'s too', () => {
  const near6 = s => log(s, 'variable v : real := 8.0;').flatMap(l => l.split(' ').map(x => Number(x).toFixed(6)));
  assert.deepEqual(near6(`report real'image(arctan(x => 2.0, y => 1.0)) & " " & real'image(arctan(y => v, x => 2.0)) & " " & real'image(arctan(y => 1.0)) & " " & real'image(arctan(1.0, x => 2.0));
    report real'image(log(base => 2.0, x => v)) & " " & real'image(log(x => v, base => 2.0)) & " " & real'image(realmax(y => 2.0, x => v));`),
  ['0.463648', '1.325818', '0.785398', '0.463648', '3.000000', '3.000000', '8.000000']);
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity t is end;
architecture a of t is signal s : unsigned(7 downto 0); signal u : unsigned(3 downto 0) := "0110"; begin
  s <= to_unsigned(size => 8, arg => 5), resize(new_size => 8, arg => u) after 2 ns, resize(shift_left(count => 1, arg => u), 8) after 4 ns;
  process begin for i in 1 to 3 loop wait for 1 ns; report integer'image(to_integer(s)); wait for 1 ns; end loop; wait; end process; end;`;
  assert.deepEqual(checked(text), []);
  const r = simulate(src(text), 't', { until: 1e7 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags, ...r.sim.log.filter(l => l.kind !== 'note')].map(d => d.message ?? d.text), []);
  assert.deepEqual(r.sim.log.map(l => l.text.trim()), ['5', '6', '12']);
});
