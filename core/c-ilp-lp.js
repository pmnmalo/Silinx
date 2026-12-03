// Silinx HLS (#6625): an integer linear program written as CPLEX's LP text and solved by HiGHS (the npm package `highs`,
// its WebAssembly build, MIT), for the exact schedules that measure the HLS's own (core/c-ilp-chain.js,
// core/c-ilp-modulo.js). Only to measure: no part of the flow solves one. Isomorphic ES module: no DOM and no Node APIs
// (the solver loaded when first asked for).
//
//   new Program(): int(name, lo, hi) / bin(name) a variable; row(terms, '>=' | '<=' | '=', k) a constraint, terms
//     [[coefficient, name]]; minimize(terms); text() the LP
//   solveProgram(p, solver) -> { status: 'optimal' | 'infeasible' | 'limit' | …, objective, value(name) }
//   highsSolver({ timeLimit }) -> solver, a function of the LP text (and the program) to HiGHS's result; core/c-ilp-bb.js's
//     bbSolver the same, ours, for small programs

/** An integer linear program: its variables (all integers), its constraints and its objective (a minimum). */
export class Program {
  constructor() { this.vars = new Map(); this.rows = []; this.goal = []; }
  /** An integer variable in [lo, hi]. */
  int(name, lo = 0, hi = Infinity) {
    if (!/^[A-Za-z_][A-Za-z0-9_.]*$/.test(name)) throw new Error(`a variable's name: ${name}`);
    if (hi < lo) throw new Error(`${name}: an empty range [${lo}, ${hi}]`);
    this.vars.set(name, { lo, hi });
    return name;
  }
  bin(name) { return this.int(name, 0, 1); }
  /** A constraint: the sum of the terms, [coefficient, variable], against a constant. */
  row(terms, sense, k) {
    if (!['>=', '<=', '='].includes(sense)) throw new Error(`a constraint's sense: ${sense}`);
    for (const [, v] of terms) if (!this.vars.has(v)) throw new Error(`no variable ${v}`);
    const t = merged(terms);
    // (a row with no variable left: true, or the program has no solution)
    if (!t.length) { if (!(sense === '>=' ? 0 >= k : sense === '<=' ? 0 <= k : k === 0)) this.never = true; return; }
    this.rows.push({ terms: t, sense, k });
  }
  minimize(terms) { this.goal = merged(terms); }
  /** The program as CPLEX's LP text. */
  text() {
    const lines = ['Minimize', ` obj: ${this.goal.length ? sum(this.goal) : '0 ' + this.vars.keys().next().value}`, 'Subject To'];
    this.rows.forEach((r, i) => lines.push(` c${i}: ${sum(r.terms)} ${r.sense} ${r.k}`));
    if (this.never) lines.push(` never: ${this.vars.keys().next().value} - ${this.vars.keys().next().value} >= 1`);
    lines.push('Bounds');
    for (const [v, { lo, hi }] of this.vars) lines.push(hi === Infinity ? ` ${v} >= ${lo}` : ` ${lo} <= ${v} <= ${hi}`);
    lines.push('General', ...[...this.vars.keys()].map((v) => ` ${v}`), 'End');
    return lines.join('\n') + '\n';
  }
}

const merged = (terms) => {
  const m = new Map();
  for (const [c, v] of terms) m.set(v, (m.get(v) || 0) + c);
  return [...m].filter(([, c]) => c !== 0).map(([v, c]) => [c, v]);
};
const sum = (terms) => terms.map(([c, v], i) => `${c < 0 ? '- ' : i ? '+ ' : ''}${Math.abs(c) === 1 ? '' : `${Math.abs(c)} `}${v}`).join(' ');

const STATUS = new Map([['Optimal', 'optimal'], ['Infeasible', 'infeasible'], ['Time limit reached', 'limit'], ['Primal infeasible or unbounded', 'infeasible'], ['Unbounded', 'unbounded']]);

/** A program solved: its status, its objective and its variables' values (integers). */
export async function solveProgram(p, solver) {
  if (!p.vars.size) return { status: 'optimal', objective: 0, value: () => 0 };
  const r = await solver(p.text(), p);
  const status = STATUS.get(r.Status) ?? r.Status;
  const cols = r.Columns || {};
  return { status, objective: status === 'optimal' ? Math.round(r.ObjectiveValue) : null, value: (v) => Math.round(Object.hasOwn(cols, v) ? cols[v].Primal : NaN) };
}

let highs = null;
/** HiGHS (the npm package `highs`), loaded once: a function of the LP text to its result. A time limit in seconds. */
export async function highsSolver({ timeLimit = 60 } = {}) {
  highs ||= (await import('highs')).default();
  const h = await highs;
  return async (lp) => {
    // (HiGHS's module may abort on a large program and must then be loaded again)
    try { return h.solve(lp, { time_limit: timeLimit, output_flag: false, mip_rel_gap: 0 }); } catch (e) { highs = null; throw e; }
  };
}
