// An Intel part's ordering code read as Silinx stores a device (#6876): 5CEBA4F23C7 the 5CEBA4 in its F23 package, grade C7;
// its package's name by its balls (F23 an FBGA-484), checked against the device database's own parts and packages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { intelOrderingCode, intelPackageName, INTEL_DEVICES, INTEL_PACKAGES } from '../core/devices-intel.js';

test('intelOrderingCode: the DE boards\' parts as Quartus and their chips name them', () => {
  assert.deepEqual(intelOrderingCode('5CEBA4F23C7'), { family: 'cyclone5', part: '5ceba4', package: 'f23', speed: 'c7' });
  assert.deepEqual(intelOrderingCode('10M50DAF484C7G'), { family: 'max10', part: '10m50da', package: 'f484', speed: 'c7g' });
  assert.deepEqual(intelOrderingCode('EP4CE22F17C6'), { family: 'cyclone4e', part: 'ep4ce22', package: 'f17', speed: 'c6' });
  assert.deepEqual(intelOrderingCode('5CSEBA6U23I7'), { family: 'cyclone5', part: '5cseba6', package: 'u23', speed: 'i7' });
  // (lower case, spaces round it, the chip's N (lead-free) and an engineering sample's ES left out)
  assert.deepEqual(intelOrderingCode(' ep4ce22f17c6n '), { family: 'cyclone4e', part: 'ep4ce22', package: 'f17', speed: 'c6' });
  assert.deepEqual(intelOrderingCode('5CEBA4F23C7ES'), { family: 'cyclone5', part: '5ceba4', package: 'f23', speed: 'c7' });
});

test('intelOrderingCode: every part of the database with its own package and grade read back (the database the reference)', () => {
  for (const d of INTEL_DEVICES) {
    for (const [pkg] of Object.entries(d.packages)) {
      for (const speed of d.speeds) {
        assert.deepEqual(intelOrderingCode(`${d.part}${pkg}${speed}`.toUpperCase()), { family: d.family, part: d.part, package: pkg, speed }, d.part);
      }
    }
  }
});

test('intelOrderingCode: not an Intel part\'s ordering code', () => {
  for (const code of ['', null, undefined, 'xc3s250e', 'xc3s250ecp132', '5ceba4', '5CEBA4F23', '5CEBA4C7', 'ZZZ1F23C7', '5CEBA4X23C7', '5CEBA4F23C7Q', 'lfe5u25ff256c6']) {
    assert.equal(intelOrderingCode(code), null, String(code));
  }
});

test('intelPackageName: an Intel package\'s kind and balls, from its description', () => {
  assert.deepEqual(['f23', 'F484', 'f17', 'f29', 'f31', 'u23'].map(intelPackageName), ['FBGA-484', 'FBGA-484', 'FBGA-256', 'FBGA-780', 'FBGA-896', 'UBGA-672']);
  assert.equal(intelPackageName('cp132'), null);
  assert.equal(intelPackageName(undefined), null);
  for (const k of Object.keys(INTEL_PACKAGES)) assert.match(intelPackageName(k), /^[FU]BGA-\d+$/, k);
});
