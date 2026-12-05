// A schematic's CONSTANT and the bit order of what it drives (#6854), generated, compiled, elaborated and simulated in
// VHDL and in Verilog:
// - a Value of 0s and 1s with no prefix is decimal, as the palette says: when it reads as binary too (as many digits as
//   the width, or past the width), a warning says so on the constant, in both languages (1010 in 4 bits was 0010, silently);
// - an output marker typed with a range not from 0 or ascending, std_logic_vector(0 to 3), [0:3], (1 to 4): its range as
//   written in both languages, so the same bit reaches the same pin (Verilog's was [3:0], its bit 0 the literal's last).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { newDoc, normalizeDoc, generateHdl, symbolPins } from '../core/schdoc.js';

const LANGS = ['vhdl', 'verilog'];
const EXT = { vhdl: 'vhd', verilog: 'v' };

// a CONSTANT K1 of `value` (Width `width`) wired to an output marker y of the same width (its `type`, if any)
function konst(value, width, { type, lang = 'vhdl', hdlLang } = {}) {
  const d = newDoc('kon', lang);
  if (hdlLang) d.hdl = { lang: hdlLang, context: '', generics: [], decls: '', arch: '' };
  d.symbols.push({ id: 'S1', type: 'constant', x: 300, y: 200, rot: 0, mirror: false, name: 'K1', params: { value, width } });
  const o = symbolPins(normalizeDoc(d).symbols[0]).find((p) => p.name === 'O');
  d.wires.push({ id: 'W1', points: [{ x: o.x, y: o.y }, { x: 600, y: o.y }] });
  d.ports.push({ id: 'P1', name: 'y', dir: 'out', width, x: 600, y: o.y, ...(type ? { type } : {}) });
  return normalizeDoc(d);
}
const gen = (doc, lang) => generateHdl({ ...doc, lang }, { lang });
const warnings = (g) => g.diagnostics.map((d) => `${d.severity} ${d.message}`);

