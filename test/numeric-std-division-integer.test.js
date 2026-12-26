// numeric_std's /, mod and rem of a vector and an integer that does not fit it (#11206): the integer was cut to the vector's
// width (e(1 downto 0) mod 5 divided by 1), with no message. The reference is GHDL's (its ieee.numeric_std, the same table in
// VHDL-93 and in VHDL-2008): test/fixtures/numeric-std-division.txt, a row for each operation and integer, its values for a
// 4-bit vector's (0 to 15, or -8 to 7; without 0 where the vector is the divisor). Every row in the simulator, in the
// compiled one (the synthesis's), in the C model and in the Verilog the module is translated to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { designOf, diffCycles } from './compiled-diff.js';
import { checkCModel } from './corpus/writers-c-model.mjs';
import { noCC } from './c-helpers.js';
import { Simulator } from '../core/simulator.js';
import { translateSource } from '../core/translate.js';
import * as V from '../core/values.js';

const TEXT = { 'u/n': 'e / #', umodn: 'e mod #', uremn: 'e rem #', 'n/u': '# / e', nmodu: '# mod e', nremu: '# rem e',
  's/i': 'g / #', smodi: 'g mod #', sremi: 'g rem #', 'i/s': '# / g', imods: '# mod g', irems: '# rem g' };
const byVector = op => /^([ni]\/|nmod|nrem|imod|irem)/.test(op);
const ROWS = fs.readFileSync(new URL('fixtures/numeric-std-division.txt', import.meta.url), 'utf8').trim().split(/\r?\n/).map(l => {
  const [op, by, ...vals] = l.split(/:? /), s = /s/.test(op), at = Array.from({ length: 16 }, (_, k) => (s ? k - 8 : k)).filter(x => x || !byVector(op));
  return { op, by: Number(by), s, vals: new Map(at.map((x, k) => [x, Number(vals[k])])) };
});
const head = 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n';
const four = x => BigInt.asUintN(4, BigInt(x));
/** The entity t of the outputs y0, y1…: [expression, signed]. */
const entity = (outs, { ports = '', decls = '', body = '' } = {}) => `${head}entity t is
  port (e : in unsigned(3 downto 0); g : in signed(3 downto 0)${ports};
        ${outs.map(([, s], i) => `y${i} : out ${s ? 'signed' : 'unsigned'}(3 downto 0)`).join('; ')});
end entity;
architecture rtl of t is
${decls}begin
${body}${outs.map(([x], i) => `  y${i} <= ${x};`).join('\n')}
end architecture;
`;
const messages = d => [...d.lib.errors, ...d.diags].map(m => m.message);
/** A design's outputs for each input (e and g the same four bits): [[y0, y1…]…], and what the simulation says. */
function run(src, inputs, n) {
  const d = designOf(src, 't'), port = new Map(d.top.ports.map(p => [p.name.toLowerCase(), p.sig])), sim = new Simulator(d, {});
  const rows = inputs.map((v, k) => {
    for (const [name, x] of Object.entries(v)) { const w = port.get(name).val.w; sim.force(port.get(name), V.withSign(V.fromInt(BigInt.asUintN(w, BigInt(x)), w, false), !!port.get(name).val.s)); }
    sim.run((k + 1) * 1000);
    return Array.from({ length: n }, (_, i) => V.toBin(port.get(`y${i}`).val));
  });
  return { rows, warnings: messages(d), log: sim.log.map(x => x.text) };
}
const bin = x => four(x).toString(2).padStart(4, '0');
/** The rows' values, where the table has them (not divided by 0). */
function checkRows(got, rows, inputs, name) {
  const wrong = [];
  inputs.forEach((v, k) => rows.forEach((r, i) => {
    const x = r.s ? Number(BigInt.asIntN(4, BigInt(v.e))) : v.e;
    if (r.vals.has(x) && (v.by === undefined || v.by === r.by) && got[k][i] !== bin(r.vals.get(x))) wrong.push(`${TEXT[r.op].replace('#', r.by)}, ${r.s ? 'g' : 'e'} = ${x}: ${got[k][i]}, not ${bin(r.vals.get(x))}`);
  }));
  assert.deepEqual(wrong.slice(0, 12), [], `${name}: ${wrong.length} wrong`);
}
const ALL = Array.from({ length: 16 }, (_, e) => ({ e, g: e }));
const literal = by => (by < 0 ? `(${by})` : `${by}`);
const consts = ROWS.map(r => [TEXT[r.op].replace('#', literal(r.by)), r.s]);

