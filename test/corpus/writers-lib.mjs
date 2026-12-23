// What the random comparisons of the writers share (#9760, test/corpus/writers.mjs): the parts of Silinx that write
// expressions in another language (the translators, View C Model, Silinx HLS), each against the simulator. Here: a
// random design's choices, the reduction of a failing design, the faults already known, and a run.
//
// A generator is a function of its choices, gen(d) -> design, and draws them from a Draws:
//   d(n)             a number from 0 to n - 1; 0 is the simplest choice, by convention
//   d.pick(list)     one of the list, the first the simplest
//   d.span(f)        f's choices as one part of the design (an expression, a statement)
//   d.many(lo, hi, f)   lo to hi parts, f(k) each: [f's results]
// The choices are kept as a tree, a list of numbers and of the parts' own lists. The same tree gives the same design,
// and any tree gives a design the generator could have made (a choice that is not there is 0, one too many is left
// out): a design is reduced by making its tree smaller (`smaller`), whatever its language, and stays legal, its types
// and widths too.

/** Seeded choices: () -> [0, 1) (test/compiled-diff.js's generator, repeated here to import no engine). */
export function random(seed) {
  let a = Math.imul(seed ^ 0x5bf03635, 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The choices of a design: new ones from a seed, or those of a tree. d.tree: the ones drawn. */
export function draws({ seed, tree }) {
  const next = tree ? null : random(seed);
  const root = [];
  let cur = { given: tree || null, at: 0, out: root };
  const d = (n) => {
    let v;
    if (next) v = Math.floor(next() * n);
    else v = typeof cur.given[cur.at] === 'number' ? cur.given[cur.at++] % n : 0;
    cur.out.push(v);
    return v;
  };
  const part = (f) => {
    const up = cur, given = next ? null : Array.isArray(up.given[up.at]) ? up.given[up.at++] : [];
    const out = [];
    up.out.push(out);
    cur = { given, at: 0, out };
    try { return f(given); } finally { cur = up; }
  };
  d.pick = (list) => list[d(list.length)];
  d.span = (f) => part(() => f());
  d.many = (lo, hi, f) => part((given) => {
    const n = next ? lo + Math.floor(next() * (hi - lo + 1)) : Math.min(hi, Math.max(lo, given.filter(Array.isArray).length));
    return Array.from({ length: n }, (_, k) => d.span(() => f(k)));
  });
  d.tree = root;
  return d;
}

const weight = (t) => (typeof t === 'number' ? 1 + Math.log2(1 + t) / 64 : t.reduce((s, x) => s + weight(x), 1));

/** Smaller trees than t, the largest cuts first: a part emptied, replaced by a part of it, or left out of its list; a number 0 or halved. */
export function* smaller(t) {
  const parts = [], numbers = [];
  const walk = (x, at) => x.forEach((c, i) => { if (Array.isArray(c)) { parts.push([...at, i]); walk(c, [...at, i]); } else if (c > 0) numbers.push([...at, i]); });
  walk(t, []);
  const get = (at) => at.reduce((x, i) => x[i], t);
  const set = (at, v, x = t) => (at.length ? x.map((c, i) => (i === at[0] ? set(at.slice(1), v, c) : c)) : v);
  const bySize = parts.map((at) => ({ at, w: weight(get(at)) })).sort((a, b) => b.w - a.w);
  for (const { at } of bySize) {
    const up = at.slice(0, -1), k = at.at(-1);
    yield set(up, get(up).filter((_, i) => i !== k));
    if (get(at).length) yield set(at, []);
    const inner = bySize.filter((p) => p.at.length > at.length && at.every((i, j) => p.at[j] === i));
    for (const p of inner.slice(0, 12)) yield set(at, get(p.at));
  }
  for (const at of numbers) { yield set(at, 0); if (get(at) > 1) yield set(at, get(at) >> 1); }
}

/**
 * A failing design made smaller while it fails the same way (its status and kind). A design has text (what is
 * compared) and smaller() (its smaller variants). Returns { design, result, steps }.
 */
export async function reduce(design, result, check, budget = 300) {
  let cur = design, res = result, steps = 0;
  const seen = new Set([design.text]);
  const size = (x) => x.text.length;
  for (let progress = true; progress && steps < budget;) {
    progress = false;
    for (const cand of cur.smaller()) {
      if (steps >= budget) break;
      if (seen.has(cand.text) || size(cand) > size(cur)) continue;
      seen.add(cand.text);
      steps++;
      const r = await check(cand);
      if (r.status === res.status && r.kind === res.kind) { cur = cand; res = r; progress = true; break; }
    }
  }
  return { design: cur, result: res, steps };
}

/** A design of a generator's choices: { text, …gen's fields, smaller }. */
export function designOfDraws(gen, from) {
  const d = draws(from);
  const g = gen(d);
  return { ...g, smaller: function* () { for (const t of smaller(d.tree)) yield designOfDraws(gen, { tree: t }); } };
}

/**
 * The known faults still there: a list's entries ({ issue, probe: design, is(design, result) }) whose own case, probe,
 * still fails. One whose case passes is corrected: it hides nothing any more, before its entry is removed too.
 */
export async function stillThere(known, check) {
  const there = [], gone = [];
  for (const k of known) ((await check(k.probe)).status === 'fault' ? there : gone).push(k);
  return { there, gone };
}

/**
 * A run of a writer's comparison: designs seed … seed + count - 1. writer: { name, design(seed), check(design), known,
 * steps: the checks a reduction may take, 300 by default }.
 * check gives { status, kind, reason, report }:
 *   pass      the same values
 *   refused   the writer says, with a message, that it does not write this design: no fault, counted by its reason
 *   fault     other values, a text that does not compile, an exception: reduced, then looked for among the known faults
 *   invalid   the design itself is refused by Silinx's front end: the generator's fault, or the front end's
 * Returns { results: [{ seed, status, kind, reason, report, text, reduced, issue }], tally, refusals, gone, ms }.
 */
export async function runWriter(writer, { seed = 0, count = 100, check = writer.check, known = writer.known, log = () => {} } = {}) {
  const t0 = Date.now(), results = [], tally = { pass: 0, refused: 0, known: 0, fault: 0, invalid: 0 }, refusals = new Map();
  const { there, gone } = await stillThere(known, check);
  for (let s = seed; s < seed + count; s++) {
    const design = writer.design(s);
    let r = { seed: s, text: design.text, ...(await check(design)) };
    if (r.status === 'refused') {
      const why = String(r.reason).replace(/line \d+/g, 'line N').replace(/\d+/g, 'N').slice(0, 160);
      refusals.set(why, (refusals.get(why) || 0) + 1);
    }
    if (r.status === 'fault') {
      const small = await reduce(design, r, check, writer.steps);
      const k = there.find((x) => x.is(small.design, small.result));
      r = { ...r, reduced: small.design.text, reason: small.result.reason, report: small.result.report, steps: small.steps, ...(k ? { status: 'known', issue: k.issue } : {}) };
    }
    tally[r.status]++;
    results.push(r);
    log(r);
  }
  return { results, tally, refusals: [...refusals].sort((a, b) => b[1] - a[1]), gone, ms: Date.now() - t0 };
}

/** The bits of a and b that differ where a (the simulator's, of the original) is known: x and z are not compared. */
export const differ = (a, b) => a.length !== b.length || [...a].some((c, i) => /[01]/.test(c) && c !== b[i]);

/** Input values: edges (0, all ones, the sign bit alone) among random ones, n vectors of { name: BigInt }. */
export function vectors(inputs, n, seed) {
  const r = random(seed);
  return Array.from({ length: n }, () => Object.fromEntries(inputs.map(({ name, w }) => {
    let v = 0n;
    for (let i = 0; i < w; i++) v = v * 2n + (r() < 0.5 ? 1n : 0n);
    const c = r(), W = BigInt(w);
    return [name, c < 0.1 ? 0n : c < 0.2 ? (1n << W) - 1n : c < 0.27 ? 1n << (W - 1n) : v];
  })));
}
