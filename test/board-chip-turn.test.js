// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A board's chip turned under Show inside (#8553, core/board-chip-route.js turnPoint): a chip the board's drawing turns (the
// STEP MXO2's, the Arty A7's and the iCEBreaker's 45 degrees, the UPduino's quarter turn back) has its inside turned as
// much, about its centre: its balls and leads turned with it (A1 and its last ball where the turned grid has them), a
// mirror left to right before the turn, the box it covers, out of which its wires leave. Every board drawn with its chip:
// each turned rectangle its drawing draws over the chip's place is turned as its description's `rot` says, and a chip
// turned in its description is turned in its drawing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { chipPads, routeWires, turnPoint, turnedBox } from '../core/board-chip-route.js';
import { BOARD_CHIP, boardChipType } from '../core/board-chip-wiring.js';
import { BOARDS } from '../core/boards.js';

const { boardDrawing } = await import('../web/js/circuit-draw-board.js');

const near = (a, b, msg, eps = 1e-9) => assert.ok(Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps, `${msg}: [${a}] for [${b}]`);
const R = { x: 100, y: 100, w: 40, h: 40 };

test('#8553 a point of a turned chip: turned about its centre, clockwise on the screen; mirrored first; unturned as it is', () => {
  near(turnPoint(R, [140, 120]), [140, 120], 'unturned');
  near(turnPoint({ ...R, rot: 90 }, [140, 120]), [120, 140], 'a quarter turn: its right edge\'s middle at the bottom');
  near(turnPoint({ ...R, rot: -90 }, [140, 120]), [120, 100], 'a quarter turn back: at the top');
  near(turnPoint({ ...R, rot: 180 }, [100, 100]), [140, 140], 'half a turn: the top left the bottom right');
  const d = 20 * Math.SQRT2;
  near(turnPoint({ ...R, rot: 45 }, [100, 100]), [120, 120 - d], '45 degrees: the top left corner straight up', 1e-9);
  near(turnPoint({ ...R, rot: 45 }, [140, 100]), [120 + d, 120], 'the top right corner straight right', 1e-9);
  near(turnPoint({ ...R, rot: 45 }, [120, 120]), [120, 120], 'the centre stays');
  // (mirrored left to right, then turned)
  near(turnPoint({ ...R, mirror: true }, [100, 110]), [140, 110], 'mirrored');
  near(turnPoint({ ...R, mirror: true, rot: 90 }, [100, 100]), [140, 140], 'mirrored, then a quarter turn');
  // (the box a turned chip covers)
  assert.deepEqual(turnedBox(R), R);
  const b = turnedBox({ ...R, rot: 45 });
  for (const [k, v] of Object.entries({ x: 120 - d, y: 120 - d, w: 2 * d, h: 2 * d })) assert.ok(Math.abs(b[k] - v) < 1e-9, `the diamond's box ${k}`);
  assert.deepEqual(turnedBox({ ...R, x: 0, y: 0, w: 60, h: 20, rot: -90 }), { x: 20, y: -20, w: 20, h: 60 });
});

test('#8553 a turned chip\'s balls and leads: turned with it about its centre, the same distances apart', () => {
  const r = BOARD_CHIP['step-mxo2'].chip, flat = { x: r.x, y: r.y, w: r.w, h: r.h };
  assert.equal(r.rot, 45);
  const type = boardChipType('step-mxo2'), t = chipPads(type, r), u = chipPads(type, flat);
  assert.equal(type, 'chip:lcmxo2-1200hc-mg132');
  assert.equal(t.pins.size, 132);
  assert.equal(t.pitch, u.pitch);
  for (const [n, p] of u.pins) near(t.pins.get(n), turnPoint(r, p), `${n} turned`);
  // (A1, the top left ball, now at the top; P14, the bottom right one, at the bottom; A14 at the right, P1 at the left)
  const [cx, cy] = [520, 180], [a1, p14, a14, p1] = ['A1', 'P14', 'A14', 'P1'].map((n) => t.pins.get(n));
  assert.ok(Math.abs(a1[0] - cx) < 1e-9 && a1[1] < cy - 60, `A1 straight above the centre: [${a1}]`);
  assert.ok(Math.abs(p14[0] - cx) < 1e-9 && p14[1] > cy + 60, `P14 straight under it: [${p14}]`);
  assert.ok(Math.abs(a14[1] - cy) < 1e-9 && a14[0] > cx + 60, `A14 right of it: [${a14}]`);
  assert.ok(Math.abs(p1[1] - cy) < 1e-9 && p1[0] < cx - 60, `P1 left of it: [${p1}]`);
  // (each ball inside the turned body, a diamond: |dx| + |dy| within its half diagonal)
  for (const [n, [x, y]] of t.pins) assert.ok(Math.abs(x - cx) + Math.abs(y - cy) < 60 * Math.SQRT2, `${n} inside the diamond`);
  // (the UPduino's QFN48 a quarter turn back: its pads still on the edges of its square, turned)
  const q = BOARD_CHIP.upduino.chip, qt = chipPads(boardChipType('upduino'), q), qu = chipPads(boardChipType('upduino'), { x: q.x, y: q.y, w: q.w, h: q.h });
  for (const [n, p] of qu.pins) near(qt.pins.get(n), turnPoint(q, p), `UPduino ${n}`);
  near(qt.pins.get('1'), turnPoint(q, qu.pins.get('1')), 'UPduino 1');
});