test('#11206 the table: 455 rows, the values of the issue', () => {
  assert.equal(ROWS.length, 455);
  const of = (op, by) => [...ROWS.find(r => r.op === op && r.by === by).vals.values()];
  assert.deepEqual(of('umodn', 21), ALL.map(v => v.e));
  assert.deepEqual(of('u/n', 300), ALL.map(() => 0));
  // (the package's own: -8 / 8 is 0, the integer longer than the vector; a remainder resized keeps its sign)
  assert.equal(of('s/i', 8)[0], 0);
  assert.equal(of('smodi', 9)[7], 0);
});

test('#11206 a constant that does not fit: GHDL\'s values in the simulator and in the compiled one, no warnings', async () => {
  const src = [{ path: 't.vhd', lang: 'vhdl', text: entity(consts) }], r = run(src, ALL, consts.length);
  assert.deepEqual(r.warnings, []);
  checkRows(r.rows, ROWS, ALL, 'simulated');
  const c = await diffCycles(src, 't', { cycles: 16, inputs: k => ALL[k] });
  assert.deepEqual(c.mismatches, []);
  assert.ok(c.bits > 16 * 4 * 150);
});

// the integers: of a range, of all of them, of a vector (to_integer), each divisor of the table in turn
const NAT = [...new Set(ROWS.filter(r => !r.s).map(r => r.by))], INT = [...new Set(ROWS.filter(r => r.s).map(r => r.by))];
const OPS = [...new Set(ROWS.map(r => r.op))].map(op => ({ op, s: /s/.test(op) }));
for (const [name, given] of Object.entries({
  'of a range': { ports: '; n : in natural range 0 to 300; i : in integer range -300 to 300', nat: 'n', int: 'i', of: by => ({ n: Math.abs(by), i: by }) },
  'of any value': { ports: '; n : in natural; i : in integer', nat: 'n', int: 'i', of: by => ({ n: Math.abs(by), i: by }) },
  'to_integer of a longer vector': { ports: '; n : in unsigned(8 downto 0); i : in signed(9 downto 0)', nat: 'to_integer(n)', int: 'to_integer(i)', of: by => ({ n: Math.abs(by), i: by }) },
})) {
  test(`#11206 an integer ${name}: GHDL's values in the simulator and in the compiled one, no warnings`, async () => {
    const src = [{ path: 't.vhd', lang: 'vhdl', text: entity(OPS.map(o => [TEXT[o.op].replace('#', o.s ? given.int : given.nat), o.s]), { ports: given.ports }) }];
    const inputs = [...new Set([...NAT, ...INT])].flatMap(by => ALL.map(v => ({ ...v, ...given.of(by) }))), r = run(src, inputs, OPS.length);
    assert.deepEqual(r.warnings, []);
    [...new Set([...NAT, ...INT])].forEach((by, k) => {
      const rows = OPS.map(o => ROWS.find(x => x.op === o.op && x.by === by) || { ...o, vals: new Map() });
      checkRows(r.rows.slice(16 * k, 16 * k + 16), rows, ALL, `${name}, by ${by}`);
    });
    const c = await diffCycles(src, 't', { cycles: inputs.length, inputs: k => ({ ...inputs[k], i: BigInt.asUintN(/signed/.test(given.ports) ? 10 : 32, BigInt(inputs[k].i)) }) });
    assert.deepEqual(c.mismatches, []);
    assert.ok(c.bits > 0);
  });
}

