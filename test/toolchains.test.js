// The toolchains a device offers (core/family-profile.js, #6800): a table of each family's parts on the local server and in the
// browser edition, and every part of the device database against the rule Design Properties' lockSynth applied before the
// move (web/js/device-picker.js), written out here as the reference.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLCHAIN_IDS, programmersFor, projectToolchain, silinxImplements, supportedFamilies, toolchainsFor } from '../core/family-profile.js';
import { FAMILIES, PARTS, findBoard } from '../core/devices.js';
import { experimentalDevice, openFlowDevice, openOnlyDevice, quartusDevice, vivadoDevice } from '../packages/silinx-fpga/src/parts.js';

const ISE = { kind: 'ise', ids: ['silinx', 'xst'], locked: false, only: null };
const XST = { kind: 'ise', ids: ['xst'], locked: true, only: null };
const SILINX = { kind: 'ise', ids: ['silinx', 'xst'], locked: true, only: 'silinx' };

test('toolchains: each family on the local server', () => {
  const table = {
    xc3s250e: ISE, xc3s1200e: ISE, xc6slx16: ISE, xc3s200: XST, xc5vlx50t: XST, xc6slx150t: XST,
    xc7a35t: { kind: 'vivado', ids: ['vivado', 'silinx'], locked: false, only: null },
    xc7z020: { kind: 'vivado', ids: ['vivado', 'silinx'], locked: false, only: null },
    xc7s50: { kind: 'vivado', ids: ['vivado'], locked: true, only: null },
    xc7k70t: { kind: 'vivado', ids: ['vivado'], locked: true, only: null },
    '10m50da': { kind: 'quartus', ids: ['quartus'], locked: true, only: null },
    ep4ce22: { kind: 'quartus', ids: ['quartus'], locked: true, only: null },
    '5cefa2': { kind: 'quartus', ids: ['quartus', 'silinx'], locked: false, only: null },
    ice40hx1k: SILINX, ice40up5k: SILINX, 'lfe5u-25f': SILINX, 'lcmxo2-7000hc': SILINX, 'gw1nr-9c': SILINX, ccgm1a1: SILINX,
  };
  for (const [part, want] of Object.entries(table)) assert.deepEqual(toolchainsFor({ part }), want, part);
});

test('toolchains: the browser edition has no Vivado nor Quartus', () => {
  for (const part of ['xc7a35t', 'xc7s50', '10m50da', '5cefa2', 'ice40hx1k']) assert.deepEqual(toolchainsFor({ part }, { standalone: true }), SILINX, part);
  for (const part of ['xc3s250e', 'xc6slx16', 'xc3s200']) assert.deepEqual(toolchainsFor({ part }, { standalone: true }), ISE, part);
});

test('toolchains: no device, an unknown part', () => {
  assert.deepEqual(toolchainsFor(null), ISE);
  assert.deepEqual(toolchainsFor({ part: 'no-such-part' }), ISE);
  assert.deepEqual(TOOLCHAIN_IDS, ['silinx', 'xst', 'vivado', 'quartus']);
});

// lockSynth's rule before #6800: the list's ids, disabled, the value forced; since #6800 on the local server a part of an ISE
// family the Silinx toolchain does not implement (its Spartan-3E's and Spartan-6's, written out here) XST alone
const ISE_FAMILIES = ['spartan3', 'spartan3e', 'spartan3a', 'spartan3adsp', 'spartan6', 'virtex4', 'virtex5', 'virtex6'];
function lockSynth(part, standalone, family) {
  const d = { part };
  if (!standalone && ISE_FAMILIES.includes(family) && !/^xc3s\d+e$|^xc6slx\d+$/.test(part)) return { ids: ['xst'], disabled: true, forced: null };
  if (quartusDevice(d) && !standalone) { const only = !openFlowDevice(d); return { ids: only ? ['quartus'] : ['quartus', 'silinx'], disabled: only, forced: null }; }
  if (vivadoDevice(d) && !standalone) { const only = !openFlowDevice(d); return { ids: only ? ['vivado'] : ['vivado', 'silinx'], disabled: only, forced: null }; }
  const o = !!(openOnlyDevice(d) || experimentalDevice(d));
  return { ids: ['silinx', 'xst'], disabled: o, forced: o ? 'silinx' : null };
}

test('toolchains: every part of the device database as Design Properties offered it', () => {
  assert.ok(PARTS.length > 50);
  for (const { part, family } of PARTS) for (const standalone of [false, true]) {
    const t = toolchainsFor({ part }, { standalone }), ref = lockSynth(part, standalone, family);
    assert.deepEqual({ ids: t.ids, disabled: t.locked, forced: t.only }, ref, `${part}${standalone ? ' (browser edition)' : ''}`);
    assert.ok(t.ids.every(id => TOOLCHAIN_IDS.includes(id)));
  }
});

test('toolchains: a project\'s, its own when its device offers it, else the one it built with before, else its device\'s first', () => {
  const pj = (part, synthTool) => ({ device: { part }, ...(synthTool ? { synthTool } : {}) });
  assert.equal(projectToolchain(pj('xc3s250e', 'xst')), 'xst');
  assert.equal(projectToolchain(pj('xc3s250e'), { legacy: 'ise' }), 'xst');
  assert.equal(projectToolchain(pj('xc3s250e'), { legacy: 'silinx' }), 'silinx');
  assert.equal(projectToolchain(pj('xc3s250e')), 'silinx');
  // (none the device offers: its default; a locked list its choice)
  assert.equal(projectToolchain(pj('xc3s200'), { legacy: 'silinx' }), 'xst');
  assert.equal(projectToolchain(pj('xc3s200', 'silinx')), 'xst');
  assert.equal(projectToolchain(pj('ice40hx1k', 'xst'), { legacy: 'ise' }), 'silinx');
  assert.equal(projectToolchain(pj('xc7a35t'), { legacy: 'silinx' }), 'vivado');
  assert.equal(projectToolchain(pj('xc7a35t', 'silinx')), 'silinx');
  assert.equal(projectToolchain(pj('xc7a35t'), { standalone: true }), 'silinx');
  assert.equal(projectToolchain(pj('xc7s50', 'silinx')), 'vivado');
  assert.equal(projectToolchain(pj('5cefa2', 'silinx')), 'silinx');
  assert.equal(projectToolchain(null), 'silinx');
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
  assert.deepEqual(s.silinx, ['Spartan-3E', 'Spartan-6', 'Artix-7', 'Zynq-7000', 'iCE40', 'ECP5', 'Gowin GW1N', 'GateMate', 'MachXO2', 'MachXO3', 'Cyclone V']);
  assert.deepEqual(s.xst, ['Spartan-3', 'Spartan-3E', 'Spartan-3A / 3AN', 'Spartan-3A DSP', 'Spartan-6', 'Virtex-4', 'Virtex-5', 'Virtex-6']);
  assert.deepEqual(s.vivado, ['Artix-7', 'Spartan-7', 'Kintex-7', 'Zynq-7000']);
  assert.deepEqual(s.quartus, ['MAX 10', 'Cyclone IV E', 'Cyclone V']);
  assert.deepEqual(supportedFamilies(null), { silinx: [], xst: [], vivado: [], quartus: [] });
  for (const [part, yes] of [['xc3s250e', true], ['xc3s200', false], ['xc7z020', true], ['xc7s50', false], ['ice40up5k', true], ['', false]]) assert.equal(silinxImplements({ part }), yes, part);
});