// y's bits by index, left to right (lo..hi as `order` lists them), printed by a test bench in `lang`
function bitsOf(g, lang, order, type) {
  const tb = lang === 'vhdl'
    ? `library ieee; use ieee.std_logic_1164.all;\nentity tb is end;\narchitecture s of tb is signal y : ${type}; begin\n u : entity work.kon port map (y => y);\n process begin wait for 1 ns; report ${order.map((i) => `std_logic'image(y(${i}))`).join(' & ')}; wait; end process;\nend;`
    : `module tb; wire ${type} y; kon u(.y(y)); initial begin #1 $display("${order.map(() => '%b').join('')}", ${order.map((i) => `y[${i}]`).join(', ')}); end endmodule`;
  const r = simulate([{ path: `kon.${EXT[lang]}`, text: g.code }, { path: `tb.${EXT[lang]}`, text: tb }], 'tb', { until: 1e7 });
  assert.deepEqual(r.errors.map((e) => e.message), [], `${lang}:\n${g.code}`);
  return r.sim.log.map((l) => l.text.replace(/'/g, '')).join('');
}

test('#6854 a Value of 0s and 1s with no prefix is decimal: a warning when it reads as binary too, in VHDL and Verilog', () => {
  const W = (v, dec, bits) => [`warning K1: constant value '${v}' is decimal ${dec}, "${bits}" in ${bits.length} bit${bits.length > 1 ? 's' : ''}; for binary write 0b${v}`];
  // [value, width, its bits, the warnings]
  const cases = [
    ['1010', 4, '0010', W('1010', 1010, '0010')],   // (the issue's: as many digits as the width, past it too)
    ['0011', 4, '1011', W('0011', 11, '1011')],     // (as many digits as the width: decimal 11 fits)
    ['1_010', 4, '0010', W('1010', 1010, '0010')],  // (its underscores dropped, as constBits does)
    ['110', 2, '10', W('110', 110, '10')],          // (more digits than the width: past it)
    ['0b1010', 4, '1010', []], ['"1010"', 4, '1010', []], ['10', 4, '1010', []], ['0xA', 4, '1010', []],
    ['1010', 16, '0000001111110010', []],           // (decimal 1010 in 16 bits: not binary-looking at that width)
    ['100', 8, '01100100', []], ['1', 1, '1', []], ['0', 4, '0000', []],
  ];
  for (const [value, width, bits, warn] of cases) {
    for (const lang of LANGS) {
      const g = gen(konst(value, width), lang);
      assert.deepEqual(warnings(g), warn, `${value} (${width}) ${lang}`);
      const lit = width === 1 ? (lang === 'vhdl' ? `'${bits}'` : `1'b${bits}`) : lang === 'vhdl' ? `"${bits}"` : `${width}'b${bits}`;
      assert.match(g.code, new RegExp(lang === 'vhdl' ? `\\by <= ${lit};` : `assign y = ${lit};`), `${value} (${width}) ${lang}`);
    }
  }
  // simulated: 1010 is 0010, 0b1010 is 1010, in both languages
  for (const lang of LANGS) {
    const ty = lang === 'vhdl' ? 'std_logic_vector(3 downto 0)' : '[3:0]';
    assert.equal(bitsOf(gen(konst('1010', 4), lang), lang, [3, 2, 1, 0], ty), '0010', lang);
    assert.equal(bitsOf(gen(konst('0b1010', 4), lang), lang, [3, 2, 1, 0], ty), '1010', lang);
  }
});

test('#6854 an output marker typed with its own range: the same bit on the same pin in VHDL and Verilog, simulated', () => {
  // [the marker's type, the doc's HDL language (its type verbatim in it only), y's indices left to right, the ports' declarations]
  const cases = [
    ['std_logic_vector(0 to 3)', null, [0, 1, 2, 3], { vhdl: 'y : out std_logic_vector(0 to 3)', verilog: 'output wire [0:3] y' }],
    ['std_logic_vector(0 to 3)', 'vhdl', [0, 1, 2, 3], { vhdl: 'y : out std_logic_vector(0 to 3)', verilog: 'output wire [0:3] y' }],
    ['std_logic_vector(1 to 4)', 'vhdl', [1, 2, 3, 4], { vhdl: 'y : out std_logic_vector(1 to 4)', verilog: 'output wire [1:4] y' }],
    ['std_logic_vector(4 downto 1)', 'vhdl', [4, 3, 2, 1], { vhdl: 'y : out std_logic_vector(4 downto 1)', verilog: 'output wire [4:1] y' }],
    ['[0:3]', 'verilog', [0, 1, 2, 3], { vhdl: 'y : out std_logic_vector(0 to 3)', verilog: 'output wire [0:3] y' }],
    ['[4:1]', 'verilog', [4, 3, 2, 1], { vhdl: 'y : out std_logic_vector(4 downto 1)', verilog: 'output wire [4:1] y' }],
    // (from 0, descending: as before)
    ['std_logic_vector(3 downto 0)', 'vhdl', [3, 2, 1, 0], { vhdl: 'y : out std_logic_vector(3 downto 0)', verilog: 'output wire [3:0] y' }],
  ];
  for (const [type, hdlLang, order, decl] of cases) {
    const doc = konst('0b0011', 4, { type, lang: hdlLang || 'vhdl', hdlLang });
    const lo = order[0], hi = order[3], asc = lo < hi;
    for (const lang of LANGS) {
      const g = gen(doc, lang);
      assert.deepEqual(warnings(g), [], `${type} ${lang}`);
      assert.ok(g.code.includes(decl[lang]), `${type} ${lang}:\n${g.code}`);
      assert.ok(g.code.includes(lang === 'vhdl' ? 'y <= "0011";' : "assign y = 4'b0011;"), `${type} ${lang}`);
      // the literal's first bit on y's left index, in both languages
      const ty = lang === 'vhdl' ? `std_logic_vector(${lo} ${asc ? 'to' : 'downto'} ${hi})` : `[${lo}:${hi}]`;
      assert.equal(bitsOf(g, lang, order, ty), '0011', `${type} ${lang}`);
    }
  }
});
