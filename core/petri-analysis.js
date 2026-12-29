// Analysis of a Petri net (#188): the reachability graph of the token game, the bounds of the places
// (safe, k-bounded: the width of each place's register), deadlocks (with the shortest firing sequence
// that reaches each), liveness of the transitions, reversibility, and the P- and T-invariants.
//
// The token game ignores the guards: a transition may fire whenever its tokens are there, whatever the
// inputs (the reachable markings of the hardware are among these). The capacities of the places hold
// (core/petri.js isEnabled), so the graph is finite; it is explored up to `maxStates` markings.
// With inhibitor arcs the token game does not have every marking of the hardware (#10818): two transitions, each inhibited
// by the place the other fills, fire at one clock edge, never one after the other. The clock steps of two transitions or
// more are then in the graph too (its edges by several transitions), whatever the guards: a transition with a guard fires or
// not, one with none fires.
//
// Stopped at a limit (`truncated`), what was not found is unknown, not absent (#10795): `safe`, `live` and `reversible` null, a transition
// not seen firing 'unknown' (never 'dead'), a marking whose successors were not all explored `partial`.
import { parseCond } from './fsm.js';
import { normalizePetri, preset, postset, validatePetri } from './petri.js';

const MAX_STATES = 20000;
const MAX_STEPS = 1024, ALL_STEPS = 200000;   // the clock steps tried at a marking, in all (2^n of n guarded transitions)

/** The incidence matrix: C[p][t] = tokens put − tokens taken (inhibitor arcs take none). */
export function incidence(model) {
  const m = normalizePetri(model);
  const C = m.places.map(() => m.transitions.map(() => 0));
  const pi = new Map(m.places.map((p, i) => [p.id, i]));
  m.transitions.forEach((t, j) => {
    for (const a of preset(m, t.id)) if (!a.inhibitor) C[pi.get(a.place)][j] -= a.weight;
    for (const a of postset(m, t.id)) C[pi.get(a.place)][j] += a.weight;
  });
  return C;
}

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
/**
 * The minimal semi-positive solutions y >= 0 of y·A = 0 (A: rows × cols), by the Farkas algorithm
 * (Martinez and Silva): [A | I], each column of A cancelled by combining the rows of opposite signs,
 * then the solutions of minimal support kept. Gives up (null) past `limit` rows.
 */
export function semiflows(A, limit = 5000) {
  const n = A.length, k = n ? A[0].length : 0, W = Math.ceil(n / 32) || 1;
  // the support of a row: a bitset of the places (or transitions) with a weight
  const supOf = y => { const b = new Uint32Array(W); y.forEach((v, i) => { if (v) b[i >> 5] |= 1 << (i & 31); }); return b; };
  const within = (a, b) => { for (let w = 0; w < W; w++) if ((a[w] & ~b[w]) !== 0) return false; return true; };   // a ⊆ b
  let rows = A.map((r, i) => { const y = Array.from({ length: n }, (_, j) => (j === i ? 1 : 0)); return { a: r.slice(), y, s: supOf(y) }; });
  for (let j = 0; j < k; j++) {
    const keep = rows.filter(r => r.a[j] === 0), pos = rows.filter(r => r.a[j] > 0), neg = rows.filter(r => r.a[j] < 0);
    if (!pos.length && !neg.length) continue;
    const made = [];
    for (const p of pos) for (const q of neg) {
      const fp = -q.a[j], fq = p.a[j];
      const a = p.a.map((v, i) => fp * v + fq * q.a[i]), y = p.y.map((v, i) => fp * v + fq * q.y[i]);
      const g = [...a, ...y].reduce(gcd, 0) || 1;
      const yy = y.map(v => v / g);
      made.push({ a: a.map(v => v / g), y: yy, s: supOf(yy) });
      if (keep.length + made.length > limit) return null;
    }
    rows = [...keep, ...made];
    if (!made.length) continue;   // the rows kept were minimal already
    // the supports that contain another one's are not minimal (of two equal ones, the first stays)
    rows = rows.filter((r, i) => !rows.some((q, x) => x !== i && within(q.s, r.s) && (x < i || !within(r.s, q.s))));
  }
  return rows.map(r => r.y);
}

