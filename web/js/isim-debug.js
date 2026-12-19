// SSim's debugger (#6650, #6541's phase 2: as the processors' Simulate, web/js/bench-debug-view.js): the project's
// breakpoints on its VHDL and Verilog lines (the editor's margin's, the Simulation Properties': `opts.breakpoints()`),
// read again before each run, the run stopped at one (packages/silinx-hdl/src/sim-debug.js) said in the console (a link to
// its line), with its variables and its calls, its process's instance shown in Instances and Processes and its variables
// in Objects, the waves up to the stop, its line marked in its editor (`opts.onStop(stopped | null)`); Pause (while a run
// goes on: the run stops at the next statement), and, while stopped, Step Into, Step Over, Step Out and Run to Cursor
// (`opts.cursor(file)`: { file, line } of the cursor of the editor the user was in last, else of the stopped file's). Run and Run All go on from a stop (Continue).
// mountDebug(ctx) is called by mountRun (isim-run.js), its buttons after the toolbar's Break (`ctx.brk`).
import { h } from './dom.js';
import { simDebugger, stopText, stackText, varsText } from '/core/sim-debug.js';

const S = (body) => `<svg viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
// (drawn in the toolbar's text colour: the themes' own)
const ICONS = {
  pause: S('<rect x="3" y="2.5" width="3.6" height="11" fill="currentColor"/><rect x="9.4" y="2.5" width="3.6" height="11" fill="currentColor"/>'),
  into: S('<path d="M8 1.5v8" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 7l3.5 4 3.5-4z" fill="currentColor"/><circle cx="8" cy="13.8" r="1.6" fill="currentColor"/>'),
  over: S('<path d="M2.5 10a5.5 5.5 0 0111 0" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.6 8.5l3 3.5 1.9-4z" fill="currentColor"/><circle cx="8" cy="13.8" r="1.6" fill="currentColor"/>'),
  out: S('<path d="M8 12V5" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 7.5L8 3.5l3.5 4z" fill="currentColor"/><circle cx="8" cy="14" r="1.4" fill="currentColor"/>'),
  cursor: S('<path d="M1.5 8h8" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 4.5L12 8l-3.5 3.5z" fill="currentColor"/><path d="M14 3v10" stroke="currentColor" stroke-width="1.4"/>'),
};
// the steps: their buttons' labels and titles, as the processors' (web/js/bench-debug-view.js stepButtons)
const STEPS = [
  ['into', 'Step Into', 'To the next statement run, into a task or a procedure'],
  ['over', 'Step Over', 'To its process\'s next statement, a task or a procedure run through'],
  ['out', 'Step Out', 'Until the task or the procedure returns (in a process: until it waits)'],
  ['cursor', 'Run to Cursor', 'Run to the line of the editor\'s cursor'],
];

/** { beforeRun, afterRun, reset, pauseBtn, stepBtns } of an SSim window. */
export function mountDebug(ctx) {
  const { opts, sim, st, tb, brk, logLine, setRunState, enqueue, runTo, runAllCap, renderTree, renderObjects } = ctx;
  // (the stopped process's instance shown in Instances and Processes, its signals and variables in Objects)
  const showInst = (inst) => { st.curInst = inst; renderTree(); renderObjects(); };
  const dbg = simDebugger(sim);
  let shown = null;   // (the breakpoints set, as JSON: read again before each run)
  let last = brk ?? null;   // (the buttons after Break, with the run's controls; else at the toolbar's end)
  let stepping = false;   // (a step asked: the next run goes on from the stop by it, not by Continue)
  const btn = (key, label, title, fn) => {
    const b = h('button', { class: 'tb-btn isim-dbg-btn', html: ICONS[key], type: 'button' });
    b.title = title; b.dataset.step = key;
    b.append(h('span', { class: 'tb-label', text: label }));
    b.addEventListener('click', () => fn());
    if (last) last.after(b); else tb.appendChild(b);
    last = b;
    return b;
  };
  const pauseBtn = btn('pause', 'Pause', 'Pause: stop at the next statement run', () => { if (st.running) dbg.pause(); });
  const stepBtns = STEPS.map(([key, label, title]) => btn(key, label, title, () => step(key, label)));
  const showSteps = on => { for (const b of stepBtns) b.hidden = !on; pauseBtn.hidden = on; };
  showSteps(false);
  pauseBtn.disabled = true;

  // the project's breakpoints, set when they changed (their warnings said)
  function sync() {
    const list = opts.breakpoints?.() ?? [];
    const key = JSON.stringify(list);
    if (key === shown) return;
    shown = key;
    for (const w of dbg.setBreakpoints(list).warnings) logLine(`WARNING: ${w}`, 'warning', { app: true });
  }
  sync();

  /** Before a run: the breakpoints read again; a stopped run goes on (Continue) unless a step was asked. */
  function beforeRun() {
    sync();
    pauseBtn.disabled = false;
    if (sim.stopped && !stepping) dbg.resume({ mode: 'continue' });
    stepping = false;
    clear();
  }
  // (the stop's marks taken off: its line, the steps)
  function clear() { showSteps(false); opts.onStop?.(null); }

  /** After a run: a stop said, its instance and variables shown, its line marked, the steps offered. */
  function afterRun() {
    pauseBtn.disabled = true;
    const s = sim.stopped;
    if (!s) return;
    logLine(stopText(s), 'info', { app: true, src: { file: s.file, line: s.line } });   // (a link to its line)
    if (s.vars.length) logLine(`Variables: ${varsText(s.vars)}.`, 'info', { app: true });
    if (s.stack.length > 1) logLine(`Call stack: ${stackText(s.stack)}.`, 'info', { app: true });
    setRunState(`Stopped at ${s.file}:${s.line}`);
    showInst(s.rt.p.inst);
    showSteps(true);
    opts.onStop?.(s);
  }

  // a step of the stopped run, then stopped again
  function step(mode, label) {
    if (!sim.stopped || st.running) return;
    let opt = { mode };
    if (mode === 'cursor') {
      // (the editor the user was in last, else the stopped file's)
      const at = opts.cursor?.(sim.stopped.file);
      if (!at) { logLine(`ERROR: Run to Cursor: ${sim.stopped.file} is not open in an editor`, 'error', { app: true }); return; }
      opt = { mode, file: at.file, line: at.line };
    }
    const e = dbg.resume(opt);
    if (e?.error) { logLine(`ERROR: Run to Cursor: ${e.error}`, 'error', { app: true }); return; }
    stepping = true;
    enqueue(label, () => runTo(runAllCap, label, { stall: true }));
  }

  return { beforeRun, afterRun, reset: clear, pauseBtn, stepBtns };
}
