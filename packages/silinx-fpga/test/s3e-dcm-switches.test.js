// #10249: two DCM switches ISE's designs use, missing from the Spartan-3E bit database: with their bits measured, the
// router may use them on every chip that has them (the XC3S100E has no such tiles). #10380: the rest of those tiles'
// switches, on designs of Silinx's own (fixtures/fpga/dcm-switches.json.gz: the design, the SHA-256 of ISE's frames).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { loadDeviceCache } from '../src/fpga/device-node.js';
import { loadDb } from '../src/fpga/bitdb-node.js';
import { featureBits, frameData, knownRouting } from '../src/fpga/bitgen.js';
import { diffFrames } from '../src/fpga/bitstream.js';
import { parseXdl } from '../src/xdl.js';
import { solveSwitches } from '../research/s3e-bitstream/ana-dcmpips.mjs';

const SWITCHES = [['DCM_BL_CENTER', 'DCM_LOCKED', 'OMUX0', ['6,57', '6,58']], ['DCM_TL_CENTER', 'GCLK0', 'DCM_CLKIN', ['4,44', '4,46']]];

test('the bottom left DCM\'s LOCKED on OMUX0 and the top left DCM\'s CLKIN from global line 0 are routable, with their bits (#10249)', () => {
  for (const [part, n] of [['xc3s100ecp132-4', 0], ['xc3s250ecp132-4', 1], ['xc3s500efg320-4', 1], ['xc3s1200efg320-4', 1]]) {
    const device = loadDeviceCache(part), db = loadDb(part), { allowPip } = knownRouting(db);
    const names = Array.from({ length: device.tileCount }, (_, k) => device.tileName(k));
    for (const [type, from, to, bits] of SWITCHES) {
      const tiles = names.filter(x => x.replace(/_X\d+Y\d+$/, '') === type);
      assert.equal(tiles.length, n, `${part} ${type}`);
      for (const t of tiles) assert.equal(allowPip(t, from, to), true, `${part} ${t} ${from}->${to}`);
      if (n) assert.deepEqual(featureBits(db.types[type], `${from}->${to}`), bits);
    }
  }
});

test('LOCKED on OMUX0 has the bits of the other corner DCMs\' (#10249)', () => {
  const { types } = loadDb('xc3s500efg320-4');
  for (const t of ['DCM_TL_CENTER', 'DCM_TR_CENTER']) assert.deepEqual(featureBits(types[t], 'DCM_LOCKED->OMUX0'), featureBits(types.DCM_BL_CENTER, 'DCM_LOCKED->OMUX0'));
});

// where ISE's own bitstreams of a design of two DCMs, implemented for each chip, have the switches' bits: [frame, bit]
const ISE = {
  'xc3s250ecp132-4': [['DCM_TL_CENTER_X13Y34 GCLK0 -> DCM_CLKIN', [[180, 124], [180, 126]]], ['DCM_BL_CENTER_X13Y1 DCM_LOCKED -> OMUX0', [[182, 2249], [182, 2250]]]],
  'xc3s500efg320-4': [['DCM_TL_CENTER_X17Y46 GCLK0 -> DCM_CLKIN', [[256, 124], [256, 126]]], ['DCM_BL_CENTER_X17Y1 DCM_LOCKED -> OMUX0', [[258, 3017], [258, 3018]]]],
  'xc3s1200efg320-4': [['DCM_TL_CENTER_X23Y60 GCLK0 -> DCM_CLKIN', [[371, 124], [371, 126]]], ['DCM_BL_CENTER_X23Y1 DCM_LOCKED -> OMUX0', [[373, 3913], [373, 3914]]]],
};

test('each switch written on each chip sets the bits ISE sets there, and no other (#10249)', () => {
  for (const [part, switches] of Object.entries(ISE)) {
    const db = loadDb(part), design = net => parseXdl(`design "t" ${part} v3.2 ,\n  cfg "";\n${net}`), empty = frameData(design(''), db).frames;
    for (const [pip, bits] of switches) {
      const { frames, unknown } = frameData(design(`net "n" ,\n  outpin "a" O ,\n  inpin "b" I ,\n  pip ${pip} ,\n  ;\n`), db);
      assert.deepEqual(unknown, [], `${part} ${pip}`);
      assert.deepEqual(diffFrames(empty, frames).map(d => [d.frame, d.bit, d.value]), bits.map(b => [...b, 1]), `${part} ${pip}`);
    }
  }
});

