// The Quality comparison's builds kept between runs (#3292). compare-ise.mjs --cache <dir> writes each build's result (a
// design by one flow at one goal) to <dir> as soon as it is measured, under a key of what decides it, and a later run takes
// it from there instead of building it again: a run stopped by its deadline or its job's timeout, run again, measures only
// what is missing. A Silinx build's key holds the commit compared (the toolchain's code, Yosys's and nextpnr's versions in
// its package-lock), the project (its files' hash), the goal and its Process Properties and the device. An ISE build's
// holds what ISE reads (#6514), not the commit nor the whole of server/ise.js, which change every week: the build folder
// server/ise.js's generateBuild writes for the design at its goal (the sources as copied, .prj, .xst, .ut, run.sh with
// map's and par's options, the UCF with its PERIOD), the ISE image, and the code that reads ISE's reports into the
// results (iseReaderCode): XST, map and par of the same inputs give the same result, so an unchanged design takes an
// earlier week's.
//
// <dir>/pending: the commit of a comparison left partial, which the next run of .github/workflows/quality.yml resumes
// (on that commit, its Silinx builds in the cache) rather than starting main's latest from nothing.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// (a new version: every entry built again)
export const CACHE_VERSION = 1;
const sha = x => crypto.createHash('sha256').update(x).digest('hex');

/** The hash of a folder's files (their paths and contents), `build` folders and size.json left out (a project's outputs). */
export function hashTree(dir) {
  const files = [];
  const walk = rel => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (e.name !== 'build') walk(r); } else if (e.isFile() && r !== 'size.json') files.push(r);
    }
  };
  walk('');
  const h = crypto.createHash('sha256');
  for (const f of files.sort()) h.update(`${f}\0`).update(fs.readFileSync(path.join(dir, f))).update('\0');
  return h.digest('hex');
}

/** The hash of files' contents (the comparison's code in an ISE build's key). */
export const hashFiles = files => sha(files.map(f => `${path.basename(f)}\0${fs.readFileSync(f, 'utf8')}`).join('\0'));

/** The report parsing of server/ise.js's text (from its "Report parsing" section to its end, #6514), the part of it an ISE
 *  build's result depends on besides the build folder; the whole text when the section is not found. */
export function iseReaderCode(iseText) {
  const k = iseText.indexOf('\n// Report parsing\n');
  return k >= 0 ? iseText.slice(k) : iseText;
}

/** An ISE build's key parts (#6514): what ISE reads (`inputs`, the hash of the build folder generateBuild wrote), the goal
 *  and its Process Properties, the steps run, the device, the PERIOD, the ISE image and the code reading its reports. */
export const iseKeyParts = ({ design, goal, impl, inputs, steps, device, period, image, reader }) =>
  ({ side: 'ise', design, goal, impl, inputs, steps, device, period, image, reader });

/** A build's key: what decides its result ({ side, design, project, goal, … }), in a stable order. */
export function cacheKey(parts) {
  const sorted = Object.fromEntries(Object.keys(parts).sort().map(k => [k, parts[k]]));
  return sha(JSON.stringify({ v: CACHE_VERSION, ...sorted }));
}

/** The result kept under a key, or null. */
export function cacheGet(dir, key) {
  try {
    const e = JSON.parse(fs.readFileSync(path.join(dir, `${key}.json`), 'utf8'));
    return e.key === key && e.result && typeof e.result === 'object' ? e.result : null;
  } catch { return null; }
}

/** Keep a build's result (written whole: a run killed while writing leaves no half entry). */
export function cachePut(dir, key, parts, result) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${key}.json`), tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ key, parts, savedAt: new Date().toISOString(), result })}\n`);
  fs.renameSync(tmp, f);
}

/** Remove the entries not used for `days` days (a Silinx build's key changes with every commit): their number. */
export function cachePrune(dir, days, now = Date.now()) {
  let n = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const f of fs.readdirSync(dir)) {
    if (!/^[0-9a-f]{64}\.json$/.test(f)) continue;
    const p = path.join(dir, f);
    if (now - fs.statSync(p).mtimeMs > days * 86400e3) { fs.rmSync(p, { force: true }); n++; }
  }
  return n;
}

