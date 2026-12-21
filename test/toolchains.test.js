// The toolchains a device offers (core/family-profile.js, #6800): a table of each family's parts on the local server and in the
// browser edition, and every part of the device database against the rule Design Properties' lockSynth applied before the
// move (web/js/device-picker.js), written out here as the reference, XST taken out of it (#6940).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLCHAIN_IDS, iseOnlyDevice, iseOnlyMessage, programmersFor, projectToolchain, retiredToolchainNote, silinxImplements, supportedFamilies, toolchainsFor } from '../core/family-profile.js';
import { FAMILIES, PARTS, findBoard } from '../core/devices.js';
import { openFlowDevice, quartusDevice, vivadoDevice } from '../packages/silinx-fpga/src/parts.js';

// (#6940: the Silinx toolchain alone, locked, for every family but Vivado's and Quartus's on the local server; XST no more)
const SILINX = { kind: 'silinx', ids: ['silinx'], locked: true, only: null };

test('toolchains: each family on the local server', () => {
  const table = {
    xc3s250e: SILINX, xc3s1200e: SILINX, xc6slx16: SILINX, xc3s200: SILINX, xc5vlx50t: SILINX, xc6slx150t: SILINX,
    xc7a35t: { kind: 'vivado', ids: ['vivado', 'silinx'], locked: false, only: null },
    xc7z020: { kind: 'vivado', ids: ['vivado', 'silinx'], locked: false, only: null },
    // (#6842: the Spartan-7's XC7S50 the Silinx toolchain's too, the other Spartan-7 parts Vivado's alone)
    xc7s50: { kind: 'vivado', ids: ['vivado', 'silinx'], locked: false, only: null },
    xc7s25: { kind: 'vivado', ids: ['vivado'], locked: true, only: null },
    xc7k70t: { kind: 'vivado', ids: ['vivado'], locked: true, only: null },
    // (#8943: the Artix-7's parts with a bit database alone the Silinx toolchain's too, the Cmod A7-15T's XC7A15T Vivado's)
    xc7a100t: { kind: 'vivado', ids: ['vivado', 'silinx'], locked: false, only: null },
    xc7a15t: { kind: 'vivado', ids: ['vivado'], locked: true, only: null },
    xc7a200t: { kind: 'vivado', ids: ['vivado'], locked: true, only: null },
    '10m50da': { kind: 'quartus', ids: ['quartus'], locked: true, only: null },
    ep4ce22: { kind: 'quartus', ids: ['quartus'], locked: true, only: null },
    '5cefa2': { kind: 'quartus', ids: ['quartus', 'silinx'], locked: false, only: null },
    ice40hx1k: SILINX, ice40up5k: SILINX, 'lfe5u-25f': SILINX, 'lcmxo2-7000hc': SILINX, 'gw1nr-9c': SILINX, ccgm1a1: SILINX,
  };
  for (const [part, want] of Object.entries(table)) assert.deepEqual(toolchainsFor({ part }), want, part);
});

test('toolchains: the browser edition has no Vivado nor Quartus', () => {
  for (const part of ['xc7a35t', 'xc7s50', '10m50da', '5cefa2', 'ice40hx1k']) assert.deepEqual(toolchainsFor({ part }, { standalone: true }), SILINX, part);
  for (const part of ['xc3s250e', 'xc6slx16', 'xc3s200']) assert.deepEqual(toolchainsFor({ part }, { standalone: true }), SILINX, part);
});

test('toolchains: no device, an unknown part', () => {
  assert.deepEqual(toolchainsFor(null), SILINX);
  assert.deepEqual(toolchainsFor({ part: 'no-such-part' }), SILINX);
  assert.deepEqual(TOOLCHAIN_IDS, ['silinx', 'vivado', 'quartus']);
});

// lockSynth's rule before #6800, XST taken out (#6940): a Quartus or Vivado device on the local server its vendor's tool (and the
// Silinx toolchain's where it implements it); every other the Silinx toolchain alone, locked
function lockSynth(part, standalone) {
  const d = { part };
  if (quartusDevice(d) && !standalone) { const only = !openFlowDevice(d); return { ids: only ? ['quartus'] : ['quartus', 'silinx'], disabled: only, forced: null }; }
  if (vivadoDevice(d) && !standalone) { const only = !openFlowDevice(d); return { ids: only ? ['vivado'] : ['vivado', 'silinx'], disabled: only, forced: null }; }
  return { ids: ['silinx'], disabled: true, forced: null };
}

test('toolchains: every part of the device database as Design Properties offered it', () => {
  assert.ok(PARTS.length > 50);
  for (const { part } of PARTS) for (const standalone of [false, true]) {
    const t = toolchainsFor({ part }, { standalone }), ref = lockSynth(part, standalone);
    assert.deepEqual({ ids: t.ids, disabled: t.locked, forced: t.only }, ref, `${part}${standalone ? ' (browser edition)' : ''}`);
    assert.ok(t.ids.every(id => TOOLCHAIN_IDS.includes(id)));
  }
});

