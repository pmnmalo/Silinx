// The Board Emulators and Try it's boards (#8135) a shared project's owner has open, in the page (#4002, part 4;
// core/collab-emu.js): the owner's page sends each emulator's switches and buttons, its power, running or paused, its clock's rate (at once when the
// owner presses or lets go of one: a short press is not missed); a follower's page, while it follows the owner, gives
// its own emulator of the same design (opened by the owner's view: web/js/collab-activity.js) the same power, inputs,
// rate and run, through the board's own controls (a switch clicked, a button kept pressed or let go, the clock's list).
import { S } from './app.js';
import { viewKeyOf } from './view-state.js';
import { emuActivity, followedEmu } from '/core/collab-emu.js';
import { docsState } from './state-docs.js';

// Try it's board (#8135, its document `try:…`, web/js/system-emu-view.js) as the Board Emulator's view: its switches and
// buttons, always powered, running or paused, its rate list's value ('1' real time, 'max', a factor, 'hz:<rate>') as the
// channel's ('real', 'max', 'f:<factor>', a number of Hz)
const toSpeed = v => (v === '1' ? 'real' : v === 'max' ? 'max' : v.startsWith('hz:') ? Number(v.slice(3)) : `f:${v}`);
const fromSpeed = s => (s === 'real' ? '1' : s === 'max' ? 'max' : typeof s === 'number' ? `hz:${s}` : s.slice(2));
function tryView(d) {
  const els = () => [...d.el.querySelectorAll('.sys-emu :is(.emu-sw, .emu-btn)')], sel = () => d.el.querySelector('select.sysemu-speed');
  return {
    get inputs() { return els().map(e => e.classList.contains('on')); }, powered: true,
    get running() { return !!d.emulator.state()?.running; }, get speed() { return toSpeed(sel()?.value ?? '1'); },
    inputElements: els, power() {}, speedSelect: sel, speedValue: fromSpeed,
    run(on) { if (on !== this.running) (on ? d.emulator.run() : d.emulator.pause()); },
  };
}
const emulators = () => docsState.docs.map(d => (/^emulator:/.test(viewKeyOf(d) || '') && d.view?.inputElements ? [d, d.view]
  : /^try:/.test(viewKeyOf(d) || '') && d.emulator?.state ? [d, tryView(d)] : null)).filter(Boolean);

/** The owner's `emu` value: its open emulators (the Board Emulator's, Try it's). */
export const emuNow = () => emuActivity(emulators().map(([d, v]) => [viewKeyOf(d), { inputs: v.inputs, powered: v.powered, running: v.running, speed: v.speed }]));

/** Calls soon() when the owner presses or lets go of a board's switch or button (its activity sent at once). */
export function watchBoards(soon) {
  const fn = e => { if (e.target.closest?.(':is(.emu, .sys-emu) :is(.emu-sw, .emu-btn)')) setTimeout(soon, 0); };
  for (const t of ['pointerdown', 'pointerup', 'click']) document.addEventListener(t, fn, true);
  return () => { for (const t of ['pointerdown', 'pointerup', 'click']) document.removeEventListener(t, fn, true); };
}

/** The owner's emulators put on a follower's page (`get`: the session's activity), at each tick. */
export function followEmu(get) {
  const e = followedEmu(get('emu'));
  if (!e) return;
  for (const [d, api] of emulators()) {
    const o = e.docs[viewKeyOf(d)];
    if (!o) continue;
    if (o.powered !== api.powered) api.power(o.powered);
    if (!o.powered) continue;
    // (its rate list: the Board Emulator's in Hz, Try it's its own values)
    const sel = api.speedSelect?.() ?? d.el?.querySelector('select.emu-speed'), want = api.speedValue?.(o.speed) ?? String(o.speed);
    if (sel && String(api.speed) !== String(o.speed) && [...sel.options].some(x => x.value === want)) { sel.value = want; sel.dispatchEvent(new Event('change')); }
    api.inputElements().forEach((el, i) => {
      if (i >= o.inputs.length || el.classList.contains('on') === o.inputs[i]) return;
      // (a switch: clicked; a button: kept pressed, or let go, as Shift+click does)
      if (el.classList.contains('emu-sw')) el.click();
      else el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, shiftKey: true }));
    });
    api.run(o.running);
  }
}
