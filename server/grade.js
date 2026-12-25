// Automatic grading (#3191, #3192) on this machine: `silinx grade <exercise> <submission…>` and the MCP server's `grade`
// tool. The exercise is a *.exercise.json (core/grade-format.js; its files beside it read here, kept inside its
// folder). A submission is a project folder or a zip, untrusted: only its files are read, inside its folder, no
// symbolic link, at most MAX_FILE bytes a file and MAX_TOTAL in all; a folder of submissions is one per sub-folder or
// zip. Each submission is graded in a process of its own (server/grade-run.js, core/grade.js): Node's permission
// model where there is one (it reads Silinx's files only and writes none), its heap limited (limits.memoryMb), killed
// past a test's time (limits.seconds): that test is Time Limit Exceeded (Memory Limit Exceeded when it ran out of
// heap), and a new process goes on from the next one. The reference design's expected rows are computed in such a
// process too, apart: a submission's process never has the reference, and a hidden test's file never reaches it but
// as the test's data.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseExercise, isBench, isModule, isProgram, limitsOf, testsOf, localize, pointsOf } from '../core/grade-format.js';
import { summarize } from '../core/grade.js';
import { gateEntries, gateZip } from '../core/import-gate.js';
import { hiddenIn, within } from './paths.js';
import { programTools, toolFolders } from './grade-tools.js';
import { projectFromBench } from '../core/device-settings.js';
import { BENCH_PATH } from '../core/bench-doc.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
export const MAX_FILE = 2 << 20;
const MAX_TOTAL = 20 << 20;
const MAX_FILES = 2000;
const CODEC = { inflate: (d, limit) => zlib.inflateRawSync(d, { maxOutputLength: Math.max(1, limit) }) };
const isText = p => !/\.(bit|bin|ncd|ngc|ngd|zip|png|jpe?g|gif|pdf|o|exe|dll)$/i.test(p);

/** An exercise of a file: { exercise, problems, dir }; its files given as { path, file } read beside it (inside its
 *  folder). */
export function loadExercise(file) {
  const where = path.basename(file);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return { exercise: null, problems: [`${where}: ${e.code === 'ENOENT' ? 'no such file' : e.message}`] }; }
  const dir = path.dirname(path.resolve(file));
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return { exercise: null, problems: [`${where}: not JSON (${e.message})`] }; }
  const problems = [];
  const read = rel => {
    const full = path.resolve(dir, String(rel));
    let real;
    try { real = fs.realpathSync(full); } catch { problems.push(`${where}: no file ${rel} beside it`); return ''; }
    if (!within(fs.realpathSync(dir), real) || real === fs.realpathSync(dir)) { problems.push(`${where}: ${rel} is not inside the exercise's folder`); return ''; }
    // (a hidden file or folder, .git/config, is no part of the project's: never read, #3036)
    if (hiddenIn(dir, full)) { problems.push(`${where}: ${rel} is a hidden file or folder, no file of the exercise's`); return ''; }
    return fs.readFileSync(real, 'utf8');
  };
  const withText = files => (Array.isArray(files) ? files.map(f => (f && typeof f.text !== 'string' && typeof f.file === 'string' ? { path: f.path, text: read(f.file) } : f)) : files);
  if (raw && typeof raw === 'object') {
    if (raw.reference?.files) raw.reference = { ...raw.reference, files: withText(raw.reference.files) };
    if (Array.isArray(raw.tests)) raw.tests = raw.tests.map(t => (!t || typeof t !== 'object' ? t
      : t.kind === 'vectors' && typeof t.vectors !== 'string' && typeof t.file === 'string' ? (({ file, ...rest }) => ({ ...rest, vectors: read(file) }))(t)
      : t.kind === 'testbench' ? { ...t, files: withText(t.files) } : t));
  }
  if (problems.length) return { exercise: null, problems };
  const r = parseExercise(JSON.stringify(raw), where);
  return { ...r, dir };
}

// ---------------------------------------------------------------- submissions
const err = (name, message) => ({ name, error: message });

// the import gate's limits for a submission (core/import-gate.js, #2830: its names, sizes and kinds checked as every
// import's), and its texts by path (a file it refuses, or one not text, left out: a listed source missing is a
// Compile Error then)
const LIMITS = { maxArchive: MAX_TOTAL, maxTotal: MAX_TOTAL, maxFiles: MAX_FILES, maxFile: MAX_FILE, maxText: MAX_FILE };
const textsOf = gated => new Map(gated.files.filter(f => typeof f.text === 'string').map(f => [f.path, f.text]));