test('#11206 the C model: as the simulator', { skip: noCC }, () => {
  const ports = '; n : in natural range 0 to 300; i : in integer range -300 to 300';
  for (const [text, what] of [[entity(consts), 'constants'], [entity(OPS.map(o => [TEXT[o.op].replace('#', o.s ? 'i' : 'n'), o.s]), { ports }), 'a range']]) {
    assert.deepEqual(checkCModel({ path: 't.vhd', lang: 'vhdl', top: 't', text }), { status: 'pass' }, what);
  }
});

test('#11206 translated to Verilog: GHDL\'s values, no warnings', () => {
  const t = translateSource(entity(consts), { path: 't.vhd', to: 'verilog' });
  assert.deepEqual(t.errors, []);
  const r = run([{ path: 't.v', lang: 'verilog', text: t.text }], ALL, consts.length);
  checkRows(r.rows, ROWS, ALL, 'translated');
});

// the integers of ports, and the results inside other expressions: the VHDL and the Verilog it is translated to
test('#11206 translated to Verilog: integers that are no constants, results compared, resized and added', () => {
  const ports = '; n : in natural range 0 to 300; i : in integer range -300 to 300', bits = 8;
  const vars = OPS.map(o => [TEXT[o.op].replace('#', o.s ? 'i' : 'n'), o.s]);
  const src = entity(vars, { ports }), t = translateSource(src, { path: 't.vhd', to: 'verilog' });
  assert.deepEqual(t.errors, []);
  const inputs = [...new Set([...NAT, ...INT])].flatMap(by => ALL.map(v => ({ ...v, n: Math.abs(by), i: by, by })));
  const of = path => run([path], inputs.map(({ by, ...v }) => v), vars.length);
  const v = of({ path: 't.v', lang: 'verilog', text: t.text });
  const wrong = [];
  inputs.forEach((x, k) => OPS.forEach((o, j) => {
    const at = o.s ? Number(BigInt.asIntN(4, BigInt(x.e))) : x.e, want = ROWS.find(r => r.op === o.op && r.by === x.by)?.vals.get(at);
    if (want !== undefined && v.rows[k][j] !== bin(want)) wrong.push(`${vars[j][0]}, ${at}, ${x.by}: ${v.rows[k][j]}, not ${bin(want)}`);
  }));
  assert.deepEqual(wrong.slice(0, 12), [], `${wrong.length} wrong`);
  // in an expression: resized to 8 bits, compared with the table's value, added to itself
  for (const op of OPS) {
    for (const by of [5, 9, 16, 300, -9, -16]) {
      const row = ROWS.find(r => r.op === op.op && r.by === by);
      if (!row) continue;
      const x = `(${TEXT[op.op].replace('#', literal(by))})`, T = op.s ? 'signed' : 'unsigned', vec = op.s ? 'g' : 'e';
      const text = `${head}entity t is
  port (${vec} : in ${T}(3 downto 0); y0, y1 : out ${T}(${bits - 1} downto 0); y2 : out std_logic);
end entity;
architecture rtl of t is
begin
  y0 <= resize(${x}, ${bits});
  y1 <= resize(${x} + ${x}, ${bits});
  y2 <= '1' when ${x} > 2 else '0';
end architecture;
`, w = translateSource(text, { path: 't.vhd', to: 'verilog' }), given = [...row.vals.keys()].map(k => ({ [vec]: k }));
      assert.deepEqual(w.errors, []);
      const wide = (v, n) => BigInt.asUintN(n, BigInt(v)).toString(2).padStart(n, '0'), four = v => Number(op.s ? BigInt.asIntN(4, BigInt(v)) : BigInt.asUintN(4, BigInt(v)));
      const want = [...row.vals.values()].map(v => [wide(v, bits), wide(four(2 * v), bits), v > 2 ? '1' : '0']);
      assert.deepEqual(run([{ path: 't.vhd', lang: 'vhdl', text }], given, 3), { rows: want, warnings: [], log: [] }, `${x}, simulated`);
      assert.deepEqual(run([{ path: 't.v', lang: 'verilog', text: w.text }], given, 3), { rows: want, warnings: [], log: [] }, `${x}: ${w.text.match(/assign.*/g)?.join(' ')}`);
    }
  }
});

