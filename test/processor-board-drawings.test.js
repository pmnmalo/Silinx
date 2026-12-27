// The processor boards' drawings against their makers' figures (#10734, #10735, #10736, #10737): what is printed on them and
// where, read from their SVG.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../scripts/web-import-hooks.mjs';
import { BOARD_ART, BOARD_PARTS } from '../core/circuit-boards.js';

// each text of a drawing: what it says, its colour, its box (a letter about 0.6 of its size wide; turned: read upward)
const texts = (art) => [...art.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" fill="([^"]+)" font-size="([\d.]+)" text-anchor="(\w+)"([^>]*)>([^<]*)</g)].map(([, x, y, fill, size, anchor, rest, raw]) => {
  const t = raw.replaceAll('&lt;', '<').replaceAll('&gt;', '>'), s = Number(size), w = t.length * s * 0.6, a = { start: 0, middle: w / 2, end: w }[anchor], X = Number(x), Y = Number(y);
  return { t, fill, x: X, y: Y, box: rest.includes('rotate(') ? [X - s * 0.7, Y - w + a, X, Y + a] : [X - a, Y - s * 0.7, X - a + w, Y] };
});
const rects = (art) => [...art.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*fill="([^"]+)"/g)].map((m) => ({ box: [+m[1], +m[2], +m[1] + +m[3], +m[2] + +m[4]], fill: m[5] }));
const over = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
// a pin's place on its board's drawing
const place = (id, q) => { const a = BOARD_ART[id]; return { x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch }; };
const pinsOf = (id) => BOARD_PARTS.find((d) => d.type === id).pins;

test('#10734 the ESP32 DevKits print TX and RX once each, at their own chip\'s UART0; the S3\'s GPIO21 and GPIO20 their numbers', async () => {
  const { esp32DevkitArt } = await import('../web/js/emulator-esp32-devkit.js');
  for (const [id, tx, rx] of [['esp32-c3-devkitm', 'GPIO21', 'GPIO20'], ['esp32-s3-devkitc', 'GPIO43', 'GPIO44']]) {
    const all = texts(esp32DevkitArt(id).art), x = (name) => place(id, pinsOf(id).find((p) => p.name === name)).x + 3;
    for (const [t, name] of [['TX', tx], ['RX', rx]]) assert.deepEqual(all.filter((q) => q.t === t).map((q) => q.x), [x(name)], `${id} ${t}`);
    if (id === 'esp32-s3-devkitc') for (const n of ['21', '20']) assert.deepEqual(all.filter((q) => q.t === n).map((q) => q.x), [x(`GPIO${n}`)], n);
  }
});