// a project folder's files: every regular file under it (no symbolic link, no hidden folder, not build/), through the gate
function readFolder(dir, name) {
  const files = [];
  let total = 0;
  const walk = rel => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.name.startsWith('.') || p === 'build' || e.name === 'node_modules') continue;
      if (e.isSymbolicLink()) throw new Error(`${p} is a symbolic link`);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.isFile() || !isText(p)) continue;
      const size = fs.statSync(path.join(dir, p)).size;
      if (size > MAX_FILE) throw new Error(`${p} is larger than ${MAX_FILE >> 20} MB`);
      if ((total += size) > MAX_TOTAL) throw new Error(`the submission is larger than ${MAX_TOTAL >> 20} MB`);
      if (files.length >= MAX_FILES) throw new Error(`the submission has more than ${MAX_FILES} files`);
      files.push({ path: p, data: new Uint8Array(fs.readFileSync(path.join(dir, p))) });
    }
  };
  try { walk(''); return { name, files: textsOf(gateEntries(files, { limits: LIMITS })) }; } catch (e) { return err(name, `the submission cannot be read: ${e.message}`); }
}

// a zip's files through the gate, with the same limits (its silinx.json at its root or in its one folder)
async function readZipFile(file, name) {
  let all;
  try {
    if (fs.statSync(file).size > MAX_TOTAL) throw new Error(`larger than ${MAX_TOTAL >> 20} MB`);
    all = textsOf(await gateZip(fs.readFileSync(file), CODEC, { limits: LIMITS }));
  } catch (e) { return err(name, `the submission cannot be read: ${e.message.replace(/^cannot read zip: /, '')}`); }
  const paths = [...all.keys()].filter(isText);
  const root = paths.includes('silinx.json') ? '' : (paths.find(p => /^[^/]+\/silinx\.json$/.test(p))?.replace(/silinx\.json$/, '') ?? '');
  return { name, files: new Map(paths.filter(p => p.startsWith(root)).map(p => [p.slice(root.length), all.get(p)])) };
}

/** A submission of a path (a project folder or a zip): { name, project, files } or { name, error }. */
export async function readSubmission(p) {
  const name = path.basename(p).replace(/\.zip$/i, '');
  let st;
  try { st = fs.lstatSync(p); } catch { return err(name, 'no such file or folder'); }
  if (st.isSymbolicLink()) return err(name, 'the submission is a symbolic link');
  const sub = st.isDirectory() ? readFolder(p, name) : /\.zip$/i.test(p) ? await readZipFile(p, name) : err(name, 'not a project folder or a zip');
  if (sub.error) return sub;
  const pj = sub.files.get('silinx.json');
  if (pj === undefined) return err(name, 'no Silinx project (silinx.json not found)');
  try { sub.project = JSON.parse(pj); } catch (e) { return err(name, `silinx.json is not JSON: ${e.message}`); }
  if (!sub.project || typeof sub.project !== 'object') return err(name, 'silinx.json is not a project');
  // (a single device's settings on its bench part, #7191: read into its project)
  sub.project = projectFromBench(sub.project, sub.files.get(BENCH_PATH) ?? null);
  return sub;
}

/** The submissions of the paths given: a project folder or a zip each, or a folder of them (its sub-folders and
 *  zips, by name). */
