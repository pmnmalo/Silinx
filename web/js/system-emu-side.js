// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The System Emulator's side panel of its FPGA boards and its rates (#8051, phase 3b): each FPGA's box, as the Board
// Emulator's side panel has it, its model, its engine (compiled, or event-driven: chosen here, the bench run again with
// it) and its timing generics (divided on the event-driven engine, as the Board Emulator's); one list of rates for every
// Try it: Real time, Max speed (the run unpaced), 1/2 … 1/1000 of real time, and a bench of one FPGA and no processor its
// clock's rates (100 kHz … 1 Hz, the Board Emulator's). Its Watch, oscilloscope and XADC: web/js/system-emu-look.js (phase 3d).
//
//   const els = fpgaSideBoxes({ ready, boards, model(id), onEngine(id, engine) });
//   tryEngine(): { engine, auto }; setEnginePref(engine); engineNotes(ready, boards, name, auto): the console's lines
//   const r = rateSelect(onRate({ max, factor })); r.el; r.fill(boards, period); r.set(value)
import { h } from './ui.js';
import { prefKey } from './prefs.js';
import { ENGINE_KEY, defaultEngine } from '/core/emulate-engine.js';

// the engine Try it starts each FPGA on (#952, the Board Emulator's, #8135): the user's last choice (remembered, it
// wins), else the compiled one, or on a slow device (a phone, a tablet, few cores) the event-driven one, which starts
// at once; { engine, auto: why the event-driven one by default | null }
const enginePref = () => { try { return localStorage.getItem(prefKey(ENGINE_KEY)); } catch { return null; } };
export const tryEngine = () => defaultEngine({ saved: enginePref() });
export const setEnginePref = e => { try { localStorage.setItem(prefKey(ENGINE_KEY), e); } catch { /* ignore */ } };

// the console's notes of each FPGA of a run (the Board Emulator's, #2718, #5292, in Try it: #8135): its engine and what
// it does, the display's persistence when a digit's anode is on a pin, the event-driven engine by default and why
const PERSIST = 'display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board.';
/** Each FPGA's notes of the run `ready` and its boards `boards`, by the name `name` ('Try it: bench'): its lines; `auto`
 *  (tryEngine's) when its engine is the default one, chosen by no one. */
export function engineNotes(ready, boards, name, auto = null) {
  return ready.inputs.plan.fpga.flatMap(f => {
    const digits = !!boards.find(b => b.id === f.id)?.wiring?.bits.some(x => x.kind === 'an'), event = f.engine === 'event';
    const what = !event
      ? 'the design is compiled (its netlist, by Yosys) and runs at up to the board\'s clock rate; registers without an initial value start at 0, as on the FPGA; '
        + `the event-driven engine shows X values and the design's messages.${digits ? ` Each ${PERSIST}` : ''}`
      : 'the design is simulated from its HDL (behavioural RTL) at a reduced clock rate; registers without an initial value start at 0, as on the FPGA' + (digits ? `; each ${PERSIST}` : '.');
    return [`${name}: ${f.id}: ${what}`, ...(event && auto ? [`${name}: ${f.id}: the event-driven engine by default on this device (${auto}): choose Engine ▸ Compiled to run the design at the board's real speed.`] : [])];
  });
}

// the rates against real time (a factor), Max speed and a lone FPGA's clock's (Hz)
const REAL = [['1', 'Real time'], ['max', 'Max speed'], ['0.5', '1/2 of real time'], ['0.1', '1/10 of real time'], ['0.01', '1/100 of real time'], ['0.001', '1/1000 of real time']];
const CLOCKS = [[1e5, '100 kHz'], [1e4, '10 kHz'], [1e3, '1 kHz'], [100, '100 Hz'], [10, '10 Hz'], [1, '1 Hz']];

/** The rates of a bench (`boards`: core/system-emu.js emulationBoards'): [[value, label]]; its clock's too when it holds
 *  one FPGA and no processor (a circuit does not count: it follows the FPGA). */
function rateOptions(boards) {
  // (an FPGA's board its wiring; a processor's a board and no wiring; a circuit no board)
  const fpgas = boards.filter(b => b.wiring), cpus = boards.filter(b => b.board && !b.wiring);
  return [...REAL, ...(fpgas.length === 1 && !cpus.length ? CLOCKS.map(([hz, l]) => [`hz:${hz}`, l]) : [])];
}