test('#8553 a turned chip\'s wires: out of the box it covers, horizontal and vertical, from its turned ball to the point', () => {
  const c = BOARD_CHIP['step-mxo2'], pads = chipPads(boardChipType('step-mxo2'), c.chip), box = turnedBox(c.chip);
  const pts = Object.values(c.points).filter((p) => p.x != null);
  const ws = ['A1', 'P14', 'A14', 'P1', 'C8'].map((n, i) => ({ from: pads.pins.get(n), to: pts[i % pts.length] }));
  routeWires(box, ws).forEach((p, i) => {
    assert.deepEqual(p[0], ws[i].from, 'from its turned ball');
    assert.deepEqual(p.at(-1), [ws[i].to.x, ws[i].to.y]);
    assert.ok(p.every((q, j) => !j || q[0] === p[j - 1][0] || q[1] === p[j - 1][1]), 'square');
    const [x, y] = p[1];
    assert.ok(x <= box.x || x >= box.x + box.w || y <= box.y || y >= box.y + box.h, `wire ${i} out of the turned box first`);
  });
});

// the turned rectangles of a board's drawing: { a (degrees), x, y, w, h (the rectangle before the turn), cx, cy (the turn's
// centre) }, the drawing's `<g transform="rotate(a cx cy)">`'s rectangles
function turnedRects(art) {
  const out = [];
  for (const m of art.matchAll(/<g transform="rotate\(([-\d.e]+) ([-\d.e]+) ([-\d.e]+)\)">([\s\S]*?)<\/g>/g)) {
    for (const r of m[4].matchAll(/<rect x="([-\d.e]+)" y="([-\d.e]+)" width="([-\d.e]+)" height="([-\d.e]+)"/g)) {
      out.push({ a: +m[1], cx: +m[2], cy: +m[3], x: +r[1], y: +r[2], w: +r[3], h: +r[4] });
    }
  }
  return out;
}

test('#8553 every board drawn with its chip: the chip turned in its drawing is turned as much under Show inside', async () => {
  const turned = {};
  for (const [id, c] of Object.entries(BOARD_CHIP)) {
    const board = BOARDS.find((b) => b.id === id) ?? BOARDS.find((b) => (b.art ?? b.id) === id);
    const d = await boardDrawing(id);
    assert.ok(d, `${id}: its drawing`);
    const r = c.chip, art = d[0](board), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    // (a turned rectangle over the chip's place: its turned centre within a pixel and a half of the chip's, as big as it)
    const over = turnedRects(art).filter((t) => {
      const [tx, ty] = turnPoint({ x: t.cx - t.w, y: t.cy - t.h, w: 2 * t.w, h: 2 * t.h, rot: t.a }, [t.x + t.w / 2, t.y + t.h / 2]);
      return Math.hypot(tx - cx, ty - cy) < 1.5 && Math.abs(t.w - r.w) < 2 && Math.abs(t.h - r.h) < 2;
    });
    for (const t of over) assert.equal(t.a, r.rot ?? 0, `${id}: its chip turned ${t.a} degrees in its drawing, ${r.rot ?? 0} under Show inside`);
    if (r.rot) assert.ok(over.length, `${id}: turned ${r.rot} degrees under Show inside, not in its drawing`);
    assert.ok(!r.mirror, `${id}: no board's drawing mirrors its chip`);
    if (r.rot) turned[id] = r.rot;
  }
  assert.deepEqual(turned, { icebreaker: 45, upduino: -90, 'arty-a7': 45, 'step-mxo2': 45 }, 'the boards whose chip is turned');
});
