// The sign of a value made from slices of wider buses, in the synthesis (#9280): Silinx's flattened Verilog writes a
// slice as a size cast, 16'(a >> 0), and Yosys (0.71) sizes an operation on size casts at the width of the casts'
// operands, so $signed(16'(a >> 0) ^ k) took bit 31, a zero, as its sign: a wrong circuit with no warning, and a right
// simulation. Each form below, in VHDL and in Verilog, is computed three ways: a reference written here with BigInt
// (IEEE 1076.3 and 1364), the event-driven simulator, and the synthesis's netlist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compiledOf, designOf, diffCycles, rng } from './compiled-diff.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';
import { generateHdl } from '../core/schdoc-hdl.js';
import { normalizeDoc } from '../core/schdoc.js';

const M = w => (1n << BigInt(w)) - 1n;
const sx = (v, w) => BigInt.asIntN(w, v), lo = (v, w) => v & M(w), sl = (v, h, l) => (v >> BigInt(l)) & M(h - l + 1);
const asr = (v, w, n) => sx(v, w) >> BigInt(n);
const rol = (v, w, n) => lo((v << BigInt(n)) | (v >> BigInt(w - n)), w);
const INS = [['a', 32], ['b', 32], ['c', 24], ['k', 16], ['sel', 1], ['n', 3]];
const A = i => sl(i.a, 15, 0), B = i => sl(i.b, 15, 0), H = i => sl(i.a, 31, 16), O = i => sl(i.c, 18, 3);

