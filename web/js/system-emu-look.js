// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The System Emulator's look into an FPGA's design (#8051 phase 3d), its box of the side panel as the Board Emulator's
// side panel has it (web/js/emulator-side.js): its Watch (the design's signals, their values after each run, on either
// engine), its oscilloscope (web/js/emulator-scope.js on the event-driven engine's waveforms, what changed since the last
// state: the compiled engine keeps none) and its XADC's analog inputs (web/js/emulator-xadc.js: the event-driven
// engine's). The run's worker reads them (core/system-emu-watch.js: `watch`, `scope`, `xadc`); each state's `looks`
// painted here. The Watch and the scope kept in the project as the Board Emulator keeps them (core/emulator-view.js).
//
//   const stop = lookInto(boxesEl, ready, say)   (each FPGA's box of boxesEl, web/js/system-emu-side.js', given its look; ready.onLooks set)
import { h } from './ui.js';
import { mountEmuScope } from './emulator-scope.js';
import { mountEmuXadc } from './emulator-xadc.js';
import { xadcInputs } from '/core/emulate-xadc.js';
import { watchText, watchChoices, scopeChoices, emulatorViewOf, withEmulatorView, resolveEmulatorView } from '/core/emulator-view.js';

// a signal as the worker names it: its whole path, its net (its path less the top's), its width
const stubOf = (design, s) => {
  const pre = `${design.top.path || design.top.name}.`, path = s.path || s.name;
  return { path, net: path.startsWith(pre) ? path.slice(pre.length) : s.name, w: s.t?.w ?? 1 };
};
/** An FPGA's look (its node `id`, its elaborated `design`, `compiled`: its engine the compiled one): { els, paint(looks,
 *  now) (a state's looks of it, its time, ps), stop() }. remote: the run's (web/js/system-remote.js watch, scope, xadc);
 *  note(text, kind): a console line (its node named by the caller, #8170); view: { module, project(), setProject(pj) }, the project's view of its module. */
