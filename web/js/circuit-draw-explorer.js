// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Explorer 16/32's own parts on the bench (#8362, web/js/circuit-draw-board.js): its LEDs D3 to D10, its buttons S3,
// S6, S5 and S4, its LCD's rows, its potentiometer R6's knob and its temperature sensor's reading, where the board has
// them (web/js/emulator-explorer.js EXPLORER_PLACES), drawn as they are at rest, and on the bench's run (Try it) as the
// board shows them: `live` its state (core/bench-emu-explorer.js explorerState's { leds, held, analog, lcd }, with the
// buttons as set, `ins`). A button is pressed while held (data-input bd-btn, its name its resource); R6 and the TC1047A
// set by their − and + (data-input bd-nudge, data-lever −1 or 1). Each its tip, its name and pin (#8517). In the board's
// drawing's coordinates.
import { sv } from './dom.js';
import { EXPLORER_PLACES } from './emulator-explorer.js';
import { partTip, tipped } from './circuit-draw-tips.js';

// (their values at rest: R6 half way, 25 °C; core/bench-emu-explorer.js EXPLORER_ANALOG's)
const REST = { R6: 0.5, TC1047A: 25 };

/** The parts of the Explorer 16/32 `id` drawn into `art` (its drawing's group), `live` what it shows on the bench's run, or null. */
export function drawExplorerParts(art, id, live = null) {
  for (const q of EXPLORER_PLACES) {
    const { x, y, w, h } = q, tip = partTip(id, q.part);
    if (q.kind === 'led') {
      const v = live?.leds?.[q.part] ?? 0;
      art.append(tipped(sv('rect', { x: x - w / 2, y, width: w, height: h, rx: 1, 'data-part': q.part,
        class: `circ-bd-led${v > 0.05 ? ' circ-bd-on' : ''}`, ...(v > 0.05 ? { 'fill-opacity': 0.3 + 0.7 * v } : {}) }), tip));
    } else if (q.kind === 'btn') {
      const on = !!(live?.held?.[q.part] || live?.ins?.[`${q.part}0`]);
      art.append(tipped(sv('g', { 'data-part': q.part, ...(live ? { 'data-input': 'bd-btn', 'data-res': q.part, 'data-lever': '0' } : {}) },
        sv('rect', { x: x - w / 2, y, width: w, height: h, rx: 3, class: `circ-bd-btn circ-bd-btn-dark${on ? ' circ-bd-pressed' : ''}` }),
        sv('circle', { cx: x, cy: y + h / 2, r: w * (on ? 0.25 : 0.3), class: 'circ-bd-cap circ-bd-cap-dark' })), tip));
    } else if (q.kind === 'lcd') {
      art.append(tipArea(q, tip));
      // (its two rows of 16 characters, as the HD44780 shows them)
      (live?.lcd ?? []).slice(0, 2).forEach((t, r) => art.append(sv('text', { x: x - w / 2 + 12, y: y + 34 + r * 30, class: 'circ-exp-lcd', 'data-row': String(r), 'data-no-i18n': 'true' }, t)));
    } else if (q.kind === 'pot') {
      // (its knob along its slot, at its share of its travel)
      const v = live?.analog?.R6 ?? REST.R6, kw = 16, x0 = x - w / 2 + 20;
      art.append(tipArea(q, tip), tipped(sv('rect', { x: x0 + (w - 40 - kw) * v, y: y + 6, width: kw, height: h - 12, rx: 2, class: 'circ-exp-knob', 'data-part': q.part }), tip));
      if (live) art.append(...nudges(q, x, y + h + 13, `${Math.round(v * 100)} %`));   // (under its slide)
    } else if (q.kind === 'temp') {
      art.append(tipArea(q, tip));
      if (!live) continue;
      const t = live.analog?.TC1047A ?? REST.TC1047A;
      art.append(...nudges(q, x + 70, y + 24, `${Math.round(t)} °C`));   // (right of it, above S4)
    }
  }
}

// (these two the PICDEMs' too, web/js/circuit-draw-picdem.js, web/js/circuit-draw-picdem4.js)
// (a part with nothing of its own drawn over it, its LCD, R6's slot, the TC1047A: its place, its tip)
export const tipArea = (q, tip) => tipped(sv('rect', { x: q.x - q.w / 2, y: q.y, width: q.w, height: q.h, class: 'circ-tip-area' }), tip);

// a part's − and + on the bench's run, its value between them (a click: data-input bd-nudge, data-lever −1 or 1);
// `gap` from the middle to each, `up` the value's height over them, `side` where it starts, right of the middle (0:
// centred on it), `cls` a class more of it
export function nudges(q, x, y, value, { gap = 30, up = 0, side = 0, cls = '' } = {}) {
  const btn = (dx, t, dir) => sv('g', { class: 'circ-temp-btn', 'data-input': 'bd-nudge', 'data-res': q.part, 'data-lever': String(dir) },
    sv('rect', { x: x + dx - 8, y: y - 8, width: 16, height: 16, rx: 2 }), sv('text', { x: x + dx, y: y + 4, 'text-anchor': 'middle', 'data-no-i18n': 'true' }, t));
  return [btn(-gap, '−', -1), btn(gap, '+', 1), sv('text', { x: x + side, y: y + 4 - up, 'text-anchor': side ? 'start' : 'middle', class: `circ-exp-val${cls && ` ${cls}`}`, 'data-value': q.part, 'data-no-i18n': 'true' }, value)];
}