export function expandSubmissions(paths) {
  const out = [];
  for (const p of paths) {
    let st;
    try { st = fs.lstatSync(p); } catch { out.push(p); continue; }
    if (st.isDirectory() && !fs.existsSync(path.join(p, 'silinx.json'))) {
      for (const e of fs.readdirSync(p, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (e.name.startsWith('.')) continue;
        if (e.isDirectory() || (e.isFile() && /\.zip$/i.test(e.name))) out.push(path.join(p, e.name));
      }
    } else out.push(p);
  }
  return out;
}

// ---------------------------------------------------------------- the grading process
/** The flags of a grading process: its heap, and Node's permission model where this Node has it: reading Silinx's own
 *  files only (its folder, its packages' and `read`'s: the routing graph of the synthesis tests' device when it is
 *  the user's, built from their ISE, and nextpnr's chip database downloaded for it), writing none. Nothing else of the user's folders: the process never looks for
 *  what it needs (a lookup of a folder it may not read is refused, as an error), it is given (synthesisStatus, server/grade-tools.js). `worker`: it may start a Worker (an ESP32's or a micro:bit's MicroPython,
 *  #7894), which reads no more than it does while it is started with no execArgv of its own: one given an execArgv, an
 *  empty one too, has none of the process's permissions (server/esp32-spawn.js gives none; the program itself cannot start
 *  one, core/micropython-guard.js keeping JavaScript from it). */
export function processFlags(memoryMb, { read = [], worker = false } = {}) {
  const flags = [`--max-old-space-size=${Math.max(32, Math.round(memoryMb))}`];
  if (process.allowedNodeEnvironmentFlags.has('--permission')) {
    // (the packages' folder: node_modules, Silinx's own or the one above it that npm installed them in)
    const dirs = new Set([ROOT, ...read]);
    for (const pkg of ['@yowasp/yosys', '@silinx/nextpnr-himbaechel-spartan3e']) {
      try { const f = fileURLToPath(import.meta.resolve(pkg)); dirs.add(f.slice(0, f.lastIndexOf(`${path.sep}node_modules${path.sep}`) + 13)); } catch { /* not installed */ }
    }
    flags.push('--permission', ...[...dirs].map(d => `--allow-fs-read=${d}`), ...(worker ? ['--allow-worker'] : []));
  }
  return flags;
}

/** The synthesis tests' device status, as the grading process uses it ({ part, device, graph, reason }: server/
 *  open-flow.js openStatus, its routing graph found here, Silinx's or the user's), or null when no test synthesizes;
 *  when a test limits the slices, nextpnr's chip database got here too (grade-synth.js slicesChipdb: chipdbDir, the
 *  folder the process may read, or slicesReason, #3215). nextpnr: the chip databases' io (a test's stand-in). */
export async function synthesisStatus(ex, { nextpnr } = {}) {
  if (!ex.tests.some(t => t.kind === 'synthesis')) return null;
  const [{ openStatus }, { GRADE_DEVICE, slicesChipdb }] = await Promise.all([import('./open-flow.js'), import('./grade-synth.js')]);
  const device = ex.device || GRADE_DEVICE, st = openStatus(device);
  const out = { part: st.part, device: st.device, graph: st.graph || null, reason: st.reason };
  if (out.part && out.graph && ex.tests.some(t => t.kind === 'synthesis' && t.slices !== undefined)) Object.assign(out, await slicesChipdb(device, { nextpnr }));
  return out;
}

/** One run of server/grade-run.js on a job: its messages one by one to onMessage, which returns the seconds the process
 *  has from then on (null: no limit; undefined: the clock as it is), and is told whether the process was killed already
 *  (what it had said is still read, #10670); then { code, timedOut, outOfMemory, stderr }. */
export function runProcess(job, { memoryMb, seconds, onMessage }) {
  return new Promise(resolve => {
    const read = [job.synthesis?.graph && path.dirname(job.synthesis.graph), job.synthesis?.chipdbDir, ...toolFolders(job.tools)].filter(Boolean);
    const child = spawn(process.execPath, [...processFlags(memoryMb, { read, worker: !!job.tools?.worker }), path.join(HERE, 'grade-run.js')], { stdio: ['pipe', 'pipe', 'pipe'], cwd: ROOT, env: { PATH: process.env.PATH || '', ...(process.env.SILINX_CONFIG_DIR && { SILINX_CONFIG_DIR: process.env.SILINX_CONFIG_DIR }) } });
    let buf = '', errText = '', timer = null, timedOut = false;
    const arm = s => { clearTimeout(timer); timer = s ? setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, s * 1000) : null; };
    arm(seconds);
    child.stdout.on('data', d => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let m;
        try { m = JSON.parse(line); } catch { continue; }
        const next = onMessage(m, timedOut);
        if (next !== undefined && !timedOut) arm(next);
      }
    });
    child.stderr.on('data', d => { if (errText.length < 20000) errText += d; });
    child.on('close', code => {
      clearTimeout(timer);
      resolve({ code, timedOut, outOfMemory: /heap out of memory|Allocation failed|ERR_WORKER_OUT_OF_MEMORY/i.test(errText), stderr: errText });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(job));
  });
}