test('toolchains: a project\'s, its own when its device offers it, else its device\'s first; XST\'s the Silinx toolchain\'s (#6940)', () => {
  const pj = (part, synthTool) => ({ device: { part }, ...(synthTool ? { synthTool } : {}) });
  assert.equal(projectToolchain(pj('xc3s250e', 'xst')), 'silinx');
  assert.equal(projectToolchain(pj('xc3s250e'), { legacy: 'ise' }), 'silinx');
  assert.equal(projectToolchain(pj('xc3s250e')), 'silinx');
  assert.equal(projectToolchain(pj('xc6slx16', 'xst')), 'silinx');
  // (an ISE-only device: the Silinx toolchain's list, which implements nothing there)
  assert.equal(projectToolchain(pj('xc3s200', 'xst')), 'silinx');
  assert.equal(projectToolchain(pj('ice40hx1k', 'xst')), 'silinx');
  assert.equal(projectToolchain(pj('xc7a35t')), 'vivado');
  assert.equal(projectToolchain(pj('xc7a35t', 'xst')), 'vivado');
  assert.equal(projectToolchain(pj('xc7a35t', 'silinx')), 'silinx');
  assert.equal(projectToolchain(pj('xc7a35t'), { standalone: true }), 'silinx');
  assert.equal(projectToolchain(pj('xc7s50', 'silinx')), 'silinx');
  assert.equal(projectToolchain(pj('xc7s25', 'silinx')), 'vivado');
  assert.equal(projectToolchain(pj('5cefa2', 'silinx')), 'silinx');
  assert.equal(projectToolchain(null), 'silinx');
});

test('toolchains: the ISE families\' devices the Silinx toolchain does not implement, XST\'s alone before (#6940)', () => {
  // (the reference: an ISE family's part, not a 7-series one, out of the Silinx toolchain's Spartan-3E and Spartan-6 parts)
  const ISE_FAMILIES = ['spartan3', 'spartan3e', 'spartan3a', 'spartan3adsp', 'spartan6', 'virtex4', 'virtex5', 'virtex6'];
  for (const { part, family } of PARTS) assert.equal(iseOnlyDevice({ part }), ISE_FAMILIES.includes(family) && !/^xc3s\d+e$|^xc6slx\d+$/.test(part), part);
  for (const part of ['xc3s200', 'xc3s50a', 'xc5vlx50t', 'xc6slx150t']) assert.ok(iseOnlyDevice({ part }), part);
  for (const part of ['xc3s250e', 'xc6slx16', 'xc7a35t', 'xc7z020', 'xc7s50', 'ice40hx1k', '10m50da']) assert.ok(!iseOnlyDevice({ part }), part);
  assert.ok(!iseOnlyDevice(null) && !iseOnlyDevice({}));
  assert.equal(iseOnlyMessage({ part: 'xc3s200' }), 'the Silinx toolchain does not implement the XC3S200 (Spartan-3), which only Xilinx ISE\'s XST did, and Silinx no longer runs it: a project on it is for design and simulation, with no implementation');
});

test('toolchains: the note on a project that chose XST (#6940), not on one of none (the old global mode, this computer\'s)', () => {
  const pj = (part, synthTool) => ({ name: 'p', device: { part }, ...(synthTool ? { synthTool } : {}) });
  assert.equal(retiredToolchainNote(pj('xc3s250e', 'xst')), 'Project p synthesized with XST (Xilinx ISE), which Silinx no longer runs: it builds with the Silinx toolchain.');
  assert.equal(retiredToolchainNote(pj('xc3s200', 'xst')), 'Project p synthesized with XST (Xilinx ISE), which Silinx no longer runs, and the Silinx toolchain does not implement the XC3S200: it is for design and simulation, with no implementation.');
  // (none: the Silinx toolchain's own, none of its own, a Vivado device's, no device)
  assert.equal(retiredToolchainNote(pj('xc3s250e', 'silinx')), null);
  assert.equal(retiredToolchainNote(pj('xc3s250e')), null);
  assert.equal(retiredToolchainNote(pj('xc7a35t', 'xst')), null);
  assert.equal(retiredToolchainNote({ name: 'd', synthTool: 'xst' }), null);
  assert.equal(retiredToolchainNote(null), null);
});

test('toolchains: the programmers, the board\'s tools, else the family\'s', () => {
  assert.deepEqual(programmersFor(findBoard('basys2'), { part: 'xc3s250e' }), ['adepttool', 'djtgcfg', 'impact', 'xc3sprog', 'openFPGALoader']);
  assert.deepEqual(programmersFor(findBoard('icestick'), { part: 'ice40hx1k' }), ['openFPGALoader']);
  assert.deepEqual(programmersFor(null, { part: 'xc3s500e' }), ['impact', 'openFPGALoader', 'djtgcfg', 'xc3sprog']);
  assert.deepEqual(programmersFor(null, { part: 'xc7a35t' }), ['openFPGALoader', 'djtgcfg']);
  assert.deepEqual(programmersFor(null, { part: 'lfe5u-25f' }), ['openFPGALoader']);
  assert.deepEqual(programmersFor(null, null), []);
});

test('toolchains: the families each toolchain implements, from the device database', () => {
  const s = supportedFamilies({ families: FAMILIES, parts: PARTS });
  assert.deepEqual(s.silinx, ['Spartan-3E', 'Spartan-6', 'Artix-7', 'Spartan-7', 'Zynq-7000', 'iCE40', 'ECP5', 'Gowin GW1N', 'GateMate', 'MachXO2', 'MachXO3', 'CrossLink-NX', 'Certus-NX', 'Cyclone V']);
  assert.deepEqual(s.vivado, ['Artix-7', 'Spartan-7', 'Kintex-7', 'Zynq-7000']);
  assert.deepEqual(s.quartus, ['MAX 10', 'Cyclone IV E', 'Cyclone V']);
  assert.deepEqual(supportedFamilies(null), { silinx: [], vivado: [], quartus: [] });
  for (const [part, yes] of [['xc3s250e', true], ['xc3s200', false], ['xc7z020', true], ['xc7s50', true], ['xc7s25', false], ['ice40up5k', true], ['lifcl-40', true], ['lfd2nx-40', true], ['', false]]) assert.equal(silinxImplements({ part }), yes, part);
});
