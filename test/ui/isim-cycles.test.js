// UI (#11736): SSim's Edit Stimuli, its cycles' dashed lines: under the waves, the buses' outlines and their values, whose text no line is
// seen through (an unknown value's and the selected row's too), in the window and in Print's picture; not drawn when the cycles
// are a few pixels apart. Read from the canvas: every pixel a wave or a value has with Edit Stimuli off it has with it on.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });

const INC = 'module inc(input en, input [3:0] a, output [3:0] y, output [3:0] u);\n  assign y = a + en;\n  assign u = 4\'bx;\nendmodule\n';
// The rows' pixels with Edit Stimuli off and on, `scale` ps a pixel: { over: a wave's or a value's changed by the lines,
// lines: those the lines show on the background, behind: those seen through a value's text }; `print`: of Print's picture
const look = (page, scale, print = false) => page.eval(async (ps, paper) => {
  const { view, el } = window.Silinx.active, st = view.state, { RULER_H, ROW_H } = await import('/js/isim.js');
  st.fit = false; st.t0 = 0; st.scale = ps;
  const rows = st.rows.length;
  const shot = async (on) => {
    st.stim.on = on;
    view.redraw();
    if (!paper) { const c = el.querySelector('canvas.isim-waves'); return { c, k: c.width / c.getBoundingClientRect().width }; }
    const box = document.createElement('div');
    box.innerHTML = __tt.html(view.printView().body);
    const imgs = [...box.querySelectorAll('img')], i = imgs.at(-1);
    await i.decode();
    const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
    c.getContext('2d').drawImage(i, 0, 0);
    return { c, k: c.height / parseFloat(i.style.height) };
  };
  // (each row's pixels, over the 32 cycles alone: past the end of the simulation the background is another)
  let zoom = 1;
  const data = async (on) => {
    const { c, k } = await shot(on); zoom = k;
    const w = Math.min(c.width, Math.floor(320000 / ps * k) - 1);
    // (from a copy: a canvas read is drawn another way after, its smoothed edges a little different)
    const copy = document.createElement('canvas'); copy.width = c.width; copy.height = c.height;
    const g = copy.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0);
    return Array.from({ length: rows }, (_, i) => new Uint32Array(g.getImageData(0, Math.round((RULER_H + i * ROW_H) * k), w, Math.round(ROW_H * k)).data.buffer.slice(0)));
  };
  const off = await data(false), on = await data(true);
  st.stim.on = false; view.redraw();
  // (a smoothed edge lets a little of the line under it through: a pixel of a wave crossed by a line changes by far more)
  const far = (a, b, by = 80) => [0, 8, 16].some((n) => Math.abs((a >>> n & 255) - (b >>> n & 255)) > by);
  let over = 0, lines = 0, drawn = true;
  off.forEach((row, r) => {
    // (its background: the colour most of its pixels have)
    const n = new Map(); for (const p of row) n.set(p, (n.get(p) ?? 0) + 1);
    const bg = [...n].sort((a, b) => b[1] - a[1])[0][0];
    if (row.length - n.get(bg) < 100) drawn = false;
    row.forEach((p, i) => { if (p !== on[r][i]) { if (p === bg) lines++; else if (far(p, on[r][i])) over++; } });
  });
  // (behind the text of a's second value, at 120 ns, and of u's, in the middle of what is shown: a cycle's line falls there)
  let behind = 0;
  for (const [r, ns] of [[1, 120], [3, null]]) {
    const W = off[r].length / Math.round(ROW_H * zoom), x = ns ? ns * 1000 / ps * zoom : W / 2;
    off[r].forEach((p, i) => { const dy = Math.floor(i / W) / zoom; if (Math.abs(i % W - x) < 3 * zoom && dy > 7 && dy < 13 && far(p, on[r][i], 20)) behind++; });
  }
  return { over, lines, drawn, behind };
}, scale, print);

uiTest('#11736 Edit Stimuli\'s dashed lines are under the waves and the values, in SSim and in Print; none when the cycles are too close', () => env, async (page) => {
  await makeProject(env, { name: 'Cycles', files: { 'xc3s250e/src/inc.v': INC }, top: 'inc' });
  await page.openProject('Cycles');
  await page.eval(() => window.SilinxApp.runSimulation('inc'));
  await page.waitFor(() => { const d = window.Silinx.active; return d?.id === 'isim:inc' && d.view && !d.view.state.running && d.view.now > 0; }, [], { what: 'SSim', timeout: 30000 });
  // en changes each cycle of 10 ns, a every 8 (its value's text over several cycles' lines); u is always unknown
  await page.eval(async () => {
    const { normalizeStimuli } = await import('/core/stimuli.js'), { view } = window.Silinx.active;
    const each = (f) => Array.from({ length: 32 }, (_, k) => f(k));
    view.state.stim.m = normalizeStimuli({ version: 1, clock: null, periodNs: 20, stepNs: 10, cycles: 32, inputs: { en: each((k) => String(k % 2)), a: each((k) => (k & 8 ? '1100' : '0101')) }, expected: {} },
      [{ name: 'en', dir: 'in', width: 1 }, { name: 'a', dir: 'in', width: 4 }, { name: 'y', dir: 'out', width: 4 }, { name: 'u', dir: 'out', width: 4 }]);
    view.restart(true);
    await view.runFor(320000);
  });
  // a cycle 10 pixels, then 25, wide: the lines there, none over a wave or a value
  for (const scale of [1000, 400]) {
    const r = await look(page, scale);
    assert.deepEqual([r.drawn, r.lines > 100, r.over, r.behind], [true, true, 0, 0], `${scale} ps a pixel: ${JSON.stringify(r)}`);
  }
  const paper = await look(page, 1000, true);
  assert.deepEqual([paper.drawn, paper.lines > 100, paper.over, paper.behind], [true, true, 0, 0], `Print: ${JSON.stringify(paper)}`);
  // 2 pixels apart: none
  assert.deepEqual(await look(page, 5000), { over: 0, lines: 0, drawn: true, behind: 0 });
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
}, { timeout: 120000 });
