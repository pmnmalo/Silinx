// The MCP server's short links (#3223, server/mcp-link.js): project_link short, the project encrypted in a secret gist
// of the account of GH_TOKEN (a stand-in for GitHub, test/fake-github.mjs); open_link of that link, the same files,
// with no token; a deleted gist and no token said with their messages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { decodeSvg } from './qr-helpers.js';
import { scratchEnv } from './server-helpers.js';
import { fakeGitHub } from './fake-github.mjs';

// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

const GH = await import('../server/git-github.js');
const { handle } = await import('../server/mcp.js');
let gh, id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

before(async () => {
  await scratchEnv('silinx-mcp-gist-');
  gh = fakeGitHub();
  GH.GITHUB_TESTING.fetch = gh.fetch;
  delete process.env.GITHUB_TOKEN;
  process.env.GH_TOKEN = gh.token;
});
after(() => { GH.GITHUB_TESTING.fetch = null; delete process.env.GH_TOKEN; });

test('project_link short: a secret gist, the link #gist=…; open_link opens it with no token, the same project', async () => {
  await ok('new_project_from_example', { name: 'lamp', example: 'blinky-fpga' });
  const r = await ok('link', { action: 'make', project: 'lamp', short: true, view: 'simulate' });
  const link = r.data.link;
  assert.match(link, /^https:\/\/pmnmalo\.github\.io\/Silinx\/#gist=[0-9a-f]{32}\.[A-Za-z0-9_-]{43}&view=simulate$/);
  assert.equal(r.data.length, link.length);
  assert.ok(r.text.startsWith('The short link of \'lamp\', opening the simulation ('), r.text);
  assert.equal(gh.gists.get(r.data.gist).public, false);
  assert.equal(r.data.qr, undefined);
  // (its QR code, #3637: the short link's, decoded back)
  const q = await ok('link', { action: 'make', project: 'lamp', short: true, qr: true });
  assert.equal(decodeSvg(q.data.qr), q.data.link);
  assert.ok(q.text.startsWith('With its QR code (qr, an SVG). The short link of \'lamp\' ('), q.text);
  delete process.env.GH_TOKEN;
  const o = await ok('link', { action: 'open', link, name: 'lamp2' });
  assert.equal(o.data.project, 'lamp2');
  assert.equal(o.data.view, 'simulate');
  const a = (await ok('read_file', { project: 'lamp', path: 'basys2/src/counter.v' })).text, b = (await ok('read_file', { project: 'lamp2', path: 'basys2/src/counter.v' })).text;
  assert.equal(b, a);
  // no token: said, with its hint; a deleted gist
  const no = await call('link', { action: 'make', project: 'lamp', short: true });
  assert.equal(no.isError, true);
  assert.equal(no.text, 'link: a short link needs a GitHub token on this server\nHint: Set GH_TOKEN before starting Silinx (with GitHub\'s command line: GH_TOKEN=$(gh auth token)), or copy the full link; Silinx never stores it.');
  gh.gists.delete(r.data.gist);
  const gone = await call('link', { action: 'open', link, name: 'lamp3' });
  assert.equal(gone.isError, true);
  assert.equal(gone.text, 'link: the link\'s gist is not on GitHub (deleted, or the link is cut)');
  process.env.GH_TOKEN = gh.token;
});

// #3629: project_link short's expires_days; open_link of an expired link refused, in core/gist-link.js's words; making
// a short link deletes the account's expired Silinx gists
test('#3629 project_link short expires_days: its date said; an expired link refused by open_link; the expired gists deleted', async () => {
  const { saveGist } = await import('../core/gist-link.js');
  const { githubClient } = await import('../core/github-api.js');
  const { encodeDesign, makeLink } = await import('../core/design-link.js');
  await ok('new_project_from_example', { name: 'clock1', example: 'blinky-fpga' });
  // a link that expired yesterday, made ten days ago
  const client = githubClient({ fetch: gh.fetch, token: () => gh.token });
  const old = await saveGist(client, (await encodeDesign([{ path: 'silinx.json', data: new TextEncoder().encode('{}') }])).design, { days: 9, now: Date.now() - 10 * 86400000 });
  const expired = await call('link', { action: 'open', link: makeLink('https://pmnmalo.github.io/Silinx/', { gist: `${old.id}.${old.key}` }), name: 'clock2' });
  assert.equal(expired.isError, true);
  assert.equal(expired.text, `link: the link expired on ${old.expires.slice(0, 10)} (its gist kept until its owner deletes it)`);
  const r = await ok('link', { action: 'make', project: 'clock1', short: true, expires_days: 7 });
  const date = new Date(Date.parse(r.data.expires)).toISOString().slice(0, 10);
  assert.ok(Math.abs(Date.parse(r.data.expires) - (Date.now() + 7 * 86400000)) < 60000, r.data.expires);
  assert.deepEqual(r.data.deleted, [old.id]);
  assert.ok(!gh.gists.has(old.id));
  assert.ok(r.text.startsWith(`The short link of 'clock1' (${r.data.length} characters; the project encrypted in a secret gist, https://gist.github.com/student/${r.data.gist}; it expires on ${date}):\n${r.data.link}\n1 expired short link deleted from the account's gists.`), r.text);
  assert.equal((await ok('link', { action: 'open', link: r.data.link, name: 'clock3' })).data.project, 'clock3');
  // refused: an expiry without short; days out of range
  assert.equal((await call('link', { action: 'make', project: 'clock1', expires_days: 7 })).text, 'link: expires_days: only a short link expires (give short: true)');
  assert.equal((await call('link', { action: 'make', project: 'clock1', short: true, expires_days: 4000 })).text, 'link: expires_days: at most 3650');   // (the schema's maximum, #3641)
});

// #3635: short_links lists the account's short links, delete_short_link deletes some or the expired ones; another gist
// refused, nothing deleted; the arguments checked
test('#3635 short_links and delete_short_link: the account\'s short links listed, deleted; another gist refused', async () => {
  const { saveGist } = await import('../core/gist-link.js');
  const { githubClient } = await import('../core/github-api.js');
  for (const id of [...gh.gists.keys()]) gh.gists.delete(id);
  assert.equal((await ok('link', { action: 'list' })).text, 'No short link in the account.');
  const client = githubClient({ fetch: gh.fetch, token: () => gh.token });
  // (the live one first: making a short link deletes the expired ones)
  const live = await saveGist(client, 'live', { days: 30 });
  const old = await saveGist(client, 'old', { days: 1, now: Date.now() - 10 * 86400000 });
  gh.gists.set('e'.repeat(32), { public: false, owner: 'student', description: 'notes', files: { 'n.md': { filename: 'n.md', content: 'x' } } });
  const r = await ok('link', { action: 'list' });
  const day = (iso) => iso.slice(0, 10), today = new Date().toISOString().slice(0, 10);
  assert.equal(r.text, ['2 short links, the newest first:',
    `${old.id}: made ${today}, expired ${day(old.expires)} (https://gist.github.com/student/${old.id})`,
    `${live.id}: made ${today}, expires ${day(live.expires)} (https://gist.github.com/student/${live.id})`].join('\n'));
  assert.deepEqual(r.data.links.map((g) => [g.id, g.expired]), [[old.id, true], [live.id, false]]);
  // refused: nothing given, both given, another gist (nothing deleted)
  assert.equal((await call('link', { action: 'delete' })).text, 'link: give gists (their ids: link list), expired: true or all: true');
  assert.equal((await call('link', { action: 'delete', gists: [live.id], expired: true })).text, 'link: give one of gists, expired: true or all: true');
  assert.equal((await call('link', { action: 'delete', expired: true, all: true })).text, 'link: give one of gists, expired: true or all: true');
  assert.equal((await call('link', { action: 'delete', gists: [live.id, 'e'.repeat(32)] })).text, `link: '${'e'.repeat(32)}' is not a short link of your GitHub account`);
  assert.ok(gh.gists.has(live.id));
  assert.equal((await ok('link', { action: 'delete', expired: true })).text, `1 short link deleted (the expired ones): ${old.id}.`);
  assert.deepEqual((await ok('link', { action: 'delete', gists: [live.id] })).data.deleted, [live.id]);
  assert.deepEqual([...gh.gists.keys()], ['e'.repeat(32)]);
  // no token: said with its hint
  delete process.env.GH_TOKEN;
  try {
    assert.equal((await call('link', { action: 'list' })).text, 'link: the short links need a GitHub token on this server\nHint: Set GH_TOKEN before starting Silinx (with GitHub\'s command line: GH_TOKEN=$(gh auth token)); Silinx never stores it.');
  } finally { process.env.GH_TOKEN = gh.token; }
});

// #3994: delete_short_link all: true, the header's check box of Short Links… then Delete Selected: every short link of
// the account deleted, another gist kept; none left, nothing deleted
test('#3994 delete_short_link all: every short link of the account deleted, another gist kept', async () => {
  const { saveGist } = await import('../core/gist-link.js');
  const { githubClient } = await import('../core/github-api.js');
  for (const id of [...gh.gists.keys()]) gh.gists.delete(id);
  const client = githubClient({ fetch: gh.fetch, token: () => gh.token });
  const made = [];
  for (let i = 0; i < 12; i++) made.push((await saveGist(client, `d${i}`, { days: i % 2 ? 30 : 0 })).id);
  gh.gists.set('e'.repeat(32), { public: false, owner: 'student', description: 'notes', files: { 'n.md': { filename: 'n.md', content: 'x' } } });
  const r = await ok('link', { action: 'delete', all: true });
  assert.deepEqual(new Set(r.data.deleted), new Set(made));
  assert.match(r.text, /^12 short links deleted \(every one\): /);
  assert.deepEqual([...gh.gists.keys()], ['e'.repeat(32)]);
  assert.equal((await ok('link', { action: 'delete', all: true })).text, '0 short links deleted (every one).');
});

// #3995: project_link short says where the link is made, as Share Project… does: the token's account, the project's
// repository (its origin), private or public, or none
test('#3995 project_link short: the GitHub account and the project\'s repository, private or public', async () => {
  gh.seed('student/vault', null, { private: true });
  gh.seed('student/plaza', null);
  for (const [name, repo] of [['pv', 'vault'], ['pp', 'plaza'], ['pg', 'ghost'], ['pn', null]]) {
    await ok('new_project_from_example', { name, example: 'gates-fpga' });
    // (the repository set as the interface sets it: the MCP's git_init is limited to config.json's mcp.remotes)
    if (repo) await (await import('../server/git.js')).gitInit(name, { remote: `https://github.com/student/${repo}` });
  }
  const where = async (name) => { const r = await ok('link', { action: 'make', project: name, short: true }); return [r.text.split('\n').pop(), r.data.account]; };
  assert.deepEqual(await where('pv'), ['Signed in to GitHub as student; the project is in the repository student/vault (private).', { login: 'student', repository: 'student/vault', private: true }]);
  assert.deepEqual(await where('pp'), ['Signed in to GitHub as student; the project is in the repository student/plaza (public).', { login: 'student', repository: 'student/plaza', private: false }]);
  assert.deepEqual(await where('pg'), ['Signed in to GitHub as student; the project is in the repository student/ghost (not seen with this sign-in).', { login: 'student', repository: 'student/ghost', private: null }]);
  assert.deepEqual(await where('pn'), ['Signed in to GitHub as student; the project is in no GitHub repository.', { login: 'student', repository: null, private: null }]);
});
