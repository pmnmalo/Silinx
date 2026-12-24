// The 7-series parts on another part's die (#4692, src/fpga/xc7/die.js): the XC7Z007S on the XC7Z010's databases: which it
// takes, its own name and ID code in them, its .bit the XC7Z010's but for those, and its fewer block RAMs and DSPs held to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { xc7DieOf, xc7DbPart, xc7PartsOn, xc7DbAs } from '../src/fpga/xc7/die.js';
import { loadBitDbXc7, xc7Parts } from '../src/fpga/xc7/bitdb-node.js';
import { fasmToFrames } from '../src/fpga/xc7/frames.js';
import { bitstreamXc7 } from '../src/fpga/xc7/bitstream.js';
import { xc7OverDie, xc7PlacedUtilization } from '../src/open-flow-xc7.js';

test('#4692 a part\'s die: the XC7Z007S\'s the XC7Z010\'s, by its part or its device; any other its own', () => {
  assert.deepEqual(xc7DieOf('xc7z007sclg400-1'), { die: 'xc7z010', idcode: 0x03723093, blockRams: 50, dsps: 66 });
  for (const p of ['xc7z007s', 'XC7Z007SCLG400-1', 'xc7z007sclg225-2']) assert.equal(xc7DieOf(p)?.die, 'xc7z010', p);
  for (const p of ['xc7z010clg400-1', 'xc7z020clg400-1', 'xc7a35tcpg236-1', 'xc7s50csga324-1', 'xc7z012sclg485-1', '', null, undefined]) assert.equal(xc7DieOf(p), null, String(p));
  assert.deepEqual(['xc7z007sclg400-1', 'xc7z007sclg225-2', 'xc7z007s', 'xc7z010clg400-1', 'xc7a35tcpg236-1'].map(xc7DbPart),
    ['xc7z010clg400-1', 'xc7z010clg225-2', 'xc7z010', 'xc7z010clg400-1', 'xc7a35tcpg236-1']);
});

test('#4692 the parts of a list of databases: the XC7Z007S beside each of the XC7Z010\'s, none without', () => {
  assert.deepEqual(xc7PartsOn(['xc7z020clg400-1', 'xc7z010clg400-1']), ['xc7z007sclg400-1', 'xc7z010clg400-1', 'xc7z020clg400-1']);
  assert.deepEqual(xc7PartsOn(['xc7a35tcpg236-1']), ['xc7a35tcpg236-1']);
  assert.deepEqual(xc7PartsOn([]), []);
  assert.ok(xc7Parts().includes('xc7z007sclg400-1'));
});

test('#4692 its bit database: the XC7Z010\'s under its own name and ID code, the XC7Z010\'s left as it was', () => {
  const raw = { part: 'xc7z010clg400-1', idcode: 0x3722093, tiles: {} };
  assert.deepEqual(xc7DbAs(raw, 'xc7z007sclg400-1'), { part: 'xc7z007sclg400-1', idcode: 0x3723093, tiles: {} });
  assert.equal(raw.idcode, 0x3722093);
  assert.equal(xc7DbAs(raw, 'xc7z010clg400-1'), raw);
  const a = loadBitDbXc7('xc7z007sclg400-1'), b = loadBitDbXc7('xc7z010clg400-1');
  assert.deepEqual([a.part, a.idcode, b.part, b.idcode], ['xc7z007sclg400-1', 0x3723093, 'xc7z010clg400-1', 0x3722093]);
  assert.deepEqual([a.pins, a.regions], [b.pins, b.regions]);
  assert.throws(() => loadBitDbXc7('xc7z007sclg225-1'), /xc7z007sclg225-1/);   // (the XC7Z010's CLG225 has none)
});

test('#4692 its .bit: the XC7Z010\'s length, U-Boot\'s 16,669,920 bits, its configuration the same but the ID code and its check', () => {
  const bitOf = part => { const db = loadBitDbXc7(part); return bitstreamXc7(fasmToFrames(db, '').frames, db, { now: new Date(0) }); };
  // (the configuration data, after the header's field e and its length)
  const data = bytes => { let k = 13; while (bytes[k] !== 0x65) k += 3 + ((bytes[k + 1] << 8) | bytes[k + 2]); return bytes.subarray(k + 5); };
  const a = data(bitOf('xc7z007sclg400-1')), b = data(bitOf('xc7z010clg400-1'));
  assert.deepEqual([a.length * 8, b.length * 8], [16669920, 16669920]);
  const word = (x, i) => ((x[i] << 24) | (x[i + 1] << 16) | (x[i + 2] << 8) | x[i + 3]) >>> 0;
  const differ = [];
  for (let i = 0; i < a.length; i += 4) if (word(a, i) !== word(b, i)) differ.push([word(a, i), word(b, i)]);
  assert.deepEqual(differ[0], [0x3723093, 0x3722093]);
  assert.ok(differ.length <= 3, `${differ.length} words differ: the ID code and the CRCs after it`);
});

test('#4692 what a design takes more of than the XC7Z007S has: its 50 block RAMs (two halves one) and its 66 DSPs; the XC7Z010\'s own not held here', () => {
  const netlist = cells => JSON.stringify({ modules: { top: { cells: Object.fromEntries(Object.entries(cells).flatMap(([type, n]) => Array.from({ length: n }, (_, i) => [`${type}${i}`, { type }]))) } } });
  const over = (cells, part = 'xc7z007sclg400-1') => xc7OverDie(netlist(cells), 'top', part);
  assert.deepEqual(over({ RAMB36E1: 50, DSP48E1: 66 }), []);
  assert.deepEqual(over({ RAMB36E1: 40, RAMB18E1: 20 }), []);
  assert.deepEqual(over({ RAMB36E1: 40, RAMB18E1: 21 }), ['51 block RAMs of 50']);
  assert.deepEqual(over({ RAMB36E1: 55, DSP48E1: 67 }), ['55 block RAMs of 50', '67 DSPs of 66']);
  assert.deepEqual(over({ RAMB36E1: 55, DSP48E1: 67 }, 'xc7z010clg400-1'), []);
  assert.deepEqual(xc7OverDie(JSON.stringify({ modules: {} }), 'top', 'xc7z007sclg400-1'), []);
});

test('#4692 its placed utilization: of its own block RAMs and DSPs, not the die\'s', () => {
  const util = (name, used, total) => ({ name, used, total });
  const report = { utilization: { RAMB18E1_RAMB18E1: { available: 120, used: 1 }, RAMB36E1_RAMB36E1: { available: 60, used: 2 }, DSP48E1_DSP48E1: { available: 80, used: 3 } } };
  const byName = own => Object.fromEntries(xc7PlacedUtilization(report, [], util, null, own).map(u => [u.name, [u.used, u.total]]));
  assert.deepEqual(byName(xc7DieOf('xc7z007sclg400-1')), { DSPs: [3, 66], RAMB18: [1, 100], RAMB36: [2, 50] });
  assert.deepEqual(byName(null), { DSPs: [3, 80], RAMB18: [1, 120], RAMB36: [2, 60] });
});
