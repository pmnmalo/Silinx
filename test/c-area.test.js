// Silinx HLS (#10238, core/c-area.js): the estimate of a module's LUTs, against those Yosys makes of its HDL. The figures are
// those measured (LUT cells, and the carry bits with none before them, whose LUT is taken all the same), on the
// Artix-7 and on the Spartan-3E: an estimate is never under them by more than 5 %, nor far over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { familyOf, lutsOf } from '../core/c-timing.js';

const lutsOfC = (text, family, more = {}) => {
  const g = cToHdl(text, { file: 'a.c', lang: 'verilog', top: 'f', clock: 1e6, family, ...more });
  assert.deepEqual(g.diagnostics.filter((d) => d.severity !== 'info'), []);
  return g.logic.luts;
};
const I2 = (body, r = 'int') => `${r} f(int a, int b) { return ${body}; }\n`;
const NORM = 'unsigned f(unsigned a) { unsigned r = a & 0x7ffffff; for (int i = 0; i < 8; i++) if (!(r & 0x4000000)) r <<= 1; return r; }\n';
const FL = (body) => `float f(float a, float b) { return ${body}; }\n`;
// [the C, on the Artix-7: the LUTs made, how many times them the estimate may be, on the Spartan-3E: the same]
const MADE = {
  'an addition': [I2('a + b'), 32, 1.1, 32, 1.1],
  'a constant added': [I2('a + 12345'), 30, 1.1, 29, 1.15],
  'a comparison with a constant': [I2('a < 1000', 'bool').replace('bool', '#include <stdbool.h>\nbool'), 7, 1.3, null, 0],
  'a normalization': [NORM, 116, 1.2, 199, 1.35],
  'a float addition': [FL('a + b'), 1310, 2.4, 2919, 1.85],
  'a float multiplication': [FL('a * b'), 851, 2.9, 3570, 1.6],
  'an integer to a float': ['float f(int a) { return a; }\n', 474, 3.8, 1922, 1.8],
  'a division': [I2('a / b'), 1654, 1.95, 3305, 1.1],
};
for (const [name, [text, a7, over7, s3, over3]] of Object.entries(MADE)) test(`#10238 ${name}: the estimate not under the LUTs made, nor far over`, () => {
  for (const [family, made, over] of [['artix7', a7, over7], ['spartan3e', s3, over3]]) {
    if (made === null) continue;
    const n = lutsOfC(text, family);
    assert.ok(n >= 0.95 * made && n <= over * made, `${family}: ${n} estimated, ${made} made`);
  }
});

test('#10238 what takes no hardware is not counted: a constant shift, a mask, a sign copied, bits put side by side', () => {
  for (const family of ['artix7', 'spartan3e', 'lut4']) {
    assert.equal(lutsOfC('unsigned f(unsigned a) { return (a << 5) & 0xff00; }\n', family), 0);
    assert.equal(lutsOfC('int f(short a) { return a; }\n', family), 0);
    assert.equal(lutsOfC('unsigned f(unsigned a, unsigned b) { return (a << 16) | (b & 0xffff); }\n', family), 0);
    // (an addition of which a byte is read: a byte's)
    assert.ok(lutsOfC('unsigned char f(unsigned a, unsigned b) { return a + b; }\n', family) <= 9);
  }
});

test('#10238 the LUTs by the device: 4 inputs or 6, more of the first; a family with no delays of its own keeps the Artix-7\'s', () => {
  assert.deepEqual(['spartan3e', 'spartan3', 'spartan3a', 'virtex4', 'ice40', 'ecp5', 'gowin', 'machxo2', 'max10', 'cyclone4e'].map((f) => lutsOf(familyOf(f)).inputs), Array(10).fill(4));
  assert.deepEqual(['spartan6', 'virtex5', 'artix7', 'kintex7', 'zynq', 'cyclone5', null].map((f) => lutsOf(familyOf(f)).inputs), Array(7).fill(6));
  const gen = (family) => cToHdl(FL('a + b'), { file: 'a.c', lang: 'verilog', top: 'f', clock: 20, family });
  const [six, four] = ['artix7', 'lut4'].map(gen);
  assert.equal(four.hdl, six.hdl);
  assert.ok(four.logic.luts > six.logic.luts, `${four.logic.luts} ${six.logic.luts}`);
});
