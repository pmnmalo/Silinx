// Verilog's pullup and pulldown (#11221, IEEE 1364-2005 7.8): a weak 1 or 0 that is always on its net. The values expected are Icarus
// Verilog's, of each design here. The synthesis and the translation to VHDL refuse them, with their line; the messages in Portuguese.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { diags, outW, sim, warningsOf } from './lang-util.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { toVerilog } from '../core/synth-verilog.js';
import { translateSource } from '../core/translate.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, diagText, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

test('#11221 with a name and with none, several in one statement, on a bit, an array on a vector, in a generate; no warning', () => {
  assert.deepEqual(outW(`module tb; wire a, b, c, d; wire [3:0] v, w, z; wire [1:0] g; genvar i;
  pullup (a); pulldown (b); pullup p(c), (v[1]); pullup (pull1) q(d); pullup r [3:0] (w); pulldown s [0:1] (z[2:1]);
  generate for (i = 0; i < 2; i = i + 1) begin : k if (i) pullup (g[i]); else pulldown u(g[i]); end endgenerate
  initial #1 $display("%b%b%b%b %b %b %b %b %b", a, b, c, d, v, w, z, g, {a === 1'b1, a == 1, b === 1'b0, a ? 1'b1 : 1'b0}); endmodule`), ['1011 zz1z 1111 z00z 10 1111']);
});

test('#11221 an I2C bus of two devices: a driver overrides the pull, which gives the value when all let go', () => {
  assert.deepEqual(outW(`module dev(inout sda, input oe); assign sda = oe ? 1'b0 : 1'bz; endmodule
module tb; wire sda, scl, copy, up; reg [1:0] oe = 0; reg sc = 1'bz;
  pullup r1(sda), (scl); assign scl = sc; assign copy = sda, up = sda === 1'b1; pulldown (copy);
  dev a(sda, oe[0]), b(.sda(sda), .oe(oe[1]));
  initial begin $monitor("%0t %b %b %b %b", $time, sda, scl, copy, up); #1 oe = 1; #1 oe = 3; #1 oe = 0; sc = 0; #1 sc = 1; #1 $finish; end endmodule`),
  ['0 1 1 1 1', '1 0 1 0 0', '3 1 0 1 1', '4 1 1 1 1']);
});

// (the values as Icarus Verilog's, whole connections; the bit that nothing pulls: z in Verilog, X in VHDL, its port's default, #11179)
const pulled = (dir, pulls) => `module p(${dir} [2:0] w); ${pulls} endmodule\nmodule q(${dir} [2:0] w); p u(w); endmodule\n`;
const PULLS = [['pullup(w[0]); pullup(w[1]); pulldown(w[2]);', '1', 'H'], ['pullup(w[0]); pulldown(w[2]);', 'z', 'X']];

test('#11221 a port that nothing but a pull drives inside, two levels deep too: its value outside, on the pulled bits alone; a driver outside wins', () => {
  for (const dir of ['inout', 'output']) for (const [pulls, mid] of PULLS) for (const top of ['p', 'q']) {
    assert.deepEqual(outW(`${pulled(dir, pulls)}module tb; wire [2:0] s, d; wire [4:0] z; reg [2:0] v = 3'bz; assign d = v; ${top} a(s); ${top} b(d); ${top} c(z[3:1]);
initial begin #1 $display("%b %b %b", s, d, z); v = 3'b010; #1 $display("%b", d); v = 3'b101; #1 $display("%b", d); v = 3'bz; #1 $display("%b", d); end endmodule`),
    [`0${mid}1 0${mid}1 z0${mid}1z`, '010', '101', `0${mid}1`], `${dir} ${pulls} ${top}`);
  }
});

