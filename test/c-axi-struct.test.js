// Silinx HLS (#10760): a struct argument on an AXI master whose members are memories of their own: each member where C lays it
// out in the caller's memory, a member array's elements one after another inside the struct, not a struct apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { layoutOf } from '../core/c-axi.js';
import { quotient } from '../core/c-axi-master.js';
import { Rtl } from '../core/c-axi-rtl.js';
import { simulate } from '../core/compile.js';

const PRAGMAS = '#pragma HLS INTERFACE m_axi port=a depth=8 bundle=ga\n#pragma HLS INTERFACE m_axi port=c depth=8 bundle=gc\n';
/** The byte of an element of a member, of a client's own description. */
const placeOf = ({ off, stride, steps }, i) => {
  let q = i, at = off, s = stride;
  for (const x of steps) { at += (q % x.n) * s; q = Math.floor(q / x.n); s = x.stride; }
  return at + q * s;
};

// (the offsets and sizes: a C++ compiler's offsetof and sizeof of these structs, x86-64 and arm64)
const CASES = {
  'an array, then a scalar': { members: 'float d[4]; int x;', size: 20, at: { d: [0, 4, 8, 12], x: [16] }, each: [['d[j]', 4], ['x', 1]] },
  'an array of two dimensions between two scalars': { members: 'int x; float d[2][3]; char k;', size: 32, at: { x: [0], d: [4, 8, 12, 16, 20, 24], k: [28] }, each: [['x', 1], ['d[j / 3][j % 3]', 6], ['k', 1]] },
  'a member of 8 bytes aligned to 8': { members: 'char k; double q; short h[3];', size: 24, at: { k: [0], q: [8], h: [16, 18, 20] }, each: [['k', 1], ['q', 1], ['h[j]', 3]] },
  'two arrays, of 5 and of 3': { members: 'float f; short h[5]; char c[3];', size: 20, at: { f: [0], h: [4, 6, 8, 10, 12], c: [14, 15, 16] }, each: [['f', 1], ['h[j]', 5], ['c[j]', 3]] },
  'scalars only, as before': { members: 'float x; float y;', size: 8, at: { x: [0], y: [4] }, each: [['x', 1], ['y', 1]] },
};
const source = ({ members, each }) => `struct S { ${members} };
void f(S a[8], S c[8]) {
${PRAGMAS}  for (int i = 0; i < 8; i++) { ${each.map(([e, n]) => `for (int j = 0; j < ${n}; j++) c[i].${e} = a[7 - i].${e};`).join(' ')} }
}
int main() { static S a[8], c[8]; for (int i = 0; i < 8; i++) { ${each.map(([e, n], k) => `for (int j = 0; j < ${n}; j++) a[i].${e} = i * 7 + j + ${k};`).join(' ')} } f(a, c); return 0; }
`;

for (const [name, k] of Object.entries(CASES)) test(`#10760 a struct on m_axi laid out as C's: ${name}`, () => {
  for (const lang of ['vhdl', 'verilog']) {
    const src = source(k), g = cToHdl(src, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual(g.diagnostics.map((d) => `${d.severity} ${d.message.match(/^the struct argument '\w'/)?.[0] ?? d.message}`), ["warning the struct argument 'a'", "warning the struct argument 'c'"], lang);
    for (const [p, bus] of [['a', g.axi.buses[0]], ['c', g.axi.buses[1]]]) for (const [m, at] of Object.entries(k.at)) {
      const c = bus.clients.find((x) => x.name === `${p}_${m}`);
      assert.deepEqual(Array.from({ length: 8 * at.length }, (_, i) => placeOf(c, i)), Array.from({ length: 8 }, (_, i) => at.map((o) => i * k.size + o)).flat(), `${lang} ${p}.${m}`);
    }
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual([r.errors, r.pass], [[], true], lang);
  }
});

test('#10760 a layout: nested structs and arrays of them, an array of one, an array that fills its struct', () => {
  const bytes = new Map([['p', 4], ['q', 2], ['x', 1], ['z', 4]]);
  // struct { struct { int p; short q[2]; } v[3]; char x; }: 28 bytes
  const l = layoutOf([{ n: 3, members: [{ n: 1, name: 'p' }, { n: 2, name: 'q' }] }, { n: 1, name: 'x' }], bytes);
  assert.deepEqual(l.get('p'), { off: 0, stride: 8, steps: [{ n: 3, stride: 28 }] });
  assert.deepEqual(l.get('q'), { off: 4, stride: 2, steps: [{ n: 2, stride: 8 }, { n: 3, stride: 28 }] });
  assert.deepEqual(l.get('x'), { off: 24, stride: 28, steps: [] });
  // one array whatever the struct: float z[4] alone, z[1]
  assert.deepEqual(layoutOf([{ n: 4, name: 'z' }], bytes).get('z'), { off: 0, stride: 4, steps: [] });
  assert.deepEqual(layoutOf([{ n: 1, name: 'z' }], bytes).get('z'), { off: 0, stride: 4, steps: [] });
});

test('#10760 the struct an element number is in, its quotient by the member array\'s size: every size to 40 and larger, positive and negative numbers', () => {
  const sizes = [...Array.from({ length: 38 }, (_, i) => i + 3), 60, 100, 255, 641, 1000], nums = [0, 1, 2, 5, 6, 7, 99, 100, 101, 65535, 65536, 1e6, 2 ** 30 - 1, 2 ** 31 - 1, -1, -2, -3, -7, -100, -(2 ** 30), -(2 ** 31)];
  // (the adapter's writer wants a module inside: one that gives nothing)
  for (const lang of ['vhdl', 'verilog']) {
    const r = new Rtl(), a = r.in('a', 64);
    for (const n of sizes) r.out(`q${n}`, 64, quotient(r, a, n));
    const text = r.write(lang, { name: 'quot', src: 'a.cpp', ports: [{ name: 'ap_clk', dir: 'in', w: 1 }, { name: 'ap_rst_n', dir: 'in', w: 1 }, { name: 'a', dir: 'in', w: 64 }, ...sizes.map((n) => ({ name: `q${n}`, dir: 'out', w: 64 }))], instance: { module: 'nothing', map: [['ap_clk', 'ap_clk']] }, nets: [] });
    const tb = `module nothing(input ap_clk); endmodule
module tb;
  reg signed [63:0] a = 0; ${sizes.map((n) => `wire signed [63:0] q${n};`).join(' ')}
  quot dut(.ap_clk(1'b0), .ap_rst_n(1'b1), .a(a), ${sizes.map((n) => `.q${n}(q${n})`).join(', ')});
  initial begin
${nums.map((v) => `    a = ${v < 0 ? `-64'sd${-v}` : `64'sd${v}`}; #1; $display("${v}${sizes.map(() => ' %0d').join('')}", ${sizes.map((n) => `q${n}`).join(', ')});`).join('\n')}
    $finish;
  end
endmodule`;
    const s = simulate([{ path: `quot.${lang === 'vhdl' ? 'vhd' : 'v'}`, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
    assert.deepEqual(s.errors, [], lang);
    assert.deepEqual(s.sim.log.map((e) => String(e.text).trim()).filter((l) => !l.startsWith('simulation finished')), nums.map((v) => [v, ...sizes.map((n) => Math.floor(v / n))].join(' ')), lang);
  }
});
