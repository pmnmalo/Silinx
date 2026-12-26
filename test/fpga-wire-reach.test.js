// What a wire's delay takes from how far the path goes along it (#11024): a hex across a block RAM or DCM column, or turning at
// the die's edge, and a long line, against ISE's delays of connections of designs the figures were not fitted on
// (packages/silinx-fpga/test/fixtures/fpga/trce/README.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { SPEED_4, WIRE, netTree, pathDelay, treePath } from '../packages/silinx-fpga/src/fpga/timing.js';
import { reachDelay } from '../packages/silinx-fpga/src/fpga/timing-reach.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';

const CONNS = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('../packages/silinx-fpga/test/fixtures/fpga/trce/wire-reach.json.gz', import.meta.url))));
const FLAT = { ...SPEED_4, reach: undefined };
const rms = a => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);

/** A connection's delay from its PIPs, source first. */
function delay(conn, model) {
  const device = loadDeviceCache(conn.part), nodes = conn.pips.map(([tile, from, to]) => { const t = device.tile(tile); return device.pipNodes(t, device.findPip(t, from, to)); });
  // (a long line's PIP may be written from either end: the first PIP's, the one its next does not have)
  const [a, b] = nodes[0], source = nodes.length > 1 && nodes[1].includes(a) ? b : a, end = nodes.at(-1);
  const tree = netTree(conn.pips.map(([tile, from, to]) => ({ tile, from, to })), [source], device);
  return pathDelay(treePath(tree, end.find(n => !tree.children.has(n))), tree, device, model);
}

test('#11024 connections of designs not fitted on, by ISE: nearer with what their wires cross, on each die and for each kind', () => {
  assert.equal(CONNS.length, 161);
  const err = CONNS.map(c => ({ ...c, flat: delay(c, FLAT) - c.ise, e: delay(c, SPEED_4) - c.ise }));
  for (const of of ['part', 'kind']) {
    for (const v of new Set(err.map(c => c[of]))) {
      const g = err.filter(c => c[of] === v);
      assert.ok(rms(g.map(c => c.e)) < rms(g.map(c => c.flat)), `${v}: ${rms(g.map(c => c.e))} against ${rms(g.map(c => c.flat))} without`);
    }
  }
  const off = k => err.filter(c => Math.abs(c[k]) > 0.3).length;
  assert.ok(off('e') < off('flat') && rms(err.map(c => c.e)) < 0.1, `${off('e')} over 0.3 ns, ${off('flat')} without; rms ${rms(err.map(c => c.e))}`);
  // it only adds: no connection, so no period, is shorter for it
  for (const c of err) assert.ok(c.e >= c.flat, `${c.design} ${c.part}`);
});

test('#11024 what is added, by hand: a block RAM column, the DCMs\', both, a turn, a long line\'s tiles; nothing for the clock spine nor an ordinary hex', () => {
  // a row of tiles: columns 0 to 29, a block RAM at 8, a DCM at 20, the spine at 14; one more row 5 below
  const tileNames = [], tileCol = [], tileRow = [];
  for (const r of [0, 5]) for (let c = 0; c < 30; c++) { tileNames.push(c === 8 ? `EMPTY_BRAM_X${c}Y${r}` : c === 20 ? `DCM_TERM_X${c}Y${r}` : c === 14 ? `GCLKV_X${c}Y${r}` : `CLB_X${c}Y${r}`); tileCol.push(c); tileRow.push(r); }
  const R = SPEED_4.reach, at = (c, r = 0) => (r ? 30 : 0) + c;
  const device = { tileNames, tileCol, tileRow }, added = (cls, from, to) => reachDelay(cls, from, to, device, R);
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} against ${b}`);
  near(added(WIRE.HEX, at(1), at(7)), 0, 'a hex of 6 columns');
  near(added(WIRE.HEX, at(11), at(18)), 0, 'across the spine');
  near(added(WIRE.HEX, at(12), at(4)), R.hexBram, 'a block RAM column, westwards');
  near(added(WIRE.HEX, at(8), at(14)), 0, 'from the block RAM\'s own column');
  near(added(WIRE.HEX, at(16), at(26)), R.hexDcm, 'the DCMs\'');
  near(added(WIRE.HEX, at(7), at(21)), R.hexBram + R.hexDcm, 'both');
  near(added(WIRE.HEX, at(0), at(6, 5)), R.hexTurn, 'a turn');
  near(added(WIRE.LONG, at(1), at(25, 5)), R.longTile * 29, 'a long line');
  near(added(WIRE.DOUBLE, at(7), at(9)), 0, 'a double');
});
