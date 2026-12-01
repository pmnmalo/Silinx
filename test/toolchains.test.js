// The toolchains a device offers (core/family-profile.js, #6800): a table of each family's parts on the local server and in the
// browser edition, and every part of the device database against the rule Design Properties' lockSynth applied before the
// move (web/js/device-picker.js), written out here as the reference.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLCHAIN_IDS, toolchainsFor } from '../core/family-profile.js';
import { PARTS } from '../core/devices.js';
import { experimentalDevice, openFlowDevice, openOnlyDevice, quartusDevice, vivadoDevice } from '../packages/silinx-fpga/src/parts.js';

const ISE = { kind: 'ise', ids: ['silinx', 'xst'], locked: false, only: null };
const SILINX = { kind: 'ise', ids: ['silinx', 'xst'], locked: true, only: 'silinx' };

test('toolchains: each family on the local server', () => {
  const table = {
    xc3s250e: ISE, xc3s1200e: ISE, xc6slx16: ISE,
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
  for (const part of ['xc3s250e', 'xc6slx16']) assert.deepEqual(toolchainsFor({ part }, { standalone: true }), ISE, part);
});

test('toolchains: no device, an unknown part', () => {
  assert.deepEqual(toolchainsFor(null), ISE);
  assert.deepEqual(toolchainsFor({ part: 'no-such-part' }), ISE);
  assert.deepEqual(TOOLCHAIN_IDS, ['silinx', 'xst', 'vivado', 'quartus']);
});

// lockSynth's rule before #6800: the list's ids, disabled, the value forced
function lockSynth(part, standalone) {
  const d = { part };
  if (quartusDevice(d) && !standalone) { const only = !openFlowDevice(d); return { ids: only ? ['quartus'] : ['quartus', 'silinx'], disabled: only, forced: null }; }
  if (vivadoDevice(d) && !standalone) { const only = !openFlowDevice(d); return { ids: only ? ['vivado'] : ['vivado', 'silinx'], disabled: only, forced: null }; }
  const o = !!(openOnlyDevice(d) || experimentalDevice(d));
  return { ids: ['silinx', 'xst'], disabled: o, forced: o ? 'silinx' : null };
}

test('toolchains: every part of the device database as Design Properties offered it', () => {
  assert.ok(PARTS.length > 50);
  for (const { part } of PARTS) for (const standalone of [false, true]) {
    const t = toolchainsFor({ part }, { standalone }), ref = lockSynth(part, standalone);
    assert.deepEqual({ ids: t.ids, disabled: t.locked, forced: t.only }, ref, `${part}${standalone ? ' (browser edition)' : ''}`);
    assert.ok(t.ids.every(id => TOOLCHAIN_IDS.includes(id)));
  }
});
