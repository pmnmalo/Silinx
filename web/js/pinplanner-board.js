// I/O Pin Planning's Board view (#2694): the board drawn as the bench draws it (its SVG drawing, circuit-draw-board.js
// drawBoard, #8372: one drawing of every board), the design's ports written at its parts and its connectors' pins as
// there, its parts the targets of the ports dragged from the Ports panel (pinplanner-ports.js, #2715): the LEDs,
// switches, buttons, the digits of the 7-segment display. A part shows the port bit placed on it; its right-click menu
// takes the bit off it. What the drawing has no part for is dropped on Board Resources' rows (pinplanner.js).
import { sv } from './dom.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';
import { pinLabels } from '/core/pin-board.js';
import { drawBoard, boardDrawing } from './circuit-draw-board.js';

// (a part's name, as the boards' places give it: led3, sw0, btn_n, an2 (a digit), the RGB LED's rgb_red…)
const partName = (q) => q.part ?? (q.kind === 'led' ? `led${q.k}` : q.kind === 'sw' ? `${q.res ?? 'sw'}${q.k}` : q.kind === 'digit' ? `an${q.k}` : q.res ?? `btn${q.k}`);
const PARTS = new Set(['led', 'sw', 'btn', 'digit']);

/**
 * ctx: { host, board, assignments() (the planner's, read at each drawing), pinMenu(event, pin) (the menu of a pin with a
 * bit on it) }. Returns { render() }: the board's drawing loaded the first time (nothing till then).
 */
export function mountPinBoard({ host, board, assignments, pinMenu }) {
  // (the port on a package pin)
  const portOn = (L) => Object.entries(assignments()).find(([, a]) => String(a?.loc || '').toUpperCase() === L)?.[0] || null;
  const resOf = (name) => board.resources.find((r) => r.name === name);
  const bitFor = (res, k = 0) => { const loc = resOf(res)?.pins[k]; return loc ? portOn(String(loc).toUpperCase()) : null; };
  // a part of the drawing: its resource and pin index (led3: led's 4th pin; btn_n: the resource of that name; an2: the
  // third digit), or null (a part of a resource the board lacks)
  const target = (name) => {
    if (resOf(name)) return { res: name, idx: 0 };
    const m = /^(.*?)(\d+)$/.exec(name);
    if (m && m[1] === 'an' && resOf('seg')) return { digit: +m[2] };
    return m && resOf(m[1]) ? { res: m[1], idx: +m[2] } : null;
  };
  // (the board's part on the bench, its drawing and its parts' places: every board's, #8372)
  const part = BOARD_PARTS.find((x) => x.type === `fpga-${board.id}`) ?? null;
  let places = null;
  const loaded = part && BOARD_ART[part.art ?? part.board] ? boardDrawing(part.art ?? part.board).then((f) => { places = f?.[1](board) ?? []; }) : null;

  // the bench's drawing of the board at its own size, the design's ports at its parts and its pins; over each part a
  // target (its box), in the drawing's coordinates
  const svgDrawing = () => {
    const id = part.art ?? part.board, a = BOARD_ART[id], k = 20 / a.pitch;
    const sig = Object.fromEntries(Object.entries(assignments()).filter(([, x]) => x?.loc).map(([n, x]) => [String(x.loc).toUpperCase(), n]));
    const g = sv('g', {});
    drawBoard(g, { x: 0, y: 0, id: board.id, label: board.name }, part, null, sig);
    const ox = -a.pin1[0] * k, oy = -a.pin1[1] * k;
    const s = sv('svg', { class: 'circuit-editor pp-svg', width: a.w, height: a.h + 20 / k, viewBox: `${ox} ${oy} ${a.w * k} ${a.h * k + 20}`, 'data-no-i18n': 'true' }, g);
    const art = g.querySelector('.circ-board-art');
    for (const q of places.filter((x) => PARTS.has(x.kind))) {
      const w = q.w ?? 36, ht = q.h ?? 54;
      art?.append(sv('rect', { x: q.x - w / 2 - 2, y: q.y - 2, width: w + 4, height: ht + 4, rx: 3, 'data-part': partName(q) }));
    }
    return s;
  };

  function render() {
    host.innerHTML = '';
    if (!places) { loaded?.then(render); return; }
    const drawing = svgDrawing();
    // the parts as drop targets, those with a port on them marked
    for (const el of drawing.querySelectorAll('[data-part]')) {
      const t = target(el.dataset.part);
      if (!t) continue;
      el.classList.add('pp-target');
      const [res, idx] = t.digit != null ? ['an', t.digit] : [t.res, t.idx];
      if (t.digit != null) el.dataset.digit = t.digit;
      else { el.dataset.res = t.res; el.dataset.idx = t.idx; }
      const who = bitFor(res, idx), pin = resOf(res).pins[idx];
      el.classList.toggle('pp-on', !!who);
      const tip = t.digit == null ? `${pinLabels(resOf(res))[idx]} (${pin})${who ? `: ${who}` : ''}` : null;
      if (tip && el instanceof SVGElement) el.append(sv('title', {}, tip));
      else if (tip) el.title = tip;
      // (its right-click menu: the bit taken off it)
      el.addEventListener('contextmenu', (e) => pinMenu(e, pin));
    }
    host.append(drawing);
  }

  return { render };
}
