// Silinx toolchain - Place & Route with several of nextpnr's seeds, the fastest routed design kept: the 7-series' best of 3
// (#3825, open-flow-xc7.js) and Optimization Speed's on the iCE40, the ECP5 and the Gowin (#9536), whose one placement
// made Speed the same as Fast.
//
//   speedSeeds(goal, cells)                    // how many seeds: 1 but at Speed
//   seedPlan(spec, cells)                      // the same, or Optimization Maximum's: up to 40, five minutes at most (#9522)
//   bestOfSeeds({ first, tries, tool, top, log, attempt }) // each seed placed and routed, the best kept: { run, seeds }

// The seeds at Speed, by the synthesized netlist's cells: ten take most of the gain of sixty (#9522: 5 to 8 % of
// frequency on the examples, of up to about 1500 cells and a few seconds a run); a larger design's runs take longer, so it gets fewer.
const SPEED_SEEDS = { small: 10, smallCells: 2000, medium: 4, mediumCells: 8000, large: 2 };

/** The seeds Place & Route tries at an Optimization ('speed', else one) for a netlist of `cells` cells. */
export const speedSeeds = (goal, cells) => (goal !== 'speed' ? 1
  : cells <= SPEED_SEEDS.smallCells ? SPEED_SEEDS.small : cells <= SPEED_SEEDS.mediumCells ? SPEED_SEEDS.medium : SPEED_SEEDS.large);

// Optimization Maximum (#9522): Speed with up to 40 seeds, about 2 % faster than Speed's ten on the examples, for five minutes
// at most (two gave designs of 2300 to 5600 cells 0.7 %, five 1.7 %); never fewer than Speed's, which a large design's may take longer than that.
const MAXIMUM = { tries: 40, limit: 300000 };

/** The seeds of a run (spec: { synthGoal, maximum }) for a netlist of `cells` cells: bestOfSeeds's { tries, least, limit (ms,
 *  null: none), goal }. */
export function seedPlan(spec, cells) {
  const n = speedSeeds(spec.synthGoal, cells);
  return spec.maximum && spec.synthGoal === 'speed' ? { ...MAXIMUM, least: n, goal: 'Maximum' } : { tries: n, least: n, limit: null, goal: 'Speed' };
}

/** A Yosys netlist's cells (its JSON's text; its top module's, flat after synthesis). */
export function netlistCells(json, top) {
  const mods = JSON.parse(json).modules || {};
  return Object.keys((mods[top] || Object.values(mods).find(m => m.attributes?.top) || {}).cells || {}).length;
}

/** The run kept of nextpnr's runs with several seeds: runs, [{ seed, fmax }] (fmax: the slowest clock's, null with no
 *  clock) or [{ seed, error }]: the best Fmax, a tie to the lowest seed; a failed run left out; null when all failed. A run
 *  may give its `score` when Fmax alone does not rank it (clockScore). */
export function bestRun(runs) {
  const f = r => r.score ?? r.fmax ?? -Infinity;
  return runs.filter(r => !r.error).reduce((b, r) => (!b || f(r) > f(b) || (f(r) === f(b) && r.seed < b.seed) ? r : b), null);
}

/** What ranks a run by its clocks ([{ achieved, constraint }]): the slowest one's frequency; with every one of several
 *  constrained, the least part of its constraint a clock reaches (a slow clock that has time to spare does not hide a
 *  fast one that has none). Null with no clock. */
export function clockScore(clocks) {
  if (!clocks.length) return null;
  const all = clocks.length > 1 && clocks.every(c => c.constraint > 0);
  return Math.min(...clocks.map(c => (all ? c.achieved / c.constraint : c.achieved)));
}

/** The seeds of the reports (report.par.seeds, nextpnr-report.json's): [{ seed, fmaxMHz, failed?, kept? }] of the runs (best:
 *  the one kept). */
export const seedsOfRuns = (runs, best) => runs.map(r => ({ seed: r.seed, fmaxMHz: r.error ? null : r.fmax, ...(r.error && { failed: true }), ...(r === best && { kept: true }) }));

/** The seeds' sentence of the timing report: the seed kept, the others' Fmax. */
export function seedsLine(seeds) {
  const kept = seeds.find(s => s.kept), mhz = s => (s.failed ? 'nextpnr failed' : s.fmaxMHz == null ? 'no clock timed' : `${s.fmaxMHz} MHz`);
  return `Best of ${seeds.length} seeds (nextpnr's estimate of the slowest clock): seed ${kept.seed} kept (${mhz(kept)}); ${seeds.filter(s => !s.kept).map(s => `seed ${s.seed}: ${mhz(s)}`).join(', ')}.`;
}

/** The console's line of each run. */
export function logSeeds(runs, best, log) {
  for (const r of runs) log(`Seed ${r.seed}: ${r.error ? `nextpnr failed (${r.error.message})` : r.fmax == null ? 'no clock timed' : `${r.fmax} MHz (nextpnr's estimate)`}${r === best ? ', kept' : ''}.`);
}

/**
 * Place & Route with `tries` seeds from `first` on, one after another: attempt(seed) resolves { clocks: [{ achieved,
 * constraint }], … } or throws. A design with no clock is run once (nothing ranks its seeds). Resolves { run: the
 * attempt kept, seeds: the reports' (null with one seed) }; all failed: the first's error thrown. With a limit (ms), a seed
 * after the first `least` is tried only when a run as long as the longest so far ends within it. now(): the time in ms.
 */
export async function bestOfSeeds({ first = 1, tries, least = tries, limit = null, goal = 'Speed', tool, top, log, now = () => performance.now(), attempt }) {
  if (tries > 1) log(`${tool} places and routes <${top}> with seeds ${first} to ${first + tries - 1}${limit ? `, for ${limit / 60000} minutes at most` : ''}, the best kept (Optimization ${goal}).`);
  const runs = [], start = now();
  let longest = 0;
  for (let k = 0; k < tries; k++) {
    const seed = first + k, t = now();
    if (limit && k >= least && t - start + longest > limit) {
      log(`Optimization ${goal}: ${k} of ${tries} seeds tried in its ${limit / 60000} minutes.`);
      break;
    }
    try {
      const run = await attempt(seed), clocks = run.clocks;
      runs.push({ seed, run, fmax: clocks.length ? Math.min(...clocks.map(c => c.achieved)) : null, score: clockScore(clocks) });
      if (!clocks.length) break;
    } catch (error) { runs.push({ seed, error }); }
    longest = Math.max(longest, now() - t);
  }
  const best = bestRun(runs);
  if (!best) throw runs[0].error;
  if (runs.length === 1) return { run: best.run, seed: best.seed, seeds: null };
  logSeeds(runs, best, log);
  return { run: best.run, seed: best.seed, seeds: seedsOfRuns(runs, best) };
}
