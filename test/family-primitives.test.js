// The primitives of the families that are not Xilinx's, by name (#11069, core/family-primitives.js): the simulation models' own
// lists, one family's names not another's; none before they are loaded; none of them at the page's start-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { primitivesToLoad, loadFamilyPrimitives, familyPrimitive } from '../core/family-primitives.js';
import { isUnisimPrimitive } from '../core/unisim-names.js';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { deviceFamily } from '../packages/silinx-fpga/src/family.js';
import { bootSize } from '../scripts/boot-size.mjs';

test('#11069 a family\'s primitives known once loaded, in any case, named as their maker writes them', async () => {
  assert.equal(familyPrimitive('SB_PLL40_CORE', ['ice40']), null);
  assert.deepEqual([primitivesToLoad(['ice40']), primitivesToLoad(['spartan3e', 'artix7']), primitivesToLoad([])], [true, false, false]);
  await loadFamilyPrimitives(['ice40', 'gowin', 'spartan3e']);
  assert.deepEqual([primitivesToLoad(['ice40', 'gowin']), primitivesToLoad(['gowin', 'ecp5'])], [false, true]);
  assert.deepEqual(['sb_pll40_core', 'SB_GB', 'rPLL', 'counter', '', null].map((n) => familyPrimitive(n, ['ice40'])), ['SB_PLL40_CORE', 'SB_GB', null, null, null, null]);
  assert.deepEqual(['rpll', 'PROM', 'SB_GB'].map((n) => familyPrimitive(n, ['spartan3e', 'gowin'])), ['rPLL', 'pROM', null]);
  assert.equal(familyPrimitive('SB_GB', ['gowin', 'ice40']), 'SB_GB');
});

test('#11069 every family of a board has its clock manager\'s name, Xilinx\'s in core/unisim-names.js', async () => {
  const PLL = { ice40: 'SB_PLL40_PAD', ecp5: 'EHXPLLL', gowin: 'rPLL', gatemate: 'CC_PLL', machxo2: 'EHXPLLJ', machxo3: 'EHXPLLJ', cyclone5: 'altera_pll', crosslinknx: 'OSCA', certusnx: 'OSCA',
    spartan3: 'DCM', spartan3a: 'DCM_SP', spartan3e: 'DCM_SP', spartan6: 'PLL_BASE', artix7: 'MMCME2_BASE', spartan7: 'MMCME2_BASE', zynq: 'MMCME2_BASE' };
  // (Intel's Cyclone IV E and MAX 10: Quartus alone builds for them, no primitive of theirs known here)
  const families = [...new Set(BOARDS.map((b) => deviceFamily(resolveBoard(b.id).device)))].filter((f) => !['cyclone4e', 'max10'].includes(f));
  assert.deepEqual(families.sort(), Object.keys(PLL).sort());
  await loadFamilyPrimitives(families);
  for (const f of families) assert.ok(familyPrimitive(PLL[f], [f]) === PLL[f] || isUnisimPrimitive(PLL[f]), f);
});

test('#11069 none of the families\' models in the page\'s static closure', async () => {
  const closure = [...(await bootSize()).graph.keys()];
  assert.deepEqual(closure.filter((f) => /(gowin|ecp5|ice40|gatemate|machxo|nexus|intel)-prims\.js$|family-primitives\.js$/.test(f)), []);
});
