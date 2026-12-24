// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's drawing of a shield (#6321, core/circuit-shields.js): the Multi-function Shield as the real board,
// seen from above on its Uno: its blue PCB from the Uno's power jack to its right edge, its headers over the Uno's, its
// buzzer and its reset button on the left, its four-digit display in the middle, its LEDs D1–D4 on the right, its buttons
// S1–S3 under them, its potentiometer at the bottom left, the silkscreen's names. While trying it: the digits as the eye
// sees them, the LEDs lit, a button down while held (data-input key, data-lever its index), the buzzer's tone. Its id
// under it. Its look: web/css/circuit-editor.css.
import { sv } from './dom.js';
import { segment, lampLook } from './circuit-draw-parts.js';
import { MFS_LEDS, MFS_BUTTONS } from '/core/circuit-shields.js';

const P = 20;

/** The body of a shield, appended to g (its pins are circuit-draw.js's): `leds` its lamps' states, `inputs` its buttons'
 *  (held), `shield` its state ({ digits, buzzer }) while trying it. */
export function drawShield(g, p, d, { leds = null, glow = null, inputs = null, shield = null } = {}) {
  const at = (x, y) => [(p.x + x) * P, (p.y + y) * P];
  const { x0, y0, x1, y1 } = d.size, [ox, oy] = at(x0, y0);
  const silk = (x, y, text, anchor = 'middle') => { const [sx, sy] = at(x, y); return sv('text', { x: sx, y: sy, 'text-anchor': anchor, class: 'circ-sh-silk', 'data-no-i18n': 'true' }, text); };
  // (its PCB, what selects it)
  g.append(sv('rect', { x: ox, y: oy, width: (x1 - x0) * P, height: (y1 - y0) * P, rx: 6, class: 'circ-sh-pcb' }));
  // (its headers over the Uno's: the top row (D13…D8, D7…D0), the bottom row (power, A0…A5))
  for (const [from, to, y] of [[0, 9, 0], [11, 18, 0], [5, 11, 19], [13, 18, 19]]) {
    const [hx, hy] = at(from - 0.5, y - 0.5);
    g.append(sv('rect', { x: hx, y: hy, width: (to - from + 1) * P, height: P, rx: 2, class: 'circ-sh-header' }));
  }
  // (its buzzer, top left; its reset button under it)
  const [bx, by] = at(-0.6, 4.5), bz = shield?.buzzer;
  g.append(sv('circle', { cx: bx, cy: by, r: 1.6 * P, class: `circ-buzz-body${bz?.sounding ? ' on' : ''}` }), sv('circle', { cx: bx, cy: by, r: 0.3 * P, class: 'circ-buzz-hole' }), silk(-0.6, 2.4, 'BUZZER'));
  if (bz?.sounding) g.append(silk(-0.6, 7, `${bz.hz} Hz`));
  // (the display: four digits, a common-anode module, its segments red)
  const [dx, dy] = at(2.2, 5.2);
  g.append(sv('rect', { x: dx, y: dy, width: 10.6 * P, height: 5.2 * P, rx: 2, class: 'circ-seg-body' }));
  for (let k = 0; k < 4; k++) digit(g, dx + (0.7 + k * 2.55) * P, dy + 0.7 * P, shield?.digits?.[k]);
  // (the LEDs D1–D4, its right edge's column)
  MFS_LEDS.forEach(([name], i) => {
    const [lx, ly] = at(15.4, 3.2 + i * 1.6), look = lampLook(Array.isArray(leds) ? leds[i] : null, glow?.[i]);
    g.append(sv('rect', { x: lx - 0.45 * P, y: ly - 0.3 * P, width: 0.9 * P, height: 0.6 * P, rx: 1, class: `circ-led circ-led-red${look.cls}`, ...look.style }), silk(17.1, 3.4 + i * 1.6, name, 'start'));
  });
  // (the buttons S1–S3 along its bottom, each held while the pointer is down)
  MFS_BUTTONS.forEach(([name, pin], i) => {
    const [cx, cy] = at(8.6 + i * 3.2, 14.6), down = Array.isArray(inputs) ? !!inputs[i] : false, s = P * 1.1;
    g.append(sv('g', { class: 'circ-sh-btn', 'data-input': 'key', 'data-lever': String(i) },
      sv('rect', { x: cx - s, y: cy - s, width: 2 * s, height: 2 * s, rx: 2, class: 'circ-btn-body' }),
      sv('circle', { cx, cy, r: P * 0.55, class: `circ-btn-cap${down ? ' down' : ''}` })), silk(8.6 + i * 3.2, 16.6, `${name}-${pin}`));
  });
  // (the potentiometer, bottom left: a blue trimmer, its brass screw)
  const [px, py] = at(1.8, 14.6);
  g.append(sv('rect', { x: px - 1.1 * P, y: py - 1.1 * P, width: 2.2 * P, height: 2.2 * P, rx: 2, class: 'circ-sh-pot' }), sv('circle', { cx: px, cy: py, r: 0.55 * P, class: 'circ-sh-screw' }), silk(1.8, 16.8, 'A0'));
  g.append(sv('text', { x: ox, y: oy + (y1 - y0) * P + 14, class: 'circ-label', 'data-no-i18n': 'true' }, p.label || p.id));
}

// one digit of the display: a … g, dp at (x, y), its 2 x 3.8 steps; `s` its segments' states ('on', 'off')
function digit(g, x, y, s) {
  const w = 1.4 * P, h = 3.8 * P, t = 2.4, l = x + 0.2 * P, r = l + w, m = y + h / 2, b = y + h;
  const bars = [[l, y, r, y], [r, y, r, m], [r, m, r, b], [l, b, r, b], [l, m, l, b], [l, y, l, m], [l, m, r, m]];
  const slant = (px, py) => [px + (m - py) * 0.1, py];
  bars.forEach(([a, c, e, f], i) => g.append(sv('path', { d: segment(slant(a, c), slant(e, f), t), class: `circ-seg circ-led-red${s?.[i] === 'on' ? ' lit' : ''}`, 'data-seg': 'abcdefg'[i] })));
  g.append(sv('circle', { cx: r + 0.3 * P, cy: b, r: t, class: `circ-seg circ-led-red${s?.[7] === 'on' ? ' lit' : ''}`, 'data-seg': 'dp' }));
}
