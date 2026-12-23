// Automatic grading with GitHub Classroom (#3193, #3191): an assignment's template repository, and the teacher's run of
// every test over the students' repositories.
//   makeTemplate     the template (its workflow's and README's text: core/classroom-template.js): the exercise's starter project, its student's copy (core/grade-format.js visibleCopy:
//                    no hidden test, no reference) with the files its visible tests read, a README for the students and
//                    a workflow (.github/workflows/silinx-grade.yml) that installs a release of Silinx and runs
//                    `silinx grade --visible` on each push: the verdicts in the job's summary, the job the check.
//   gradeClassroom   the teacher's run, with the GitHub CLI (`gh`, the teacher's sign-in): the assignment's repositories
//                    of the organization (<assignment>-<student>), each cloned (its last commit, or its last before the
//                    deadline), graded on the whole exercise (server/grade.js: each in a process of its own) into a CSV,
//                    and optionally an issue in each with that student's report (a hidden test's verdict only); or over a
//                    repository's pull requests, one per student (#10154, server/classroom-pulls.js).
// The hidden tests never go in a student's repository: they stay in the teacher's exercise, which the teacher's run reads
// on the teacher's machine. A student's repository is only read: cloned with no hooks and no symbolic links, none of its
// workflows run, nothing pushed.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { commandPath } from './exe-path.js';
import { promisify } from 'node:util';
import { loadExercise, gradeAll } from './grade.js';
import { localize } from '../core/grade-format.js';
import { csvReport } from '../core/grade-report.js';
import { resultsJson, similarityCsv, similarityFile } from '../core/similarity.js';
import { VERSION } from '../core/version.js';
import { starterProject, templateFiles } from '../core/grade-package.js';
import { listPulls, choosePulls, pullCommits, commentPulls, reportBody, deadlineMs } from './classroom-pulls.js';
import { untrustedGitConfig, untrustedGitEnv, SPARSE_NO_HIDDEN } from './git-untrusted.js';

export { CHECKOUT, SETUP_NODE, WORKFLOW, workflowYaml } from '../core/classroom-template.js';
const NAME_RE = /^[A-Za-z0-9._-]+$/;
// (a student's name, its repository's after <assignment>-: a letter or a digit first, never . or .., which would be the
// output folder or its parent, #8712)
const STUDENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const isHidden = rel => rel.split('/').some(s => s.startsWith('.')) || /^build(\/|$)/.test(rel);
function filesOf(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (isHidden(p)) continue;
    if (e.isSymbolicLink()) throw new Error(`${p}: a symbolic link in the starter project`);
    if (e.isDirectory()) out.push(...filesOf(dir, p));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

/** The template repository of an exercise in `outDir` (new or empty): the starter project's files (the folder
 *  `starterDir`, or with none the project made from the statement in `lang`: core/grade-package.js starterProject), the
 *  student's copy of the exercise (<id>.exercise.json) with the files beside it its visible tests read, README.md,
 *  .gitignore and the workflow (core/grade-package.js templateFiles). Returns { files, exerciseFile } (the files
 *  written, by path). */
export function makeTemplate(exerciseFile, starterDir, outDir, { version = VERSION, lang = 'vhdl' } = {}) {
  const { exercise: ex, problems } = loadExercise(exerciseFile);
  if (!ex) throw new Error(problems.join('\n'));
  if (starterDir && !fs.existsSync(path.join(starterDir, 'silinx.json'))) throw new Error(`${starterDir}: no Silinx project (silinx.json) to start from`);
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) throw new Error(`${outDir} is not empty: give a new folder`);
  const starter = starterDir ? new Map(filesOf(starterDir).map(rel => [rel, fs.readFileSync(path.join(starterDir, rel), 'utf8')])) : starterProject(ex, { lang });
  // (the student's copy as the exercise writes it, its visible tests' files beside it copied, no other)
  const raw = JSON.parse(fs.readFileSync(exerciseFile, 'utf8'));
  const exDir = path.dirname(path.resolve(exerciseFile));
  const files = templateFiles(ex, raw, { starter, beside: rel => fs.readFileSync(path.join(exDir, rel), 'utf8'), version });
  const written = {};
  for (const [rel, text] of files) { const f = path.join(outDir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); written[rel] = text; }
  return { files: written, exerciseFile: `${ex.id}.exercise.json` };
}

