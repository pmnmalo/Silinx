// A Spartan-3E netlist of more values than one call takes as arguments (#10352): Map lowered it with Math.max(...bits), a
// value per net bit of every pin, and stopped with "Maximum call stack size exceeded"; and what is said of a design the
// device has no room for. The netlists are made here: a shift register whose every stage is a LUT4 and a flip-flop.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { main } from '../src/cli.js';
import { highestBit } from '../src/fpga/netlist.js';
import { nextpnrNetlist, noRoom, noRoomMessage } from '../src/open-flow-nextpnr.js';

const IO = { I: 'input', O: 'output' }, LUT = { I0: 'input', I1: 'input', I2: 'input', I3: 'input', O: 'output' };
const FF = { C: 'input', CE: 'input', D: 'input', Q: 'output' };
const cell = (type, port_directions, connections, parameters = {}) => ({ type, parameters, attributes: {}, port_directions, connections });

/** n stages: stage i's LUT4 drives net 8 + 2i, its flip-flop 9 + 2i. ownEnable: each flip-flop enabled by another's output, so
 *  no two share a slice. */
function shift(n, { ownEnable = false } = {}) {
  const q = i => (i < 0 ? 6 : 9 + 2 * i), cells = {}, netnames = {};
  const ports = { clk: { direction: 'input', bits: [2] }, d: { direction: 'input', bits: [5] }, q: { direction: 'output', bits: [7] } };
  cells.clkin = cell('IBUFG', IO, { I: [2], O: [3] });
  cells.clkbuf = cell('BUFG', IO, { I: [3], O: [4] });
  cells.din = cell('IBUF', IO, { I: [5], O: [6] });
  cells.qout = cell('OBUF', IO, { I: [q(n - 1)], O: [7] });
  for (let i = 0; i < n; i++) {
    cells[`l${i}`] = cell('LUT4', LUT, { I0: [q(i - 1)], I1: [q(i - 2)], I2: [q(i - 3)], I3: [q(i - 4)], O: [8 + 2 * i] }, { INIT: '0110100110010110' });
    cells[`f${i}`] = cell('FDE', FF, { C: [4], CE: [ownEnable ? q((i + (n >> 1)) % n) : '1'], D: [8 + 2 * i], Q: [q(i)] }, { INIT: '0' });
    netnames[`d${i}`] = { bits: [8 + 2 * i], attributes: {} };
    netnames[`q${i}`] = { bits: [q(i)], attributes: {} };
  }
  return { modules: { shift: { attributes: { top: '1' }, ports, cells, netnames } } };
}
const valuesOf = m => [...Object.values(m.ports).map(p => p.bits), ...Object.values(m.netnames).map(n => n.bits),
  ...Object.values(m.cells).flatMap(c => Object.values(c.connections))].flat();

async function build(json, part) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-large-')), file = path.join(dir, 'shift.json'), out = [], err = [];
  fs.writeFileSync(file, JSON.stringify(json));
  const code = await main(['build', file, '--top', 'shift', '--part', part, '--out-dir', dir], { out: l => out.push(l), err: l => err.push(l) });
  fs.rmSync(dir, { recursive: true, force: true });
  return { code, out, err };
}

test('#10352 a netlist of 220,000 net bits is lowered, its new nets numbered from the highest', () => {
  const json = shift(20000), m = json.modules.shift, before = valuesOf(m).filter(b => typeof b === 'number');
  assert.ok(before.length > 200000, String(before.length));
  assert.throws(() => Math.max(...before), RangeError);   // (what one call does not take)
  assert.equal(before.reduce((a, b) => Math.max(a, b), 0), 40007);
  // (a RAM64X1S, whose lowering makes four nets)
  const dirs = { A0: 'input', A1: 'input', A2: 'input', A3: 'input', A4: 'input', A5: 'input', D: 'input', WE: 'input', WCLK: 'input', O: 'output' };
  m.cells.ram = cell('RAM64X1S', dirs, { A0: [9], A1: [11], A2: [13], A3: [15], A4: [17], A5: [19], D: [21], WE: [23], WCLK: [4], O: [40010] });
  const { json: made, problems } = nextpnrNetlist(JSON.stringify(json), 'shift', null);
  assert.deepEqual(problems, []);
  const out = Object.values(made.modules)[0];
  assert.deepEqual(['ram_we0', 'ram_we1', 'ram_o0', 'ram_o1'].map(n => out.netnames[n].bits), [[40011], [40012], [40013], [40014]]);
  assert.equal(Object.keys(out.cells).length, 40004 + 5);
});

