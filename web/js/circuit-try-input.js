// The circuit editor's inputs clicked while trying it (#7521, moved from web/js/circuit-editor.js's mountCircuitEditor as
// it was): a switch flipped, a DIP lever, a button or a keypad's key held, a temperature sensor's and a sensing part's −
// and +, an encoder's detents, an oscilloscope's knobs and screen; a board's switches and buttons on the bench's run (#7785);
// an oscilloscope's keys on the bench, not trying it (#8799: benchKey).
// Its Try it: web/js/circuit-try.js.
import { partDef, nudged } from '/core/circuit-parts.js';
import { setPartProps } from '/core/circuit-edit.js';
import { scopeKeyProps } from '/core/circuit-scope.js';

/** A part's key clicked on the bench, not trying it (`t` as tryInput's): an oscilloscope's front-panel key (#8799) sets its
 *  settings as its Properties set them (`edit(r)`: the editor's applyEdit, one undoable edit); a key at its end, or
 *  `readOnly`, `select()`s the part alone. Whether it was such a key (its screen is not: a cursor while trying it). */
export function benchKey(t, { M, readOnly, edit, select }) {
  if (!t?.input?.startsWith('scope-') || t.input === 'scope-screen') return false;
  const p = M.parts.find((x) => x.id === t.id), props = !readOnly && p ? scopeKeyProps(p, t.input) : null;
  if (!props || !edit(setPartProps(M, t.id, props))) select();
  return true;
}

/** The input t ({ id, input, lever }: the part's under the pointer) of the pointer event e set in the simulation `sim` (M:
 *  the circuit; tryIt: its Try it's { setInput, runSim, turn, scopeInput, boardInput, boardNudge, boardTurn, boardPower, terminalLine }): a button's press, { kind: 'press', id,
 *  lever } (a board's, 'bd-press', its res), the drag that releases it; else null. */
export function tryInput(t, e, { M, sim, tryIt }) {
  const { setInput, runSim } = tryIt;
  // (a temperature sensor's − and +, #5342: a degree less or more, now)
  if (t.input === 'temp-up' || t.input === 'temp-down') { sim.setTemp(t.id, sim.sensors()[t.id].temp + (t.input === 'temp-up' ? 1 : -1)); runSim(); }
  // (what a part senses, its − and +, #5456: an ultrasonic sensor's object 5 cm nearer or farther, a DHT's temperature
  // and humidity, #5470, its lever which; now)
  else if (t.input === 'sense-up' || t.input === 'sense-down') { const x = partDef(M.parts.find((q) => q.id === t.id).type).sense[t.lever || 0]; sim.setSensed(t.id, x.prop, nudged(x, sim.sensed(t.id, x.prop), t.input === 'sense-up' ? 1 : -1)); runSim(); }
  // (a rotary encoder's ↺ and ↻, #5451: a detent each way)
  else if (t.input === 'enc-cw' || t.input === 'enc-ccw') tryIt.turn(t.id, t.input === 'enc-cw' ? 1 : -1);
  // (an oscilloscope's knobs, a click on its screen: a cursor, #5383)
  else if (t.input.startsWith('scope-')) { const r = e.target.closest('[data-input=scope-screen]')?.getBoundingClientRect(); tryIt.scopeInput(t.id, t.input, r ? (e.clientX - r.left) / r.width : 0); }
  // (a board's switch or button, on the bench's run, #7785: its resource and index)
  else if (t.input === 'bd-sw') tryIt.boardInput(t.id, t.res, t.lever, !sim.boards?.()[t.id]?.ins?.[`${t.res}${t.lever}`]);
  // (a Terminal's screen, on the bench's run: a line typed over it; its focus not taken back by the press, #7785)
  else if (t.input === 'term') { e.preventDefault(); tryIt.terminalLine(t.id, e.target.closest('[data-input=term]')); }
  // (a board's part set by its − and +, on the bench's run: the Explorer 16/32's R6 and TC1047A, #8362)
  else if (t.input === 'bd-nudge') tryIt.boardNudge(t.id, t.res, t.lever);
  // (a board's knob's ↺ and ↻, on the bench's run, #8496: a detent each way, as an encoder's)
  else if (t.input === 'bd-turn') tryIt.boardTurn(t.id, t.lever);
  // (a board's power switch, on the bench's run, #8504: off, or on again)
  else if (t.input === 'bd-power') tryIt.boardPower(t.id, !!sim.boards?.()[t.id]?.off);
  // (a board's button Shift+clicked, on the bench's run: kept pressed until Shift+clicked again, then let go at once, as
  // the old Try it view's, #8512; clicked, pressed while the pointer is down)
  else if (t.input === 'bd-btn' && e.shiftKey) tryIt.boardInput(t.id, t.res, t.lever, !sim.boards?.()[t.id]?.ins?.[`${t.res}${t.lever}`], { atOnce: true });
  else if (t.input === 'bd-btn') { tryIt.boardInput(t.id, t.res, t.lever, true); return { kind: 'bd-press', id: t.id, res: t.res, lever: t.lever }; }
  else if (t.input === 'switch') setInput(t.id, !sim.inputs()[t.id]);
  else if (t.input === 'dip') setInput(t.id, !sim.inputs()[t.id][t.lever], t.lever);
  else { setInput(t.id, true, t.lever); return { kind: 'press', id: t.id, lever: t.lever }; }   // (a button, a keypad's key, #5364)
  return null;
}