test('#11221 the same under VHDL, through one entity and two, connected whole, by a part and bit by bit: H and L, over the signal\'s initial value; a driver outside wins', () => {
  const L = 'library ieee; use ieee.std_logic_1164.all;\n', V3 = 'std_logic_vector(2 downto 0)';
  for (const [dir, way] of [['inout', 'inout'], ['output', 'out']]) for (const [pulls, , mid] of PULLS) for (const top of ['e1', 'e2']) {
    const vhd = `${L}entity e1 is port (w : ${way} ${V3}); end; architecture a of e1 is component p port (w : ${way} ${V3}); end component; begin u : p port map (w); end;
${L}entity e2 is port (w : ${way} ${V3}); end; architecture a of e2 is begin u : entity work.e1 port map (w); end;
${L}entity tb is end; architecture x of tb is signal s, d : ${V3} := "000"; signal z, b : std_logic_vector(4 downto 0) := "00000"; signal v : ${V3} := "ZZZ"; begin
s1 : entity work.${top} port map (s); d1 : entity work.${top} port map (d); z1 : entity work.${top} port map (z(3 downto 1)); b1 : entity work.${top} port map (w(0) => b(1), w(1) => b(2), w(2) => b(3)); d <= v;
process begin wait for 1 ns; report to_string(s) & " " & to_string(z(3 downto 1)) & " " & to_string(b(3 downto 1)) & " " & to_string(d);
v <= "010"; wait for 1 ns; report to_string(d); v <= "101"; wait for 1 ns; report to_string(d); v <= "ZZZ"; wait for 1 ns; report to_string(d); wait; end process; end;`;
    const r = sim({ 'p.v': pulled(dir, pulls), 't.vhd': vhd }), one = `L${mid}H`, held = `L${mid === 'X' ? 'Z' : mid}H`;   // (d's bit that nothing pulls: its driver's Z)
    assert.deepEqual(r.out, [`${one} ${one} ${one} ${held}`, '010', '101', held], `${dir} ${pulls} ${top}`);
    assert.deepEqual(warningsOf(r), []);
  }
});

test('#11221 beside a pull the other way, on a tri0 and a tri1, and a driver of 0, 1, x and z', () => {
  assert.deepEqual(outW(`module tb; tri0 a; tri1 b, c; wire d, e; pullup (a), (b), (d), (e); pulldown (c), (d); reg r; assign b = r, e = r, a = r;
  initial begin #1 $display("%b%b%b%b%b", a, b, c, d, e); r = 0; #1 $display("%b%b%b%b%b", a, b, c, d, e); r = 1; #1 $display("%b%b%b%b%b", a, b, c, d, e);
  r = 1'bz; #1 $display("%b%b%b%b%b", a, b, c, d, e); end endmodule`), ['xxxxx', '00xx0', '11xx1', 'x1xx1']);
});

test('#11221 a strength given: strong is a driver as another', () => {
  assert.deepEqual(outW(`module tb; wire a, b, d, e; reg r = 0; pullup (weak1) p(a); pullup (strong1) q(b); pullup (pull0, strong1) u(d); pullup (strong1, pull0) x(e);
  assign a = r, b = r, d = r; initial #1 $display("%b%b%b%b", a, b, d, e); endmodule`), ['0xx1']);
});

test('#11221 a supply strength: over a strong driver; two that disagree, unknown', () => {
  assert.deepEqual(outW(`module tb; wire a, b, c, d; wire [1:0] v; tri0 z; reg r = 0; pullup (supply1) (a), (c), (d), (v[1]), (z); pulldown (supply0) (b), (d); pulldown (strong0) (c);
  assign a = r, b = ~r, v = {r, r}, z = r; initial begin #1 $display("%b%b%b%b %b %b", a, b, c, d, v, z); r = 1'bz; #1 $display("%b%b%b%b %b %b", a, b, c, d, v, z); end endmodule`), ['101x 10 1', '101x 1z 1']);
});

test('#11221 the path delays of a specify block: said once for a module, when it is simulated, in Portuguese too; none for a delay of 0 or a timing check', () => {
  const en = 'module d: the path delays of its specify block are not simulated';
  const src = (paths) => `module tb; reg a = 0; wire y, z; d u(a, y), v(a, z); initial #1 $display("%b%b", y, z); endmodule
module d(input a, output y); assign y = a; specify ${paths} endspecify endmodule`;
  for (const paths of ['(a => y) = 3;', '(a *> y) = (0, 2);', 'if (a == 1) (a => y) = 1.5;', 'specparam t = 2; (posedge a => (y +: a)) = t;']) assert.deepEqual(outW(src(paths)), [en, '00'], paths);
  for (const paths of ['', '(a => y) = 0;', '(a *> y) = (0, 0.0);', '$setup(a, y, 3);', 'specparam t = 2;']) assert.deepEqual(outW(src(paths)), ['00'], paths);
  assert.equal(diagText(en), 'módulo d: os atrasos dos caminhos do seu bloco specify não são simulados');
});