// ---------------------------------------------------------------- the teacher's run
const exec = promisify(execFile);
/** Run the command `cmd` (the GitHub CLI, git) by its program's absolute path, found through PATH alone (#8783,
 *  server/exe-path.js: on Windows never one of the current folder): { stdout }; `which` and `exec`, the tests'. */
export function runCommand(cmd, args, opts = {}, { which = commandPath, exec: run = exec } = {}) {
  const program = which(cmd);
  if (!program) return Promise.reject(new Error(`${cmd} is not installed (or not on the PATH)`));
  return run(program, args, { maxBuffer: 64 << 20, ...opts });
}
/** The commands' runner: { stdout }; a test gives its own. */
const RUNNER = (cmd, args, opts = {}) => runCommand(cmd, args, opts);

/** The repositories of an assignment: the organization's whose name is <assignment>-<student>, not archived, by name. */
export async function assignmentRepos(org, assignment, { runner = RUNNER } = {}) {
  if (!NAME_RE.test(org) || !NAME_RE.test(assignment)) throw new Error('the organization and the assignment: names of letters, digits, . _ -');
  const { stdout } = await runner('gh', ['repo', 'list', org, '--limit', '4000', '--no-archived', '--json', 'name']);
  return JSON.parse(stdout).map(r => r.name).filter(n => n.startsWith(`${assignment}-`) && STUDENT_RE.test(n.slice(assignment.length + 1))).sort();
}

