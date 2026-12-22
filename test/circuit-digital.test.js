// The digital model of a circuit (core/circuit-digital.js, what synthesis builds), its resistors and its module chips'
// vector outputs (#9671, #9678): in VHDL and in Verilog it compiles, elaborates and is checked with no message, and
// simulated over every input it gives equations written by hand here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { synthesisText } from '../core/translate-off.js';
import { newCircuit, normalizeCircuit } from '../core/circuit.js';
import { partDef, partPins, setModuleParts } from '../core/circuit-parts.js';
import { moduleParts } from '../core/circuit-modules.js';
import { modulesFromLibrary } from '../core/schdoc.js';

const LANGS = ['vhdl', 'verilog'];
/** A circuit of `parts`, each apart from the others, wired by `nets`, each its pins: 'U1.1 S1.1'. */
function wired(parts, nets, lang) {
  const m = newCircuit('bench', lang, { breadboard: false });
  parts.forEach((p, k) => m.parts.push({ x: 50 * k, y: 37 * k, ...p }));
  const at = new Map(m.parts.flatMap((p) => partPins(p).map((q) => [`${p.id}.${q.n}`, [q.x, q.y]])));
  for (const net of nets) { const [from, ...to] = net.split(' '); for (const p of to) m.wires.push({ id: `w${m.wires.length + 1}`, points: [at.get(from), at.get(p)], color: 'blue' }); }
  return normalizeCircuit(m);
}
/** The digital model's text, and its outputs' bits for every value of `ins` (counting up, the first the high bit). */
function digital(m, lang, ins, outs, more = []) {
  const text = synthesisText(generateCircuit(m, lang).code), sources = [...more, { path: `bench.${lang === 'vhdl' ? 'vhd' : 'v'}`, text, lang }];
  const lib = compile(sources), e = elaborate(lib, 'bench');
  assert.deepEqual([...lib.errors, ...(e.diags ?? []), ...designChecks(lib, e, { lint: true })].map((x) => x.message), [], lang);
  const n = 2 ** ins.length, io = [...ins, ...outs].map((x) => `.${x}(${x})`).join(', ');
  const tb = `module tb; reg ${ins.join(', ')}; wire ${outs.join(', ')}; integer k; bench dut (${io});\ninitial begin for (k = 0; k < ${n}; k = k + 1) begin {${ins.join(', ')}} = k; #100 $display("%b", {${outs.join(', ')}}); end $finish; end endmodule\n`;
  const r = simulate([...sources, { path: 'tb.v', text: tb }], 'tb', { until: 1e10 });
  assert.deepEqual(r.errors, [], lang);
  return { text, got: r.sim.log.map((l) => String(l.text).trim()).filter((x) => /^[01xz]+$/.test(x)).join(' ') };
}

const P = { id: 'P1', type: 'supply' }, U = { id: 'U1', type: '7404' }, D = { id: 'D1', type: 'led', label: 'y' };
const sw = (n, label) => ({ id: `S${n}`, type: 'logic-switch', label }), R = (n) => ({ id: `R${n}`, type: 'resistor', value: 330 }), button = { id: 'S1', type: 'button', label: 'a' };
const VCC = 'P1.1 U1.14', GND = 'P1.2 U1.7';
// { name: [parts, nets, y for a = 0 and 1] }
const RESISTORS = {
  'an LED behind a series resistor': [[P, U, sw(1, 'a'), R(1), D], [VCC, `${GND} D1.2`, 'S1.1 U1.1', 'U1.2 R1.1', 'R1.2 D1.1'], '1 0'],
  'two resistors in series, turned round': [[P, U, sw(1, 'a'), R(1), R(2), D], [VCC, `${GND} D1.2`, 'S1.1 U1.1', 'U1.2 R2.2', 'R2.1 R1.2', 'R1.1 D1.1'], '1 0'],
  'an LED from the supply through a resistor to an output': [[P, U, sw(1, 'a'), R(1), D], [`${VCC} R1.1`, GND, 'S1.1 U1.1', 'R1.2 D1.1', 'U1.2 D1.2'], '0 1'],
  'a button to the supply and a resistor to GND': [[P, U, button, R(1), D], [`${VCC} S1.1`, `${GND} D1.2 R1.2`, 'S1.2 R1.1 U1.1', 'U1.2 D1.1'], '1 0'],
  'a button to GND on the far side of a resistor': [[P, U, button, R(1), D], [VCC, `${GND} U1.1 D1.2 S1.1`, 'U1.2 R1.1', 'R1.2 S1.2 D1.1'], '1 0'],
};
for (const [name, [parts, nets, y]] of Object.entries(RESISTORS)) for (const lang of LANGS) test(`#9671 ${name}: the digital model's level, in ${lang}`, () => {
  assert.equal(digital(wired(parts, nets, lang), lang, ['a'], ['y']).got, y);
});

for (const lang of LANGS) test(`#9678 a module chip's vector output: a signal a bit, none declared twice, a scalar of a bit's name apart, in ${lang}`, () => {
  const INC = { vhdl: { path: 'inc.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity inc is port (d : in std_logic_vector(1 downto 0); q : out std_logic_vector(1 downto 0); q_1 : out std_logic); end entity;
architecture rtl of inc is begin
  q <= std_logic_vector(unsigned(d) + 1);
  q_1 <= d(0) and d(1);
end architecture;
` }, verilog: { path: 'inc.v', text: 'module inc (input [1:0] d, output [1:0] q, output q_1);\n  assign q = d + 2\'d1;\n  assign q_1 = &d;\nendmodule\n' } };
  try {
    const src = { ...INC[lang], lang }, texts = { [src.path]: src.text };
    setModuleParts(moduleParts(modulesFromLibrary(compile([src]), { sources: texts }), { sources: texts }).defs);
    const pin = (name) => `U1.${partDef('module:inc').pins.find((q) => q.name === name).n}`, led = (n, label) => ({ id: `D${n}`, type: 'led', label });
    const m = wired([P, { id: 'U1', type: 'module:inc' }, sw(1, 'd1'), sw(2, 'd0'), led(1, 'y1'), led(2, 'y0'), led(3, 'z')],
      ['P1.2 D1.2 D2.2 D3.2', `S1.1 ${pin('d[1]')}`, `S2.1 ${pin('d[0]')}`, `D1.1 ${pin('q[1]')}`, `D2.1 ${pin('q[0]')}`, `D3.1 ${pin('q_1')}`], lang);
    const { text, got } = digital(m, lang, ['d1', 'd0'], ['y1', 'y0', 'z'], [src]);
    assert.equal(got, '010 100 110 001', lang);
    // (the Verilog's simulation model is behind an `ifdef synthesis does not define)
    const names = text.replace(/`ifdef SILINX_SIM_\w+\n[\s\S]*?`else\n/g, '').match(lang === 'vhdl' ? /signal ([^:]*) : std_logic;/ : /wire ([^;]*);/)[1].split(', ');
    assert.deepEqual([new Set(names).size, names.filter((n) => /^d_U1/.test(n)).length], [names.length, 3], lang);
  } finally { setModuleParts([]); }
});