/** A reference test's expected rows (or its problems), computed apart from the submissions. */
export async function referenceVectorsOf(ex) {
  const out = {};
  for (const t of ex.tests.filter(x => x.kind === 'reference')) {
    const limits = limitsOf(ex, t);
    let got = null;
    const r = await runProcess({ type: 'reference', exercise: ex, test: t.id }, { memoryMb: limits.memoryMb, seconds: limits.seconds * 2, onMessage: m => { if (m.type === 'vectors') got = m.vectors; } });
    out[t.id] = got || { problems: [r.timedOut ? `the reference took more than ${limits.seconds * 2} s` : `the reference could not run: ${r.stderr.split('\n').find(Boolean) || `exit ${r.code}`}`] };
  }
  return out;
}

/** A test filled from the reference, in a grading process as the reference tests' rows are: a vectors test (`test`, its
 *  text read) from the exercise's (core/grade-author.js expectedFromReference: { text, rows, problems }), a program's run
 *  test from the teacher's own program, `sub` (readSubmission's; core/grade-program.js programExpected, #7894), a bench's
 *  from the teacher's project (core/grade-bench.js benchExpected). */
export async function expectedOf(ex, test, sub = null) {
  const limits = limitsOf(ex, test);
  let got = null;
  const program = !isModule(ex) ? { submission: { project: sub.project, files: [...sub.files] }, seconds: limits.seconds, tools: await programTools(ex) } : {};
  const r = await runProcess({ type: 'expected', exercise: ex, test, ...program }, { memoryMb: limits.memoryMb, seconds: limits.seconds * 2, onMessage: m => { if (m.type === 'expected') got = m.expected; } });
  return got || { text: null, rows: 0, problems: [r.timedOut ? `the reference took more than ${limits.seconds * 2} s` : `the reference could not run: ${r.stderr.split('\n').find(Boolean) || `exit ${r.code}`}`] };
}

// (s) a run test ends itself at its time limit and says how much of it was simulated (core/grade-run.js, #9996): its process is
// killed a little later, when it did not
const RUN_GRACE = 3;
// (making the submission ready is no test's time (#10670): the exercise's limit, not its first test's own shorter one, and in a new
// process, after a kill, this many times it)
const AGAIN = 2;

