// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// How far each run of the bench's Try it goes in board time (#8134, #8502): a run of about RUN_MS of the engine's own time,
// so that a press is seen at once on a slow engine (the event-driven one), as the Board Emulator's slices were; at least
// MIN_STEP, at most MAX_STEP. Paced by the engine's time, as its worker measures it, not by the round trip: the round
// trip's fixed cost (its messages, the boards' state, a VGA frame, the page's thread) the same at any length, which, once
// it passed RUN_MS, held every run at MIN_STEP (0.0001× real time, #8502). Its worker stops a run once it has taken
// RUN_MS of its engine's time (its run's budget, core/bench-host.js: the scheduler's run's deadline, at a window's end, #8523): a length
// grown while the engine idled (a board powered off) is not seconds of a busy one.
//
//   const pace = runLength();
//   const until = now + pace.from(now);   // a run's length from `now` (ps)
//   pace.done(st.report.now, st.ms);      // the run over: its engine's time (ms; none: the round trip's)
//   pace.reset();                         // the run started again (#8528)
//
// Isomorphic ES module (browser + Node), no DOM.

export const MAX_STEP = 50e9;     // the most one run goes ahead (ps): 50 ms
export const MIN_STEP = 10e6, RUN_MS = 50;

/** A run's length, from the last run's (`clock`: the time in ms, performance.now's). */
export function runLength(clock = () => performance.now()) {
  let ps = MIN_STEP, t0 = 0, at = 0;
  return {
    /** How far a run from `now` goes (ps), its start noted. */
    from(now) { t0 = clock(); at = now; return ps; },
    /** The run over at `now`, `ms` its engine's time (ms; null: the round trip's since `from`): the next one's length
     *  from its pace (at most four times this one's). */
    done(now, ms = null) {
      const took = Number.isFinite(ms) && ms >= 0 ? ms : clock() - t0;
      if (now > at) ps = Math.min(MAX_STEP, Math.max(MIN_STEP, Math.min(4 * ps, (now - at) * RUN_MS / Math.max(1, took))));
    },
    /** A run started again (Power cycle, another engine, #8528): its length from the least again, not the last run's. */
    reset() { ps = MIN_STEP; },
  };
}
