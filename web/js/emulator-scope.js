// The Board Emulator's oscilloscope (#5383, core/scope.js): a box of its side panel, two channels each a one-bit signal of
// the design or a vector's bit (a port, a board's pin, an internal signal: core/emulator-view.js's choices, by its name
// from the top, `led(0)`, its whole path its tip, #6812), its level at the board's I/O voltage (3.3 V), drawn as the
// circuit editor's oscilloscope (web/js/circuit-draw-scope.js), each channel's signal named at its probe's: its time
// base, scale and trigger (its knobs, a click), its cursors (a click on its screen), its measurements. A channel picked
// in its list or by a Watch row's CH1 / CH2 (setChannel); its channels and settings kept in the project (the module's
// view, #6812). From the event-driven engine's waveforms (the compiled engine keeps none: its channels disabled with the
// reason as their tip, said once in the console when the box is used, #6256, not at every open, #6400). Refreshed ten
// times a second while it is seen; a channel's waveform recorded from when it is chosen.
import { h, sv } from './dom.js';
import { drawScope } from './circuit-draw-scope.js';
import { scopeSettings } from '/core/circuit-scope.js';
import { waveTrace, triggerTime, measure, turnKnob, DIVS } from '/core/scope.js';
import { scopeChoices, emulatorViewOf, withEmulatorView, resolveEmulatorView } from '/core/emulator-view.js';
import { intervalWhileSeen } from './when-hidden.js';
import { onLanguageChange } from './i18n.js';

const P = 20, X = 6, Y = 20.65;   // (the scope drawn as a part at (X, Y): its case from (0, 8) to (264, 413) pixels)
const IO_VOLTS = 3.3;

/** The box (null: a design with no one-bit signal): { draw(), stop(), setChannel(k, name), channels() } (stop(): its
 * timer and its watcher, by the emulator's destroy(): held once its box is gone, the timer never looked again and kept
 * the closed emulator alive, #5763).
 * ctx: { design, sim, side, compiled(), note(text, kind) (the emulator's console line), view ({ module, project(),
 * setProject(pj) }: the project's view of the module, #6812) }. */