/** Mark a cache entry as used now (cachePrune keeps it). */
export function cacheTouch(dir, key) {
  const t = new Date();
  try { fs.utimesSync(path.join(dir, `${key}.json`), t, t); } catch { /* gone */ }
}

/** The builds in the order they run: design after design, each at every goal by Silinx, then by ISE (a run stopped
 *  part-way leaves whole designs). [{ name, goal, side }] */
export const buildOrder = (names, goals) => names.flatMap(name => ['silinx', 'ise'].flatMap(side => goals.map(goal => ({ name, goal, side }))));

/** Whether a build may still start: before the deadline (seconds since the epoch; none: always). */
export const mayStart = (deadline, now = Date.now()) => !deadline || now < deadline * 1000;

/**
 * Make the builds (buildOrder's), each taken from the cache when kept there, else made by build(b) while mayStart(deadline),
 * else left missing; a result is kept as soon as it is made, but a failed one (the tools' error or the machine's: ISE
 * not available, a time limit), made again by the next run, and one whose timing could not be checked (`unchecked`). concurrency(side): how many builds of a side at once; serial: one build at a time of either side.
 * A build the machine failed (halt(result), dockerDown's: Docker's daemon not answering, #6860) stops the run: it and the
 * builds not started yet are left missing (the next run makes them), the cached ones still taken; account.halted its error.
 * Returns { results (by build, undefined for a missing one), account: { measured, cached, timedOut, missing, halted } }.
 */
export async function runBuilds({ builds, cache = null, keyParts, build, deadline = 0, serial = true, concurrency = () => 1, log = () => {}, now = Date.now, halt = () => false }) {
  const account = { measured: [], cached: [], timedOut: [], missing: [], halted: null };
  const results = new Array(builds.length);
  async function one(b) {
    const parts = cache && await keyParts(b), key = cache && cacheKey(parts);
    const hit = cache && cacheGet(cache, key);
    if (hit) { cacheTouch(cache, key); account.cached.push(b); log(b, hit, true); return hit; }
    if (account.halted || !mayStart(deadline, now())) { account.missing.push(b); return undefined; }
    const r = await build(b);
    if (halt(r)) { account.halted ||= r.error || 'halted'; account.missing.push(b); log(b, r, false); return undefined; }
    (r.timedOut ? account.timedOut : account.measured).push(b);
    if (cache && !r.error && !r.unchecked) cachePut(cache, key, parts, r);
    log(b, r, false);
    return r;
  }
  const pool = async (list, n) => {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
      while (next < list.length) { const b = list[next++]; results[builds.indexOf(b)] = await one(b); }
    }));
  };
  if (serial) await pool(builds, 1);
  else await Promise.all(['silinx', 'ise'].map(side => pool(builds.filter(b => b.side === side), concurrency(side))));
  // (the account in the builds' order, whatever order they finished in)
  for (const k of ['measured', 'cached', 'timedOut', 'missing']) account[k].sort((a, b) => builds.indexOf(a) - builds.indexOf(b));
  return { results, account };
}

/** Whether a build failed because Docker's daemon did not answer (the machine's, not the design's, #6860). */
export const dockerDown = r => !!r && typeof r.error === 'string' && /Cannot connect to the Docker daemon|Is the docker daemon running\?/i.test(r.error);