/** One submission graded: core/grade.js summarize's result. `vectors`: the reference tests' (referenceVectorsOf). */
export async function gradeSubmission(ex, sub, { visible = false, vectors = {}, exerciseUnits = [], synthesis, tools } = {}) {
  const tests = testsOf(ex, { visible });
  if (sub.error) return summarize(ex, sub.name, { design: { verdict: 'CE', messages: [sub.error], warnings: [] }, tests: [] }, { visible });
  const results = [];
  let design = null, from = 0, made = false;   // (made: ready once, in a process before)
  // (only what the tests run need: a hidden test's data never reaches a visible run's process; the reference design only
  // for an equivalence test, #3217, whose check joins it with the submission's in Yosys)
  const exercise = { ...ex, reference: tests.some(t => t.kind === 'equivalence') ? ex.reference : undefined, tests };
  const need = Object.fromEntries(Object.entries(vectors).filter(([id]) => tests.some(t => t.id === id)));
  const submission = { project: sub.project, files: [...sub.files] };
  if (synthesis === undefined) synthesis = await synthesisStatus(exercise);
  if (tools === undefined) tools = await programTools(exercise);
  while (from < tests.length) {
    let current = null, done = null;   // (the test running; the last one this process gave the result of)
    const limitOf = k => limitsOf(ex, tests[k]), ready = (made ? AGAIN : 1) * Math.max(limitsOf(ex).seconds, limitOf(0).seconds, limitOf(from).seconds);
    const r = await runProcess({ type: 'grade', exercise, submission, from, vectors: need, exerciseUnits, synthesis, tools }, {
      memoryMb: limitOf(from).memoryMb, seconds: ready,
      onMessage: (m, killed) => {
        if (m.type === 'design') { design = m.design; return undefined; }
        // (a test started as the process was killed is not the one it was killed for, #10670: it runs in the next process)
        if (m.type === 'start' && killed) return undefined;
        if (m.type === 'start') { current = m.k; return limitOf(m.k).seconds + (tests[m.k].kind === 'run' ? RUN_GRACE : 0); }
        if (m.type === 'test') { results[m.k] = m.result; current = null; done = m.k; return m.k + 1 < tests.length ? limitOf(m.k + 1).seconds : null; }
        return undefined;
      },
    });
    if (r.code === 0 && !r.timedOut) break;
    // (between two tests: none of them's, the next ones in a new process)
    if (current === null && done !== null) { from = done + 1; made = true; continue; }
    // a test past its limits: its verdict, then the next ones in a new process
    const k = current ?? from;
    const l = limitOf(k);
    const t = tests[k];
    const verdict = r.outOfMemory ? 'MLE' : r.timedOut ? 'TLE' : 'RE';
    const why = r.outOfMemory ? `the ${isBench(ex) ? 'bench\'s run' : isProgram(ex) ? 'program\'s run' : 'simulation'} needed more than ${l.memoryMb} MB` : r.timedOut ? `the test took more than ${l.seconds} s` : `the grading stopped: ${r.stderr.split('\n').find(Boolean) || `exit ${r.code}`}`;
    if (current === null && !design) {
      // (before the first test: the design itself, compiling or elaborating)
      design = { verdict, messages: [r.outOfMemory ? `compiling the ${isBench(ex) ? 'bench' : isProgram(ex) ? 'program' : 'design'} needed more than ${l.memoryMb} MB` : r.timedOut ? `compiling the ${isBench(ex) ? 'bench' : isProgram(ex) ? 'program' : 'design'} took more than ${ready} s` : why], warnings: [] };
      break;
    }
    const failed = (x, v, m) => ({ id: x.id, title: localize(x.title) || x.id, kind: x.kind, visible: !!x.visible, max: pointsOf(x), points: 0, verdict: v, messages: [m] });
    if (current === null && r.timedOut) {
      // (ready as it was killed: once more, in more time; ready before, and not again: the grader's failure, the tests left with it)
      if (!made) { made = true; continue; }
      for (let i = from; i < tests.length; i++) results[i] = failed(tests[i], 'GE', `making the submission ready again took more than ${ready} s`);
      break;
    }
    results[k] = failed(t, verdict, why);
    from = k + 1;
    made = true;
  }
  return summarize(ex, sub.name, { design: design || { verdict: null, messages: [], warnings: [] }, tests: results }, { visible });
}

/** An exercise's grading of many submissions (paths: expandSubmissions'): { results, problems } (problems: the
 *  exercise's, nothing graded). onResult(result) after each; expand false: each path a submission, none a folder of
 *  them (a folder with no project is one with no submission). similar: the submissions compared too (#9244,
 *  server/similarity.js: { similarity } beside the results, in none of them), { starter } the project they started from,
 *  or null; never with `visible`, a student's run. */
export async function gradeAll(exerciseFile, paths, { visible = false, expand = true, similar = null, onResult = () => {} } = {}) {
  if (similar && visible) return { results: [], problems: ['the similarity is for the teacher\'s run of every test, not for one of the visible tests'], exercise: null };
  const { exercise: ex, problems } = loadExercise(exerciseFile);
  if (!ex) return { results: [], problems, exercise: null };
  const alike = similar && await import('./similarity.js'), starters = alike && await alike.starterFragments(ex, similar.starter);
  if (starters?.problems.length) return { results: [], problems: starters.problems, exercise: ex };
  const run = testsOf(ex, { visible });
  const vectors = run.some(t => t.kind === 'reference') ? await referenceVectorsOf({ ...ex, tests: run }) : {};
  const bad = Object.entries(vectors).filter(([, v]) => v.problems?.length).flatMap(([id, v]) => v.problems.map(m => `test ${id}: ${m}`));
  if (bad.length) return { results: [], problems: bad, exercise: ex };
  const { exerciseUnitNames } = await import('../core/grade-design.js');
  const exerciseUnits = [...exerciseUnitNames(ex)];
  const results = [], designs = [];
  const synthesis = await synthesisStatus({ ...ex, tests: run }), tools = await programTools(ex);
  for (const p of expand ? expandSubmissions(paths) : paths) {
    const sub = await readSubmission(p), r = await gradeSubmission(ex, sub, { visible, vectors, exerciseUnits, synthesis, tools });
    if (alike) designs.push(await alike.submissionFragments(sub));
    results.push(r);
    onResult(r);
  }
  return { results, problems: [], exercise: ex, ...(alike && { similarity: alike.similarityOf(designs, starters.files) }) };
}
