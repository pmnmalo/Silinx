// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8553): a chip the board's drawing turns, turned as much under Show inside (core/board-chip-route.js turnPoint): the
// STEP MXO2's MachXO2, turned 45 degrees on its PCB, its MG132 drawn turned over the drawn chip (the box it covers the
// drawn chip's), its balls turned with it (A1 at its top corner, P14 at its bottom one, A14 at its right one, P1 at its
// left one), its wires horizontal and vertical from them; the Arty A7's, the iCEBreaker's (45 degrees) and the UPduino's
// (a quarter turn back) likewise over their drawn chips. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

async function openInside(page, name, board, wires = 27) {
  const device = (await env.server.api('GET', '/api/devices')).boards.find((b) => b.id === board).device;
  await makeProject(env, { name, template: 'blinky-fpga', board, device });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  if (!await page.eval((ed) => document.querySelector(`${ed} .circ-inside input`).checked, ED)) await page.click(`${ED} .circ-inside input`);
  await page.waitFor((ed, n) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === n, [ED, wires], { what: `${board}'s wires`, timeout: 30000 });
}

// the inside's body and the drawn chip (the drawing's turned rectangle nearest it), on the screen; a few balls' centres;
// the body's turn
const measure = (page, balls) => page.eval((ed, names) => {
  const g = document.querySelector(`${ed} .circ-board-chip`), body = g.querySelector('.circ-board-chip-body');
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const b = box(body), mid = (x) => [(x.l + x.r) / 2, (x.t + x.b) / 2];
  const drawn = [...document.querySelectorAll(`${ed} [transform^="rotate("] > rect`)].filter((e) => !g.contains(e)).map(box)
    .sort((x, y) => Math.hypot(...mid(x).map((v, i) => v - mid(b)[i])) - Math.hypot(...mid(y).map((v, i) => v - mid(b)[i])))[0];
  const at = Object.fromEntries(names.map((n) => { const c = [...g.querySelectorAll('.circ-board-chip-pin')].find((e) => e.querySelector('title').textContent === n); return [n, mid(box(c))]; }));
  const square = [...g.querySelectorAll('.circ-chip-wire')].every((w) => { const p = w.getAttribute('points').split(' ').map((s) => s.split(',').map(Number)); return p.every((q, i) => !i || q[0] === p[i - 1][0] || q[1] === p[i - 1][1]); });
  return { body: b, drawn, at, rot: g.dataset.rot ?? null, transform: body.getAttribute('transform'), square };
}, ED, balls);

// (two boxes the same within 3% of their width)
const same = (a, b, msg) => { const e = 0.03 * (b.r - b.l); for (const k of ['l', 't', 'r', 'b']) assert.ok(Math.abs(a[k] - b[k]) < e, `${msg}: ${k} ${a[k]} for ${b[k]}`); };

uiTest('#8553 the STEP MXO2\'s chip turned 45 degrees under Show inside: over the drawn chip, its balls turned with it', E, async (page) => {
  await openInside(page, 'Turn-step', 'step-mxo2');
  const m = await measure(page, ['A1', 'P14', 'A14', 'P1']);
  assert.equal(m.rot, '45');
  assert.equal(m.transform, 'rotate(45 520 180)');
  same(m.body, m.drawn, 'the inside\'s body over the drawn chip');
  // (a diamond: its box as wide as high, the turned square's diagonal)
  const w = m.body.r - m.body.l, h = m.body.b - m.body.t, cx = (m.body.l + m.body.r) / 2, cy = (m.body.t + m.body.b) / 2;
  assert.ok(Math.abs(w - h) < 1, `as wide as high: ${w} by ${h}`);
  const e = 0.02 * w;
  assert.ok(Math.abs(m.at.A1[0] - cx) < e && m.at.A1[1] - m.body.t < 0.15 * h, `A1 at the top corner: ${m.at.A1}`);
  assert.ok(Math.abs(m.at.P14[0] - cx) < e && m.body.b - m.at.P14[1] < 0.15 * h, `P14 at the bottom corner: ${m.at.P14}`);
  assert.ok(Math.abs(m.at.A14[1] - cy) < e && m.body.r - m.at.A14[0] < 0.15 * w, `A14 at the right corner: ${m.at.A14}`);
  assert.ok(Math.abs(m.at.P1[1] - cy) < e && m.at.P1[0] - m.body.l < 0.15 * w, `P1 at the left corner: ${m.at.P1}`);
  assert.ok(m.square, 'horizontal and vertical lines');
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#8553 the Arty A7\'s, the iCEBreaker\'s and the UPduino\'s turned chips: each inside over its drawn chip', E, async (page) => {
  for (const [board, rot, wires] of [['arty-a7', '45', 27], ['icebreaker', '45', 24], ['upduino', '-90', 15]]) {
    await openInside(page, `Turn-${board}`, board, wires);
    const m = await measure(page, []);
    assert.equal(m.rot, rot, board);
    assert.match(m.transform, new RegExp(`^rotate\\(${rot} `), board);
    same(m.body, m.drawn, `${board}: the inside's body over the drawn chip`);
    assert.ok(m.square, `${board}: horizontal and vertical lines`);
  }
  assert.deepEqual(await bad(page), []);
}, { timeout: 480000 });
