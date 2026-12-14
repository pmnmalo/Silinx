// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A board's WS2812 (#8368, core/ws2812.js): its data in decoded as the Worldsemi WS2812B datasheet times it (a 0's high 0.4
// µs, a 1's 0.8 µs, read against their midpoint, 0.6 µs; a bit 1.25 µs ±600 ns; a low of 50 µs or more a reset showing the
// 24 bits received, green, red, blue): a known colour, its bits checked against the colour's own (an independent reference:
// the bytes written bit by bit), shown only at its reset; the next frame's; highs far from the datasheet's read by the
// midpoint; a bad bit period said once and the colour kept; a frame of fewer bits not shown,
// the bits after 24 passed on (not shown); then a small Verilog design sending a colour, compiled with the WS2812 watched
// (core/compiled-watch.js) and read as the Tang Nano 20K's board (core/emulate-board-watch.js BoardReader).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ws2812Decoder, ws2812Changes, ws2812Pin, WS2812_TIMING } from '../core/ws2812.js';
import { compileNetlist, CompiledSim, portBit } from '../core/compiled-sim.js';
import { boardWiring } from '../core/emulate.js';
import { boardWatch, BoardReader } from '../core/emulate-board-watch.js';
import { BOARDS } from '../core/boards.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const P = 37037;   // (the Tang Nano 20K's 27 MHz, ps)
const NS = P / 1000;
const end = (ch) => ch[ch.length - 2];
// a frame's changes written by hand (the reference): each bit of g, r, b, most significant first, as a high of t0 or t1 ns
function byHand(rgb, { t0 = 400, t1 = 800, bit = 1250, from = 0, more = [] } = {}) {
  const [r, g, b] = rgb, out = [from, 0];
  let t = from + 2000;
  const bits = [...[g, r, b].flatMap((v) => [...v.toString(2).padStart(8, '0')].map(Number)), ...more];
  for (const v of bits) { out.push(t, 1, t + Math.round((v ? t1 : t0) / NS), 0); t += Math.round(bit / NS); }
  return { changes: out, end: t };
}

test('#8368 the datasheet\'s times', () => {
  assert.deepEqual(WS2812_TIMING, { t0h: 400, t1h: 800, mid: 600, bit: [650, 1850], reset: 50000 });
});

test('#8368 a known colour: shown at its reset, not before; its bits the colour\'s own', () => {
  const d = new Ws2812Decoder(P), { changes, end: e } = byHand([0x40, 0x10, 0xc0]);
  d.feed(changes);
  assert.equal(d.colour(), null, 'dark before its reset');
  d.flush(e + Math.floor(49000 / NS));
  assert.equal(d.colour(), null, 'a low of 49 µs no reset');
  d.flush(e + Math.ceil(50000 / NS));
  assert.deepEqual(d.colour(), [0x40, 0x10, 0xc0]);
  assert.deepEqual(d.errors(), []);
  // (the helper's frames the same: the last one shown)
  const d2 = new Ws2812Decoder(P), ch = ws2812Changes([[255, 0, 0], [0, 255, 0], [1, 2, 3]], P);
  d2.feed(ch); d2.flush(end(ch) + 2000);
  assert.deepEqual(d2.colour(), [1, 2, 3]);
});

test('#8368 a reset between frames: each frame\'s colour in turn', () => {
  const d = new Ws2812Decoder(P), ch = ws2812Changes([[10, 20, 30], [200, 100, 0]], P);
  // (the first frame's 24 bits, then the second's first rising edge: the first shown)
  d.feed(ch.slice(0, 2 + 24 * 4));
  assert.equal(d.colour(), null);
  d.feed(ch.slice(2 + 24 * 4, 4 + 24 * 4));
  assert.deepEqual(d.colour(), [10, 20, 30]);
  d.feed(ch.slice(4 + 24 * 4));
  assert.deepEqual(d.colour(), [10, 20, 30], 'until the second\'s reset');
  d.flush(end(ch) + Math.ceil(50000 / NS) + 1);
  assert.deepEqual(d.colour(), [200, 100, 0]);
  // (power off and on: dark again)
  d.reset();
  assert.equal(d.colour(), null);
});

test('#8368 a high read against the midpoint (0.6 µs): 0.3 µs and 0.56 µs a 0, 0.63 µs and 1 µs a 1', () => {
  for (const [t0, t1] of [[300, 1000], [560, 630]]) {
    const d = new Ws2812Decoder(P), { changes, end: e } = byHand([0xa5, 0x3c, 0x81], { t0, t1 });
    d.feed(changes); d.flush(e + 2000);
    assert.deepEqual([d.colour(), d.errors()], [[0xa5, 0x3c, 0x81], []], `${t0} / ${t1} ns`);
  }
});

