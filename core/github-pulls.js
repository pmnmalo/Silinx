// A project handed in as a pull request (#9241): a student's fork of the teacher's repository, its branch submitted to the
// repository it was forked from (a repository that is no fork: its branch to its default branch), through GitHub's REST
// API (core/github-api.js's client: the browser's sign-in, a server's GH_TOKEN). The project's status (server/git.js
// gitStatus, core/git-rest.js status) says its repository, its branch and what is not on GitHub yet. A branch has one pull
// request open: a push updates it, so it is never made twice. Where the client cannot make it (no sign-in, or a token that
// cannot act on another account's repository: a fine-grained one), GitHub's own page for it is given, filled in. The
// tests' checks of a fork's pull request run in the teacher's repository: read there too (pullChecks).
// Never merged, closed or edited here. Loaded at its first use. Isomorphic.
import { GitHubError } from './github-api.js';
import { commitChecks, summary } from './github-checks.js';

const MAX_TITLE = 256, MAX_BODY = 10_000, MAX_URL_BODY = 1500;
const enc = encodeURIComponent, encPath = p => String(p).split('/').map(enc).join('/');
const pageOf = u => (typeof u === 'string' && /^https:\/\/github\.com\/[^\s"'<>]+$/.test(u) ? u : null);
const split = full => { const [owner, repo] = String(full).split('/'); return { owner, repo }; };
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

// where a repository's pull requests go: { full, branch, private, fork } (its parent, or itself)
async function targetOf(client, full) {
  const { owner, repo } = split(full);
  const info = await client.request('GET', client.repo(owner, repo));
  if (info.fork && !info.parent) throw new GitHubError(`${full} is a fork, and the repository it was forked from cannot be seen`, 'Check that your GitHub account can still see the teacher\'s repository.', 404);
  const to = info.fork ? info.parent : info;
  return { full: to.full_name || full, branch: to.default_branch || 'main', private: !!to.private, fork: !!info.fork };
}

// the open pull request of the branch `head.branch` of the repository `head.full`, or null
async function openPull(client, base, head) {
  const { owner, repo } = split(base.full);
  const list = await client.request('GET', `${client.repo(owner, repo)}/pulls?state=open&head=${enc(`${split(head.full).owner}:${head.branch}`)}&per_page=100`);
  // (an account may have two forks with a branch of the name: this repository's)
  const p = (Array.isArray(list) ? list : []).find(x => x.head?.ref === head.branch && same(x.head?.repo?.full_name, head.full));
  return p ? entryOf(p) : null;
}
const entryOf = p => ({ number: Number(p.number), title: String(p.title || '').slice(0, 300), url: pageOf(p.html_url) });

// the branch's name on GitHub: its upstream's (origin/…)
const branchOf = s => (s.upstream ? s.upstream.replace(/^origin\//, '') : s.branch);

/** What keeps the project from being submitted now, or null: { message, hint }. */
function missingOf(s, base) {
  if (s.files.length) return { message: `the project has ${s.files.length} change(s) not committed`, hint: 'Commit your changes and Push them first, then Submit as Pull Request….' };
  if (!s.upstream) return { message: `the branch '${s.branch}' is not on GitHub yet`, hint: 'Push first, then Submit as Pull Request….' };
  if (s.ahead) return { message: `the project has ${s.ahead} commit(s) not pushed`, hint: 'Push first, then Submit as Pull Request….' };
  if (base && !base.fork && branchOf(s) === base.branch) return { message: `the project is on '${base.branch}', the branch a pull request goes to`, hint: 'New Branch… first, then commit and push your work on it; or open your fork of the teacher\'s repository.' };
  return null;
}

/** The pull request of a project (`s`: its status): { project, head ('owner/repo'), branch, base ('owner/repo'), baseBranch,
 *  basePrivate, fork, open: { number, title, url } | null, missing: { message, hint } | null }. */
export async function pullState(client, s) {
  if (!s.repository) throw new GitHubError(`the project '${s.project}' is not in a git repository`, 'Open your fork of the teacher\'s repository with Open from GitHub Repository….', 409);
  if (!s.remote) throw new GitHubError('the repository has no remote (origin)', 'Store Project in a GitHub Repository… with the repository\'s address sets it.', 409);
  if (!s.branch) throw new GitHubError('the project is on no branch (a detached HEAD)', 'Switch Branch… to one first.', 409);
  const base = await targetOf(client, s.remote), head = { full: s.remote, branch: branchOf(s) };
  return { project: s.project, head: head.full, branch: head.branch, base: base.full, baseBranch: base.branch, basePrivate: base.private, fork: base.fork, open: await openPull(client, base, head), missing: missingOf(s, base) };
}

/** GitHub's own page to make the pull request, filled in (the body when it is short: it goes in the address). */
function pageToMake(p, title, body) {
  const head = p.fork ? `${p.head.replace('/', ':')}:${p.branch}` : p.branch;
  const [o, r, ...b] = head.split(':');
  const to = p.fork ? `${enc(o)}:${enc(r)}:${encPath(b.join(':'))}` : encPath(head);
  return `https://github.com/${p.base}/compare/${encPath(p.baseBranch)}...${to}?expand=1&title=${enc(title)}${body && body.length <= MAX_URL_BODY ? `&body=${enc(body)}` : ''}`;
}

/** Submit as Pull Request: the project's branch submitted with a title and a message -> pullState's, with done: 'created'
 *  (its pull request made), 'open' (it had one: the push updated it, nothing made) or 'page' (not made: `page`, GitHub's
 *  own, where the user makes it) and pull ({ number, title, url } or null). allow(base): the caller's word before
 *  anything is made (the MCP server's), which throws. */
export async function submitPull(client, s, { title, body = '', allow = null } = {}) {
  const t = String(title ?? '').trim(), text = String(body ?? '').trim();
  if (!t) throw new GitHubError('a pull request needs a title', 'Say in a few words what you hand in.');
  if (t.length > MAX_TITLE || /[\r\n]/.test(t)) throw new GitHubError(`a pull request's title is one line of at most ${MAX_TITLE} characters`);
  if (text.length > MAX_BODY) throw new GitHubError(`the pull request's message is too long (at most ${MAX_BODY} characters)`);
  const { missing, open, ...p } = await pullState(client, s);
  if (missing) throw new GitHubError(missing.message, missing.hint, 409);
  if (open) return { ...p, done: 'open', pull: open };
  await allow?.(p.base);
  const page = () => ({ ...p, done: 'page', pull: null, page: pageToMake(p, t, text) });
  if (!client.signedIn()) return page();
  const { owner, repo } = split(p.base), from = split(p.head);
  // (a fork of the same account: named by its repository too)
  const head = p.fork ? `${from.owner}:${p.branch}` : p.branch, twin = p.fork && same(from.owner, owner) ? { head_repo: from.repo } : {};
  let r;
  try { r = await client.request('POST', `${client.repo(owner, repo)}/pulls`, { title: t, body: text, head, base: p.baseBranch, ...twin }, { allow: [404, 422] }); }
  catch (e) { if (e.status === 403 && !/rate limit/i.test(e.message)) return page(); throw e; }
  if (r.status === 404) return page();   // (GitHub's answer to a token that may not)
  if (r.status === 422) {
    // (made meanwhile, in another window or on GitHub)
    const now = await openPull(client, { full: p.base }, { full: p.head, branch: p.branch });
    if (now) return { ...p, done: 'open', pull: now };
    const said = [r.message, ...(r.errors || []).map(x => x?.message)].filter(Boolean).join('; ').slice(0, 300);
    if (/no commits between/i.test(said)) throw new GitHubError(`nothing to hand in: ${p.head}'s branch '${p.branch}' has no commit that ${p.base} has not`, 'Commit and Push your work first.', 409);
    throw new GitHubError(`GitHub refused the pull request (${said || 422})`, null, 422);
  }
  return { ...p, done: 'created', pull: entryOf(r) };
}

/** A pushed commit's checks (core/github-checks.js commitChecks), a fork's with those of its open pull request, which run
 *  in the repository it goes to: runs of both, and pull: { number, title, url, base }. What cannot be read of the pull
 *  request is a warning, never a failure of the commit's own checks. */
export async function pullChecks(client, { owner, repo, branch, ref }) {
  const own = await commitChecks(client, { owner, repo, ref });
  const head = { full: `${owner}/${repo}`, branch };
  try {
    const base = await targetOf(client, head.full);
    const pull = base.fork && branch ? await openPull(client, base, head) : null;
    if (!pull) return own;
    const there = await commitChecks(client, { ...split(base.full), ref });
    const runs = [...there.runs, ...own.runs];
    const actions = there.via === 'actions' ? there : own.via === 'actions' ? own : null;
    return { ...own, ...summary(runs), runs, ...(actions ? { via: 'actions', unread: [...new Set([...(there.unread || []), ...(own.unread || [])])] } : {}), pull: { ...pull, base: base.full } };
  } catch (e) {
    return { ...own, warnings: [`the checks of its pull request could not be read: ${e.message}`] };
  }
}

// who can read the pull request, in both texts below
const readersText = p => (p.basePrivate ? `${p.base} is private: everyone who can read it can read its pull requests, the other students too, where they have access.`
  : `${p.base} is public: anyone can read its pull requests, the other students too.`);

/** What a submission did and who can read it, a line each, as the console and the MCP server say them. */
export function submitText(r) {
  const where = `${r.head} (${r.branch}) to ${r.base} (${r.baseBranch})`;
  const did = r.done === 'created' ? `Pull request #${r.pull.number} made, from ${where}: ${r.pull.url}`
    : r.done === 'open' ? `Pull request #${r.pull.number} is open already, and has every commit pushed: ${r.pull.url}`
      : `Silinx cannot make the pull request with this sign-in: make it on GitHub's page, from ${where}: ${r.page}`;
  return `${did}\n${readersText(r)}`;
}
/** The pull request of a project, as the MCP server says it (pullState's). */
export function pullStateText(p) {
  const where = `${p.head} (${p.branch}) to ${p.base} (${p.baseBranch})`;
  return [p.open ? `${p.project}: pull request #${p.open.number} open, from ${where}: ${p.open.url}` : `${p.project}: no pull request open, from ${where}.`,
    readersText(p),
    ...(p.missing ? [`Not ready to submit: ${p.missing.message}. ${p.missing.hint}`] : [])].join('\n');
}