/** A rate's value (rateOptions') as the run's: { max } (Max speed: unpaced), else its factor against real time; a
 *  clock's rate the FPGA's clock (`period`, ps) slowed to it. */
function rateFactor(value, period) {
  if (value === 'max') return { max: true, factor: 1 };
  if (String(value).startsWith('hz:')) return { max: false, factor: Number(String(value).slice(3)) * period / 1e12 };
  const f = Number(value);
  return { max: false, factor: f > 0 ? f : 1 };
}

/** The rate's select (onRate({ max, factor }): one chosen, rateFactor's): { el, fill(boards, period) (its options the
 *  bench's, rateOptions', the one chosen kept where the bench has it, else Real time), set(value) }. */
export function rateSelect(onRate) {
  let value = '1', period = 20000;
  const el = h('select', { class: 'sysemu-speed', title: 'The emulation\'s rate against real time', onchange: e => set(e.target.value) });
  function set(v) { value = String(v); el.value = value; onRate(rateFactor(value, period)); }
  function fill(boards, p) {
    period = p ?? 20000;
    const o = rateOptions(boards);
    if (!o.some(([v]) => v === value)) value = '1';
    el.replaceChildren(...o.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
    set(value);
  }
  fill([]);
  return { el, fill, set };
}

const ENGINES = [['compiled', 'Compiled (real speed)'], ['event', 'Event-driven (debugging)']];
const ENGINE_TIP = 'The simulator that runs the design: compiled (its netlist, at the board\'s real speed) or event-driven (the behavioural RTL, with X values and the design\'s messages: for debugging)';

// the timing generics' divider (the Board Emulator's Timing list, #8135): real, ÷10 … ÷100000, and the one in use
const SCALES = [1, 10, 100, 1000, 10000, 100000];
function timingRow(t, onScale) {
  const ks = SCALES.includes(t.scale) ? SCALES : [...SCALES, t.scale].sort((a, b) => a - b);
  const sel = h('select', { class: 'sysemu-timing', title: `Divide the timing generics (${t.gens.map(g => `${g.name} = ${g.value.toLocaleString()}`).join(', ')}) so that the design runs visibly at the emulator's speed`,
    onchange: e => onScale(Number(e.target.value)) },
  ...ks.map(k => h('option', { value: k, selected: k === t.scale }, k === 1 ? 'real (÷1)' : `÷${k.toLocaleString()}`)));
  return h('label', { class: 'sysemu-timing-row' }, h('span', {}, 'Timing:'), ' ', sel);
}

/** Each FPGA's box of the run `ready` (web/js/system-open.js prepareHere's: its plan's FPGAs' engines, its `timing`, each
 *  FPGA's { gens: [{ name, value }], scale, used }), its boards `boards` (an FPGA's: its wiring): its model (model(id):
 *  its name), its engine (onEngine(id, engine): one chosen), its timing generics and their divider (onScale(id, k): one chosen). */
export function fpgaSideBoxes({ ready, boards, model, onEngine, onScale = () => {} }) {
  return boards.filter(b => b.wiring).map(b => b.id).map(id => {
    const engine = ready.inputs.plan.fpga.find(f => f.id === id)?.engine ?? 'compiled';
    const sel = h('select', { class: 'sysemu-engine', title: ENGINE_TIP, onchange: e => onEngine(id, e.target.value) },
      ...ENGINES.map(([v, l]) => h('option', { value: v, selected: v === engine }, l)));
    const t = ready.timing?.[id] ?? null;
    const gens = t?.gens?.length ? [h('h4', {}, t.scale > 1 ? `Timing ÷${t.scale.toLocaleString()} (emulation only)` : 'Timing generics'),
      h('table', {}, h('tbody', {}, ...t.gens.map(g => h('tr', {}, h('td', { 'data-no-i18n': '' }, g.name), h('td', { style: { textAlign: 'right' } }, g.value.toLocaleString()),
        h('td', { style: { textAlign: 'right' } }, t.scale > 1 ? `→ ${(t.used[g.name] ?? g.value).toLocaleString()}` : ''))))),
      timingRow(t, k => onScale(id, k))] : [];
    return h('div', { class: 'emu-box sysemu-fpga', 'data-node': id }, h('h4', { 'data-no-i18n': '' }, id),
      h('div', { class: 'sysemu-model' }, h('span', {}, 'Model:'), ' ', h('span', {}, model(id))),
      h('label', { class: 'sysemu-engine-row' }, h('span', {}, 'Engine'), ' ', sel), ...gens);
  });
}
