// Usability tests (#9253, area D): what a person reads on a circuit's analog instruments while trying it, and the
// references it is checked against. An oscilloscope's trace read off its screen as a person reads it: each point of its
// drawn path turned back into a time (its screen ten divisions of its time base, the trigger a division in) and a voltage
// (its channel's zero mark, its volts a division); the RC's time constant from a capacitor's charge; a board's
// seven-segment displays read as the digits they show.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ED = '.doc:not([hidden]) .circuit-editor';

/** The time constant of a capacitor charging towards `vhigh` through a resistor, from its trace's points (s, V) between
 *  the step at `t0` and the next one at `t1` (its discharge after it left out): each point's (t − t0) / ln((vhigh − v0) /
 *  (vhigh − v)), v0 the first point's, taken where the charge is between a tenth and nine tenths done; their median, or
 *  NaN with too few points. */
export function rcTau({ t, v }, t0, vhigh, t1 = Infinity) {
  const i0 = t.findIndex((x) => x >= t0);
  if (i0 < 0) return NaN;
  const v0 = v[i0], span = vhigh - v0, taus = [];
  for (let i = i0 + 1; i < t.length && t[i] < t1; i++) {
    const done = (v[i] - v0) / span;
    if (done > 0.1 && done < 0.9 && t[i] > t0) taus.push((t[i] - t0) / Math.log(span / (vhigh - v[i])));
  }
  if (taus.length < 5) return NaN;
  taus.sort((a, b) => a - b);
  return taus[taus.length >> 1];
}

/** An SVG path's points (M, L and H commands: an oscilloscope trace's), [[x, y]]. */
export function pathPoints(d) {
  const out = [];
  let y = 0;
  for (const [, c, args] of d.matchAll(/([MLH])\s*([^MLH]*)/g)) {
    const n = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (c === 'H') for (const x of n) out.push([x, y]);
    else for (let k = 0; k + 1 < n.length; k += 2) { y = n[k + 1]; out.push([n[k], y]); }
  }
  return out;
}

const SEGS = { '1111110': '0', '0110000': '1', '1101101': '2', '1111001': '3', '0110011': '4', '1011011': '5', '1011111': '6', '1110000': '7',
  '1111111': '8', '1111011': '9', '1110111': 'A', '0011111': 'B', '1001110': 'C', '0111101': 'D', '1001111': 'E', '1000111': 'F' };
/** Seven-segment patterns (a..g, '1' lit) read as the hexadecimal digits they show ('?' for another), the rightmost
 *  display first in `digits` (a board's AN0), the text as it is read: its leftmost first. */
export const sevenSeg = (digits) => digits.map((d) => SEGS[d] ?? '?').reverse().join('');

/** The circuit editor's analog readings on `page`. */
export function analogActions(page) {
  return {
    /** The oscilloscope `id`'s channel `ch` (1, 2) as its screen shows it: { t: [s from the screen's left], v: [V] }, its
     *  settings `tdiv` and `vdiv` (its Properties'). */
    trace: (id, ch, { tdiv, vdiv }) => page.eval((ed, i, k, td, vd) => {
      const g = document.querySelector(`${ed} .circ-canvas [data-id=${i}]`), sc = g.querySelector('.circ-scope-screen');
      const x0 = +sc.getAttribute('x'), w = +sc.getAttribute('width'), h = +sc.getAttribute('height');
      const zero = +/^M[-\d.]+,(-?[\d.]+)/.exec(g.querySelector(`.circ-scope-zero.circ-scope-ch${k}`).getAttribute('d'))[1];
      return { d: g.querySelector(`.circ-scope-trace.circ-scope-ch${k}`)?.getAttribute('d') ?? '', x0, w, h, zero, td, vd };
    }, ED, id, ch, tdiv, vdiv).then(({ d, x0, w, h, zero, td, vd }) => {
      const pts = pathPoints(d);
      return { t: pts.map(([x]) => ((x - x0) / w) * 10 * td), v: pts.map(([, y]) => ((zero - y) / (h / 8)) * vd) };
    }),
    /** The oscilloscope's measurement lines (`CH1 f … Vavg …`). */
    measures: (id) => page.eval((ed, i) => [...document.querySelectorAll(`${ed} .circ-canvas [data-id=${i}] .circ-scope-meas, ${ed} .circ-canvas [data-id=${i}] .circ-scope-unmeasured`)].map((t) => t.textContent), ED, id),
    /** A sensing part's − or + clicked while trying it (a potentiometer's, a generator's duty). */
    async nudge(id, up = true) {
      const at = await page.eval((ed, i, u) => { const r = document.querySelector(`${ed} .circ-canvas [data-id=${i}] [data-input="sense-${u ? 'up' : 'down'}"] rect`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ED, id, up);
      await page.click(at);
    },
    /** A board's displays and LEDs on the bench's run (its part `id`): { display (sevenSeg's), leds ('1' lit, the highest first) }. */
    board: (id) => page.eval((i) => { const b = window.Silinx.active.circuitEditor.sim().boards()[i]; return b ? { digits: b.digits.map((d) => d?.seg?.join('') ?? '0000000'), leds: [...b.leds].reverse().join('') } : null; }, id)
      .then((b) => (b ? { display: sevenSeg(b.digits), leds: b.leds } : null)),
    /** Until the board `id` shows `want` ({ display, leds }), or `ms` passed: what it shows then. */
    async until(id, want, ms = 60000) {
      let got = null;
      for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(300)) {
        got = await this.board(id);
        if (JSON.stringify(got) === JSON.stringify(want)) break;
      }
      return got;
    },
  };
}
