// test/ui/interface.js: the interface the UI tests run in (SILINX_UI_INTERFACE), the ids of before and the retired
// interface's mapped with a warning (#2451, #6331).
import test from 'node:test';
import assert from 'node:assert/strict';
import { uiInterface, UI_INTERFACES, LEGACY_UI_INTERFACES, RETIRED_UI_INTERFACES } from './ui/interface.js';
import { INTERFACES, LEGACY_INTERFACES, RETIRED_INTERFACES } from '../web/js/silinx.js';

test('#2451 SILINX_UI_INTERFACE: silinx as it is, unset the default, no warning', () => {
  const warnings = [];
  for (const v of ['silinx', ' silinx ']) assert.equal(uiInterface(v, (m) => warnings.push(m)), v.trim());
  for (const v of [undefined, null, '']) assert.equal(uiInterface(v, (m) => warnings.push(m)), '');
  assert.deepEqual(warnings, []);
});

test('#2451 #6331 SILINX_UI_INTERFACE=modern, ise or classic: mapped to silinx, with a warning', () => {
  const warnings = [];
  for (const v of ['modern', 'ise', 'classic']) assert.equal(uiInterface(v, (m) => warnings.push(m)), 'silinx', v);
  assert.deepEqual(warnings, [
    "SILINX_UI_INTERFACE=modern is the id of before #2451: running in 'silinx' (write SILINX_UI_INTERFACE=silinx)",
    "SILINX_UI_INTERFACE=ise: the ISE style interface is retired (#6331): running in 'silinx'",
    "SILINX_UI_INTERFACE=classic: the ISE style interface is retired (#6331): running in 'silinx'",
  ]);
});

test('#2451 SILINX_UI_INTERFACE: an unknown interface is an error, not the default', () => {
  for (const v of ['tasks', 'Silinx', 'constructor']) {
    assert.throws(() => uiInterface(v, () => assert.fail('no warning')), new RegExp(`^Error: SILINX_UI_INTERFACE=${v}: not an interface \\(silinx\\)$`));
  }
});

test('#2451 #6331 the tests\' interfaces, their ids of before and the retired ones are the app\'s', () => {
  assert.deepEqual(UI_INTERFACES, INTERFACES);
  assert.deepEqual({ ...LEGACY_UI_INTERFACES }, { ...LEGACY_INTERFACES });
  assert.deepEqual({ ...RETIRED_UI_INTERFACES }, { ...RETIRED_INTERFACES });
});
