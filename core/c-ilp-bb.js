// Silinx HLS (#6625): a small exact solver of core/c-ilp-lp.js's programs, ours: depth first, each variable's range
// narrowed by every constraint until none narrows it more (bounds propagation), a branch cut when the objective cannot
// beat the best found, a variable's range split into its least value and the rest (a schedule's cycles first, the
// earliest first). Enough for programs of a few tens of variables (the tests'
// and a state's of a few operations); HiGHS (core/c-ilp-lp.js's highsSolver) for the larger. Its result has HiGHS's form.
// Only to measure: no part of the flow uses it. Isomorphic ES module: no DOM and no Node APIs.
//
//   bbSolver({ maxNodes }) -> solver: (text, program) -> { Status, ObjectiveValue, Columns: { name: { Primal } } }

// (a range with no upper bound searched up to this)
const FAR = 1 << 20;

/** Our solver: the program's optimum, or 'Time limit reached' past `maxNodes` branches. */
export function bbSolver({ maxNodes = 200000 } = {}) {
  return (_text, P) => solve(P, maxNodes);
}

function solve(P, maxNodes) {
  const names = [...P.vars.keys()], idx = new Map(names.map((v, i) => [v, i]));
  const rows = [];
  const add = (terms, k) => rows.push({ a: terms.map(([c]) => c), x: terms.map(([, v]) => idx.get(v)), k });   // sum <= k
  for (const r of P.rows) {
    if (r.sense !== '>=') add(r.terms, r.k);
    if (r.sense !== '<=') add(r.terms.map(([c, v]) => [-c, v]), -r.k);
  }
  const goal = P.goal.map(([c, v]) => [c, idx.get(v)]);
  const objRow = goal.length ? { a: goal.map(([c]) => c), x: goal.map(([, i]) => i), k: Infinity } : null;
  if (objRow) rows.push(objRow);
  const rowsOf = names.map(() => []);
  rows.forEach((r, n) => r.x.forEach((i) => rowsOf[i].push(n)));
  const lo0 = names.map((v) => P.vars.get(v).lo), hi0 = names.map((v) => Math.min(P.vars.get(v).hi, FAR));
  const binary = names.map((v) => P.vars.get(v).lo === 0 && P.vars.get(v).hi === 1);
  if (P.never) return { Status: 'Infeasible' };
  let best = null, bestObj = Infinity, nodes = 0;

  // (each row's least sum, and the ranges narrowed by it; false when a range empties)
  const propagate = (lo, hi, queue) => {
    const inQ = new Set(queue);
    while (queue.length) {
      const n = queue.pop();
      inQ.delete(n);
      const { a, x, k } = rows[n];
      if (k === Infinity) continue;
      let min = 0;
      for (let j = 0; j < a.length; j++) min += a[j] > 0 ? a[j] * lo[x[j]] : a[j] * hi[x[j]];
      if (min > k + 1e-9) return false;
      for (let j = 0; j < a.length; j++) {
        const i = x[j], rest = min - (a[j] > 0 ? a[j] * lo[i] : a[j] * hi[i]), room = k - rest;
        if (a[j] > 0) {
          const h = Math.floor(room / a[j] + 1e-9);
          if (h < hi[i]) { if (h < lo[i]) return false; hi[i] = h; for (const m of rowsOf[i]) if (!inQ.has(m)) { inQ.add(m); queue.push(m); } }
        } else {
          const l = Math.ceil(room / a[j] - 1e-9);
          if (l > lo[i]) { if (l > hi[i]) return false; lo[i] = l; for (const m of rowsOf[i]) if (!inQ.has(m)) { inQ.add(m); queue.push(m); } }
        }
      }
    }
    return true;
  };
  const objMin = (lo, hi) => goal.reduce((s, [c, i]) => s + (c > 0 ? c * lo[i] : c * hi[i]), 0);

  // (depth first, the branches on a stack of their own: a program of thousands of variables deeper than the call stack)
  const stack = [[lo0.slice(), hi0.slice(), rows.map((_, n) => n)]];
  while (stack.length && nodes <= maxNodes) {
    const [lo, hi, changed] = stack.pop();
    if (++nodes > maxNodes) break;
    if (objRow) objRow.k = bestObj - 1;   // (integer costs: the next must be at least 1 better)
    if (!propagate(lo, hi, changed)) continue;
    if (objMin(lo, hi) >= bestObj) continue;
    // (a schedule's cycles first, the earliest of them set to its least value or kept from it, as a list scheduler
    // goes; then the 0-1 variables, 0 first)
    let pick = -1;
    for (let i = 0; i < lo.length; i++) if (lo[i] < hi[i] && !binary[i] && (pick < 0 || lo[i] < lo[pick] || (lo[i] === lo[pick] && hi[i] - lo[i] < hi[pick] - lo[pick]))) pick = i;
    if (pick < 0) for (let i = 0; i < lo.length; i++) if (lo[i] < hi[i]) { pick = i; break; }
    if (pick < 0) { bestObj = objMin(lo, hi); best = lo.slice(); continue; }
    const touched = [...rowsOf[pick], ...(objRow ? [rows.length - 1] : [])];
    const l2 = lo.slice(), h1 = hi.slice();
    l2[pick] = lo[pick] + 1;
    h1[pick] = lo[pick];
    stack.push([l2, hi, touched], [lo, h1, touched.slice()]);
  }
  if (nodes > maxNodes) return { Status: 'Time limit reached' };
  if (!best) return { Status: 'Infeasible' };
  return { Status: 'Optimal', ObjectiveValue: bestObj, Columns: Object.fromEntries(names.map((v, i) => [v, { Primal: best[i] }])) };
}