// [what, VHDL, Verilog (null: no such form), the 32-bit value]
const FORMS = [
  ['xor', 'resize(signed(a(15 downto 0) xor k), 32)', '$signed(a[15:0] ^ k)', i => sx(A(i) ^ i.k, 16)],
  ['and', 'resize(signed(a(15 downto 0) and b(15 downto 0)), 32)', '$signed(a[15:0] & b[15:0])', i => sx(A(i) & B(i), 16)],
  ['or', 'resize(signed(a(15 downto 0) or b(15 downto 0)), 32)', '$signed(a[15:0] | b[15:0])', i => sx(A(i) | B(i), 16)],
  ['xnor', 'resize(signed(a(15 downto 0) xnor k), 32)', '$signed(a[15:0] ~^ k)', i => sx(lo(~(A(i) ^ i.k), 16), 16)],
  ['not', 'resize(signed(not a(15 downto 0)), 32)', '$signed(~a[15:0])', i => sx(lo(~A(i), 16), 16)],
  ['the slice alone', 'resize(signed(a(15 downto 0)), 32)', '$signed(a[15:0])', i => sx(A(i), 16)],
  ['a multiplexer', 'resize(signed(mux(sel, a(15 downto 0), b(15 downto 0))), 32)', '$signed(sel ? a[15:0] : b[15:0])', i => sx(i.sel ? A(i) : B(i), 16)],
  ['a multiplexer in a multiplexer', 'resize(signed(mux(n(0), mux(sel, a(15 downto 0), k), b(15 downto 0))), 32)', '$signed(n[0] ? (sel ? a[15:0] : k) : b[15:0])',
    i => sx(i.n & 1n ? (i.sel ? A(i) : i.k) : B(i), 16)],
  ['a slice with an offset', 'resize(signed(a(31 downto 16) xor k), 32)', '$signed(a[31:16] ^ k)', i => sx(H(i) ^ i.k, 16)],
  ['a slice of the middle', 'resize(signed(c(18 downto 3) or k), 32)', '$signed(c[18:3] | k)', i => sx(O(i) | i.k, 16)],
  ['a slice at a variable place', null, '$signed(c[n +: 16] ^ k)', i => sx(sl(i.c, 23, 0) >> i.n & M(16) ^ i.k, 16)],
  ['nested operators', 'resize(signed((a(15 downto 0) xor k) and not b(31 downto 16)), 32)', '$signed((a[15:0] ^ k) & ~b[31:16])', i => sx((A(i) ^ i.k) & lo(~sl(i.b, 31, 16), 16), 16)],
  ['an arithmetic shift', 'resize(shift_right(signed(a(15 downto 0) xor k), 2), 32)', '$signed(a[15:0] ^ k) >>> 2', i => asr(A(i) ^ i.k, 16, 2)],
  ['an arithmetic shift by a variable', 'resize(shift_right(signed(a(15 downto 0) xor k), to_integer(unsigned(n))), 32)', '$signed(a[15:0] ^ k) >>> n', i => asr(A(i) ^ i.k, 16, i.n)],
  ['a logical shift of a signed slice', "signed(resize(unsigned(std_logic_vector'(std_logic_vector(signed(a(15 downto 0))) srl 3)), 32))", '$unsigned(16\'($signed(a[15:0]) >> 3))', i => A(i) >> 3n],
  ['a logical shift of a signed expression', null, "$unsigned(16'($signed(a[15:0] ^ k) >> n))", i => (A(i) ^ i.k) >> i.n],
  ['a rotation', 'resize(rotate_left(signed(a(15 downto 0)), 3), 32)', null, i => sx(rol(A(i), 16, 3), 16)],
  ['a rotation of a difference', 'resize(rotate_right(signed(a(15 downto 0)) - signed(k), 5), 32)', null, i => sx(rol(lo(A(i) - i.k, 16), 16, 11), 16)],
  ['a product', 'signed(a(15 downto 0) xor k) * signed(b(15 downto 0))', '$signed(a[15:0] ^ k) * $signed(b[15:0])', i => sx(A(i) ^ i.k, 16) * sx(B(i), 16)],
  ['a product by an unsigned slice', null, '$signed(a[15:0] | k) * $signed({1\'b0, b[7:0]})', i => sx(A(i) | i.k, 16) * sl(i.b, 7, 0)],
  ['a sum', 'resize(signed(a(15 downto 0) xor k), 32) + signed(b)', '$signed(a[15:0] ^ k) + $signed(b)', i => sx(A(i) ^ i.k, 16) + i.b],
  ['a difference at its own width', 'resize(signed(a(15 downto 0) xor k) - signed(b(15 downto 0)), 32)', "$signed(16'($signed(a[15:0] ^ k) - $signed(b[15:0])))", i => sx(lo((A(i) ^ i.k) - B(i), 16), 16)],
  ['a negation', 'resize(-signed(a(15 downto 0) xor k), 32)', "$signed(16'(-$signed(a[15:0] ^ k)))", i => sx(lo(-(A(i) ^ i.k), 16), 16)],
  ['an absolute value', 'resize(abs signed(a(15 downto 0) xor k), 32)', null, i => { const v = sx(A(i) ^ i.k, 16); return sx(lo(v < 0n ? -v : v, 16), 16); }],
  ['a quotient by a constant', 'resize(signed(a(15 downto 0) or k) / 4, 32)', '$signed(a[15:0] | k) / 4', i => sx(A(i) | i.k, 16) / 4n],
  ['less than', 'bit32(signed(a(15 downto 0) xor k) < signed(b(15 downto 0)))', "{31'd0, $signed(a[15:0] ^ k) < $signed(b[15:0])}", i => (sx(A(i) ^ i.k, 16) < sx(B(i), 16) ? 1n : 0n)],
  ['less than a wider value', 'bit32(signed(a(15 downto 0) xor k) < signed(b))', "{31'd0, $signed(a[15:0] ^ k) < $signed(b)}", i => (sx(A(i) ^ i.k, 16) < sx(i.b, 32) ? 1n : 0n)],
  ['below zero', 'bit32(signed(a(15 downto 0) and k) < 0)', "{31'd0, $signed(a[15:0] & k) < 0}", i => (sx(A(i) & i.k, 16) < 0n ? 1n : 0n)],
  ['a concatenation', 'resize(signed((a(7 downto 0) xor k(7 downto 0)) & b(7 downto 0)), 32)', '$signed({a[7:0] ^ k[7:0], b[7:0]})', i => sx((sl(i.a, 7, 0) ^ sl(i.k, 7, 0)) << 8n | sl(i.b, 7, 0), 16)],
  ['a function', 'resize(signed(fx(a(15 downto 0), k)), 32)', '$signed(fx(a[15:0], k))', i => sx(A(i) ^ i.k, 16)],
  ['a function of an expression', 'resize(signed(fx(a(15 downto 0) xor k, b(15 downto 0))), 32)', '$signed(fx(a[15:0] ^ k, b[15:0]))', i => sx(A(i) ^ i.k ^ B(i), 16)],
  ['a signed function', 'resize(fs(a(15 downto 0), k), 32)', 'fs(a[15:0], k)', i => sx(A(i) ^ i.k, 16)],
  ['a signed value read as unsigned', "signed(resize(unsigned(signed(a(15 downto 0)) xor signed(k)), 32))", '$unsigned($signed(a[15:0]) ^ $signed(k))', i => A(i) ^ i.k],
  ['a signed expression in an unsigned sum', null, "($signed(a[15:0]) ^ $signed(k)) + b", i => (A(i) ^ i.k) + i.b],
];