function fpgaLook({ id, design, compiled, remote, note, view = null }) {
  const side = h('div', { class: 'sysemu-look' });
  const watched = [], body = h('tbody');
  const choices = watchChoices(design);
  const sel = h('select', { class: 'emu-watch-add', style: { maxWidth: '100%' }, title: 'A signal of the design to watch, by its name from the top (its whole path in its tip)' },
    h('option', { value: '' }, 'Add a signal to watch…'), ...choices.map((c, i) => h('option', { value: String(i), title: c.full, 'data-no-i18n': '' }, c.name)));
  let scope = null;
  const sendWatch = () => remote.watch(id, watched.map((w) => stubOf(design, w.c.s)));
  const saveWatch = () => view?.setProject(withEmulatorView(view.project(), view.module, { watch: watched.map((w) => w.c.name) }));
  function addWatch(c) {
    if (!c || watched.some((w) => w.c.s === c.s)) return;
    const val = h('td', { class: 'emu-watch-val' }, '?');
    const toScope = (k) => h('button', { class: `emu-watch-ch emu-watch-ch${k + 1}`, title: `Show this signal on the oscilloscope's CH${k + 1}`, onclick: () => scope?.setChannel(k, c.name) }, `CH${k + 1}`);
    const tr = h('tr', {}, h('td', { class: 'emu-watch-name', title: c.full, 'data-no-i18n': '' }, c.name), val,
      h('td', { class: 'emu-watch-keys' }, ...(c.s.t?.w === 1 && scope && !compiled ? [toScope(0), toScope(1)] : []),
        h('a', { href: '#', title: 'Remove', onclick: (e) => { e.preventDefault(); tr.remove(); watched.splice(watched.findIndex((w) => w.c === c), 1); saveWatch(); sendWatch(); } }, '✕')));
    watched.push({ c, val });
    body.append(tr);
  }
  sel.addEventListener('change', () => {
    const c = choices[Number(sel.value)];
    sel.value = '';
    if (!c || watched.some((w) => w.c.s === c.s)) return;
    addWatch(c); saveWatch(); sendWatch();
  });
  side.append(h('div', { class: 'emu-box emu-watch' }, h('h4', {}, 'Watch'), sel,
    h('table', {}, h('colgroup', {}, h('col'), h('col', { class: 'emu-watch-val-col' }), h('col', { class: 'emu-watch-keys-col' })), body)));
  // (the oscilloscope: its time the run's, its channels' waveforms the worker's; the XADC's inputs set in the worker)
  const clock = { now: 0 };
  scope = mountEmuScope({ design, sim: clock, side, compiled: () => compiled, note, view });
  const xs = xadcInputs(design);
  const whatOf = (x, sig) => (sig === x.temp ? 'temp' : sig === x.vp ? 'vp' : `vaux${x.vaux.indexOf(sig)}`);
  mountEmuXadc({ design, side, compiled: () => compiled, refresh: () => {}, sim: { force(sig, val) {
    const x = xs.find((i) => i.temp === sig || i.vp === sig || i.vaux.includes(sig));
    if (!x) return;
    const what = whatOf(x, sig), n = Number(BigInt.asIntN(32, val.v)) / 1000;
    remote.xadc(id, x.path, what, n).then((r) => { if (r?.error) note(r.error.startsWith(`${id}: `) ? r.error.slice(id.length + 2) : r.error, 'warn'); }, () => {});
  } } });
  // (the project's Watch: its signals again, those no longer in the design said)
  const saved = view ? emulatorViewOf(view.project(), view.module) : {};
  if (saved.watch?.length) {
    const r = resolveEmulatorView({ watch: saved.watch }, design);
    r.watch.forEach(addWatch);
    if (r.missing.length) note(`the Watch's signals ${r.missing.map((n) => `'${n}'`).join(', ')}: no longer in the design, left out.`, 'warn');
  }
  sendWatch();
  // (the scope's channels: the signals the worker records, sent again when they change; each one's waveform fed from
  // the states, the first replacing what the page had)
  let sent = [], fed = new Set();
  const bits = scopeChoices(design);
  const channels = () => (scope?.channels() ?? []).map((n) => bits.find((c) => c.name === n)?.s).filter(Boolean);
  function syncScope() {
    if (!scope || compiled) return;
    const sigs = [...new Set(channels())];
    if (sigs.length === sent.length && sigs.every((s, k) => s === sent[k])) return;
    sent = sigs;
    fed = new Set();
    remote.scope(id, sigs.map((s) => stubOf(design, s)));
  }
  syncScope();
  return {
    els: [side],
    paint(looks, now) {
      clock.now = now;
      if (looks) {
        watched.forEach((w, k) => { const t = watchText(looks.values?.[k], w.c.s.t?.w ?? 1); if (w.val.textContent !== t) w.val.textContent = t; });
        (looks.waves ?? []).forEach((d, k) => {
          const s = sent[k];
          if (!s || !d) return;
          if (!fed.has(s) || !s.wave) { s.wave = { t: [...d.t], v: [...d.v] }; fed.add(s); } else for (let i = 1; i < d.t.length; i++) { s.wave.t.push(d.t[i]); s.wave.v.push(d.v[i]); }
          s.val = d.v[d.v.length - 1];
        });
      }
      syncScope();
      scope?.draw();
    },
    stop() { scope?.stop(); },
  };
}

/** Each FPGA's box of `boxes` (web/js/system-emu-side.js fpgaSideBoxes', data-node its id) given its look, of the run
 *  `ready` (web/js/system-open.js prepareHere's `looks`: each FPGA's design and view); its states' looks painted
 *  (ready.onLooks); say(text, level): the console's. Its stop (with the run's). */
export function lookInto(boxes, ready, say) {
  const looks = new Map();
  for (const box of boxes.querySelectorAll('.sysemu-fpga')) {
    const id = box.dataset.node, l = ready.looks?.[id];
    if (!l?.design) continue;
    const compiled = (ready.inputs.plan.fpga.find((f) => f.id === id)?.engine ?? 'compiled') === 'compiled';
    const look = fpgaLook({ id, design: l.design, compiled, remote: ready, note: (t, k = 'info') => say(`${id}: ${t}`, k), view: l.view });
    box.append(...look.els);
    looks.set(id, look);
  }
  ready.onLooks = (m, now) => { for (const [id, l] of looks) l.paint(m[id], now); };
  // (stopped with the run: the oscilloscope's timer and its language listener, which held the closed view, #8173)
  return () => { for (const l of looks.values()) l.stop(); looks.clear(); };
}
