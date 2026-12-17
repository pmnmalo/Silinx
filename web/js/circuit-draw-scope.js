// The circuit editor's drawing of an oscilloscope (#5383, core/circuit-scope.js): its case above its two probes' leads
// (CH1 yellow, CH2 cyan), its screen of 10 × 8 divisions with its traces from its trigger (its level a mark at the
// screen's left, its time a mark at the top; each channel's 0 V a mark at its left), its front panel under it as a bench
// scope's (#6803: each group's legend printed over it, each key's tip): HORIZONTAL (the time base between a − and a +), the
// trigger's level, source, slope and mode, and a row a channel (#8799): its key, lit while it is on, its VERTICAL scale
// between a − and a +, its POSITION's ▼ and ▲ (each a click: data-input scope-*: on the bench an edit of the part's
// settings, while trying it the run's view alone, web/js/circuit-editor.js); its cursors (a click on the screen sets
// one, then the other: their Δt and 1/Δt, each channel's volts at them, read on the screen) and each channel's
// measurements (its frequency f, its period T, its duty cycle D, its Vpp, its mean Vavg; a dash while nothing is
// measured). While not trying it: its settings, an empty screen. Its look: web/css/circuit-editor.css.
import { sv } from './dom.js';
import { DIVS, measureText } from '/core/scope.js';
import { scopeSettings } from '/core/circuit-scope.js';
import { formatSi } from '/core/circuit-analog-parts.js';
import { t } from './i18n.js';

const P = 20, W = 12 * P, H = 0.8 * W, ROWS = 8, CASE_H = H + 9.45 * P;
const txt = (x, y, s, cls = 'circ-scope-text', anchor = 'start') => sv('text', { x, y, 'text-anchor': anchor, class: cls, 'data-no-i18n': 'true' }, s);
const tip = (s) => sv('title', { 'data-no-i18n': 'true' }, t(s));
const btn = (x, y, label, input, w = P * 0.8, cls = '') => sv('g', { class: `circ-temp-btn circ-scope-btn${cls}`, 'data-input': input },
  sv('rect', { x: x - w / 2, y: y - P * 0.5, width: w, height: P * 0.7, rx: 2 }), sv('text', { x, y: y + 1, 'text-anchor': 'middle', 'data-no-i18n': 'true' }, label), tip(TIPS[input]));
// (a group's legend, printed on the panel over its keys)
const legend = (x, y, s) => sv('text', { x, y, 'text-anchor': 'middle', class: 'circ-scope-legend', 'data-no-i18n': 'true' }, t(s));
// what each key does (its tip)
const TIPS = {
  'scope-t-down': 'Time base: less time a division (a faster sweep)', 'scope-t-up': 'Time base: more time a division (a slower sweep)',
  'scope-v-down': 'CH1\'s scale: fewer volts a division (a taller trace)', 'scope-v-up': 'CH1\'s scale: more volts a division (a shorter trace)',
  'scope-v2-down': 'CH2\'s scale: fewer volts a division (a taller trace)', 'scope-v2-up': 'CH2\'s scale: more volts a division (a shorter trace)',
  'scope-ch1': 'CH1 on or off (lit while it is on)', 'scope-ch2': 'CH2 on or off (lit while it is on)',
  'scope-p1-down': 'CH1\'s position: half a division lower', 'scope-p1-up': 'CH1\'s position: half a division higher',
  'scope-p2-down': 'CH2\'s position: half a division lower', 'scope-p2-up': 'CH2\'s position: half a division higher',
  'scope-source': 'Trigger source: the channel whose edge starts the screen, CH1 or CH2',
  'scope-edge': 'Trigger slope: its source\'s rising (↑) or falling (↓) edge',
  'scope-l-down': 'Trigger level: 0.1 V lower', 'scope-l-up': 'Trigger level: 0.1 V higher',
  'scope-mode': 'Trigger mode: AUTO sweeps without a trigger, NORMAL waits for one, SINGLE keeps the first (a click arms it again)',
};
const MODES = { auto: 'AUTO', normal: 'NORMAL', single: 'SINGLE' };

/** A channel's name at its probe: CH1, or the signal on it (CH1 led(0); CH1 — none; a long one its last 16 characters). */
const probe = (p, k) => {
  if (!p.probes) return `CH${k + 1}`;
  const n = p.probes[k];
  return `CH${k + 1} ${n == null ? '—' : n.length > 16 ? `…${n.slice(-15)}` : n}`;
};

/** A time said as the scope says it: 1 ms, 500 µs. */
const sec = (s) => formatSi(s, 's');

/** The body of an oscilloscope, appended to g (its pins are circuit-draw.js's); `live` while trying it: { screen, settings,
 *  cursors: [t…] (s, from the screen's start) }, else none. p.probes: each channel's signal named at its probe (the Board
 *  Emulator's, #6812: [name|null, name|null]; a long one shortened, whole in its channel's list). */