/** <dir>/pending: the commit of a partial comparison (missing builds), removed once a comparison is whole. */
export function markPending(dir, commit, missing) {
  const f = path.join(dir, 'pending');
  if (missing) { fs.mkdirSync(dir, { recursive: true }); if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8').trim() !== commit) fs.writeFileSync(f, `${commit}\n`); }
  else fs.rmSync(f, { force: true });
}

const SIDE = { silinx: 'Silinx', ise: 'ISE' };
const GOAL = { area: 'Area', speed: 'Speed', fast: 'Fast' };
/** A list of builds, by design: 'b01 (Silinx at Area, Speed; ISE at Area)'. */
export function buildsText(builds) {
  const by = new Map();
  for (const b of builds) {
    const d = by.get(b.name) || new Map();
    d.set(b.side, [...(d.get(b.side) || []), GOAL[b.goal] || b.goal]);
    by.set(b.name, d);
  }
  return [...by].map(([n, d]) => `${n} (${[...d].map(([s, gs]) => `${SIDE[s]} at ${gs.join(', ')}`).join('; ')})`).join(', ');
}

/** The run's account: how many builds were measured, taken from the cache, timed out, left for the next run, and which. */
export function runSummary({ measured, cached, timedOut, missing }) {
  const L = [`builds: ${measured.length} measured, ${cached.length} from the cache, ${timedOut.length} timed out, ${missing.length} left for the next run`];
  if (measured.length) L.push(`measured: ${buildsText(measured)}`);
  if (cached.length) L.push(`from the cache: ${buildsText(cached)}`);
  if (timedOut.length) L.push(`timed out: ${buildsText(timedOut)}`);
  if (missing.length) L.push(`left for the next run: ${buildsText(missing)}`);
  return L;
}

// The projects of a comparison (run.mjs --sizes <dir> --resume, #3342): each design marked in <dir>/.done/<name> as soon as
// it is processed (its project written, or none: a design Silinx cannot build), so that a run stopped part-way through the
// projects leaves the ones it made, and the next run makes only the others.
const doneDir = dir => path.join(dir, '.done');
/** The designs already processed in a projects folder (not .all, the workflow's mark of the whole step). */
export const doneDesigns = dir => new Set(fs.existsSync(doneDir(dir)) ? fs.readdirSync(doneDir(dir)).filter(n => !n.startsWith('.')) : []);
/** Mark a design processed. */
export function markDesignDone(dir, name) {
  fs.mkdirSync(doneDir(dir), { recursive: true });
  fs.writeFileSync(path.join(doneDir(dir), name), '');
}

// The projects kept across commits (#6514): a project holds the corpus's sources, the I/O wrapper and the UCF, shaped by the
// corpus's manifest (its pinned commits), its fetch and run.mjs's writing of them, not by the rest of Silinx; its folder is
// keyed by these (projectsKey), and a commit other than the one that made it retries only the designs with no project.
export const PROJECT_SHAPERS = ['test/designs-corpus/manifest.json', 'test/designs-corpus/run.mjs', 'test/designs-corpus/lib.mjs', 'test/designs-corpus/declare-first.mjs', 'test/designs-corpus/xst-verilog.mjs', 'test/designs-corpus/xst-vhdl.mjs', 'scripts/fetch-design-corpus.mjs'];
/** The key of a comparison's projects: the hash of PROJECT_SHAPERS and the wrappers' folder (paths from root). */
export function projectsKey(root, { files = PROJECT_SHAPERS, trees = ['test/designs-corpus/wrappers'] } = {}) {
  const h = crypto.createHash('sha256');
  for (const f of files) h.update(`${f}\0`).update(fs.readFileSync(path.join(root, f))).update('\0');
  for (const t of trees) h.update(`${t}\0${fs.existsSync(path.join(root, t)) ? hashTree(path.join(root, t)) : ''}\0`);
  return h.digest('hex');
}
/** Projects made by another commit (<dir>/.commit): the designs with no project unmarked (retried) and the whole step's
 *  mark removed; the commit written. Returns the designs unmarked. */
export function reuseProjects(dir, commit) {
  const f = path.join(dir, '.commit');
  const was = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : null;
  if (was === commit) return [];
  const retried = [...doneDesigns(dir)].filter(n => !fs.existsSync(path.join(dir, n, 'silinx.json')));
  for (const n of retried) fs.rmSync(path.join(doneDir(dir), n), { force: true });
  fs.rmSync(path.join(doneDir(dir), '.all'), { force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(f, `${commit}\n`);
  return retried;
}

// node test/designs-corpus/quality-cache.mjs --projects-key            (the key, from the checkout's root)
// node test/designs-corpus/quality-cache.mjs --reuse-projects <dir> <commit>
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === '--projects-key') console.log(projectsKey(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')));
  else if (cmd === '--reuse-projects' && a && b) {
    const r = reuseProjects(a, b);
    console.log(`projects of ${path.basename(a)} for ${b}${r.length ? `: ${r.length} designs with no project retried` : ''}`);
  } else { console.error('usage: quality-cache.mjs --projects-key | --reuse-projects <dir> <commit>'); process.exit(2); }
}
