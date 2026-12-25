// The Spartan-6's tri-state and bidirectional pins (#10755): the way to a pad's T, from the fabric through its I/O logic
// tile's OLOGIC2 (T1 -> TQ) to the pad, its bits ISE's (research/s6/ana-tristate6.mjs, from ISE's bitstreams of tri-state
// outputs on every pad), known on every pad of every part; and the routing check with two nets through one OLOGIC2, the
// pad's data (D1 -> OQ) and its enable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { knownPipS6, predictDesign } from '../packages/silinx-fpga/src/fpga/s6/bitgen.js';
import { gridRegion } from '../packages/silinx-fpga/src/fpga/s6/bitgen-regions.js';
import { bitFormat6 } from '../packages/silinx-fpga/src/fpga/s6/bitstream.js';
import { unknownPipsS6 } from '../packages/silinx-fpga/src/fpga/s6/nextpnr-export.js';
import { checkRoutingS6 } from '../packages/silinx-fpga/src/fpga/s6/route-check.js';
import { s6Device } from './s6-lib.mjs';

const PARTS = ['xc6slx9csg324-3', 'xc6slx9tqg144-3', 'xc6slx16csg324-3', 'xc6slx45csg324-3'];
// T1 -> TQ of the tile's two OLOGIC2s, the same on every side of the die
const BITS = { T1_OLOGIC_SITE: ['27,44', '28,41'], T1_OLOGIC_SITE_S: ['27,62', '28,22'] };

// a pad's way to its pin back from the pin to the switch box's wire: [{ k, i, tile, from, dir, to }], the fabric's end first
function wayTo(device, pad, pin) {
  const into = device.into ??= (() => {
    const m = new Map();
    for (let n = 0; n < device.nodeStart.length - 1; n++) device.forEachPip(n, (to, k, i) => { if (/^[BTLR]IO[BI]/.test(device.tileNames[k])) m.set(to, [...(m.get(to) ?? []), [n, k, i]]); });
    return m;
  })();
  const way = [];
  for (let node = device.sitePinNode(pad, pin); !way.length || !/LOGICINB/.test(way[0].from);) {
    const next = into.get(node).map(([n, k, i]) => ({ n, k, i, tile: device.tileNames[k], ...device.pip(k, i) })).find(p => !/MCB|IODELAY|OLOGIC_SITE.*OLOGIC_SITE/.test(`${p.from} ${p.to}`) || /^(T1|D1)_/.test(p.from));
    way.unshift(next);
    node = next.n;
  }
  return way;
}

test('the way to every bonded pad\'s T is known on every part, with ISE\'s two bits a pad, and in nextpnr\'s chip database', () => {
  const pads = {};
  for (const part of PARTS) {
    const { device } = s6Device(part), db = loadBitDbS6(part), known = knownPipS6(device, db), left = unknownPipsS6(device, db).pips;
    for (const pad of Object.keys(db.iob.pads)) {
      const way = wayTo(device, pad, 'T');
      assert.equal(way.length, 4, `${part} ${pad}`);
      for (const p of way) {
        assert.ok(known(p.k, p.i), `${part} ${pad}: ${p.tile} ${p.from} -> ${p.to}`);
        assert.ok(!left[p.tile]?.includes(p.i), `${part} ${pad}: ${p.tile} ${p.from} -> ${p.to} left out`);
        assert.deepEqual(db.other.pips[`${p.tile.replace(/_X\d+Y\d+$/, '')} ${p.from} ${p.dir} ${p.to}`], BITS[p.from] ?? [], `${part} ${pad}: ${p.from} -> ${p.to}`);
      }
      pads[part] = (pads[part] ?? 0) + 1;
    }
  }
  assert.deepEqual(pads, { 'xc6slx9csg324-3': 200, 'xc6slx9tqg144-3': 102, 'xc6slx16csg324-3': 232, 'xc6slx45csg324-3': 218 });
});

// a design of two pads of one I/O tile, their data and enables on their ways
function twoPads(part) {
  const { device } = s6Device(part), db = loadBitDbS6(part), byTile = {};
  for (const pad of Object.keys(db.iob.pads)) { const t = wayTo(device, pad, 'T'); (byTile[t[1].tile] ??= []).push({ pad, T: t, O: wayTo(device, pad, 'O') }); }
  const [tile, two] = Object.entries(byTile).find(([, x]) => x.length === 2);
  const at = pip => device.tileSites[device.tile(tile)].map(([n]) => n).filter(n => /^OLOGIC/.test(n)).find(n => device.sitePinNode(n, pip.from.slice(0, 2)) === device.node(tile, pip.from));
  const cfg = (name, value) => ({ attr: '_ROUTETHROUGH', name, value });
  const insts = two.map(p => ({ name: `rt_${p.pad}`, type: 'OLOGIC2', placed: true, tile, site: at(p.T[1]), cfg: [cfg('D1', 'OQ'), cfg('T1', 'TQ')] }));
  const net = (p, pin) => ({ name: `${pin}_${p.pad}`, type: '', outpins: [], inpins: [], pips: p[pin] });
  return { device, db, tile, two, design: { part, insts, nets: two.flatMap(p => [net(p, 'O'), net(p, 'T')]) } };
}

test('a tri-state pad\'s bits: its enable\'s two and its data\'s three, none unknown', () => {
  const { device, db, tile, two, design } = twoPads('xc6slx16csg324-3'), dev = bitFormat6('xc6slx16csg324-3');
  const [c, b] = gridRegion(device, dev, tile);
  const of = nets => { const r = predictDesign({ ...design, insts: [], nets }, device, dev, db); assert.deepEqual([...r.unknown.keys()], []); return [...r.bits].map(x => x.split(',').map(Number)).map(([f, k]) => `${f - c},${k - b}`).sort(); };
  for (const [j, p] of two.entries()) {
    const [data, enable] = design.nets.slice(2 * j, 2 * j + 2);
    assert.deepEqual(of([enable]), BITS[p.T[1].from]);
    assert.equal(of([data]).length, 3);
    assert.equal(of([data, enable]).length, 5);
  }
});

test('the routing check: a pad\'s data and its enable are two nets through one OLOGIC2, two nets one way through it an error', () => {
  const { device, design } = twoPads('xc6slx16csg324-3');
  const through = d => checkRoutingS6(d, device).problems.filter(p => /route-through|configured for/.test(p));
  assert.deepEqual(through(design), []);
  const [, enable] = design.nets, twice = { ...design, nets: [...design.nets, { ...enable, name: 'other' }] };
  assert.deepEqual(through(twice), [`${design.insts[0].site}: the route-throughs of ${enable.name} and other`]);
  const plain = { ...design, insts: design.insts.map(i => ({ ...i, cfg: i.cfg.filter(q => q.name !== 'T1') })) };
  assert.equal(through(plain).filter(p => /not configured for it \(T1 -> TQ\)$/.test(p)).length, 2);
});