/** The analysis: see the head of this file. */
export function analyzePetri(model, { maxStates = MAX_STATES } = {}) {
  const m = normalizePetri(model);
  const P = m.places, T = m.transitions;
  const pi = new Map(P.map((p, i) => [p.id, i]));
  const cap = P.map(p => p.capacity);
  // each transition: what it needs (tokens, inhibitors) and what it changes
  const tr = T.map(t => {
    const pre = preset(m, t.id), post = postset(m, t.id);
    const delta = P.map(() => 0);
    for (const a of pre) if (!a.inhibitor) delta[pi.get(a.place)] -= a.weight;
    for (const a of post) delta[pi.get(a.place)] += a.weight;
    return {
      need: pre.filter(a => !a.inhibitor).map(a => [pi.get(a.place), a.weight]),
      inhib: pre.filter(a => a.inhibitor).map(a => [pi.get(a.place), a.weight]),
      fill: post.map(a => pi.get(a.place)), put: post.map(a => [pi.get(a.place), a.weight]), delta,
    };
  });
  const enabled = (M, j) => {
    const t = tr[j];
    if (t.need.some(([p, w]) => M[p] < w) || t.inhib.some(([p, w]) => M[p] >= w)) return false;
    return t.fill.every(p => M[p] + t.delta[p] <= cap[p]);
  };
  // the clock steps at a marking (core/petri.js clockStepBy) that fire two transitions or more: [[the transitions], marking];
  // null past the limit
  const inhibited = tr.some(t => t.inhib.length), guarded = T.map(t => { const g = parseCond(t.guard); return !!(g.error || g.ast); });
  let tried = 0;
  const clockSteps = M => {
    const out = [];
    let n = 0;
    const go = (j, cur, add, fired) => {
      for (; j < T.length; j++) {
        const t = tr[j];
        if (t.need.some(([p, w]) => cur[p] < w) || t.inhib.some(([p, w]) => M[p] >= w) || t.fill.some(p => cur[p] + add[p] + t.delta[p] > cap[p])) continue;
        if (guarded[j] && !go(j + 1, cur, add, fired)) return false;
        cur = [...cur]; add = [...add];
        for (const [p, w] of t.need) cur[p] -= w;
        for (const [p, w] of t.put) add[p] += w;
        fired = [...fired, j];
      }
      if (++n > MAX_STEPS || ++tried > ALL_STEPS) return false;
      out.push([fired, cur.map((v, p) => v + add[p])]);
      return true;
    };
    return go(0, M, P.map(() => 0), []) ? out : null;
  };
  // breadth first: the shortest firing sequences
  const M0 = P.map(p => p.tokens);
  const index = new Map([[M0.join(','), 0]]);
  const states = [{ m: M0, succ: [], parent: -1, by: -1 }];
  let truncated = false;
  // (an edge: [the transition, or the array of a clock step's, the marking it leads to])
  const reach = (s, by, N) => {
    const key = N.join(',');
    let to = index.get(key);
    if (to === undefined) {
      if (states.length >= maxStates) { truncated = true; states[s].partial = true; return -1; }
      to = states.length; index.set(key, to); states.push({ m: N, succ: [], parent: s, by });
    }
    return to;
  };
  for (let s = 0; s < states.length; s++) {
    const M = states[s].m;
    for (let j = 0; j < T.length; j++) {
      if (!enabled(M, j)) continue;
      const to = reach(s, j, M.map((v, p) => v + tr[j].delta[p]));
      if (to >= 0) states[s].succ.push([j, to]);
    }
    if (!inhibited) continue;
    const steps = clockSteps(M);
    if (!steps) { truncated = true; states[s].partial = true; continue; }
    states[s].clocked = [];   // (the markings the hardware may go to from this one)
    for (const [fired, N] of steps) {
      if (!fired.length) continue;
      const to = reach(s, fired.length > 1 ? fired : fired[0], N);
      if (to < 0) continue;
      states[s].clocked.push(to);
      if (fired.length > 1) states[s].succ.push([fired, to]);
    }
  }
  const idOf = by => (Array.isArray(by) ? by.map(j => T[j].id) : T[by].id), firesIn = (by, j) => (Array.isArray(by) ? by.includes(j) : by === j);
  const pathTo = s => { const seq = []; for (; states[s].parent >= 0; s = states[s].parent) seq.unshift(idOf(states[s].by)); return seq; };
  // the markings the clock steps alone reach (null: all of the graph's may be, no inhibitor arc)
  const clocked = inhibited ? new Set([0]) : null;
  if (clocked) for (const s of clocked) for (const to of states[s].clocked || []) clocked.add(to);
  const marking = M => Object.fromEntries(P.map((p, i) => [p.id, M[i]]));

  // bounds: the most tokens each place holds
  const bound = P.map((_, i) => Math.max(...states.map(s => s.m[i])));
  // deadlocks: no transition can fire (the first few, with how to get there)
  const deadStates = states.map((s, i) => i).filter(i => !states[i].succ.length && !states[i].partial);
  if (clocked) deadStates.sort((a, b) => clocked.has(b) - clocked.has(a) || a - b);   // (those the hardware reaches first)
  const deadlocks = deadStates.slice(0, 20).map(i => ({ marking: marking(states[i].m), path: pathTo(i), ...(clocked && !clocked.has(i) ? { gameOnly: true } : {}) }));
  // the transitions that never fire, those that fire; live ones: in every terminal strongly connected component
  const fires = T.map(() => false);
  for (const s of states) for (const [by] of s.succ) for (const j of [by].flat()) fires[j] = true;
  const scc = tarjan(states.map(s => s.succ.map(([, to]) => to)));
  const terminal = new Set(scc.comps.map((c, k) => k).filter(k => scc.comps[k].every(s => states[s].succ.every(([, to]) => scc.of[to] === k))));
  const liveness = T.map((t, j) => {
    if (!fires[j]) return truncated ? 'unknown' : 'dead';
    if (truncated) return 'fires';
    const live = [...terminal].every(k => scc.comps[k].some(s => states[s].succ.some(([by, to]) => firesIn(by, j) && scc.of[to] === k)));
    return live ? 'live' : 'fires';
  });
  // reversible: the initial marking is reachable from every marking (a single terminal component, with it)
  const reversible = truncated ? null : terminal.size === 1 && terminal.has(scc.of[0]) && scc.comps[scc.of[0]].length === states.length;
  // the invariants
  const C = incidence(m);
  const pinv = semiflows(C), tinv = semiflows(T.map((_, j) => P.map((__, i) => C[i][j])));
  const named = (y, list) => Object.fromEntries(list.map((x, i) => [x.id, y[i]]).filter(([, v]) => v));
  const pInvariants = pinv && pinv.map(y => ({ weights: named(y, P), tokens: y.reduce((s, v, i) => s + v * M0[i], 0) }));
  const tInvariants = tinv && tinv.map(x => named(x, T));
  // the most tokens in a place are known when the graph is whole, or when a place reached the net's greatest capacity
  const most = Math.max(0, ...bound), mostKnown = !truncated || most >= Math.max(0, ...cap);
  const covered = pinv ? P.every((_, i) => pinv.some(y => y[i] > 0)) : null;   // (the invariants too many to compute: unknown, #10826)
  return {
    states: states.map(s => ({ marking: marking(s.m), succ: s.succ.map(([by, to]) => (Array.isArray(by) ? { step: idOf(by), to } : { transition: idOf(by), to })), ...(s.partial ? { partial: true } : {}) })),
    truncated, maxStates, clockSteps: inhibited,
    bounds: Object.fromEntries(P.map((p, i) => [p.id, bound[i]])),
    safe: most > 1 ? false : mostKnown ? true : null, mostKnown,
    atCapacity: P.filter((p, i) => bound[i] >= p.capacity).map(p => p.id),   // full at some marking: a capacity may hold back a transition
    deadlocks, deadlockCount: deadStates.length,
    liveness: Object.fromEntries(T.map((t, j) => [t.id, liveness[j]])),
    live: truncated ? null : T.length > 0 && liveness.every(l => l === 'live'),   // (no transition: nothing that can fire again, #10795)
    reversible,
    pInvariants, tInvariants,
    conservative: covered,
  };
}