export function mountEmuScope({ design, sim, side, compiled, note = () => {}, view = null }) {
  const bits = scopeChoices(design);
  if (!bits.length) return null;
  const saved = view ? emulatorViewOf(view.project(), view.module) : {};
  const settings = scopeSettings({ tdiv: 1e-6, vdiv: 1, level: 1.6, ...saved.scope }), ch = resolveEmulatorView({ scope: saved.scope }, design).ch;
  for (const [k, n] of ['ch1', 'ch2'].entries()) if (saved.scope?.[n] != null && !ch[k]) note(`the oscilloscope's CH${k + 1} was on '${saved.scope[n]}', not a one-bit signal of the design now: CH${k + 1} left empty.`, 'warn');
  let cursors = [], frozen = null;
  // (its channels and settings kept in the project, #6812)
  const save = () => view?.setProject(withEmulatorView(view.project(), view.module, { scope: { ch1: ch[0]?.name ?? null, ch2: ch[1]?.name ?? null, ...settings } }));
  const pick = (k) => {
    const s = h('select', { class: `emu-scope-ch${k + 1}` }, h('option', { value: '' }, `CH${k + 1}: pick a signal…`),
      ...bits.map((b, i) => h('option', { value: String(i), title: b.full, 'data-no-i18n': '' }, b.name)));
    s.addEventListener('change', () => { ch[k] = s.value === '' ? null : bits[Number(s.value)]; chosen(k); save(); });
    return s;
  };
  const tip = (k) => `The signal on CH${k + 1} (${k ? 'cyan' : 'yellow'}): a one-bit signal of the design or a vector's bit, by its name from the top; a Watch row's CH${k + 1} puts its signal here too.`;
  const svg = sv('svg', { class: 'emu-scope-svg', viewBox: '-4 4 272 413', width: '100%' });
  const box = h('div', { class: 'emu-box emu-scope circuit-editor' }, h('h4', {}, 'Oscilloscope'), pick(0), pick(1), svg);
  const picks = [...box.querySelectorAll('select')];
  // a channel chosen: its list showing it, its waveform recorded from now
  function chosen(k) {
    picks[k].value = ch[k] ? String(bits.indexOf(ch[k])) : '';
    if (!compiled()) record(ch[k]);
    frozen = null;
    draw();
  }
  let said = false;
  // (the compiled engine: why, once, when the user tries the scope, #6400; the compiled engine is the default)
  box.addEventListener('pointerdown', () => {
    if (!compiled() || said) return;
    said = true;
    note('the oscilloscope needs the event-driven engine (Engine ▸ Event-driven (debugging)): the compiled one keeps no waveforms.');
  });
  const watch = side.querySelector('.emu-watch');   // the Watch stays the side panel's first box (#1399, #5671)
  if (watch) watch.after(box); else side.append(box);
  svg.addEventListener('pointerdown', (e) => {
    const i = e.target.closest?.('[data-input]');
    if (!i) return;
    if (i.dataset.input === 'scope-screen') {
      const r = i.getBoundingClientRect();
      cursors = [...(cursors.length >= 2 ? [] : cursors), Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * settings.tdiv * DIVS];
    } else { if (turnKnob(settings, i.dataset.input)) cursors = []; save(); }
    frozen = null;
    draw();
  });
  // the screen now: each channel's trace from its waveform, from the trigger (core/circuit-scope.js's screen, its
  // traces the waveforms')
  // (the emulator records no waveform but its outputs' for each run: a channel's own recorded from when it is chosen, and
  // again after a power cycle; its oldest half let go past 200 000 changes)
  function record(c) {
    const s = c?.s;
    if (!s) return;
    if (!s.wave) s.wave = { t: [sim.now], v: [s.val] };
    else if (s.wave.t.length > 200000) { s.wave.t.splice(0, 100000); s.wave.v.splice(0, 100000); }
  }
  function screen() {
    ch.forEach(record);
    const now = sim.now * 1e-12, span = settings.tdiv * DIVS, on = [settings.on1, settings.on2];   // (a channel off: no trace, #8799)
    const tr = ch.map((c) => (c ? waveTrace(c.s.wave, now - 20 * span, IO_VOLTS, c.bit) : null));
    const src = tr[settings.source - 1];
    const trig = src ? triggerTime(src, settings, now, span * 0.9) : null;
    const waiting = trig == null && settings.mode !== 'auto';
    const t0 = trig != null && !waiting ? trig - span * 0.1 : now - span, t1 = t0 + span;
    return { t0, t1, trig: waiting ? null : trig, waiting, ch: tr.map((x, k) => (x && !waiting ? { ...x.window(t0, t1), on: on[k] } : { t: [], v: [], on: !!x && on[k] })),
      m: tr.map((x) => (x && !waiting && x.t.length ? measure(x, t0, t1) : null)) };
  }
  function draw() {
    if (!box.isConnected) { tick.stop(); return; }
    // (the compiled engine: no waveform; the channels disabled, why in their tip and once in the console, #6256: no message in the box)
    const off = !!compiled();
    picks.forEach((s, k) => {
      s.disabled = off;
      s.title = off ? 'The oscilloscope needs the event-driven engine (Engine ▸ Event-driven (debugging)): the compiled one keeps no waveforms.' : tip(k);
    });
    const s = compiled() || !ch.some(Boolean) ? null : settings.mode === 'single' && frozen ? frozen : screen();
    if (s && settings.mode === 'single' && s.trig != null) frozen = s;
    const g = sv('g', { 'data-id': 'scope' });
    drawScope(g, { id: 'Scope', type: 'oscilloscope', x: X, y: Y, ...settings, probes: ch.map((c) => c?.name ?? null) }, s ? { screen: s, settings, cursors } : null);
    svg.replaceChildren(g);
    drawnAt = sim.now;
  }
  // (its timer redraws only once the simulation has moved on: paused, powered off or settled, nothing drawn, no frame, #5706)
  let drawnAt = null;
  const tick = intervalWhileSeen(box, 100, () => { if (!box.isConnected) { tick.stop(); return; } if (sim.now !== drawnAt) draw(); });
  // (its legends and tips in the language chosen, even while the emulator is paused, #6803)
  const offLang = onLanguageChange(() => { if (box.isConnected) draw(); else offLang(); });
  ch.forEach((c, k) => { if (c) chosen(k); });
  draw();
  return { draw, stop: () => { tick.stop(); offLang(); },
    /** a channel put on a signal by its name (a Watch row's CH1 / CH2), or none (null); false: no such one-bit signal */
    setChannel(k, name) { const c = name == null ? null : bits.find((b) => b.name === name); if (name != null && !c) return false; ch[k] = c; chosen(k); save(); return true; },
    channels: () => ch.map((c) => c?.name ?? null) };
}
