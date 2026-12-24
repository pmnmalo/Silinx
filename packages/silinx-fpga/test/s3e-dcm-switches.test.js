// #10249: two DCM switches ISE's designs use, missing from the Spartan-3E bit database: with their bits measured, the
// router may use them on every chip that has them (the XC3S100E has no such tiles).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDeviceCache } from '../src/fpga/device-node.js';
import { loadDb } from '../src/fpga/bitdb-node.js';
import { featureBits, frameData, knownRouting } from '../src/fpga/bitgen.js';
import { diffFrames } from '../src/fpga/bitstream.js';
import { parseXdl } from '../src/xdl.js';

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
