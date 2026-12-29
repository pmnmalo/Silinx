// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The STEP-MXO2's buttons (#10926): the caps of K1 and K2 on the middles of their bases (a place's x is its middle, its y
// its top: web/js/circuit-draw-board.js placed), and Show inside's points, a wire's ends too, on the bases' left sides.
import '../scripts/web-import-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardIoPoints } from '../core/board-io-table.js';
import { findBoard } from '../server/devices.js';

const { stepMxo2Art, stepMxo2Places } = await import('../web/js/emulator-step-mxo2.js');

test('#10926 the STEP-MXO2: K1\'s and K2\'s caps on their bases\' middles, their points on the bases\' left sides', () => {
  const b = findBoard('step-mxo2');
  const bases = [...stepMxo2Art(b).matchAll(/<rect x="(\d+)" y="(\d+)" width="52" height="52" rx="3"/g)].map((m) => [+m[1], +m[2]]);
  const btns = stepMxo2Places(b).filter((q) => q.kind === 'btn').sort((p, q) => p.k - q.k), points = boardIoPoints('step-mxo2');
  assert.deepEqual([bases.length, btns.map((q) => q.k)], [2, [0, 1]]);
  for (const [k, [x, y]] of bases.entries()) {
    const q = btns[k];
    assert.deepEqual([q.x, q.y + q.h / 2], [x + 26, y + 26], `K${k + 1}`);
    assert.deepEqual(points[`btn_n ${k}`], [x, y + 26], `K${k + 1}'s point`);
  }
});
