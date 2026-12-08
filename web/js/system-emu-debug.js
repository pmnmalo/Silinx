// The System Emulator's debugger (#6627, #6541's phase 4d, web/js/system-emu-view.js): Pause stops its processor where it
// runs too (the first one with a source to debug: an assembly program, an Arduino's sketch built, an ESP32's MicroPython),
// in a window of its own; its stop said in the console (its line, its call stack), its panels in the side panel
// (web/js/system-debug-view.js: its registers, its call stack since Pause, its memory or its variables) and its steps
// offered (Step Into, Step Over, Step Out, Run to Cursor), each run in real time until it stops again.
import { h } from './ui.js';
import { stepButtons, registerSections, debugSections } from './system-debug-view.js';
import { stopText } from '/core/system-breaks.js';
import { stackText } from '/core/system-debug.js';

// Pause's window, its processor stopped before its next instruction in it (ps): 1 ms at most
const PAUSE_PS = 1e9;

/** Its debugger mounted (`ctx`: btn, say, opts (its cursor(file)), get() -> { ready, report, busy, running, flight },
 *  set({ report, shown, busy }), pause(), run(), paint(), clock): { steps, cap, el, stopped(), pauseHere(), showStop(s),
 *  hideStop(), stepDebug(mode) }. */
export function mountEmuDebugger(ctx) {
  const NAME = ctx.opts?.name ?? 'Emulate Bench';   // (its messages' name: the bench's Try it's in place, #7785)
  let stopped = null;   // (its processor stopped by Pause or a step: { node, file, line, … })
  const { buttons: steps, show: showSteps } = stepButtons(ctx.btn, mode => stepDebug(mode));
  const cap = h('div', { class: 'asm-cap sysemu-dbg-cap', hidden: true }, 'Debugger'), el = h('div', { class: 'sys-dbg sysemu-dbg' });

  // Pause: the boards paused, and its processor with a source stopped where it runs, its panels shown
  async function pauseHere() {
    ctx.pause();
    if (ctx.get().busy) await ctx.get().flight;
    const { ready, busy, report } = ctx.get();
    if (busy || !ready || stopped) return;
    const r = await ready.pause?.().catch(() => null);
    if (!r?.node) return;
    ctx.set({ busy: true });
    let st;
    try { st = await ready.run(report.now + PAUSE_PS); } catch (e) { ctx.say(`ERROR: ${NAME}: ${e.message}`, 'error'); return; } finally { ctx.set({ busy: false }); }
    ctx.set({ report: st.report, ...(st.boards ? { shown: st.boards } : {}) });
    ctx.clock.now = st.report.now;
    ctx.paint();
    if (st.stopped) showStop(st.stopped);
  }
  // the stopped processor's stop said (its line, its call stack), its panels and its steps shown
  function showStop(s) {
    stopped = s;
    const { report } = ctx.get();
    ctx.say(`${NAME}: ${stopText(s)}.`);
    if (report.debug?.stack) ctx.say(`${NAME}: Call stack: ${stackText(report.debug.stack)}.`);
    cap.hidden = false;
    el.replaceChildren(...registerSections({ ...report, registers: report.registers?.[s.node] ? { [s.node]: report.registers[s.node] } : {} }), ...debugSections(report.debug));
    showSteps(true);
  }
  function hideStop() { stopped = null; cap.hidden = true; el.replaceChildren(); showSteps(false); }
  // a step of the stopped processor ('into', 'over', 'out'; 'cursor': to its editor's cursor's line): run in real time
  // until it stops again
  async function stepDebug(mode) {
    const { ready, running, busy } = ctx.get();
    if (!stopped || running || busy) return;
    const line = mode === 'cursor' ? (stopped.file ? ctx.opts.cursor?.(stopped.file) : null) : null;
    if (mode === 'cursor' && !line) { ctx.say(`ERROR: ${NAME}: Run to Cursor: ${stopped.file ? `${stopped.file} is not open in an editor` : 'its program has no source'}`, 'error'); return; }
    const r = await ready.resume({ mode, line });
    if (r?.error) { ctx.say(`ERROR: ${NAME}: Run to Cursor: ${r.error}`, 'error'); return; }
    hideStop();
    ctx.run();
  }
  return { steps, cap, el, stopped: () => stopped, pauseHere, showStop, hideStop, stepDebug };
}