test('#8368 a bad bit period: said once, the colour kept until a good frame', () => {
  const d = new Ws2812Decoder(P);
  const good = ws2812Changes([[1, 2, 3]], P);
  d.feed(good); d.flush(end(good) + 2000);
  assert.deepEqual(d.colour(), [1, 2, 3]);
  // bits of 2 µs (their highs right): out of 1.25 µs ±600 ns, said once
  const slow = byHand([9, 9, 9], { bit: 2000, from: end(good) + 2000 });
  d.feed(slow.changes); d.flush(slow.end + 2000);
  assert.deepEqual(d.colour(), [1, 2, 3], 'the colour kept');
  assert.deepEqual(d.errors(), ['The WS2812\'s data: a bit of 2 µs, not 1.25 µs ±0.6 µs; its colour not changed until the next reset (a low of 50 µs or more)']);
  // bits of 0.6 µs: too short
  const fast = byHand([9, 9, 9], { bit: 600, t1: 450, t0: 200, from: slow.end + 2000 });
  d.feed(fast.changes); d.flush(fast.end + 2000);
  assert.deepEqual(d.colour(), [1, 2, 3]);
  assert.match(d.errors().join('\n'), /^The WS2812's data: a bit of 0\.\d+ µs, not 1\.25 µs ±0\.6 µs;/);
  // a good frame after: shown, nothing said
  const next = byHand([7, 8, 9], { from: fast.end + 2000 });
  d.feed(next.changes); d.flush(next.end + 2000);
  assert.deepEqual([d.colour(), d.errors()], [[7, 8, 9], []]);
});

test('#8368 fewer than 24 bits not shown; the bits after 24 passed on, not shown', () => {
  const d = new Ws2812Decoder(P), { changes, end: e } = byHand([5, 6, 7]);
  d.feed(changes.slice(0, 2 + 23 * 4)); d.flush(e + 2000);
  assert.equal(d.colour(), null);
  // (a frame of 32 bits: its first 24 the colour, the 8 after them another LED's)
  const d2 = new Ws2812Decoder(P), f = byHand([5, 6, 7], { more: [1, 1, 1, 1, 1, 1, 1, 1] });
  d2.feed(f.changes); d2.flush(f.end + 2000);
  assert.deepEqual([d2.colour(), d2.errors()], [[5, 6, 7], []]);
});

// a design sending GRB 0x1040C0 every frame, at 27 MHz: a 0's high 11 cycles (407 ns), a 1's 22 (815 ns), a bit 34 (1.26 µs),
// 1500 cycles low (55.6 µs) between frames
const WS_V = `module ws (input clk, output reg din = 0);
  localparam [23:0] GRB = 24'h1040C0;
  reg [4:0] k = 0; reg [5:0] c = 0; reg [10:0] gap = 0; reg busy = 0;
  wire v = GRB[5'd23 - k];
  always @(posedge clk) begin
    if (!busy) begin din <= 0; if (gap == 11'd1500) begin gap <= 0; busy <= 1; k <= 0; c <= 0; end else gap <= gap + 1; end
    else begin
      din <= c < (v ? 6'd22 : 6'd11);
      if (c == 6'd33) begin c <= 0; if (k == 5'd23) busy <= 0; else k <= k + 1; end else c <= c + 1;
    end
  end
endmodule
`;

test('#8368 a design\'s WS2812 data compiled, watched and read as the Tang Nano 20K\'s board: its colour', async () => {
  const out = await yosysNode(['-q', '-p', 'read_verilog -sv ws.v; prep -flatten -top ws; memory -nomap; opt_clean -purge; write_json ws.json'], { 'ws.v': WS_V });
  const json = JSON.parse(out['ws.json']);
  // the compiled engine's own record of the pin: as the decoder reads it
  const model = compileNetlist(json, { top: 'ws', clock: 'clk', watch: { ws2812: { din: portBit(json, 'ws', 'din', 0) } } });
  const cs = new CompiledSim(model);
  cs.cycle(4000);
  const d = new Ws2812Decoder(P);
  d.feed(cs.ws2812.take()); d.flush(cs.cycles);
  assert.deepEqual([d.colour(), d.errors()], [[0x40, 0x10, 0xc0], []]);
  // the board's: its rgb_led's pin (79) the WS2812's data in
  const board = BOARDS.find((b) => b.id === 'tangnano20k');
  const wiring = boardWiring({ ports: [{ name: 'clk', dir: 'in', sig: { t: { w: 1, scalar: true } } }, { name: 'din', dir: 'out', sig: { t: { w: 1, scalar: true } } }], assignments: { clk: { loc: '4' }, din: { loc: '79' } }, board });
  assert.equal(ws2812Pin(wiring)?.port, 'din');
  const w = boardWatch(json, 'ws', wiring, board);
  const r = new BoardReader(new CompiledSim(compileNetlist(json, { top: 'ws', clock: 'clk', watch: w.spec })), w, P, wiring);
  assert.deepEqual(r.ws2812(), { colour: null, errors: [] }, 'dark at first');
  r.cs.cycle(1000);
  assert.deepEqual(r.ws2812(), { colour: null, errors: [] }, 'dark before its first frame');
  r.cs.cycle(3000);
  assert.deepEqual(r.ws2812(), { colour: [0x40, 0x10, 0xc0], errors: [] });
  r.reset();
  assert.deepEqual(r.ws2812(), { colour: null, errors: [] }, 'dark after a reset (the power off and on)');
  // (a board with no WS2812: none read)
  const basys = boardWiring({ ports: [], assignments: {}, board: BOARDS.find((b) => b.id === 'basys2') });
  assert.equal(ws2812Pin(basys), null);
});
