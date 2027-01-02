// The level of a chip's reset (#12265, #12271, core/chip-reset-level.js): designs made at random of registers that are reset, loaded,
// left out of the reset, that come to rest, latch or shift, their reset of either level, asynchronous or through one register or two,
// with initial values and without: an accepted design's level is never the wrong one without a doubt said. Seeded: the same at each run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../core/c-hdl-ready.js';
import { chipRun } from '../core/chip-export.js';
import { levelFinder, resetLevels } from '../core/chip-reset-level.js';
import { compile, elaborate } from '../core/compile.js';
import { defaultPins, projectOf } from '../core/tiny-tapeout.js';

// [its declaration, what it does in reset, what it does out of it]; %: its number
const PIECES = [['reg [3:0] c%; reg d%;', 'c% <= 0;', 'begin if (c% != 15) c% <= c% + 1; d% <= c% == 15; end'], ['reg [3:0] c%;', 'c% <= a;', 'if (c% != 0) c% <= c% - 1;'],
  ['reg l%;', 'l% <= 0;', 'if (a[0]) l% <= 1;'], ['reg q%;', 'q% <= 0;', 'q% <= a[1];'], ['reg q%;', 'q% <= 1;', 'q% <= a[1] & a[2];'], ['reg r%;', '', 'r% <= a[3];'], ['reg r%;', '', 'r% <= a[3] ^ b[0];'],
  ['reg [1:0] s%;', 's% <= 0;', 'case (s%) 0: if (a[0]) s% <= 1; 1: s% <= 2; default: s% <= 3; endcase'], ['reg [3:0] h%;', 'h% <= 0;', 'h% <= {h%[2:0], a[2]};'], ['reg [3:0] h%;', '', 'h% <= {h%[2:0], a[2]};'],
  ['reg f%;', '', 'f% <= 1;'], ['reg f%;', 'f% <= 0;', 'f% <= 1;'], ['reg [7:0] w%;', 'w% <= 8\'h55;', 'w% <= w% + b;'], ['reg [7:0] w%;', '', 'w% <= w% + b;'], ['reg k%;', 'k% <= 0;', 'k% <= b == 4;'],
  ['reg [1:0] z%;', 'z% <= 0;', 'if (z% != 2) z% <= z% + 1;'], ['reg e%;', 'e% <= a[0];', 'e% <= ~e%;']];
// how the reset reaches the registers: itself, through one register or two, a glitch filter of two or three, a debouncing counter
const WAYS = [['', ''], ['  reg sy;; always @(posedge clk) sy <= ON;\n', 'sy'], ['  reg [1:0] sy;; always @(posedge clk) sy <= {sy[0], ON};\n', 'sy[1]'], ['  reg [1:0] sy;; always @(posedge clk) sy <= {sy[0], ON};\n', '&sy'],
  ['  reg [2:0] sy;; always @(posedge clk) sy <= {sy[1:0], ON};\n', '&sy'], ['  reg [2:0] sy;; always @(posedge clk) if (!(ON)) sy <= 0; else if (sy != 7) sy <= sy + 1;\n', 'sy == 7']];
function designs(seed, count) {
  const any = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; }, out = [];
  while (out.length < count) {
    const pieces = Array.from({ length: 1 + any(4) }, () => PIECES[any(PIECES.length)]), high = !!any(2), stages = any(6), async_ = !stages && !!any(2), init = any(2) ? ' = 0;' : ';';
    if (!pieces.some(p => p[1])) continue;
    const [decl, reset, runs] = [0, 1, 2].map(k => pieces.map((p, i) => p[k].replaceAll('%', i)).join(' ')), on = `${high ? '' : '!'}rst`, names = [...decl.matchAll(/(\w+);/g)].map(m => m[1]);
    out.push({ high, text: `module m (input clk, input rst, input [3:0] a, input [3:0] b, output y);
  ${decl.replaceAll(';', init)}
${WAYS[stages][0].replace(/;;/g, init).replace('ON', on)}  always @(posedge clk${async_ ? ` or ${high ? 'posedge' : 'negedge'} rst` : ''}) if (${WAYS[stages][1] || on}) begin ${reset} end else begin ${runs} end
  assign y = ^{${names.join(', ')}};
endmodule
` });
  }
  return out;
}

test('#12265 #12271 designs at random: an accepted one\'s reset is at its level, or its level is asked for or said to be a guess', () => {
  const count = { right: 0, doubt: 0, refused: 0 };
  for (const { high, text } of designs(2027, 500)) {
    const r = chipRun([{ path: 'm.v', lang: 'verilog', text }], 'm', { export: { kind: 'tinytapeout', period: 20 } });
    if (!r.plan) { count.refused++; continue; }
    const { pins, ask } = defaultPins(r.plan), shown = [...r.plan.resets, ...r.plan.levels].filter(x => x.sure !== false), doubt = !shown.some(x => x.name === 'rst');
    // (an active-low rst is asked about; not shown, it is its name's, active high, said to be a guess, or asked about as the check took it)
    if (!doubt) assert.deepEqual([shown.map(x => x.name), pins.rst, ask.map(x => x.high)], [['rst'], high ? '!rst_n' : undefined, high ? [] : [false]], text);
    else if (pins.rst === undefined) assert.deepEqual(ask, [{ name: 'rst', high: false, shown: false }], text);
    else assert.match(projectOf(r.plan, { title: 'A', author: 'B', description: 'C' }).warnings?.join() ?? '', /<rst> is taken as a reset active high, which the design does not show/);
    count[doubt ? 'doubt' : 'right']++;
  }
  // (a doubt said of every design would pass too: many of these come to rest as their reset leaves them, or reset few registers, late)
  assert.ok(count.right > 80 && count.doubt < 300, JSON.stringify(count));
});

test('#12265 the finder: a bit of a bus; an input no register reads, data, an enable: not shown; no clock; the time over', () => {
  const design = (ports, body) => elaborate(compile([{ path: 'm.v', lang: 'verilog', text: `module m (${ports});\n${body}\nendmodule\n` }]), 'm');
  const d = design('input clk, input [2:0] btn, input unused_rst, input d, input en, input x, output reg q, output reg p, output reg r', '  always @(posedge clk) begin if (!btn[1]) q <= 0; else q <= d; if (en) p <= d; r <= x; end'), sig = n => d.top.ports.find(x => x.name === n).sig;
  const level = levelFinder(d);
  assert.deepEqual([level(sig('btn'), 1), level(sig('btn'), 0), level(sig('unused_rst')), level(sig('x')), level(sig('en')), level(sig('clk'))], [false, null, null, null, null, null]);
  assert.deepEqual(resetLevels(design('input rst, input a, output y', '  assign y = a & ~rst;')), []);
  // (the time counts from the first question: the check asks after runs of its own)
  const late = levelFinder(d), now = Date.now;
  Date.now = () => now() + 60000;
  try { assert.equal(late(sig('btn'), 1), false); } finally { Date.now = now; }
  const two = design('input clk, input rst, input d, output reg q', '  always @(posedge clk) if (!rst) q <= 0; else q <= d;');
  assert.deepEqual([resetLevels(two), resetLevels(two, { budget: -1 })], [[{ name: 'rst', high: false }], []]);
});
