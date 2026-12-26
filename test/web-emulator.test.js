// The boards' drawings on the bench (web/js/circuit-draw-board.js's registry and its boards' modules, #2478; their places
// since #5366; the Board Emulator's DOM layouts gone, #8540): every board resource a drawing places a part of (LEDs,
// switches, buttons, displays) exists on that board in the device database, with enough pins for the parts placed; every
// one of its LEDs, switches, buttons and digits placed, but the header kits' (KITS); and the core wiring finds them for a
// design using them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { getDeviceDb } from '../server/devices.js';
import { DRAWINGS, ART_OF, drawingOf } from './bench-board-drawings.js';

const boards = getDeviceDb({ all: true }).boards;
const IDS = Object.keys(ART_OF);
// the parts of the boards' header kits (the breadboards the Board Emulator drew beside them), not on the bench, the
// maintainer's decision of 2026-12-14 (test/ui/emu-boards.test.js): each resource's parts placed, those on the board itself
const KITS = {
  icebreaker: { sw: 0, an: 0 }, ulx3s: { sw: 4, an: 0 }, 'ulx3s-vga': { sw: 4 }, 'step-mxo2': { led: 0, sw: 0, btn: 0, an: 0 }, 'step-mxo2-vga': { led: 0, sw: 0, btn: 0 },
  'machxo3-sk': { led: 0, sw: 0, btn: 0, an: 0 }, 'machxo3-sk-vga': { led: 0, sw: 0, btn: 0 },
  'crosslink-nx-evn': { led: 0, sw: 0, btn: 0, an: 0 }, 'crosslink-nx-evn-vga': { led: 0, sw: 0, btn: 0, an: 0 },
  'certus-nx-versa': { led: 0, sw: 4, an: 0 }, 'certus-nx-versa-vga': { led: 0, sw: 4 },   // (SW4..SW7 on PMOD1, #9212; the ULX3S's on J1, #10932)
  tangnano9k: { led: 0, sw: 0, btn: 0, an: 0 }, 'tangnano9k-vga': { led: 0, sw: 0, btn: 0, an: 0 },
  tangnano20k: { led: 0, sw: 0, btn: 2, an: 0 }, 'tangnano20k-vga': { led: 0, sw: 0, btn: 2 }, tangnano4k: { led: 0, sw: 0, btn: 2, an: 0 }, 'tangnano4k-vga': { led: 0, sw: 0, btn: 2 },
  tangnano1k: { led: 0, sw: 0, btn: 2, an: 0 }, 'tangnano1k-vga': { sw: 0, btn: 2 },
  'gatemate-evb': { led: 0, sw: 0, btn: 0, an: 0 }, 'gatemate-evb-vga': { led: 0, sw: 0, btn: 0 },
  upduino: { led: 0, sw: 0, btn: 0, an: 0 }, 'upduino-vga': { led: 0, sw: 0, btn: 0 }, orangecrab: { led: 0, sw: 0, btn: 0, an: 0 }, 'orangecrab-vga': { led: 0, sw: 0, btn: 0 },
  'colorlight-i5': { led: 0 }, tangprimer20k: { led: 0, sw: 0, btn: 0, an: 0 }, 'tangprimer20k-vga': { led: 0, sw: 0, btn: 0 },
  tangprimer25k: { led: 0, sw: 0, btn: 0, an: 0 }, 'tangprimer25k-vga': { led: 0, sw: 0, btn: 0, an: 0 },
  icestick: { sw: 0, btn: 0, an: 0 }, 'icestick-vga': { sw: 0, btn: 0 },
};

test('every board drawn on the bench is in the device database, and every drawing its board\'s', () => {
  assert.ok(IDS.length >= 3, JSON.stringify(IDS));
  for (const id of IDS) assert.ok(boards.some((b) => b.id === id), `board '${id}'`);
  assert.deepEqual(Object.values(ART_OF).filter((a) => !DRAWINGS[a]), [], 'a board drawn with no drawing of the registry');
  assert.deepEqual(Object.keys(KITS).filter((id) => !IDS.includes(id)), [], 'KITS: a board not drawn');
});