test('#11221 what is no pullup: a signal of that name, and a cell of the library with named connections', () => {
  assert.deepEqual(outW(`module tb; reg pullup; initial begin pullup = 1; #1 $display("%b", pullup); end endmodule`), ['1']);
  const src = `module tb; wire w; pullup p(.O(w)); initial #1 $display("%b", w); endmodule`;
  assert.deepEqual(outW(`${src}\nmodule pullup(output O); assign O = 1'b1; endmodule`), ['1']);
});

// [the line, its error, in Portuguese]
const ERRORS = [
  ['wire [3:0] w; pullup (w);', 'pullup: its terminal is one bit, and this net has 4', 'pullup: o seu terminal é de um bit, e esta net tem 4'],
  ['wire [3:0] w; pulldown p [1:0] (w);', 'pulldown: an array of 2, and this net has 4', 'pulldown: um array de 2, e esta net tem 4'],
  ['wire a, b; pullup p(a, b);', 'pullup has one terminal', 'pullup tem um só terminal'],
  ['wire a; pullup #3 p(a);', 'pullup has no delay', 'pullup não tem atraso'],
  ['wire a; pullup (pull0) p(a);', 'pullup: its strength must have one of 1: (pull1), (strong1)…', 'pullup: a sua força tem de ter uma de 1: (pull1), (strong1)…'],
  ['wire a [1:0]; pulldown (supply0) p(a[0]);', "pulldown: a supply strength is not supported on an array's element", 'pulldown: uma força supply não é suportada num elemento de um array'],
  ['reg a; pullup (a);', "pullup: 'a' is a variable, and only a net can be pulled", "pullup: 'a' é uma variável, e só uma net pode ter um pull"],
  ['logic [1:0] a; pulldown (a[1]);', "pulldown: 'a' is a variable, and only a net can be pulled", "pulldown: 'a' é uma variável, e só uma net pode ter um pull"],
  ['s u(); endmodule module s(output reg o); pullup (o);', "pullup: 'o' is a variable, and only a net can be pulled", "pullup: 'o' é uma variável, e só uma net pode ter um pull"],
];
test('#11221 the errors, each once, in English and in Portuguese', () => {
  for (const [body, en, pt] of ERRORS) {
    assert.deepEqual(diags(`module tb;\n${body}\nendmodule`).map((d) => `${d.severity} ${d.line}: ${d.message}`), [`error 2: ${en}`], body);
    assert.equal(diagText(en), pt);
  }
});

const TOP = [{ path: 't.v', lang: 'verilog', text: `module t(input a, oe, inout y, output q);\npullup (y);\nassign y = oe ? a : 1'bz;\nassign q = y;\nendmodule` }];
test('#11221 the design checks take it beside a driver; the synthesis and the translation to VHDL refuse it, with its line', () => {
  const lib = compile(TOP), d = elaborate(lib, 't');
  assert.deepEqual(designChecks(lib, d, { sources: TOP }).map((x) => `${x.line} ${x.message}`), []);
  const en = "Verilog's pullup cannot be synthesized: a pin's pull is set in the constraints file, or by the device's own primitive (line 2)";
  assert.throws(() => toVerilog(d), (e) => e.message === en && e.loc.line === 2 && e.file === 't.v');
  assert.equal(t(en), 'o pullup do Verilog não pode ser sintetizado: o pull de um pino define-se no ficheiro de restrições, ou com a primitiva do dispositivo (linha 2)');
  const r = translateSource(TOP[0].text, { path: 't.v', to: 'vhdl', sources: TOP });
  assert.deepEqual([r.ok, r.errors.map((e) => `${e.line}: ${e.message}`)], [false, ["2: Verilog's pullup cannot be translated to VHDL"]]);
});
