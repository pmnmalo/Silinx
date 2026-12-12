// A schematic's inputs while it is tried out (#8214, moved out of sch-live.js's liveController): one clicked on its
// marker or by its button in Try it's panel, the same action; the panel's controls (web/js/sim-panel.js's), a bus's
// field in the Buses' format.
import { level, fmtValue, parseValue } from '/core/schlive.js';
import { simInputControls } from './sim-panel.js';

/**
 * { clickInput(portId) → false when it is no input, panelInputs() → the panel's controls() } of the live simulation
 * `live` of `doc`: act(fn) changes it and repaints, radix() the buses' format, update() repaints, ticked (clock port id →
 * until when its tick shows) and TICK_MS, openEditor(portId) a bus's value editor on the drawing, stopClock(portId).
 */
export function mountLivePanel({ live, doc, act, radix: fmt, update, ticked, TICK_MS, openEditor, stopClock }) {
  /** An input's marker clicked, or its button in Try it's panel (#8214): a bidirectional one released -> 0 -> 1 ->
   *  released (1 bit), a clock one cycle, a bit toggled; a bus's value editor opened (its marker's). False: no input. */
  function clickInput(portId) {
    const bd = live.bidir?.(portId);
    if (bd) {
      if (bd.width === 1) act(() => live.drive(portId, bd.value == null ? 0n : bd.value === 0n ? 1n : null));
      else openEditor(portId);
      return true;
    }
    const inp = live.input(portId);
    if (!inp) return false;
    if (inp.clock) {
      stopClock(portId);
      ticked.set(portId, performance.now() + TICK_MS);
      act(() => live.cycle(portId));
      setTimeout(() => update(), TICK_MS + 20);   // (green no more)
    }
    else if (inp.width === 1) act(() => live.toggle(portId));
    else openEditor(portId);
    return true;
  }
  /** The inputs' controls in Try it's panel (#8214, sim-panel.js's): a bit's button (a click as on its marker), a bus's
   *  field (its value in the buses' format; Z or nothing releases a bidirectional one). */
  function panelInputs() {
    // (a value wider than the bus refused, not cut: 17 on 4 bits; a negative one down to -2^(w-1))
    const fits = (s, w) => { const big = parseValue(s, 256, fmt()); return /^\s*-/.test(s) ? big >= (1n << 256n) - (1n << BigInt(w - 1)) : big < 1n << BigInt(w); };
    const bits = (p, title) => ({ name: p.name, width: 1, title, text: () => fmtValue(live.portValue(p.id)) || '?', on: () => level(live.portValue(p.id)) === '1', toggle: () => clickInput(p.id) });
    const bus = (p, w, setv, now) => ({ name: p.name, width: w, text: () => fmtValue(live.portValue(p.id), fmt()).replace(/^X+$|^Z+$/, ''),
      set: (s) => {
        const release = !!live.bidir?.(p.id) && /^\s*z*\s*$/i.test(s), n = release ? null : parseValue(s, w, fmt());
        if (!release && (n == null || !fits(s, w))) return false;
        act(() => setv(n)); return true;
      },
      step: (d) => act(() => setv(BigInt.asUintN(w, (now() ?? 0n) + BigInt(d)))) });
    return simInputControls({ values: () => ({}), changed: () => {}, inputs: () => doc.ports.filter(p => p.dir !== 'out').flatMap(p => {
      const bd = live.bidir?.(p.id), inp = live.input(p.id);
      if (bd) return bd.width === 1 ? [bits(p, 'Click: driven 0, driven 1, released (Z) in turn')] : [bus(p, bd.width, n => live.drive(p.id, n), () => live.bidir(p.id).value)];
      if (!inp) return [];
      if (inp.clock) return [bits(p, 'Click for one clock cycle')];
      return inp.width === 1 ? [bits(p)] : [bus(p, inp.width, n => live.set(p.id, n), () => live.input(p.id).value)];
    }) });
  }
  return { clickInput, panelInputs };
}