export function drawScope(g, p, live) {
  const st = live?.settings ?? scopeSettings(p), ox = p.x * P, oy = p.y * P;
  const x0 = ox - 6 * P, y0 = oy - P * 1.2 - CASE_H, sx = x0 + P * 0.6, sy = y0 + P * 1.4, bottom = y0 + CASE_H;
  // its case, its probes' leads
  g.append(sv('path', { d: `M${ox},${oy}V${bottom}M${ox + P},${oy}V${bottom}`, class: 'circ-an-lead' }),
    sv('path', { d: `M${ox},${oy - P * 0.4}v${-P * 0.6}`, class: 'circ-scope-ch1 circ-scope-lead' }), sv('path', { d: `M${ox + P},${oy - P * 0.4}v${-P * 0.6}`, class: 'circ-scope-ch2 circ-scope-lead' }),
    sv('rect', { x: x0, y: y0, width: W + P * 1.2, height: CASE_H, rx: 5, class: 'circ-scope-case' }),
    sv('text', { x: x0 + P * 0.6, y: y0 + P * 0.9, class: 'circ-scope-title', 'data-no-i18n': 'true' }, `${p.label || p.id}  `,
      ...[0, 1].flatMap((k) => [k ? (p.probes ? '  ' : ' ') : '', sv('tspan', { class: `circ-scope-ch${k + 1}`, 'data-probe': k + 1 }, probe(p, k))])));
  // its screen: its grid, its centre lines
  const scr = sv('g', { 'data-input': 'scope-screen' });
  scr.append(sv('rect', { x: sx, y: sy, width: W, height: H, class: 'circ-scope-screen' }), tip('Cursors: a click on the screen sets A, then B: the time between them and each channel\'s volts at them'));
  for (let k = 1; k < DIVS; k++) scr.append(sv('path', { d: `M${sx + k * W / DIVS},${sy}v${H}`, class: `circ-scope-grid${k === DIVS / 2 ? ' mid' : ''}` }));
  for (let k = 1; k < ROWS; k++) scr.append(sv('path', { d: `M${sx},${sy + k * H / ROWS}h${W}`, class: `circ-scope-grid${k === ROWS / 2 ? ' mid' : ''}` }));
  g.append(scr);
  // (a channel's 0 V its position's divisions above the bottom, two at first: a logic's 0 to 5 V on 1 V a division fits;
  // its volts on its own scale)
  const scale = [st.vdiv, st.vdiv2], pos = [st.pos1, st.pos2], on = [st.on1, st.on2];
  const yOf = (v, k = 0) => sy + H - (pos[k] + v / scale[k]) * H / ROWS;
  const clip = (y) => Math.min(sy + H, Math.max(sy, y));
  const s = live?.screen;
  if (s) {
    const xOf = (t) => sx + (t - s.t0) / (s.t1 - s.t0) * W;
    s.ch.forEach((c, k) => {
      if (!c.on || !c.t.length) return;
      let d = '';
      for (let i = 0; i < c.t.length; i++) {
        const v = c.v[i];
        if (!Number.isFinite(v)) continue;
        const x = Math.max(sx, Math.min(sx + W, xOf(c.t[i]))), y = clip(yOf(v, k)), xn = i + 1 < c.t.length ? Math.max(sx, Math.min(sx + W, xOf(c.t[i + 1]))) : sx + W;
        d += `${d ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}H${xn.toFixed(1)}`;
      }
      if (d) g.append(sv('path', { d, class: `circ-scope-trace circ-scope-ch${k + 1}` }));
    });
    if (s.trig != null) g.append(sv('path', { d: `M${xOf(s.trig)},${sy}l-4,-6h8z`, class: `circ-scope-mark circ-scope-ch${st.source}` }));
    if (s.waiting) g.append(sv('text', { x: sx + W / 2, y: sy + H / 2, 'text-anchor': 'middle', class: 'circ-scope-wait', 'data-no-i18n': 'true' }, t('Waiting for the trigger')));
    // the cursors, a line each, and what they read
    (live.cursors ?? []).forEach((u, i) => g.append(sv('path', { d: `M${sx + u / (s.t1 - s.t0) * W},${sy}v${H}`, class: 'circ-scope-cursor' }), txt(sx + u / (s.t1 - s.t0) * W + 2, sy + H - 3, String.fromCharCode(65 + i), 'circ-scope-text')));
  }
  // (the trigger's level on its source's scale; each channel on, its 0 V, its number at the screen's left)
  g.append(sv('path', { d: `M${sx},${clip(yOf(st.level, st.source - 1))}l-6,-4v8z`, class: `circ-scope-mark circ-scope-ch${st.source}` }));
  [0, 1].filter((k) => on[k]).forEach((k) => { const y = clip(yOf(0, k)); g.append(sv('path', { d: `M${sx},${y}l7,-4v8z`, class: `circ-scope-mark circ-scope-zero circ-scope-ch${k + 1}` }), txt(sx + 8, y + 3, String(k + 1), `circ-scope-zero-text circ-scope-ch${k + 1}`)); });
  // its front panel, each group's legend over it: HORIZONTAL (the time base) and the trigger's level, each between − and
  // +; the trigger's source, slope and mode; a row a channel: its key, its VERTICAL scale, its POSITION
  const by = sy + H + P * 1.5, ly = by - P * 0.75;
  g.append(legend(sx + P * 2.4, ly, 'HORIZONTAL'), legend(sx + P * 7.5, ly, 'TRIG LEVEL'),
    btn(sx + P * 0.4, by, '−', 'scope-t-down'), txt(sx + P * 2.4, by + 1, `${sec(st.tdiv)}/div`, 'circ-scope-text', 'middle'), btn(sx + P * 4.4, by, '+', 'scope-t-up'),
    btn(sx + P * 5.6, by, '−', 'scope-l-down'), txt(sx + P * 7.5, by + 1, formatSi(st.level, 'V'), 'circ-scope-text', 'middle'), btn(sx + P * 9.4, by, '+', 'scope-l-up'));
  const ty = by + P * 1.65, tly = ty - P * 0.75;
  g.append(legend(sx + P * 1.1, tly, 'TRIG SOURCE'), legend(sx + P * 3.3, tly, 'SLOPE'), legend(sx + P * 6.0, tly, 'TRIG MODE'),
    btn(sx + P * 1.1, ty, `CH${st.source}`, 'scope-source', P * 2), btn(sx + P * 3.3, ty, st.edge === 'fall' ? '↓' : '↑', 'scope-edge'),
    btn(sx + P * 6.0, ty, t(MODES[st.mode]), 'scope-mode', P * 2.6));
  const cy = ty + P * 1.65;
  g.append(legend(sx + P * 3.65, cy - P * 0.75, 'VERTICAL'), legend(sx + P * 7.1, cy - P * 0.75, 'POSITION'));
  [0, 1].forEach((k) => {
    const y = cy + k * P, n = k + 1, v = k ? 'scope-v2' : 'scope-v';
    g.append(btn(sx + P * 0.8, y, `CH${n}`, `scope-ch${n}`, P * 1.4, ` circ-scope-chkey circ-scope-ch${n}${on[k] ? ' on' : ''}`),
      btn(sx + P * 2.1, y, '−', `${v}-down`), txt(sx + P * 3.65, y + 1, `${formatSi(scale[k], 'V')}/div`, `circ-scope-text${on[k] ? '' : ' circ-scope-off'}`, 'middle'), btn(sx + P * 5.2, y, '+', `${v}-up`),
      btn(sx + P * 6.6, y, '▼', `scope-p${n}-down`), btn(sx + P * 7.6, y, '▲', `scope-p${n}-up`));
  });
  // its readouts: the cursors' on the screen (its top left), each channel's measurements under the panel
  const cur = live?.cursors ?? [];
  if (s && cur.length === 2) {
    const dt = Math.abs(cur[1] - cur[0]), at = (k, u) => { const c = s.ch[k]; let v = NaN; for (let i = 0; i < c.t.length && c.t[i] <= s.t0 + u; i++) v = c.v[i]; return v; };
    [`Δt ${sec(dt)} 1/Δt ${dt ? formatSi(1 / dt, 'Hz') : '–'}`, `A→B ${[0, 1].filter((k) => s.ch[k].on).map((k) => `CH${k + 1} ${formatSi(at(k, cur[0]), 'V')} → ${formatSi(at(k, cur[1]), 'V')}`).join(' ')}`]
      .forEach((l, i) => g.append(txt(sx + 4, sy + P * (0.55 + 0.5 * i), l, 'circ-scope-cur')));
  }
  [0, 1].forEach((k) => {
    const m = s?.m[k] && s.ch[k].on ? measureText(s.m[k]) : null, y = cy + P * (2.05 + 0.6 * k);
    g.append(m ? txt(x0 + P * 0.6, y, `CH${k + 1} f ${m.frequency} T ${m.period} D ${m.duty} Vpp ${m.vpp} Vavg ${m.mean}`, `circ-scope-meas circ-scope-ch${k + 1}`)
      : txt(x0 + P * 0.6, y, `CH${k + 1} f – T – D – Vpp – Vavg –`, `circ-scope-unmeasured circ-scope-ch${k + 1}`));
  });
}