const TYPES = ['TL', 'TR', 'BL', 'BR', 'H_TL', 'H_TR', 'H_BL', 'H_BR'].map(x => `DCM_${x}_CENTER`);
const WANTED = (from, to) => /^DCM_(CLKIN|CLKFB|PSCLK|G1_B[123])$/.test(to) || (/^DCM_(LOCKED|PSDONE|STATUS[012])$/.test(from) && /^OMUX\d+$/.test(to));

test('every switch into a DCM\'s clock, reset and phase shift inputs, and from its status outputs onto the output lines, is known on every chip (#10380)', () => {
  for (const [part, tiles] of [['xc3s100ecp132-4', 2], ['xc3s250ecp132-4', 4], ['xc3s500efg320-4', 4], ['xc3s1200efg320-4', 8]]) {
    const device = loadDeviceCache(part), { types } = loadDb(part), none = [];
    let n = 0;
    for (let k = 0; k < device.tileCount; k++) {
      const type = device.tileNames[k].replace(/_X\d+Y\d+$/, '');
      if (!TYPES.includes(type)) continue;
      n++;
      for (let i = 0; i < device.templates[device.tileTemplate[k]].from.length; i++) {
        const { from, to, routethru } = device.pip(k, i);
        if (!routethru && WANTED(from, to) && !featureBits(types[type], `${from}->${to}`)) none.push(`${type} ${from}->${to}`);
      }
    }
    assert.equal(n, tiles, part);
    assert.deepEqual(none, [], part);
  }
});

test('a DCM switch has the same bits in all eight types of tile, and no two switches into one wire the same bits (#10380)', () => {
  const { types } = loadDb('xc3s1200efg320-4'), of = new Map();
  for (const type of TYPES) {
    const into = new Map();
    for (const [f] of types[type].feats) {
      const [from, to] = f.split('->');
      if (!to || !WANTED(from, to)) continue;
      const bits = featureBits(types[type], f).map(String).sort().join(' '), at = `${to}: ${bits}`;
      assert.equal(of.get(f) ?? bits, bits, `${type} ${f}`);
      of.set(f, bits);
      assert.equal(into.get(at), undefined, `${type} ${f}, ${into.get(at)}`);
      into.set(at, f);
    }
  }
  assert.ok(of.size > 200, String(of.size));
});

test('designs with a switch into every such wire of every DCM tile are written to the frames of ISE\'s bitstreams (#10380)', () => {
  const sum = a => crypto.createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex');
  const designs = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('fixtures/fpga/dcm-switches.json.gz', import.meta.url))));
  assert.deepEqual(Object.keys(designs), ['xc3s250ecp132-4', 'xc3s500efg320-4', 'xc3s1200efg320-4']);
  for (const [part, { xdl, frames }] of Object.entries(designs)) {
    const r = frameData(parseXdl(xdl), loadDb(part));
    assert.deepEqual(r.unknown, [], part);
    assert.equal(sum(r.frames), frames, part);
  }
});

test('ana-dcmpips: a switch\'s bits are those of every tile it is in; a neighbour\'s taken from it, a doubtful switch left out, a tile not explained said (#10380)', () => {
  const use = (switches, ...bits) => ({ where: switches.join(), switches, bits: new Set(bits) });
  const got = r => [Object.fromEntries([...r.bits].map(([s, b]) => [s, b.join(' ')])), [...r.doubt], r.wrong];
  assert.deepEqual(got(solveSwitches([use(['A->X', 'C->Y'], '1,1', '2,2'), use(['A->X', 'D->Y'], '1,1', '3,3'), use(['B->X', 'C->Y'], '4,4', '2,2')])),
    [{ 'A->X': '1,1', 'C->Y': '2,2', 'D->Y': '3,3', 'B->X': '4,4' }, [], []]);
  // B is only ever beside C, whose bit C has without it too: C's, as no switch into X has it
  assert.deepEqual(got(solveSwitches([use(['B->X', 'C->Y'], '4,4', '2,2'), use(['A->X', 'C->Y'], '1,1', '2,2'), use(['A->X', 'D->Y'], '1,1', '3,3')])),
    [{ 'B->X': '4,4', 'C->Y': '2,2', 'A->X': '1,1', 'D->Y': '3,3' }, [], []]);
  // two switches always together: nothing tells whose bits they are
  assert.deepEqual(got(solveSwitches([use(['A->X', 'C->Y'], '1,1', '2,2')]))[1], ['A->X', 'C->Y']);
  // a bit no switch of the tile has every time
  assert.deepEqual(got(solveSwitches([use(['A->X'], '1,1'), use(['A->X'], '1,1', '9,9')]))[2], ['A->X']);
});
