// What the single-file edition says of the commit it was built from (#135): a release's build (the
// commit tagged v<VERSION>) shows the version alone; any other commit (GitHub Pages publishes main
// after every CI run that passed, before the release is tagged) shows "dev:abc1234
// (2026-10-13 11:12)" (the commit and its date, no version), so that the site is not taken for the release. Outside a git checkout (a release's
// source archive): the version alone.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
// (the commit's test, the local server's too: server/build-commit.js, #5202)
export { buildInfo } from '../server/build-commit.js';

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/**
 * A development build's changes since the last release, for its Development menu: { since, changes }, since the
 * newest tag v<X.Y.Z> (null without one), changes as core/changelog.js buildChanges, each typed by its issue's
 * labels from GitHub's API, asked only with a token (env.GITHUB_TOKEN: the publishing workflows', with issues: read),
 * which only authenticates the requests and is never part of the result. Without a token (a build on a developer's
 * machine, the tests) nothing is asked, and a failed request leaves its change 'other'.
 * o.fetch, o.files and o.tags replace the network, changes/ and git (the tests).
 */
export async function devChanges(root, { env = process.env, fetch = globalThis.fetch, files, tags } = {}) {
  const { readFragments } = await import('./changelog-release.mjs');
  const { buildChanges } = await import('../core/changelog.js');
  const { REPOSITORY, compareVersions } = await import('../core/version.js');
  files ??= readFragments(path.join(root, 'changes'));
  if (!tags) { try { tags = git(root, 'tag', '--list', 'v*', '--sort=-v:refname').split('\n').filter(Boolean); } catch { tags = []; } }
  const since = tags.map(t => t.replace(/^v/, '')).filter(t => /^\d+\.\d+\.\d+$/.test(t)).sort(compareVersions).pop() || null;
  const issues = [...new Set(files.map(f => parseInt(f.name, 10)).filter(Boolean))];
  const labels = {};
  const headers = { accept: 'application/vnd.github+json', authorization: `Bearer ${env.GITHUB_TOKEN}`, 'content-type': 'application/json' };
  // (GitHub's GraphQL API: the address a workflow gives in GITHUB_GRAPHQL_URL, else GITHUB_API_URL's, as GitHub Enterprise
  // and the tests do; a query asks LABELS_BATCH issues at once, #6119: one request per issue, hundreds per build and two builds per
  // push to main, spent the workflows' hourly budget of the installation)
  const graphql = env.GITHUB_GRAPHQL_URL || `${String(env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '')}/graphql`;
  if (env.GITHUB_TOKEN) await Promise.all(batches(issues, LABELS_BATCH).map(async ns => {
    try {
      const r = await fetch(graphql, { method: 'POST', headers, body: JSON.stringify({ query: labelsQuery(ns, REPOSITORY) }), signal: AbortSignal.timeout(30000) });
      // (an issue that is not there: its alias null, an error beside the others' data)
      const repo = r.ok ? (await r.json()).data?.repository : null;
      for (const n of ns) { const nodes = repo?.[`i${n}`]?.labels?.nodes; if (nodes) labels[n] = nodes.map(l => l.name); }
    } catch { /* offline: the changes are 'other' */ }
  }));
  return { since, changes: buildChanges(files, labels) };
}

/** The issues asked by one query of devChanges (#6119): a query's node limit is far above it. */
export const LABELS_BATCH = 100;

const batches = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** The GraphQL query of issues' labels (an issue or a pull request, as the REST API's issues/N answered), one alias per
 *  number: i<N>. */
export function labelsQuery(numbers, repository) {
  const [owner, name] = repository.split('/');
  const one = n => `i${n}: issueOrPullRequest(number: ${n}) { ... on Issue { labels(first: 20) { nodes { name } } } ... on PullRequest { labels(first: 20) { nodes { name } } } }`;
  return `query { repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { ${numbers.map(n => one(Number(n))).join(' ')} } }`;
}
