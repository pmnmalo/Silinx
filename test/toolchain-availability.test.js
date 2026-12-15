// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Silinx toolchain's status of every device of its boards (#8557): Toolchain Settings said "Silinx toolchain for
// xc3s250e: not available" for a Basys2 in the browser edition, the toolchain's answer carrying no device status. The
// status it reads now, the one Implement reads, is available, with its full part, for each board of TARGETS (the
// Spartan-3E's Basys2-100/250 and Nexys2-500/1200, the Spartan-6's), on the local server (server/open-flow.js
// openStatus, GET /api/toolchain?project='s open) and in the browser edition (web/js/open-flow-browser.js
// browserOpenStatus, api.openStatus there); a part it does not implement is not, with its reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { TARGETS } from './examples-lib.mjs';
import { resolveBoard } from '../core/devices.js';
import { openStatus } from '../server/open-flow.js';

globalThis.SILINX_ASSETS = 'https://example.test/assets/';
const { browserOpenStatus } = await import('../web/js/open-flow-browser.js');

const fullPart = (d) => `${d.part}${d.package}${d.speed}`.toLowerCase();
const devices = TARGETS.map((t) => [`${t.board}${t.variant ? `-${t.variant}` : ''}`, resolveBoard(t.board, { variant: t.variant }).device]);

test('#8557 every device of TARGETS, the xc3s100e and xc3s250e of the Basys2 first, is available to the Silinx toolchain, on the server and in the browser', () => {
  assert.deepEqual(devices.slice(0, 2).map(([, d]) => d.part), ['xc3s100e', 'xc3s250e']);
  assert.equal(devices.length, 8);
  for (const [name, d] of devices) {
    const server = openStatus(d), browser = browserOpenStatus(d);
    assert.equal(server.available, true, `${name} on the server: ${server.reason}`);
    assert.equal(browser.available, true, `${name} in the browser: ${browser.reason}`);
    assert.equal(server.part, fullPart(d), name);
    assert.equal(browser.part, fullPart(d), name);
    assert.ok(server.reason && browser.reason, `${name}: a reason, never null`);
  }
  assert.match(openStatus(devices[1][1]).reason, /^xc3s250ecp132-4: device description \(shipped with Silinx\) and bit database$/);
  assert.equal(browserOpenStatus(devices[1][1]).reason, 'xc3s250ecp132-4: device description and bit database (in the browser)');
});

test('#8557 a device the Silinx toolchain does not implement (the Spartan-3\'s xc3s200): not available, with its reason, on both', () => {
  const d = { family: 'spartan3', part: 'xc3s200', package: 'ft256', speed: '-4' };
  for (const st of [openStatus(d), browserOpenStatus(d)]) {
    assert.equal(st.available, false);
    assert.equal(typeof st.reason, 'string');
    assert.ok(st.reason.length > 0);
  }
});