/**
 * The editor's Check of a net (#2803): its validation (core/petri.js validatePetri) and, when that finds no error, what
 * the token game finds (the guards ignored, as above; with inhibitor arcs, the clock steps too): the transitions that never
 * fire, the first deadlock with the firing sequence that reaches it (one the clock steps reach first, else said to be the
 * token game's alone, #10818). A graph explored only in part says nothing of either.
 */
export function checkPetri(model, opts) {
  const m = normalizePetri(model);
  const out = validatePetri(m);
  if (out.some(d => d.severity === 'error') || !m.transitions.length) return out;
  const a = analyzePetri(m, opts);
  if (a.truncated) return out;
  const said = new Set(out.filter(d => / never fires: /.test(d.message)).map(d => d.ref.id));
  for (const t of m.transitions) {
    if (a.liveness[t.id] === 'dead' && !said.has(t.id)) out.push({ severity: 'warning', message: `transition ${t.name} never fires: no reachable marking enables it`, ref: { kind: 'transition', id: t.id } });
  }
  const dl = a.deadlocks[0];
  if (dl) {
    const name = ids => [ids].flat().map(id => m.transitions.find(t => t.id === id).name).join('+');
    out.push({ severity: 'warning', message: `the net can reach a deadlock, no transition able to fire: ${dl.path.length ? `after ${dl.path.map(name).join(', ')}` : 'at once'}${dl.gameOnly ? ' (in the token game, not by the clock step)' : ''}` });
  }
  return out;
}

/** Strongly connected components (iterative Tarjan): { comps: [[states]], of: [component of each state] }. */
function tarjan(adj) {
  const n = adj.length, idx = new Array(n).fill(-1), low = new Array(n).fill(0), on = new Array(n).fill(false), of = new Array(n).fill(-1);
  const stack = [], comps = [];
  let counter = 0;
  for (let r = 0; r < n; r++) {
    if (idx[r] >= 0) continue;
    const work = [[r, 0]];
    idx[r] = low[r] = counter++; stack.push(r); on[r] = true;
    while (work.length) {
      const top = work[work.length - 1], v = top[0];
      if (top[1] < adj[v].length) {
        const w = adj[v][top[1]++];
        if (idx[w] < 0) { idx[w] = low[w] = counter++; stack.push(w); on[w] = true; work.push([w, 0]); }
        else if (on[w]) low[v] = Math.min(low[v], idx[w]);
      } else {
        work.pop();
        if (work.length) { const u = work[work.length - 1][0]; low[u] = Math.min(low[u], low[v]); }
        if (low[v] === idx[v]) {
          const c = [];
          let w;
          do { w = stack.pop(); on[w] = false; of[w] = comps.length; c.push(w); } while (w !== v);
          comps.push(c);
        }
      }
    }
  }
  return { comps, of };
}
