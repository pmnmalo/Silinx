// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The page's side of a run test of an exercise's bench (#7894): asked of the bench's worker (core/bench-host.js `grade`), which
// is ended with its answer. The run stops itself at the test's time limit (core/grade-run.js runTest); a worker that does
// not give control back (a design that never settles) is ended a little later, the same Time Limit Exceeded. Isomorphic.

const GRACE_MS = 10000;   // (past the test's time: the worker's start and its engines' load, a pattern's last try)

/** The result of core/grade-bench-run.js runBenchTest on `request`, run in `worker` (`bases`: its addresses of the engines' files). */
export function askBenchTest(worker, request, { bases = {}, grace = GRACE_MS } = {}) {
  return new Promise((resolve, reject) => {
    const end = (f, x) => { clearTimeout(timer); worker.terminate(); f(x); };
    const timer = setTimeout(() => end(resolve, { refused: { verdict: 'TLE', messages: [`the test took more than ${request.seconds} s`] } }), request.seconds * 1000 + grace);
    worker.onerror = e => end(reject, new Error(e.message || 'the worker stopped'));
    worker.onmessage = ({ data: m }) => { if (m.type === 'graded') end(resolve, m.result); else if (m.type === 'error') end(reject, new Error(m.message)); };
    worker.postMessage({ type: 'grade', id: 1, request, ...bases });
  });
}
