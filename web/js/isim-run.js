// SSim's simulation control (#405: out of mountISim): the queue of commands (one given while a run goes on waits
// for it, Break cancels the ones still waiting, #215), a run for some time in chunks that keep the page responsive
// (their length the computer's speed, never the time a run ends at, #9338),
// and Step; a debugger's stop ends a run (#6650: web/js/isim-debug.js, `debug()`: its breakpoints read again before a
// run, a stopped run going on from its stop, the stop said after it). mountRun(ctx) is called by mountISim where this code was.
import { fmtTime } from './isim.js';
import { mountDebug } from './isim-debug.js';

const APP = { app: true };   // (its console's lines: the application's, in the interface's language, #5223)

/** { enqueue, runTo, followEnd, step, breakCommands, destroy, isDestroyed, debugUi } of an SSim window. */
export function mountRun(ctx) {
  const { st, sim, runAllCap, logLine, setRunState, invalidate, setCursor, tOf, width, applyFit, objectsChanged } = ctx;

  const yieldUI = () => new Promise(r => setTimeout(r, 0));
  // Commands run in turn, as in ISim's console: one typed (or a Run button pressed) while a run goes on
  // or before SSim's first run of 1 us starts waits for that run and for the commands given before it;
  // it used to be dropped without a word (#215). Break cancels the commands still waiting.
  // runDone: the end of the run going on; cmdGen counts the Breaks.
  let runDone = Promise.resolve(), cmdGen = 0, destroyed = false, cmdTail = Promise.resolve(), cmdPending = 0;
  function enqueue(s, fn) {
    const gen = cmdGen;
    const go = async () => {
      try {
        while (st.running) await runDone;
        if (destroyed) return;
        if (gen !== cmdGen) { logLine(`Command '${s}' cancelled (Break)`, 'warning', APP); return; }
        await fn();
      } catch (e) { console.error(e); } finally { cmdPending--; }
    };
    // (nothing before it: started at once, so a command's output follows its echo at once)
    return (cmdTail = cmdPending++ || st.running ? cmdTail.then(go) : go());
  }
  // Break: the run going on stops at its next chunk, the commands waiting are cancelled
  function breakCommands() { st.breakReq = true; cmdGen++; }
  // runs for `dur` ps from the time the run starts: a run asked for during another (the Run for field
  // while SSim's first run goes on) waits for it; keepView (the stimuli run again after an edit, #1616): the view and
  // the cursor stay where they are, only Zoom to Full View follows the run; stall: the run stops when nothing is left to
  // run, as Run All does (a debugger's step, #6650)
  async function runTo(dur, label, { keepView = false, stall = label === 'Run All' } = {}) {
    const gen = cmdGen;
    while (st.running) await runDone;
    if (destroyed || gen !== cmdGen) return;
    if (sim.finished) { logLine(`Simulation has already finished (${sim.finished}); use Restart to run again.`, 'warning', APP); return; }
    const target = sim.now + dur;
    let endRun;
    runDone = new Promise((r) => { endRun = r; });
    debug()?.beforeRun();
    ctx.opts?.onRunStart?.();   // (its row's mark, #11307)
    st.running = true; st.breakReq = false; st.runStart = sim.now; st.runTarget = target;
    const follow = st.fit || (!keepView && sim.now >= st.t0 && sim.now <= tOf(width()) + 1);
    setRunState('Running...');
    invalidate(false);
    let lastYield = performance.now();
    let chunk = 10_000; // ps
    let stalled = false, threw = false;
    try {
      while (!sim.finished && sim.now < target && !st.breakReq && !sim.stopped) {
        if (stall && sim.started && sim.nextEventTime() == null && !sim.active.length && !sim.nbaQ.length) { stalled = true; break; }
        const tgt = Math.min(target, sim.now + chunk);
        const a = performance.now();
        const r = sim.run(tgt, { stall });   // (nothing left: at the last event's time, not the chunk's end, #9338)
        if (r.stopped) break;   // (a breakpoint, a step's end, Pause: #6650)
        const dt = performance.now() - a;
        if (dt < 8) chunk = Math.min(chunk * 2, 1e12); else if (dt > 25) chunk = Math.max(1, Math.floor(chunk / 3));
        if (!r.pending && !sim.finished) {
          // nothing left to simulate: Run All stops here, Run for just advances time
          if (stall) stalled = true; else sim.run(target);
          break;
        }
        if (performance.now() - lastYield > 30 || st.breakReq) {
          lastYield = performance.now();
          if (follow) followEnd();
          if (!keepView) setCursor(sim.now);
          invalidate();
          await yieldUI();
        }
      }
    } catch (e) {
      threw = true;
      logLine(`ERROR: internal simulator error: ${e.message}`, 'error', APP);
      console.error(e);
    }
    st.running = false;
    endRun();   // (whoever waits for it goes on after the rest of this, all synchronous)
    if (st.breakReq) logLine(`Simulation interrupted (Break) at ${fmtTime(sim.now)}`, 'warning', APP);
    else if (stalled) logLine(`Simulation stopped: no more events scheduled (time ${fmtTime(sim.now)})`, 'info', APP);
    else if (!sim.finished && target !== Infinity && sim.now >= st.runStart + (runAllCap) && label === 'Run All') logLine(`Run All stopped at the ${fmtTime(runAllCap)} limit (time ${fmtTime(sim.now)})`, 'warning', APP);
    // (the waves' recording limit: a warning of the console's, once a simulation, never the status line's alone, #8941)
    if (sim.waveTruncated && !st.truncSaid) { st.truncSaid = true; logLine(`Waveform recording limit reached at ${fmtTime(sim.now)}: the waves after it are not recorded`, 'warning', APP); }
    if (!sim.stopped) setRunState(sim.finished ? (sim.finished === 'error' ? 'Stopped with an error' : 'Finished') : '');
    debug()?.afterRun();
    // (its coverage's report made again, #8661; its lines said in this console, after the run's own, as the application's:
    // the main console copies them in that order, #9181)
    ctx.opts?.onRunEnd?.((text, warn) => logLine(text, warn ? 'warning' : 'info', APP), { broke: st.breakReq || !!sim.stopped, threw });
    if (follow) followEnd();
    if (!keepView) setCursor(sim.now);
    objectsChanged();
    invalidate();
  }
  function followEnd() {
    if (st.fit) { applyFit(); return; }
    const span = width() * st.scale;
    if (sim.now > st.t0 + span) st.t0 = sim.now - span * 0.9;
  }
  // Step: to the next scheduled event
  function step() {
    if (st.running) return;
    if (sim.finished) { logLine('Simulation has finished; use Restart.', 'warning', APP); return; }
    debug()?.beforeRun();
    if (!sim.started) sim.run(sim.now); // time-0 initialisation
    const next = sim.nextEventTime();   // (never a deleted transaction's time, #9492)
    if (next == null) { sim.run(sim.now); logLine('No more events scheduled', 'info', APP); }
    else { sim.run(next); logLine(`Stepped to ${fmtTime(sim.now)}`, 'info', APP); }
    followEnd(); setCursor(sim.now); invalidate();
    debug()?.afterRun();
  }

  // the debugger (#6650), its buttons in the toolbar `ctx.tb` (none without: a run alone, the tests'; none for a run
  // recorded, with no design to run, the System's waves)
  const debugUi = ctx.tb && ctx.sim.design ? mountDebug({ ...ctx, enqueue, runTo }) : null;
  const debug = () => debugUi;

  return { enqueue, runTo, followEnd, step, breakCommands, destroy() { destroyed = true; }, isDestroyed: () => destroyed, debugUi };
}
