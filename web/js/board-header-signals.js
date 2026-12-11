// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The design's signals at an FPGA board's connector pins (#8074): each pin of its Pmods and headers (its bench part's pins
// with a package pin, core/circuit-boards.js BOARD_PARTS) that the design's constraints put a port on, that port written
// by the pin toward the board's nearest edge, over the connector's body, else away from it, cut shorter where it would
// cover something: never over the silkscreen nor the board's parts; in the Board Emulator's yellow, outlined (read on
// any board's colour). In the drawing's own coordinates (core/circuit-boards.js BOARD_ART), so that the bench (web/js/circuit-draw-board.js), the Board Emulator and the System Emulator
// (web/js/emulator-board.js) and I/O Pin Planning's Board view (web/js/pinplanner-board.js) draw them alike.
import { sv } from './dom.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';

// (9 pixels, monospace: a character 6 wide at most, 7 above its baseline and 2 under it; a pixel's margin round)
const CH = 6, UP = 8, DOWN = 3;
const FLIP = { up: 'down', down: 'up', left: 'right', right: 'left' };
const cut = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/** The signals at the connector pins of the board part `d` (its definition: BOARD_PARTS') as SVG texts in its drawing's
 *  coordinates; `portAt(loc)` the port on a package pin (upper case), or null; `keep` the boxes they must not cover (its
 *  silkscreen's and its parts', web/js/circuit-draw-board.js boardObstacles), null: none known. Each by its pin toward the
 *  board's nearest edge, else away from it or along its row, cut shorter (its whole name in its tip) where it would cover
 *  something; a pin with no room for 3 characters (2 and …) left unwritten. */
export function headerSignals(d, portAt, keep = null) {
  const a = BOARD_ART[d?.art ?? d?.board];
  if (!a) return [];
  const pins = d.pins.filter((q) => q.loc).map((q) => ({ q, x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch }));
  // (what they keep off: the drawing's, every connector pin's pad, the labels written before)
  const taken = [...(keep ?? []), ...d.pins.map((q) => { const x = a.pin1[0] + q.dx * a.pitch, y = a.pin1[1] + q.dy * a.pitch; return { l: x - 3, t: y - 3, r: x + 3, b: y + 3, pin: q.name }; })];
  const r = a.pitch * 0.4, out = [];
  for (const p of pins) {
    const s = portAt(String(p.q.loc).toUpperCase());
    if (!s) continue;
    const edges = { up: p.y, down: a.h - p.y, left: p.x, right: a.w - p.x };
    const near = Object.keys(edges).reduce((m, k) => (edges[k] < edges[m] ? k : m));
    // (the text's box, n characters long, toward dir)
    const box = (dir, n) => {
      const len = n * CH + 1;
      return dir === 'up' ? { l: p.x + 3 - UP, r: p.x + 3 + DOWN, t: p.y - r - len, b: p.y - r } : dir === 'down' ? { l: p.x + 3 - UP, r: p.x + 3 + DOWN, t: p.y + r, b: p.y + r + len }
        : dir === 'left' ? { l: p.x - r - len, r: p.x - r, t: p.y + 3 - UP, b: p.y + 3 + DOWN } : { l: p.x + r, r: p.x + r + len, t: p.y + 3 - UP, b: p.y + 3 + DOWN };
    };
    const fits = (b) => b.l >= 0 && b.t >= 0 && b.r <= a.w && b.b <= a.h && !taken.some((o) => o.pin !== p.q.name && cut(b, o));
    let best = null;
    // (toward the edge, away from it, then along its row, between its neighbours: the longest that fits, the first of those)
    const side = near === 'up' || near === 'down' ? ['right', 'left'] : ['down', 'up'];
    for (const dir of [near, FLIP[near], ...side]) {
      for (let n = s.length; n >= Math.min(s.length, 3) && !(best && best.n >= n); n--) if (fits(box(dir, n))) { if (!best || n > best.n) best = { dir, n }; break; }
      if (best?.n === s.length) break;
    }
    if (!best) continue;
    const { dir, n } = best, text = n >= s.length ? s : `${s.slice(0, n - 1)}…`;
    taken.push(box(dir, n));
    const at = dir === 'up' ? { x: p.x + 3, y: p.y - r, 'text-anchor': 'start', transform: `rotate(-90 ${p.x + 3} ${p.y - r})` }
      : dir === 'down' ? { x: p.x + 3, y: p.y + r, 'text-anchor': 'end', transform: `rotate(-90 ${p.x + 3} ${p.y + r})` }
        : dir === 'left' ? { x: p.x - r, y: p.y + 3, 'text-anchor': 'end' } : { x: p.x + r, y: p.y + 3, 'text-anchor': 'start' };
    const t = sv('text', { ...at, class: 'bd-pin-port', 'data-pin': p.q.name, 'data-no-i18n': 'true' }, text);
    if (text !== s) t.append(sv('title', {}, s));
    out.push(t);
  }
  return out;
}

/** The board `id`'s bench part (its connectors' pins), or null. */
export const boardPartOf = (id) => BOARD_PARTS.find((x) => x.type === `fpga-${id}`) ?? null;

/** The signals at the connector pins of the board `id` over its drawing `pcb` (the Board Emulator's or I/O Pin Planning's
 *  frame), once its boxes to keep off are measured (web/js/circuit-draw-board.js boardObstaclesSoon). */
export function headerSignalsOn(pcb, id, portAt) {
  const d = boardPartOf(id);
  if (!pcb || !d) return;
  import('./circuit-draw-board.js').then((m) => m.boardObstaclesSoon(d)).then((keep) => {
    const over = headerSignalsOver(id, portAt, keep);
    pcb.querySelector(':scope > .bd-pin-ports')?.remove();
    if (over) pcb.append(over);
  }).catch(() => {});
}

/** An SVG over a board's drawing (its Board Emulator's or I/O Pin Planning's frame, as large as its BOARD_ART's drawing)
 *  with the signals at its connector pins (headerSignals', `keep` its boxes to keep off), or null. */
export function headerSignalsOver(id, portAt, keep = null) {
  const d = boardPartOf(id), a = BOARD_ART[id];
  const texts = d && a ? headerSignals(d, portAt, keep) : [];
  if (!texts.length) return null;
  return sv('svg', { class: 'bd-pin-ports', width: a.w, height: a.h, viewBox: `0 0 ${a.w} ${a.h}`, 'data-no-i18n': 'true' }, ...texts);
}
