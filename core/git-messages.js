// The messages of git's commands (#3195), the same in the interface's console and in the MCP server's results
// (server/mcp-git.js): what a clone, a commit, a push, a pull, an init did, from their results (server/git.js).
// Isomorphic.

const STATE = { modified: 'changed', new: 'new', deleted: 'deleted', conflict: 'in conflict' };
export const stateWord = s => STATE[s] || s;
export const fileLines = files => files.map(f => `  ${f.path} (${stateWord(f.state)})`);
/** A status's files as Changes… (web/js/git-changes.js) and git_status list them (#4581): the conflicts first, then the
 *  others, each in git's order. */
export const changesFirst = files => [...files.filter(f => f.state === 'conflict'), ...files.filter(f => f.state !== 'conflict')];
/** How many of a status's files are in conflict (a pull's or a merge's left unresolved). */
export const conflictCount = files => files.filter(f => f.state === 'conflict').length;
const NAMED = 5;
/** The files a refusal names: the first few, and how many more there are (#11357). */
export const someFiles = paths => `${paths.slice(0, NAMED).join(', ')}${paths.length > NAMED ? ` and ${paths.length - NAMED} more` : ''}`;
/** The files git would not overwrite, from its answer to a pull, a merge or a switch, or null: each of its lists (the
 *  files changed, the new ones) in one line, git's own with the files it has on the lines after it (#11357). */
export function overwrittenFiles(text) {
  const lists = [];
  let list = null;
  for (const l of String(text).split(/\r?\n/)) {
    const head = /^error: (.* (?:would be overwritten by|would lose untracked files) .*:)$/.exec(l);
    if (head) lists.push(list = { head: head[1], paths: [] });
    else if (list && /^\t/.test(l)) list.paths.push(l.slice(1));
    else list = null;
  }
  return lists.length ? lists.map(x => `${x.head} ${someFiles(x.paths)}`.trim()).join('; ') : null;
}
export const shortCommit = c => String(c || '').slice(0, 7);
/** A binary file of a commit, neither shown nor compared (#9240): both back ends' show. */
export const notText = (path, commit) => `'${path}' in the commit ${shortCommit(commit)} is not a text file: it is neither shown nor compared`;
/** What a file is between two commits (#9240): its state, or the name it had. */
export const betweenWord = f => (f.state === 'renamed' ? `renamed from ${f.from}` : stateWord(f.state));
/** The files that differ between two commits (server/git.js gitBetween), as git_diff lists them. */
export const betweenText = r => (r.files.length ? [`${r.files.length} file(s) differ from ${shortCommit(r.from)} to ${shortCommit(r.to)}:`, ...r.files.map(f => `  ${f.path} (${betweenWord(f)})`)].join('\n') : `No file differs between ${shortCommit(r.from)} and ${shortCommit(r.to)}.`);

export const cloneText = r => `Project '${r.project}' opened from the GitHub repository ${r.repository}.`;
export const initText = (project, r) => (r.created ? `Repository made for '${project}'${r.remote ? `, its remote ${r.remote}` : ''}${r.gitignore ? '; .gitignore written' : ''}.` : `'${project}': its remote is now ${r.remote}.`);
export const commitText = r => [`Committed ${shortCommit(r.commit)} on ${r.branch || '(no branch)'}: ${r.files.length} file(s).`, ...fileLines(r.files)].join('\n');
export const pushText = r => (r.pushed ? `Pushed ${r.branch} to ${r.remote}.` : `Nothing to push: ${r.remote} has every commit of ${r.branch}.`);
export const pullText = r => (r.upToDate ? `Already up to date: ${r.branch} has every commit of GitHub's.` : [`Pulled into ${r.branch}: ${r.files.length} file(s) changed.`, ...r.files.map(f => `  ${f}`)].join('\n'));

/** A text file's conflicts, each hunk's id with its first line here and what each side has there (#4214): the lines the
 *  MCP gives for git_pull's and merge_contribution's resolve (Mine, Theirs, Both, or a text). */
export const hunkLines = (path, hunks) => hunks.map(h => `  ${path}: ${h.id} (line ${h.at.mine}): mine ${JSON.stringify(h.mine.join('\n'))}, theirs ${JSON.stringify(h.theirs.join('\n'))}`);

/** The registers of a register map that a merge gave another address, theirs' at an address used here (#10555: core/regmap-merge.js;
 *  moved: [{ path, name, from, to }]; what: the command, before the file), a warning each. */
export const movedLines = (moved, what = '') => (moved || []).map(m => `WARNING: ${what}${m.path}: ${m.name}: ${m.from} → ${m.to}: its address was taken here; a program that uses it by its number has to follow.`);

/** What a pull did beyond taking files: the drawings merged by their objects, the text files by their lines, the files
 *  renamed (#4214). */
export const pullMergeLines = r => [
  ...(r.resolved || []).map(f => `${f}: merged by its objects, its HDL made again.`),
  ...(r.merged || []).map(f => `${f}: merged by its lines.`),
  ...(r.renamed || []).map(x => `${x.from}: renamed ${x.side === 'theirs' ? 'on GitHub' : 'here'} to ${x.to}, the other side's changes merged into it.`),
];

// the branches (#4213): listed, made, switched, merged
const where = (b, github) => (!github ? '' : b.local ? (b.remote ? '' : ' (not on GitHub yet)') : ' (on GitHub)');
export const branchesText = r => [`${r.project}: on ${r.branch || '(no branch)'}; ${r.branches.length} branch(es):`, ...r.branches.map(b => `  ${b.current ? '* ' : ''}${b.name}${where(b, r.github)}`)].join('\n');
export const newBranchText = r => `Branch ${r.branch} made from ${r.from || 'the last commit'}: the project is on it now${r.pushed ? ', on GitHub too' : '; Push sends it to GitHub'}.`;
export const switchText = r => (r.switched ? [`Switched to ${r.branch}: ${r.files.length} file(s) changed.`, ...r.files.map(f => `  ${f}`)].join('\n') : `Already on ${r.branch}.`);
export const mergeBranchText = r => (r.upToDate ? `Already up to date: ${r.branch} has every commit of ${r.from}.` : [`Merged ${r.from} into ${r.branch}: ${r.files.length} file(s) changed.`, ...r.files.map(f => `  ${f}`)].join('\n'));
