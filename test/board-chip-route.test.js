// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The geometry of a board's chip under Show inside (#8225, core/board-chip-route.js): a BGA's balls on their grid inside
// the chip's place (the Basys2's CP132: 14 by 14, its middle empty), a QFP's leads on its edges (a TQ144), and the wires'
// paths: horizontal and vertical lines from the pin to the point, out by the side toward the point (or its own exit),
// each side's lanes the nearest points' innermost, along a point's via lanes; the Basys2's blinky-fpga wires, each ending
// on its I/O's point, its LEDs' and switches' out of the chip's bottom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chipPads, exitSide, routeWires } from '../core/board-chip-route.js';
import { BOARD_CHIP } from '../core/board-chip-wiring.js';

const R = { x: 100, y: 100, w: 58, h: 58 };
const square = (pts) => pts.every((q, i) => !i || q[0] === pts[i - 1][0] || q[1] === pts[i - 1][1]);

test('#8225 a BGA\'s balls on their grid inside the chip; a QFP\'s leads on its edges; no such chip, null', () => {
  const b = chipPads('chip:xc3s250e-cp132', R);
  assert.equal(b.form, 'bga');
  assert.equal(b.pins.size, 132);
  assert.ok(Math.abs(b.pitch - 58 / 15) < 1e-9, `a pitch of ${b.pitch}`);
  // (A1 the top left, P14 the bottom right, centred: as far from the edges)
  const [a1, p14] = [b.pins.get('A1'), b.pins.get('P14')];
  assert.ok(Math.abs(a1[0] - 100 - (158 - p14[0])) < 1e-9 && Math.abs(a1[1] - 100 - (158 - p14[1])) < 1e-9);
  assert.ok(a1[0] > 100 && a1[1] > 100 && p14[0] < 158 && p14[1] < 158, 'inside the chip');
  assert.ok(Math.abs(b.pins.get('A2')[0] - a1[0] - b.pitch) < 1e-9 && Math.abs(b.pins.get('B1')[1] - a1[1] - b.pitch) < 1e-9, 'a column a step right, a row a step down');
  const q = chipPads('chip:xc3s100e-tq144', R);
  assert.equal(q.form, 'qfp');
  assert.equal(q.pins.size, 144);
  for (const [n, [x, y]] of q.pins) assert.ok([100, 158].some((e) => Math.abs(x - e) < 1e-9) || [100, 158].some((e) => Math.abs(y - e) < 1e-9), `pin ${n} on an edge`);
  assert.equal(chipPads('chip:no-such', R), null);
  assert.equal(chipPads('7400', R), null);
});

test('#8225 a wire\'s side: its point\'s own exit, else the side it lies farthest out of', () => {
  assert.equal(exitSide(R, { x: 300, y: 130 }), 'right');
  assert.equal(exitSide(R, { x: 0, y: 170 }), 'left');
  assert.equal(exitSide(R, { x: 120, y: 400 }), 'bottom');
  assert.equal(exitSide(R, { x: 120, y: 0 }), 'top');
  assert.equal(exitSide(R, { x: 0, y: 400, exit: 'bottom' }), 'bottom');
});

test('#8225 the wires\' paths: horizontal and vertical, from the pin to the point; the nearest the inner lanes; via lanes', () => {
  const [far, near, side] = routeWires(R, [{ from: [110, 150], to: { x: 300, y: 500 } }, { from: [120, 150], to: { x: 130, y: 200 } }, { from: [150, 110], to: { x: 400, y: 120 } }]);
  assert.deepEqual(near, [[120, 150], [120, 158 + 5], [130, 163], [130, 200]], 'the nearest point the first lane, 5 off the edge');
  assert.deepEqual(far, [[110, 150], [110, 158 + 5 + 3.2], [300, 166.2], [300, 500]], 'the farther one the next lane');
  assert.deepEqual(side, [[150, 110], [163, 110], [163, 120], [400, 120]], 'out of the right side, its own first lane');
  // (along its via lanes, the i-th a step d further)
  const [v0, v1] = routeWires(R, [0, 1].map((i) => ({ from: [130, 150], to: { x: 600, y: 500, exit: 'bottom', via: [{ v: 560, d: -3.5 }, { v: 458, d: 3 }], i } })));
  assert.deepEqual(v0.slice(2), [[560, 163], [560, 458], [600, 458], [600, 500]]);
  assert.deepEqual(v1.slice(2), [[556.5, 166.2], [556.5, 461], [600, 461], [600, 500]]);
  // (a point straight under its pin: one line)
  assert.deepEqual(routeWires(R, [{ from: [130, 150], to: { x: 130, y: 300 } }])[0], [[130, 150], [130, 300]]);
});

test('#8225 the Basys2\'s blinky-fpga wires: each ending on its point, horizontal and vertical lines', async () => {
  const fs = await import('node:fs');
  const ucf = fs.readFileSync(new URL('../examples/blinky-fpga/constraints/top.ucf', import.meta.url), 'utf8');
  const locs = [...ucf.matchAll(/LOC = "(\w+)"/g)].map((m) => m[1]);
  const c = BOARD_CHIP.basys2, pads = chipPads('chip:xc3s250e-cp132', c.chip);
  const pts = Object.values(c.points).filter((p) => p.x != null);
  const ws = locs.slice(0, pts.length).map((loc, i) => ({ from: pads.pins.get(loc), to: pts[i] }));
  const paths = routeWires(c.chip, ws);
  paths.forEach((p, i) => {
    assert.ok(square(p), `wire ${i} square`);
    assert.deepEqual(p[0], ws[i].from);
    assert.deepEqual(p.at(-1), [ws[i].to.x, ws[i].to.y]);
  });
  // (the display's segments out of the chip's right side, as BOARD_CHIP says)
  assert.equal(paths[0][1][0] > c.chip.x + c.chip.w, true);
});