test("#11206 the issue's own: a vector of 2 bits, to_integer as the divisor, 256; an integer that fits and 0 as they were", () => {
  const of = (expr, w, v) => {
    const text = `${head}entity t is
  port (a : in unsigned(7 downto 0); b : in unsigned(8 downto 0); y0 : out unsigned(${w - 1} downto 0));
end entity;
architecture rtl of t is
begin
  y0 <= ${expr};
end architecture;
`;
    const r = run([{ path: 't.vhd', lang: 'vhdl', text }], [v], 1);
    assert.deepEqual([r.warnings, r.log], [[], []], expr);
    return r.rows[0][0];
  };
  assert.equal(of('a(1 downto 0) mod 5', 2, { a: 1 }), '01');
  assert.equal(of('a / 300', 8, { a: 79 }), '00000000');
  assert.equal(of('a mod 256', 8, { a: 200 }), '11001000');
  assert.equal(of('a rem to_integer(b)', 8, { a: 200, b: 256 }), '11001000');
  assert.equal(of('a / to_integer(b)', 8, { a: 200, b: 7 }), '00011100');
  assert.equal(of('a mod 7', 8, { a: 200 }), '00000100');
  // (measured with ISE 14.7's XST too, xc3s500e: a mod 256 and a rem 512 are a, a / 256 is 0, a mod 16 a's low bits, as here; it
  // refuses a / 300, whose divisor is no power of 2)
  for (const x of [0, 1, 15, 16, 79, 200, 255]) {
    const bits = n => n.toString(2).padStart(8, '0');
    assert.deepEqual(['a mod 256', 'a rem 512', 'a / 256', 'a mod 16'].map(e => of(e, 8, { a: x })), [x, x, 0, x % 16].map(bits), `a = ${x}`);
  }
  // (divided by 0: x, as two vectors)
  assert.equal(of('a mod to_integer(b)', 8, { a: 200, b: 0 }), 'xxxxxxxx');
  assert.equal(of('300 / a', 8, { a: 0 }), 'xxxxxxxx');
});

// Of a signed vector XST does not give the package's values where the result does not fit: -128 / 128 is -1 there and s mod 256 is s.
// Silinx gives numeric_std's, as GHDL (VHDL-93 and 2008): 0, the integer longer than the vector, and s's own bits but the sign.
test("#11206 signed, 8 bits, by 128 and 256: numeric_std's values", async () => {
  const text = `${head}entity t is
  port (s : in signed(7 downto 0); y0, y1, y2 : out signed(7 downto 0));
end entity;
architecture rtl of t is
begin
  y0 <= s / 128;
  y1 <= s mod 256;
  y2 <= s rem 256;
end architecture;
`, src = [{ path: 't.vhd', lang: 'vhdl', text }], GHDL = [[-128, 0, 0, -128], [-127, 0, 1, -127], [-1, 0, 127, -1], [1, 0, 1, 1], [127, 0, 127, 127]];
  const r = run(src, GHDL.map(([s]) => ({ s })), 3);
  assert.deepEqual(r, { rows: GHDL.map(([, ...v]) => v.map(x => BigInt.asUintN(8, BigInt(x)).toString(2).padStart(8, '0'))), warnings: [], log: [] });
  assert.deepEqual((await diffCycles(src, 't', { cycles: 5, inputs: k => ({ s: BigInt.asUintN(8, BigInt(GHDL[k][0])) }) })).mismatches, []);
});