function design(lang) {
  const c = lang === 'vhdl' ? 1 : 2, F = FORMS.filter(f => f[c]);
  const text = lang === 'vhdl' ? `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (${INS.map(([n, w]) => `${n} : in ${w === 1 ? 'std_logic' : `std_logic_vector(${w - 1} downto 0)`}`).join('; ')};
${F.map((_, j) => `  y${j} : out signed(31 downto 0)`).join(';\n')}); end t;
architecture r of t is
  function mux(s : std_logic; x, y : std_logic_vector) return std_logic_vector is begin if s = '1' then return x; else return y; end if; end mux;
  function fx(x, y : std_logic_vector(15 downto 0)) return std_logic_vector is begin return x xor y; end fx;
  function fs(x, y : std_logic_vector(15 downto 0)) return signed is begin return signed(x xor y); end fs;
  function bit32(b : boolean) return signed is begin if b then return to_signed(1, 32); else return to_signed(0, 32); end if; end bit32;
begin
${F.map((f, j) => `  y${j} <= ${f[1]};`).join('\n')}
end r;
` : `module t(${INS.map(([n, w]) => `input ${w === 1 ? '' : `[${w - 1}:0] `}${n}`).join(', ')},
${F.map((_, j) => `  output [31:0] y${j}`).join(',\n')});
  function [15:0] fx(input [15:0] x, y); fx = x ^ y; endfunction
  function signed [15:0] fs(input [15:0] x, y); fs = x ^ y; endfunction
${F.map((f, j) => `  assign y${j} = ${f[2]};`).join('\n')}
endmodule
`;
  return { F, sources: [{ path: lang === 'vhdl' ? 't.vhd' : 't.sv', lang: lang === 'vhdl' ? 'vhdl' : 'verilog', text }] };
}

// the issue's values, the corners of the 16-bit parts, then random ones
const vectors = (() => {
  const r = rng(9280), out = [
    { a: 0xffff8000n, b: 0x10n, c: 0n, k: 0xf0n, sel: 1n, n: 0n }, { a: 0x00008000n, b: 0xffff7fffn, c: 0x7fff8n, k: 0n, sel: 0n, n: 3n },
    { a: 0x7fff7fffn, b: 0x8000n, c: 0x40000n, k: 0xffffn, sel: 1n, n: 7n }, { a: 0x80000000n, b: 0x80008000n, c: 0xffffffn, k: 0x8000n, sel: 0n, n: 1n },
  ];
  while (out.length < 200) out.push(Object.fromEntries(INS.map(([n, w]) => [n, BigInt.asUintN(w, BigInt(Math.floor(r() * 2 ** 32)))])));
  return out;
})();