test('highestBit: the ports, the cells, the net names, each alone; constants are no nets', () => {
  assert.equal(highestBit({}), 0);
  assert.equal(highestBit({ ports: { a: { bits: [2, '1', 9] } } }), 9);
  assert.equal(highestBit({ cells: { c: { connections: { A: ['x', 12], Y: [3] } }, empty: {} } }), 12);
  assert.equal(highestBit({ netnames: { n: { bits: ['0', 7] } }, ports: { a: { bits: [4] } } }), 7);
  assert.equal(highestBit({ ports: { a: { bits: ['0', '1', 'x', 'z'] } } }), 0);
});

test('#10352 more LUTs than the XC3S1200E has: said at Map, with both numbers', { timeout: 120000 }, async () => {
  const { code, out, err } = await build(shift(18000), 'xc3s1200e-fg320-4');
  assert.equal(code, 1);
  assert.deepEqual(out.filter(l => /warning/i.test(l)), []);
  assert.ok(out.includes('  Number of 4 input LUTs: 18000 out of 17344 104%'), out.join('\n'));
  assert.equal(out.at(-1), 'Choose a larger device (Design Properties).');
  assert.deepEqual(err, ['ERROR:Silinx - 18000 LUTs needed, the XC3S1200E has 17344', 'silinx-fpga: 18000 LUTs needed, the XC3S1200E has 17344']);
});

test('#10352 enough LUTs and too few slices: no room in the device, not only nextpnr\'s words', { timeout: 300000 }, async () => {
  const { code, out, err } = await build(shift(1000, { ownEnable: true }), 'xc3s100e-cp132-4');
  const said = 'no room for the design in the XC3S100E: 1000 LUTs and 1000 flip-flops (its 960 slices have 1920 of each; flip-flops of different clocks, enables or resets take different slices)';
  assert.equal(code, 1);
  assert.deepEqual(out.filter(l => /warning/i.test(l)), []);
  assert.deepEqual(err, [`ERROR:Silinx - ${said}`, `silinx-fpga: ${said}`]);
  // (nextpnr's own error below it)
  assert.match(out.at(-2), /^ {2}ERROR: Unable to find legal placement for cell '.*' of type '(LUT4|FF)'/, out.join('\n'));
  assert.equal(out.at(-1), 'Choose a larger device (Design Properties).');
});

test('noRoom: nextpnr\'s words for a device full of logic, not those for an I/O or a wire', () => {
  for (const l of ['ERROR: Failed to expand region (0, 0) |_> (52, 69) of 18000 LUT4s', "ERROR: Unable to find legal placement for cell 'a b' of type 'FF' after 9 attempts, check constraints and utilisation.",
    'ERROR: Unable to find legal placement for all cells, design is probably at utilisation limit.', "ERROR: Unable to place cell 'l1', no BELs remaining to implement cell type 'LUT4'"]) assert.equal(noRoom(['Info: x', l]), true, l);
  for (const l of ["ERROR: Unable to place cell 'p', no BELs remaining to implement cell type 'IOB'", 'ERROR: Failed to find a route for arc 0 of net n.', 'Info: Failed to expand region (0, 0) |_> (1, 1) of 2 LUT4s']) assert.equal(noRoom([l]), false, l);
  assert.equal(noRoom([]), false);
  assert.match(noRoomMessage('xc3s500e', { luts: 1, ffs: 2 }, 4656), /^no room for the design in the XC3S500E: 1 LUTs and 2 flip-flops \(its 4656 slices have 9312 of each;/);
});