/** The resources a board's places put a part of: { name -> highest index placed }. */
async function placesUsed(id, board) {
  const used = new Map();
  const use = (name, idx = 0) => used.set(name, Math.max(used.get(name) ?? -1, idx));
  for (const q of (await drawingOf(id)).places(board)) {
    // (a part of a resource of its own: a button's or a switch's res, an LED's part, the Starter Kit's BTN_NORTH, #6611)
    const d1 = q.kind === 'digit' && /^an_d1_(\d)$/.exec(q.part ?? '');   // (a digit of a second display, an_d1's, #6643)
    if (d1) { use('an_d1', +d1[1]); use('seg_d1', 6); }
    else if (q.kind === 'digit' && q.part) use(q.part, 6);   // (a digit of a hexN resource, #6762)
    else if (q.kind === 'digit') { use('an', q.k); use('seg', 6); } else if (['sw', 'btn'].includes(q.kind)) use(q.res ?? q.kind, q.k);
    // (an LED of a resource of its own: its res, an RGB LED's (rgbPlaces, #8363: the Cmod A7's led0_rgb, #8400), else by its
    // part's name, its index stripped: the OrangeCrab's rgb_n0..rgb_n2, #6639)
    else if (q.kind === 'led') { const own = [q.part, q.part?.replace(/\d+$/, '')].find((n) => board.resources.some((r) => r.name === n)); use(q.res ?? own ?? 'led', q.k); }
    else if (q.kind === 'port') use(q.res, q.k);
  }
  return used;
}

for (const id of IDS) {
  test(`${id}'s drawing (${ART_OF[id]}): the resources it places parts of exist on the board with enough pins; its parts all placed`, async () => {
    const board = boards.find((b) => b.id === id);
    const used = await placesUsed(id, board);
    for (const [name, maxIdx] of used) {
      const r = board.resources.find((x) => x.name === name);
      assert.ok(r, `${id}: resource '${name}' used by the drawing`);
      assert.ok(r.pins.length > maxIdx, `${id}: '${name}' has ${r.pins.length} pin(s), the drawing uses index ${maxIdx}`);
    }
    // and conversely the board's LEDs / switches / buttons / digits all have a part (a header kit's: those on the board)
    for (const name of ['led', 'sw', 'btn', 'an']) {
      const r = board.resources.find((x) => x.name === name);
      if (r) assert.equal((used.get(name) ?? -1) + 1, KITS[id]?.[name] ?? r.pins.length, `${id}: its ${name} pins placed`);
    }
    // and every hexN digit (the Terasic boards', #6762)
    for (const r of board.resources.filter((x) => /^hex\d+$/.test(x.name))) assert.ok(used.has(r.name), `${id}: ${r.name} is drawn`);
  });
}

test('core wiring: a design with ports named after the board resources is connected through its UCF', async () => {
  const { boardWiring } = await import('../core/emulate.js');
  const { boardAutoAssign } = await import('../packages/silinx-fpga/src/ucf.js');
  for (const id of IDS) {
    const board = boards.find((b) => b.id === id);
    const names = ['led', 'sw', 'btn', 'an', 'seg'].filter((n) => board.resources.some((r) => r.name === n));
    const ports = names.map((n) => {
      const r = board.resources.find((x) => x.name === n);
      const w = r.pins.length;
      return { name: n, dir: n === 'sw' || n === 'btn' ? 'in' : 'out', width: w, msb: w > 1 ? w - 1 : null, lsb: w > 1 ? 0 : null };
    });
    const { assignments, unmatched } = boardAutoAssign(ports, board);
    assert.deepEqual(unmatched, [], `${id}: every port matched`);
    // boardWiring takes the elaborated ports: { name, dir, sig: { t: { w, left, right } } }
    const eports = ports.map((p) => ({ name: p.name, dir: p.dir, sig: { t: { w: p.width, left: p.msb ?? undefined, right: p.lsb ?? undefined, desc: true } } }));
    const wiring = boardWiring({ ports: eports, assignments, board });
    const bits = ports.reduce((n, p) => n + p.width, 0);
    // (the Tang Nano 20K's display beside eight LEDs of a top without LED_LOW, on LED2..LED5's lines: its anodes those LEDs' too, #8770; the Tang Nano
    // 1K's AN0..AN2 its RGB LED's, #10299)
    const lit = wiring.bits.filter((b) => b.port === 'an' && b.kind === 'led').map((b) => b.res.name);
    assert.deepEqual(lit, { tangnano20k: Array(4).fill('led_n'), tangnano1k: Array(3).fill('rgb_n') }[id] ?? [], id);
    assert.equal(wiring.bits.length - lit.length, bits, `${id}: all ${bits} port bits on board resources`);
    assert.deepEqual(wiring.unmapped, []);
  }
});