for (const lang of ['vhdl', 'verilog']) {
  test(`#9280 ${lang}: signed values made from slices, the simulator and the netlist against the reference`, { timeout: 300000 }, async () => {
    const { F, sources } = design(lang), d = designOf(sources, 't');
    assert.deepEqual([...d.lib.errors, ...d.diags].map(x => x.message), [], 'no warnings');
    const net = await compiledOf(sources, 't');
    const wrong = new Map();
    for (const v of vectors) {
      for (const [n] of INS) net.set(n, v[n]);
      net.cycle(1);
      F.forEach((f, j) => { const got = net.get(`y${j}`), want = lo(f[3](v), 32); if (got !== want && !wrong.has(f[0])) wrong.set(f[0], `${f[0]}: ${got.toString(16)}, not ${want.toString(16)}`); });
    }
    assert.deepEqual([...wrong.values()], []);
    const o = await diffCycles(sources, 't', { cycles: vectors.length, inputs: k => vectors[k] });
    assert.deepEqual(o.mismatches, []);
    assert.equal(o.bits, vectors.length * F.length * 32, 'every bit compared');
  });

  test(`#9280 ${lang}: the same through the Spartan-3E's synthesis, no warnings`, { timeout: 300000 }, async () => {
    const d = designOf(design(lang).sources, 't');
    const s = await synthesizeOpen(d, { run: yosysNode });
    assert.deepEqual(s.warnings, []);
    const c = compareNetlist(d, s, { name: 'signed-slices', sim: { cycles: 200 } });
    assert.equal(c.status, 'pass', c.report || c.reason);
  });

  test(`#9280 ${lang}: a schematic's signed comparator reading an expression on a slice`, { timeout: 300000 }, async () => {
    const doc = normalizeDoc({ name: 'cmp', lang, labels: [],
      ports: [{ id: 'P1', name: 'a', dir: 'in', width: 16, x: 160, y: 110 }, { id: 'P2', name: 'b', dir: 'in', width: 16, x: 160, y: 130 }, { id: 'P3', name: 'y', dir: 'out', width: 1, x: 360, y: 120 }],
      symbols: [{ id: 'S1', type: 'compare', name: 'U1', x: 200, y: 100, rot: 0, mirror: false, params: { width: 16, op: 'lt', signed: true, bits: false } }],
      wires: [{ id: 'W1', points: [{ x: 160, y: 110 }, { x: 200, y: 110 }], bus: true }, { id: 'W2', points: [{ x: 160, y: 130 }, { x: 200, y: 130 }], bus: true }, { id: 'W3', points: [{ x: 280, y: 120 }, { x: 360, y: 120 }] }] });
    const g = generateHdl(doc, { lang });
    assert.deepEqual(g.diagnostics, []);
    const top = lang === 'vhdl' ? `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b : in std_logic_vector(31 downto 0); k : in std_logic_vector(15 downto 0); y : out std_logic); end t;
architecture r of t is signal x : std_logic_vector(15 downto 0); begin
  x <= a(15 downto 0) xor k;
  u : entity work.cmp port map (a => x, b => b(31 downto 16), y => y);
end r;
` : 'module t(input [31:0] a, b, input [15:0] k, output y); cmp u(.a(a[15:0] ^ k), .b(b[31:16]), .y(y)); endmodule\n';
    const ext = lang === 'vhdl' ? 'vhd' : 'v', sources = [{ path: `cmp.${ext}`, lang, text: g.code }, { path: `t.${ext}`, lang, text: top }];
    const net = await compiledOf(sources, 't');
    for (const v of vectors) {
      for (const n of ['a', 'b', 'k']) net.set(n, v[n]);
      net.cycle(1);
      assert.equal(net.get('y'), sx(A(v) ^ v.k, 16) < sx(sl(v.b, 31, 16), 16) ? 1n : 0n);
    }
    assert.deepEqual((await diffCycles(sources, 't', { cycles: 50, inputs: k => ({ a: vectors[k].a, b: vectors[k].b, k: vectors[k].k }) })).mismatches, []);
  });
}
