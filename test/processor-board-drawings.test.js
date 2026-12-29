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

test('#10735 the MSP430 LaunchPads (TI\'s SLAU772A and SLAU739, Figure 1): no name over another nor over a jumper, J1\'s at its left, the probe\'s chip, the line through J101, their supply headers', async () => {
  const { msp430Art } = await import('../web/js/emulator-msp430.js');
  for (const [id, headers] of [['msp-exp430g2et', ['J4', 'J5']], ['msp-exp430fr2433', ['J4', 'J5', 'J6']]]) {
    const { art } = msp430Art(id), all = texts(art), jumpers = rects(art).filter((r) => r.fill === '#1c1c1c' && r.box[3] - r.box[1] > 30 && r.box[2] - r.box[0] < 20);
    assert.deepEqual(all.flatMap((a, i) => all.slice(i + 1).filter((b) => over(a.box, b.box)).map((b) => `${a.t} / ${b.t}`)), [], id);
    assert.ok(jumpers.length >= 9, `${id}: ${jumpers.length} jumpers`);
    assert.deepEqual(all.filter((a) => jumpers.some((j) => over(a.box, j.box))).map((a) => a.t), [], id);
    for (const q of pinsOf(id).filter((p) => p.n <= 20)) {
      const p = place(id, q), name = q.name.replace('_', '.'), left = q.dx < 9;
      assert.ok(all.some((a) => a.t === name && Math.abs(a.y - p.y) < 5 && (left ? a.box[2] < p.x : a.box[0] > p.x)), `${id} ${name}`);
    }
    assert.ok(all.some((a) => a.t === 'F5528') && !art.includes('MSP432'), id);
    const line = Number(/<path d="M6 ([\d.]+)H/.exec(art)[1]), j101 = all.find((a) => a.t === 'SBWTDIO');
    assert.equal(jumpers.filter((j) => j.box[1] < line && line < j.box[3]).length, 7, `${id}: the line through J101's seven jumpers`);
    assert.ok(j101.box[1] > line);
    assert.deepEqual(headers.filter((h) => all.filter((a) => a.t === h).length !== 1), [], id);
  }
});

test('#10736 the Picos\' pins\' names: none over a mounting hole; a W\'s over its wireless module\'s shield whole on it, and dark', async () => {
  const { picoArt } = await import('../web/js/emulator-pico.js');
  for (const id of ['pico', 'pico2', 'pico-w', 'pico2-w']) {
    const { art } = picoArt(id), all = texts(art), names = new Set(pinsOf(id).map((p) => p.name));
    const labels = all.filter((a) => names.has(a.t));
    assert.equal(labels.length, 40, id);
    const holes = [...art.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"[^>]*class="emu-hole"/g)].map((m) => m.slice(1).map(Number));
    assert.equal(holes.length, 4);
    // (the nearest point of a name's box to a hole's centre)
    const near = ([x0, y0, x1, y1], [x, y]) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
    assert.deepEqual(labels.filter((a) => holes.some((h) => near(a.box, h) < h[2])).map((a) => a.t), [], id);
    if (!id.endsWith('-w')) continue;
    const shield = rects(art).find((r) => r.box[2] - r.box[0] === 99).box, on = labels.filter((a) => over(a.box, shield));
    assert.deepEqual(on.map((a) => a.t).sort(), ['GP10', 'GP11', 'GP12', 'GP13', 'GP18', 'GP19', 'GP20', 'GP21'], id);
    for (const a of on) assert.ok(a.fill === '#3a3d40' && a.box[1] >= shield[1] && a.box[3] <= shield[3], `${id} ${a.t}: ${a.fill}, ${a.box}`);
  }
});

test('#10737 the Arduino Nano\'s ICSP header and four holes, the Uno\'s crystal, capacitors, second ICSP header, TX and RX LEDs, where Arduino\'s pictures of them have them', async () => {
  const { arduinoArt } = await import('../web/js/emulator-arduino.js');
  const { mcuBoard } = await import('../core/bench-doc.js');
  const draw = (id) => arduinoArt(mcuBoard(id)).art, circles = (art) => [...art.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
  const nano = draw('arduino-nano'), W = BOARD_ART['arduino-nano'].w;
  assert.deepEqual([...nano.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"[^>]*class="emu-hole"/g)].map((m) => [+m[1], +m[2]]), [[18.2, 15.6], [18.2, 159.6], [W - 18.2, 15.6], [W - 18.2, 159.6]]);
  // (its 30 pins' pads and its ICSP header's six, 0.1 inch apart, at the end opposite the USB)
  const pads = circles(nano).filter(([x, , r]) => r === 7 && x !== 179), icsp = pads.filter(([, y]) => y > 50 && y < 125);   // (179: its reset button)
  assert.deepEqual([pads.length, icsp.map(([x, y]) => [Math.round((x - 18.7) / 24), Math.round((y - 62.6) / 24)])], [36, [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]]]);
  const uno = draw('arduino-uno'), all = texts(uno), said = (t) => all.filter((a) => a.t === t).length;
  assert.deepEqual(['ICSP', 'TX', 'RX'].map(said), [2, 1, 1]);
  assert.deepEqual(circles(uno).filter(([, , r]) => r === 21).length, 2, 'its two capacitors');
  assert.equal(circles(uno).filter(([, , r]) => r === 3.5).length, 12, 'its two ICSP headers\' pins');
  assert.match(uno, /<rect x="101" y="176" width="81" height="32" rx="16"/, 'its crystal');
  // (what was added is over no name and over no other part)
  const added = [[72, 35, 126, 71], [101, 176, 182, 208], [105, 291, 149, 335], [155, 291, 199, 335]];
  assert.deepEqual(all.filter((a) => added.some((b) => over(a.box, b))).map((a) => a.t), []);
  assert.deepEqual(rects(uno).filter((r) => added.some((b) => over(r.box, b) && r.box.some((v, i) => Math.abs(v - b[i]) > 0.01))).map((r) => r.box), []);
});
