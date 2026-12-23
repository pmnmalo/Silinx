// The teacher's run over a repository's pull requests (#10154): where the students hand in by pull request (#9241) there is
// no repository per student, each one's work is the last commit of a pull request from their fork. The pull requests listed
// with the GitHub CLI, the one that counts for each student, its commits; server/classroom.js clones and grades them as it
// does an organization's repositories.
import { localize } from '../core/grade-format.js';
import { textReport } from '../core/grade-report.js';

const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.{1,2}$)[A-Za-z0-9._-]+$/;
const LISTED = 250;   // (the most commits of a pull request that GitHub lists)

/** The deadline as an instant (ms): a date alone is that day's end, a time with no zone the computer's; NaN: no such date. */
export const deadlineMs = before => new Date(before.replace(' ', 'T').replace(/^(\d{4}-\d\d-\d\d)(?!T)/, '$1T23:59:59').replace(/([+-]\d\d)(\d\d)$/, '$1:$2')).getTime();

/** The repository's pull requests, whatever their state. */
export async function listPulls(repository, { runner }) {
  if (!SLUG_RE.test(repository)) throw new Error(`the repository of the pull requests: <owner>/<repository>, not '${repository}'`);
  const { stdout } = await runner('gh', ['pr', 'list', '--repo', repository, '--state', 'all', '--limit', '4000', '--json', 'number,author,state,createdAt,isCrossRepository']);
  return JSON.parse(stdout);
}

/**
 * The pull request that counts for each student: of those from a fork opened by the deadline (ms, or null), the last one
 * opened that was not closed without merging; with none, the last one closed. { students: [{ student, pull, others }],
 * notes }: pull null when all were opened after the deadline, others their other pull requests' numbers; notes: what the
 * teacher is told, a line each.
 */
export function choosePulls(pulls, { deadline = null, isStudent }) {
  const by = new Map(), notes = [];
  for (const p of [...pulls].sort((a, b) => a.number - b.number)) {
    const login = p.author?.login || '';
    if (p.author?.is_bot) continue;
    if (!p.isCrossRepository) { notes.push(`#${p.number} (${login}): from the repository's own branch, not from a fork: not graded`); continue; }
    if (!isStudent(login)) { notes.push(`#${p.number}: its author's account is not one to grade ('${login}'): not graded`); continue; }
    by.set(login, [...(by.get(login) || []), p]);
  }
  const students = [...by.keys()].sort().map(student => {
    const all = by.get(student), inTime = deadline === null ? all : all.filter(p => Date.parse(p.createdAt) <= deadline);
    const pull = inTime.filter(p => p.state !== 'CLOSED').at(-1) || inTime.at(-1) || null;
    const others = all.filter(p => p !== pull).map(p => p.number);
    if (pull && (others.length || pull.state === 'CLOSED')) notes.push(`${student}: #${pull.number}${pull.state === 'OPEN' ? '' : ` (${pull.state.toLowerCase()})`} counts${others.length ? `, not ${others.map(n => `#${n}`).join(', ')}` : ''}`);
    return { student, pull, others };
  });
  return { students, notes };
}

/** The pull request's own commits (never the repository's before it, a starter project with no work in it). */
export async function pullCommits(repository, number, { runner }) {
  const { stdout } = await runner('gh', ['api', '--paginate', `repos/${repository}/pulls/${number}/commits?per_page=100`, '--jq', '.[].sha']);
  const shas = stdout.split('\n').map(s => s.trim()).filter(Boolean);
  if (shas.length >= LISTED) throw new Error(`#${number} has ${LISTED} commits or more, and GitHub lists no more: grade it by hand`);
  return new Set(shas);
}

/** A student's report as GitHub shows it: in a fence longer than any run of ` in it, which the student's own design can
 *  print (its text would else be the teacher's: a mention, a link). */
export function reportBody(r, ex, about = '') {
  const text = textReport(r), fence = '`'.repeat(Math.max(3, ...(text.match(/`+/g) || []).map(s => s.length + 1)));
  return `Silinx's grading of ${localize(ex.title, 'en')}${about}:\n\n${fence}\n${text}${fence}\n`;
}

/** The report of each student as a comment on their pull request; failed: the ones GitHub refused, a line each. */
export async function commentPulls(repository, graded, ex, { before = null, runner }) {
  const failed = [];
  for (const { r, pull, commit } of graded) {
    const about = [commit && `commit ${commit.slice(0, 7)}`, before && `the last commit before ${before}`].filter(Boolean).join(', ');
    try { await runner('gh', ['pr', 'comment', String(pull.number), '--repo', repository, '--body', reportBody(r, ex, about && ` (${about})`)]); }
    catch (e) { failed.push(`${r.submission}: no comment on #${pull.number}: ${String(e.stderr || e.message).trim().split('\n')[0]}`); }
  }
  return failed;
}