// a student's repository cloned into dir as server/git.js clones one (#8713, server/git-untrusted.js): no hooks, no
// symbolic links, no git-lfs, no submodules, https and ssh only, no prompt, no tags, its hidden files left out (a sparse
// checkout); its last commit, or its last before the deadline (null: none before it). pull: a pull request of the
// repository instead (#10154), its head read from the repository itself (the student's fork may be gone); commits: its own
async function cloneRepo(slug, dir, { before, runner, top, pull = null, commits = null }) {
  const cfg = untrustedGitConfig(), opts = { env: untrustedGitEnv(top) }, head = pull ? 'refs/silinx/pull' : 'HEAD';
  const git = ['--quiet', '--no-tags', '--no-checkout', '--no-recurse-submodules', ...cfg,
    '-c', 'core.sparseCheckout=true', '-c', 'core.sparseCheckoutCone=false', ...(before ? [] : ['--depth', '1']),
    // (--depth alone would ask for the default branch only, and not find the pull request's)
    ...(pull ? ['--no-single-branch', '-c', `remote.origin.fetch=+refs/pull/${pull.number}/head:${head}`] : [])];
  await runner('gh', ['repo', 'clone', slug, dir, '--', ...git], opts);
  fs.mkdirSync(path.join(dir, '.git', 'info'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git', 'info', 'sparse-checkout'), SPARSE_NO_HIDDEN);
  let commit = head;
  if (before) {
    const list = (await runner('git', [...cfg, '-C', dir, 'rev-list', ...(commits ? [] : ['-1']), `--before=${before}`, head], opts)).stdout.trim().split('\n');
    commit = commits ? list.find(c => commits.has(c)) : list[0];
    if (!commit) return null;
  } else if (pull) commit = (await runner('git', [...cfg, '-C', dir, 'rev-parse', head], opts)).stdout.trim();
  await runner('git', [...cfg, '-C', dir, 'read-tree', '-mu', commit], opts);
  if (before || pull) await runner('git', [...cfg, '-C', dir, 'checkout', '--quiet', '--detach', commit], opts);
  return commit;
}

// the submissions of a repository's pull requests: { subs, notes }, each { student, slug, pull }
async function pullSubmissions(repository, { before, runner }) {
  const { students, notes } = choosePulls(await listPulls(repository, { runner }), { deadline: before && deadlineMs(before), isStudent: n => STUDENT_RE.test(n) });
  return { subs: students.map(({ student, pull }) => ({ student, slug: repository, pull })), notes };
}

/**
 * The teacher's run: every repository of the assignment cloned into outDir/<student> and graded on the exercise (all its
 * tests): { results, csv, problems, repos } (a result per student, its submission the student's name). csv: the CSV's
 * file; json: the results'; issues: an issue in each repository with its student's report; before: the deadline (a date
 * git reads: the last commit before it). similar: the submissions compared too (server/grade.js gradeAll's: { similarity },
 * in the results' JSON and in a CSV beside theirs, in no student's issue). onResult(result) after each.
 * pulls (<owner>/<repository>) in place of org and assignment (#10154): that repository's pull requests, one per student
 * (server/classroom-pulls.js choosePulls), the student their author's GitHub name; comments: the report as a comment on
 * each (none where the clone failed). notes: what the teacher is told of them, also given to onNote before the grading.
 */
export async function gradeClassroom(exerciseFile, { org, assignment, pulls = null, outDir, before = null, csv = null, json = null, issues = false, comments = false, similar = null, runner = RUNNER, onResult = () => {}, onNote = () => {} }) {
  const { exercise: ex, problems } = loadExercise(exerciseFile);
  if (!ex) return { results: [], problems };
  if (before && (!/^\d{4}-\d\d-\d\d([T ]\d\d:\d\d(:\d\d)?)?(Z|[+-]\d\d:?\d\d)?$/.test(before) || (pulls && Number.isNaN(deadlineMs(before))))) return { results: [], problems: [`--before: a date, or a date and time (2026-12-01T23:59), not '${before}'`] };
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) return { results: [], problems: [`${outDir} is not empty: give a new folder`] };
  fs.mkdirSync(outDir, { recursive: true });
  const { subs, notes } = pulls ? await pullSubmissions(pulls, { before, runner })
    : { subs: (await assignmentRepos(org, assignment, { runner })).map(repo => ({ student: repo.slice(assignment.length + 1), slug: `${org}/${repo}`, repo })), notes: [] };
  if (!subs.length) return { results: [], problems: [...notes, pulls ? `${pulls} has no pull request from a student's fork` : `the organization ${org} has no repository of the assignment ${assignment} (${assignment}-<student>)`] };
  for (const n of notes) onNote(n);
  // (git's reading of a date alone is that day at the present time of day: the pull requests' the instant itself)
  const until = before && pulls ? new Date(deadlineMs(before)).toISOString() : before;
  const note = {}, uncloned = new Set();
  for (const s of subs) {
    const dir = path.resolve(outDir, s.student);
    if (path.dirname(dir) !== path.resolve(outDir)) throw new Error(`${s.slug}: no student's folder of ${outDir}`);   // (#8712)
    if (pulls && !s.pull) { note[s.student] = 'no pull request opened before the deadline'; fs.mkdirSync(dir); continue; }
    try {
      const commits = pulls && before ? await pullCommits(pulls, s.pull.number, { runner }) : null;
      s.commit = await cloneRepo(s.slug, dir, { before: until, runner, top: outDir, pull: s.pull, commits });
      if (s.commit === null) { note[s.student] = 'no commit before the deadline'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir); }
    } catch (e) {
      note[s.student] = `the ${pulls ? 'pull request' : 'repository'} could not be cloned: ${String(e.stderr || e.message).trim().split('\n')[0]}`;
      uncloned.add(s.student); fs.mkdirSync(dir, { recursive: true });
    }
  }
  const { results, problems: bad, similarity } = await gradeAll(exerciseFile, subs.map(s => path.join(outDir, s.student)), { onResult, similar, expand: false });
  if (bad.length) return { results: [], problems: bad };
  for (const r of results) if (note[r.submission]) r.design.messages = [note[r.submission]];
  const text = csvReport(results, ex);
  if (csv) fs.writeFileSync(csv, text);
  if (csv && similarity) fs.writeFileSync(similarityFile(csv), similarityCsv(similarity));
  if (json) fs.writeFileSync(json, resultsJson(results, similarity));
  let commented = 0;
  if (pulls && comments) {
    const of = new Map(subs.map(s => [s.student, s]));
    const graded = results.map(r => ({ r, ...of.get(r.submission) })).filter(g => g.pull && !uncloned.has(g.student));
    const failed = await commentPulls(pulls, graded, ex, { before, runner });
    commented = graded.length - failed.length;
    for (const n of failed) { notes.push(n); onNote(n); }
  } else if (issues && !pulls) {
    for (const r of results) {
      const body = reportBody(r, ex, before ? ` (the last commit before ${before})` : '');
      await runner('gh', ['issue', 'create', '--repo', `${org}/${assignment}-${r.submission}`, '--title', `${localize(ex.title, 'en')}: ${r.points} / ${r.max} points`, '--body', body]);
    }
  }
  return { results, csv: text, problems: [], ...(pulls ? { pulls: subs.map(s => [s.student, s.pull?.number ?? null, s.commit ?? null]), notes, commented } : { repos: subs.map(s => s.repo) }), ...(similarity && { similarity }) };
}
