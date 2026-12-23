// The similarity of the submissions in a teacher's run (#9244, core/similarity.js) on this machine: each submission's
// fragments made in a grading process of its own (server/grade-run.js: it is untrusted; Silinx's files only read, its heap
// and its time limited), then compared here, where only their hashes come. The starter projects: the one given, and the
// one Silinx makes from the statement, in both languages. Nothing leaves this computer.
import { runProcess, readSubmission } from './grade.js';
import { fragmentsOf } from '../core/similarity-fragments.js';
import { compareSubmissions } from '../core/similarity.js';
import { starterProject, STARTER_LANGUAGES } from '../core/grade-package.js';
import { isModule } from '../core/grade-format.js';

const LIMITS = { memoryMb: 512, seconds: 20 };

/** A submission's (server/grade.js readSubmission's) fragments: { name, files } or { name, error }. */
export async function submissionFragments(sub, limits = LIMITS) {
  if (sub.error) return { name: sub.name, error: sub.error };
  let got = null;
  const r = await runProcess({ type: 'fragments', submission: { project: sub.project, files: [...sub.files] } }, { ...limits, onMessage: m => { if (m.type === 'fragments') got = m.fragments; } });
  if (got) return { name: sub.name, files: got.files };
  return { name: sub.name, error: r.timedOut ? `reading its design took more than ${limits.seconds} s` : r.outOfMemory ? `reading its design needed more than ${limits.memoryMb} MB` : `its design could not be read: ${r.stderr.split('\n').find(Boolean) || `exit ${r.code}`}` };
}

/** The starter projects' fragments of the exercise `ex`: { files, problems }; starter: the one given, a project folder or a zip. */
export async function starterFragments(ex, starter = null) {
  const made = (isModule(ex) ? STARTER_LANGUAGES : ['vhdl']).map(lang => { const files = starterProject(ex, { lang }); return { project: JSON.parse(files.get('silinx.json')), files }; });
  const files = made.flatMap(s => fragmentsOf(s).files);
  if (!starter) return { files, problems: [] };
  const given = await submissionFragments(await readSubmission(starter));
  return given.error ? { files, problems: [`the starter project ${given.name}: ${given.error}`] } : { files: [...files, ...given.files], problems: [] };
}

/** The similarity of submissions read (submissionFragments' list), the starter's fragments (starterFragments' files) out. */
export const similarityOf = (list, starters) => compareSubmissions(list, { starters });
