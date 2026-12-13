// A circuit part's datasheet (core/part-datasheet.js, #8289): a gate IC's pins, function and truth table (against the
// gate's own Boolean function, independently computed), an open-collector, a three-state, a sequential IC's pins by
// their names, a part that is no IC, an FPGA board's chip with Show inside's wiring and its family's datasheet, a
// microcontroller board's, an unknown part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partDatasheet, gateTable, datasheetLines } from '../core/part-datasheet.js';
import { partDef, PARTS } from '../core/circuit-parts.js';
import { chipWiring } from '../core/board-chip-wiring.js';

test('7400: its package, its pins\' functions, its logic, its NAND truth table, TTL levels', () => {
  const s = partDatasheet('7400');
  assert.equal(s.title, 'Quad 2-input NAND');
  assert.equal(s.kind, 'Integrated circuit');
  assert.equal(s.chip, 'SN74LS00');
  assert.equal(s.package, 'DIP-14');
  assert.deepEqual(s.pins.slice(0, 3), [{ n: 1, name: '1A', role: 'input', function: 'Input of gate 1' }, { n: 2, name: '1B', role: 'input', function: 'Input of gate 1' },
    { n: 3, name: '1Y', role: 'output', function: 'Output of gate 1' }]);
  assert.deepEqual(s.pins[6], { n: 7, name: 'GND', role: 'supply GND' });
  assert.equal(s.logic[0], '1Y = NAND(1A, 1B)');
  assert.deepEqual(s.table, { gate: 1, cols: ['1A', '1B'], out: '1Y', rows: [{ in: [0, 0], out: 1 }, { in: [0, 1], out: 1 }, { in: [1, 0], out: 1 }, { in: [1, 1], out: 0 }] });
  assert.deepEqual(s.electrical, ['Supply pins: VCC 14, GND 7', 'Supply VCC 5 V ± 5 %', 'Input levels: VIH ≥ 2.0 V (a 1), VIL ≤ 0.8 V (a 0)', 'Output levels: VOH ≥ 2.7 V, VOL ≤ 0.5 V',
    `Typical propagation delay: ${partDef('7400').tpd} ns`, 'An input left open reads 1']);
  assert.deepEqual(s.links, []);
  assert.equal(s.board, undefined);
});

test('every gate IC\'s truth table matches its gate\'s function, row by row', () => {
  const ref = { and: (v) => v.every((x) => x), or: (v) => v.some((x) => x), nand: (v) => !v.every((x) => x), nor: (v) => !v.some((x) => x),
    xor: (v) => v.reduce((a, x) => a ^ x, 0) === 1, xnor: (v) => v.reduce((a, x) => a ^ x, 0) === 0, not: (v) => !v[0], buf: (v) => !!v[0] };
  let n = 0;
  for (const d of Object.values(PARTS)) {
    const g = d.gates?.[0];
    if (!g || !ref[g.fn] || g.ins.length > 8) continue;   // (a 13-input NAND's table: none)
    const t = gateTable(d);
    assert.equal(t.rows.length, 2 ** g.ins.length, d.type);
    for (const r of t.rows) assert.equal(r.out, ref[g.fn](r.in) ? 1 : 0, `${d.type} ${r.in}`);
    n++;
  }
  assert.ok(n > 20, `${n} gate ICs`);
});

test('a 4000 CMOS gate: its levels; an open-collector buffer: its outputs', () => {
  assert.ok(partDatasheet('4001').electrical.includes('Supply VDD 3 V to 15 V (5 V on this bench)'));
  const s = partDatasheet('7407');
  assert.equal(s.pins[1].role, 'open-collector output');
  assert.ok(s.electrical.includes('Outputs: open collector (a pull-up resistor gives their 1)'));
});

test('7474: its pins\' functions by their names, its function a line', () => {
  const s = partDatasheet('7474');
  const fn = Object.fromEntries(s.pins.map((p) => [p.name, p.function]));
  assert.equal(fn['1CLK'], 'Clock');
  assert.equal(fn['1D'], 'Data input');
  assert.equal(fn['1Q'], 'Output');
  assert.equal(fn['1Q̅'], 'Output (active low)');
  assert.equal(fn['1CLR̅'], 'Clear input (active low)');
  assert.equal(fn['1PRE̅'], 'Preset input (active low)');
  assert.equal(s.table, undefined);
  assert.deepEqual(s.logic, ['Dual D flip-flop, preset and clear (rising edge): simulated by its model, in Try it and in the circuit\'s HDL.']);
});

test('an LED: what it is, no IC\'s data', () => {
  const s = partDatasheet('led');
  assert.equal(s.kind, 'Output');
  assert.match(s.about, /^Lights while its anode A is at 1/);
  assert.equal(s.chip, undefined);
  assert.deepEqual(s.electrical, []);
  assert.deepEqual(s.pins.map((p) => p.name), ['A', 'K']);
});

test('a Basys2: its chip, Show inside\'s wiring, its family\'s datasheet', () => {
  const s = partDatasheet('fpga-basys2'), w = chipWiring(partDef('fpga-basys2'));
  assert.equal(s.kind, 'Board');
  assert.equal(s.board.device, 'XC3S250E');
  assert.equal(s.board.package, 'CP132');
  assert.equal(s.board.datasheet, 'DS312');
  assert.equal(s.board.wiring.length, w.io.length);
  assert.deepEqual(s.board.wiring.find((x) => x.to === 'JA1'), { pin: 'B2', to: 'JA1', dir: 'inout', header: true });
  assert.ok(s.board.wiring.some((x) => !x.header && x.to.startsWith('LED')));
  assert.equal(s.links.length, 1);
  assert.match(s.links[0].text, /datasheet DS312$/);
  const text = datasheetLines(s).join('\n');
  assert.match(text, /^Its chip: XC3S250E CP132 \(.*\), its pins wired to the board \(Show inside\):$/m);
});

test('an Arduino Uno: its microcontroller\'s wiring', () => {
  const s = partDatasheet('arduino-uno');
  assert.match(s.board.device, /ATmega328P/i);
  assert.ok(s.board.wiring.length > 10);
  assert.equal(s.board.datasheet, undefined);
});

test('an unknown part: null; the text\'s sections', () => {
  assert.equal(partDatasheet('no-such-part'), null);
  const l = datasheetLines(partDatasheet('7400'));
  assert.equal(l[0], 'Part Info: Quad 2-input NAND (7400)   Kind: Integrated circuit');
  for (const h of ['Pins:', 'Function:', 'Truth table (gate 1):', 'Supply and electrical:']) assert.ok(l.includes(h), h);
  assert.ok(l.includes('  0   0   |  1'));
});

test('74161: its function table, core/ic-tables.js\'s, in the datasheet and its text', () => {
  const s = partDatasheet('74161');
  assert.deepEqual(s.functionTable.cols, ['CLR̅', 'LOAD̅', 'ENP', 'ENT', 'CLK', 'A–D']);
  assert.deepEqual(s.functionTable.rows[2], ['1', '1', '1', '1', '↑', 'X', 'count up']);
  assert.equal(s.table, undefined);
  const l = datasheetLines(s);
  assert.ok(l.includes('Function table:'));
  assert.ok(l.some((x) => /^ {2}1 +1 +1 +1 +↑ +X +\| +count up$/.test(x)), 'its count row');
  assert.equal(partDatasheet('7400').functionTable, undefined);
  assert.equal(partDatasheet('7474').functionTable.section, 'each flip-flop (1, 2)');
});
