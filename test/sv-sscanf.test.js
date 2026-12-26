// $sscanf's reals, z digits, widths and %* (IEEE 1800-2017 21.3.4, #11142). The values are Icarus Verilog 13.0's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diags, sim } from './lang-util.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');

const module = body => `module tb; integer n, a, b; reg [7:0] h; reg [3:0] q; reg signed [7:0] g; real x, y; string s, w;\ninitial begin ${body} end endmodule`;
const said = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);
// each [string, format, the variables, $display's conversions]: the line printed; no warnings
function scans(rows) {
  const text = module(rows.map(([str, fmt, vars, out]) => `n = $sscanf("${str}", "${fmt}", ${vars}); $display("%0d ${out}", n, ${vars});`).join('\n'));
  assert.deepEqual(said(text), []);
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), []);
  return r.out;
}

test('#11142 %f, %e and %g into a real', () => {
  assert.deepEqual(scans([['3.5', '%f', 'x', '%f'], ['-1.25e2 7', '%g %d', 'x, a', '%f %0d'], ['.25 +8', '%e %F', 'x, y', '%f %f'],
    ['t=2.5ns', 't=%fns', 'x', '%f'], ['1e3,x', '%g,%s', 'x, s', '%f %s']]),
  ['1 3.500000', '2 -125.000000 7', '2 0.250000 8.000000', '1 2.500000', '2 1000.000000 x']);
});

test('#11142 a real into an integer: the nearest, a half away from 0; an integer into a real', () => {
  assert.deepEqual(scans([['3.7', '%f', 'a', '%0d'], ['-2.5 2.5', '%f %f', 'a, b', '%0d %0d'], ['-0.5 0.4', '%f %f', 'a, h', '%0d %0d'], ['-42', '%d', 'x', '%f']]),
    ['1 4', '2 -3 3', '2 -1 0', '1 -42.000000']);
});

test('#11142 no real there: 0, the variable as it was', () => {
  assert.deepEqual(scans([['1', '%f', 'x', '%f'], ['ab', '%f', 'x', '%f'], ['+', '%f', 'x', '%f'], ['1.5e', '%f', 'x', '%f']]), ['1 1.000000', '0 1.000000', '0 1.000000', '0 1.000000']);
});

test('#11142 a z digit is z, an x digit x; the first one to the left too', () => {
  assert.deepEqual(scans([['1z0x', '%b', 'q', '%b'], ['zx', '%h', 'h', '%b'], ['z', '%b', 'q', '%b'], ['zX1', '%h', 'h', '%b'], ['x1', '%b', 'h', '%b'], ['7z', '%o', 'h', '%b'], ['1z', '%h', 'h', '%b']]),
    ['1 1z0x', '1 zzzzxxxx', '1 zzzz', '1 xxxx0001', '1 xxxxxxx1', '1 00111zzz', '1 0001zzzz']);
});

test('#11142 a width, and %* read with no variable', () => {
  assert.deepEqual(scans([['1234', '%2d%2d', 'a, b', '%0d %0d'], ['7 8 9', '%*d %d %d', 'a, b', '%0d %0d'], ['abcdef', '%3s%s', 's, w', '%s %s'], ['3.14159', '%4f%s', 'x, s', '%f %s']]),
    ['2 12 34', '2 8 9', '2 abc def', '2 3.140000 159']);
});

test('#11142 a conversion it does not read: a warning, in Portuguese too', () => {
  const warn = "$sscanf does not read '%v': it stops there";
  assert.deepEqual(said(module('n = $sscanf("5 St1", "%d %v", a, h);')), [`warning 2: ${warn}`]);
  assert.deepEqual(said(module('n = $sscanf("5% 6", "%d%% %d", a, b);')), []);
  assert.equal(hdlText(warn), "$sscanf não lê '%v': para aí");
});
