// A stand-in for GitHub (#3196): the REST API's endpoints the browser edition's git uses (core/git-rest.js) and OAuth's
// device flow, in memory, no network: repositories with real blob hashes, trees, commits and branches that move only
// forward (a PATCH that is not a fast-forward refused, as GitHub's), private ones seen only with a token, every request
// recorded (the tests check that no token is ever in a URL). fetch: for the unit tests; handle: for an HTTP server's
// (the UI tests', test/ui/serve.js), with GitHub's CORS headers.
import crypto from 'node:crypto';

const sha1 = s => crypto.createHash('sha1').update(s).digest('hex');
const blobHash = buf => sha1(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), buf]));

export function fakeGitHub({ clientId = 'Iv1.fake-client-id', tokens = ['gho_faketokenofthetests0123456789'], user = 'student', interval = 5 } = {}) {
  const repos = new Map();   // 'owner/repo' -> { private, branch, blobs, trees, commits, refs, writers }
  const valid = new Set(tokens);
  const requests = [];
  const gists = new Map();   // id -> { public, description, owner, files }
  const devices = new Map();   // device_code -> { userCode, state: 'pending' | 'authorized' | 'denied', polls }
  const scopes = [];           // the scope each device code asked for (#3356)
  let clock = 0, checkId = 1000;
  // a fine-grained personal access token's permissions (#4237): null, a classic or an OAuth token (every read); else
  // { actions, statuses }: GitHub's Checks refused (no such permission for those tokens), Actions: read and Commit
  // statuses: read as given
  let fine = null;
  const FINE_REFUSED = () => json(403, { message: 'Resource not accessible by personal access token' });

  const json = (status, body, headers = {}) => ({ status, body, headers });
  const nope = () => json(404, { message: 'Not Found' });

  function putBlob(r, buf) { const sha = blobHash(buf); r.blobs.set(sha, buf); return sha; }
  function putTree(r, entries) {   // entries: { path: { sha, mode } }
    const sorted = Object.fromEntries(Object.entries(entries).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    const sha = sha1(`tree ${JSON.stringify(sorted)}`);
    r.trees.set(sha, sorted);
    return sha;
  }
  function putCommit(r, { tree, parents, message, author = user }) {
    const date = new Date(Date.UTC(2026, 0, 1) + (++clock) * 60_000).toISOString();
    const sha = sha1(`commit ${JSON.stringify({ tree, parents, message, date, clock })}`);
    r.commits.set(sha, { tree, parents, message, author, date });
    return sha;
  }
  // a commit of these files ({ path: text | Buffer | null (deleted) }) on a branch, as someone pushing to GitHub would
  // (merge: another commit, its second parent)
  function commitFiles(full, files, { message = 'a change', branch, author = user, merge = null } = {}) {
    const r = repos.get(full);
    branch ||= r.branch;
    const parent = r.refs.get(branch) || null;
    const entries = parent ? { ...r.trees.get(r.commits.get(parent).tree) } : {};
    for (const [p, v] of Object.entries(files)) {
      if (v === null) delete entries[p];
      else entries[p] = { sha: putBlob(r, Buffer.isBuffer(v) ? v : Buffer.from(v)), mode: '100644' };
    }
    const sha = putCommit(r, { tree: putTree(r, entries), parents: [parent, merge].filter(Boolean), message, author });
    r.refs.set(branch, sha);
    return sha;
  }
  /** A repository: files ({ path: text }) in its first commit (none: an empty repository). */
  function seed(full, files = null, { private: priv = false, branch = 'main', writers = [user], description = null } = {}) {
    repos.set(full, { private: priv, description, branch, blobs: new Map(), trees: new Map(), commits: new Map(), refs: new Map(), writers: new Set(writers) });
    if (files) commitFiles(full, files, { message: 'Initial commit' });
  }
  /** `full`: a fork of `parent` (#9241), its commits and branches the parent's then; seen: false, its parent not seen by the user. */
  function fork(parent, full, { writers = [user], seen = true } = {}) {
    const p = repos.get(parent);
    repos.set(full, { private: p.private, description: null, branch: p.branch, blobs: new Map(p.blobs), trees: new Map(p.trees), commits: new Map(p.commits), refs: new Map(p.refs), writers: new Set(writers), parent, seen });
  }
  // a pull request as GitHub's API answers it
  const pullJson = (full, p) => ({ number: p.number, state: p.state, title: p.title, body: p.body, html_url: `https://github.com/${full}/pull/${p.number}`,
    head: { ref: p.head.branch, sha: repos.get(p.head.full).refs.get(p.head.branch), repo: { full_name: p.head.full } }, base: { ref: p.base, repo: { full_name: full } } });
  // (#9241) POST /pulls: head 'branch' or 'owner:branch' (head_repo: which of the owner's), as a user who can read `full` and
  // write to the head's repository
  function makePull(full, r, body) {
    if (fine) return FINE_REFUSED();
    const [, owner, branch] = /^(?:([^:]+):)?(.+)$/.exec(body.head || '') || [], own = owner || full.split('/')[0];
    const from = [...repos].find(([n, x]) => n.split('/')[0] === own && (body.head_repo ? n === `${own}/${body.head_repo}` : n === full || x.parent === full) && x.refs.has(branch));
    if (!from || !r.refs.has(body.base)) return json(422, { message: 'Validation Failed', errors: [{ resource: 'PullRequest', field: from ? 'base' : 'head', code: 'invalid' }] });
    if (!from[1].writers.has(user)) return json(403, { message: 'Resource not accessible by integration' });
    r.pulls ||= [];
    if (r.pulls.some(p => p.state === 'open' && p.head.full === from[0] && p.head.branch === branch)) return json(422, { message: 'Validation Failed', errors: [{ message: `A pull request already exists for ${own}:${branch}.` }] });
    if (ancestors(r, r.refs.get(body.base)).has(from[1].refs.get(branch))) return json(422, { message: 'Validation Failed', errors: [{ message: `No commits between ${full.split('/')[0]}:${body.base} and ${own}:${branch}` }] });
    const p = { number: r.pulls.length + 1, state: 'open', title: body.title, body: body.body, head: { full: from[0], branch }, base: body.base };
    r.pulls.push(p);
    return json(201, pullJson(full, p));
  }
  const filesAt = (full, ref) => {
    const r = repos.get(full);
    const c = r.commits.get(r.refs.get(ref) || ref);
    return Object.fromEntries(Object.entries(r.trees.get(c.tree)).map(([p, e]) => [p, r.blobs.get(e.sha).toString('utf8')]));
  };
  const ancestors = (r, sha) => {
    const seen = new Set(), todo = [sha];
    while (todo.length) { const s = todo.pop(); if (seen.has(s)) continue; seen.add(s); todo.push(...(r.commits.get(s)?.parents || [])); }
    return seen;
  };

  function api(method, url, headers, body) {
    const auth = /^Bearer (.+)$/.exec(headers.authorization || '');
    if (auth && !valid.has(auth[1])) return json(401, { message: 'Bad credentials' });
    const signed = !!auth;
    if (url.pathname === '/user' && method === 'GET') return signed ? json(200, { login: user }) : json(401, { message: 'Requires authentication' });
    // the user's repositories (#4653): the seeded ones, the last seeded first (as pushed last), per_page a page
    if (url.pathname === '/user/repos' && method === 'GET') {
      if (!signed) return json(401, { message: 'Requires authentication' });
      const per = Number(url.searchParams.get('per_page') || 30), page = Number(url.searchParams.get('page') || 1);
      const all = [...repos.entries()].reverse().map(([full, r], i) => ({ full_name: full, html_url: `https://github.com/${full}`, private: r.private, description: r.description || null, pushed_at: new Date(Date.UTC(2026, 10, 19) - i * 3600e3).toISOString() }));
      return json(200, all.slice((page - 1) * per, page * per));
    }
    // gists (#3223): a secret one made by the signed-in user, read by anyone with its id; the user's own listed (100 a
    // page, their contents left out, as GitHub's) and deleted by them only (#3629)
    if (url.pathname === '/gists' && method === 'GET') {
      if (!signed) return json(401, { message: 'Requires authentication' });
      const per = Number(url.searchParams.get('per_page') || 30), page = Number(url.searchParams.get('page') || 1);
      const mine = [...gists].filter(([, g]) => g.owner === user).reverse().slice((page - 1) * per, page * per);
      return json(200, mine.map(([id, g]) => ({ id, html_url: `https://gist.github.com/${g.owner}/${id}`, created_at: g.created_at || null, public: g.public, description: g.description, files: Object.fromEntries(Object.keys(g.files).map((n) => [n, { filename: n }])) })));
    }
    if (url.pathname === '/gists' && method === 'POST') {
      if (!signed) return json(401, { message: 'Requires authentication' });
      const id = crypto.randomBytes(16).toString('hex');
      gists.set(id, { public: !!body.public, description: body.description, owner: user, created_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), files: Object.fromEntries(Object.entries(body.files || {}).map(([n, f]) => [n, { filename: n, content: f.content, truncated: false }])) });
      return json(201, { id, html_url: `https://gist.github.com/${user}/${id}`, public: !!body.public });
    }
    const gm = /^\/gists\/([0-9a-f]+)$/.exec(url.pathname);
    if (gm && method === 'GET') { const g = gists.get(gm[1]); return g ? json(200, { id: gm[1], ...g }) : nope(); }
    if (gm && method === 'DELETE') { if (!signed) return json(401, { message: 'Requires authentication' }); return gists.get(gm[1])?.owner === user && gists.delete(gm[1]) ? json(204, null) : nope(); }
    const m = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(url.pathname);
    if (!m) return nope();
    const full = `${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`, rest = m[3] || '';
    const r = repos.get(full);
    if (!r || (r.private && !signed)) return nope();
    const write = method !== 'GET';
    if (write && !signed) return json(401, { message: 'Requires authentication' });
    if (rest === '/pulls' && method === 'POST') return makePull(full, r, body);
    if (rest === '/pulls' && method === 'GET') {
      const h = url.searchParams.get('head'), state = url.searchParams.get('state') || 'open';
      return json(200, (r.pulls || []).filter(p => (state === 'all' || p.state === state) && (!h || h === `${p.head.full.split('/')[0]}:${p.head.branch}`)).map(p => pullJson(full, p)));
    }
    if (write && !r.writers.has(user)) return json(403, { message: 'Resource not accessible by integration' });
    const empty = !r.refs.size;
    let x;
    if (!rest && method === 'GET') return json(200, { name: m[2], full_name: full, owner: { login: m[1] }, default_branch: r.branch, private: r.private, fork: !!r.parent,
      ...(r.parent && r.seen ? { parent: { full_name: r.parent, default_branch: repos.get(r.parent).branch, private: repos.get(r.parent).private } } : {}) });
    if ((x = /^\/git\/ref\/heads\/(.+)$/.exec(rest)) && method === 'GET') {
      if (empty) return json(409, { message: 'Git Repository is empty.' });
      const sha = r.refs.get(decodeURIComponent(x[1]));
      return sha ? json(200, { ref: `refs/heads/${x[1]}`, object: { sha, type: 'commit' } }) : nope();
    }
    if ((x = /^\/git\/refs\/heads\/(.+)$/.exec(rest)) && method === 'PATCH') {
      const b = decodeURIComponent(x[1]), cur = r.refs.get(b);
      if (!cur || !r.commits.has(body.sha)) return json(422, { message: 'Reference does not exist' });
      if (!body.force && !ancestors(r, body.sha).has(cur)) return json(422, { message: 'Update is not a fast forward' });
      r.refs.set(b, body.sha);
      return json(200, { ref: `refs/heads/${b}`, object: { sha: body.sha, type: 'commit' } });
    }
    // (#4213) the branches, a branch made, two commits compared (their merge base: the first common ancestor from head)
    if (rest === '/branches' && method === 'GET') {
      const per = Number(url.searchParams.get('per_page') || 30), page = Number(url.searchParams.get('page') || 1);
      return json(200, [...r.refs.keys()].sort().slice((page - 1) * per, page * per).map(name => ({ name, commit: { sha: r.refs.get(name) } })));
    }
    if (rest === '/git/refs' && method === 'POST') {
      const b = /^refs\/heads\/(.+)$/.exec(body.ref || '')?.[1];
      if (!b || !r.commits.has(body.sha)) return json(422, { message: 'Invalid request' });
      if (r.refs.has(b)) return json(422, { message: 'Reference already exists' });
      r.refs.set(b, body.sha);
      return json(201, { ref: body.ref, object: { sha: body.sha, type: 'commit' } });
    }
    if ((x = /^\/compare\/([0-9a-f]{40})\.\.\.([0-9a-f]{40})$/.exec(rest)) && method === 'GET') {
      const [a, b] = [x[1], x[2]];
      if (!r.commits.has(a) || !r.commits.has(b)) return nope();
      const ofA = ancestors(r, a), ofB = ancestors(r, b);
      let base = null;
      for (const todo = [b], seen = new Set(); todo.length && !base;) { const c = todo.shift(); if (seen.has(c)) continue; seen.add(c); if (ofA.has(c)) base = c; else todo.push(...r.commits.get(c).parents); }
      const status = a === b ? 'identical' : ofB.has(a) ? 'ahead' : ofA.has(b) ? 'behind' : 'diverged';
      return json(200, { status, merge_base_commit: base && { sha: base } });
    }
    if (empty && rest.startsWith('/git/')) return json(409, { message: 'Git Repository is empty.' });
    if ((x = /^\/git\/commits\/([0-9a-f]{40})$/.exec(rest)) && method === 'GET') {
      const c = r.commits.get(x[1]);
      return c ? json(200, { sha: x[1], tree: { sha: c.tree }, parents: c.parents.map(sha => ({ sha })), message: c.message, author: { name: c.author, date: c.date } }) : nope();
    }
    if (rest === '/git/commits' && method === 'POST') {
      if (!r.trees.has(body.tree) || !(body.parents || []).every(p => r.commits.has(p))) return json(422, { message: 'Tree or parent not found' });
      const sha = putCommit(r, { tree: body.tree, parents: body.parents || [], message: body.message });
      return json(201, { sha, tree: { sha: body.tree } });
    }
    if ((x = /^\/git\/trees\/([0-9a-f]{40})$/.exec(rest)) && method === 'GET') {
      const t = r.trees.get(x[1]);
      if (!t) return nope();
      return json(200, { sha: x[1], truncated: false, tree: Object.entries(t).map(([path, e]) => ({ path, mode: e.mode, type: 'blob', sha: e.sha, size: r.blobs.get(e.sha).length })) });
    }
    if (rest === '/git/trees' && method === 'POST') {
      const entries = body.base_tree ? { ...(r.trees.get(body.base_tree) || {}) } : {};
      for (const e of body.tree || []) {
        if (e.sha === null) delete entries[e.path];
        else if (typeof e.content === 'string') entries[e.path] = { sha: putBlob(r, Buffer.from(e.content, 'utf8')), mode: e.mode };
        else if (r.blobs.has(e.sha)) entries[e.path] = { sha: e.sha, mode: e.mode };
        else return json(422, { message: 'Blob not found' });
      }
      return json(201, { sha: putTree(r, entries) });
    }
    if ((x = /^\/git\/blobs\/([0-9a-f]{40})$/.exec(rest)) && method === 'GET') {
      const b = r.blobs.get(x[1]);
      return b ? json(200, { sha: x[1], size: b.length, encoding: 'base64', content: b.toString('base64').replace(/(.{60})/g, '$1\n') }) : nope();
    }
    if (rest === '/git/blobs' && method === 'POST') return json(201, { sha: putBlob(r, Buffer.from(body.content, body.encoding === 'base64' ? 'base64' : 'utf8')) });
    if (rest === '/commits' && method === 'GET') {
      if (empty) return json(409, { message: 'Git Repository is empty.' });
      const start = r.refs.get(url.searchParams.get('sha') || r.branch);
      const per = Number(url.searchParams.get('per_page') || 30), page = Number(url.searchParams.get('page') || 1);
      // (both sides of a merge, the newest first, as GitHub's)
      const line = [...(start ? ancestors(r, start) : [])].sort((a, b) => (r.commits.get(a).date < r.commits.get(b).date ? 1 : -1));
      return json(200, line.slice((page - 1) * per, page * per).map(sha => { const c = r.commits.get(sha); return { sha, commit: { message: c.message, author: { name: c.author, date: c.date } }, author: { login: c.author }, parents: c.parents.map(p => ({ sha: p })) }; }));
    }
    // (#4237) a commit's workflow runs (by its hash or a branch), a run's jobs, a commit's statuses
    if (rest === '/actions/runs' && method === 'GET') {
      if (fine && !fine.actions) return FINE_REFUSED();
      const sha = url.searchParams.get('head_sha'), branch = url.searchParams.get('branch');
      const all = [...(r.runs || new Map()).entries()].flatMap(([h, list]) => list.map(w => ({ ...w, head_sha: h, head_branch: r.branch })));
      const runs = all.filter(w => (sha ? w.head_sha === sha : branch ? w.head_branch === branch : true)).reverse()
        .map(w => ({ id: w.id, name: w.name, display_title: w.title ?? 'commit', head_sha: w.head_sha, head_branch: w.head_branch, status: w.status, conclusion: w.conclusion ?? null, html_url: `https://github.com/${full}/actions/runs/${w.id}` }));
      return json(200, { total_count: runs.length, workflow_runs: runs });
    }
    if ((x = /^\/actions\/runs\/(\d+)\/jobs$/.exec(rest)) && method === 'GET') {
      if (fine && !fine.actions) return FINE_REFUSED();
      const w = [...(r.runs?.values() || [])].flat().find(k => String(k.id) === x[1]);
      if (!w) return nope();
      const jobs = (w.jobs || []).map((j, i) => ({ id: w.id * 100 + i, name: j.name, status: j.status, conclusion: j.conclusion ?? null, html_url: `https://github.com/${full}/actions/runs/${w.id}/job/${w.id * 100 + i}` }));
      return json(200, { total_count: jobs.length, jobs });
    }
    if ((x = /^\/commits\/([^/]+)\/status$/.exec(rest)) && method === 'GET') {
      if (fine && !fine.statuses) return FINE_REFUSED();
      const ref = decodeURIComponent(x[1]), sha = r.refs.get(ref) || ref;
      const list = r.statuses?.get(sha) || [];
      const state = list.some(t => t.state === 'failure' || t.state === 'error') ? 'failure' : list.every(t => t.state === 'success') && list.length ? 'success' : 'pending';
      return json(200, { state, sha, total_count: list.length, statuses: list.map(t => ({ context: t.context, state: t.state, description: t.description ?? null, target_url: t.url ?? null })) });
    }
    if (fine && /^\/(commits\/[^/]+\/check-runs|check-runs\/\d+\/annotations)$/.test(rest)) return FINE_REFUSED();
    if ((x = /^\/commits\/([^/]+)\/check-runs$/.exec(rest)) && method === 'GET') {   // (#3194: a commit's checks)
      const ref = decodeURIComponent(x[1]), sha = r.refs.get(ref) || ref;
      const runs = (r.checks?.get(sha) || []).map(c => ({ id: c.id, name: c.name, status: c.status, conclusion: c.conclusion ?? null, html_url: `https://github.com/${full}/runs/${c.id}`, head_sha: sha, output: { title: c.title ?? null, summary: null, annotations_count: (c.annotations || []).length } }));
      return json(200, { total_count: runs.length, check_runs: runs });
    }
    if ((x = /^\/check-runs\/(\d+)\/annotations$/.exec(rest)) && method === 'GET') {
      const c = [...(r.checks?.values() || [])].flat().find(k => String(k.id) === x[1]);
      return c ? json(200, (c.annotations || []).map(a => ({ path: '.github', start_line: 1, end_line: 1, annotation_level: a.level, title: a.title, message: a.message }))) : nope();
    }
    if ((x = /^\/commits\/([0-9a-f]{7,40})$/.exec(rest)) && method === 'GET') {   // (a short hash too, as GitHub's)
      const sha = [...r.commits.keys()].find(k => k.startsWith(x[1]));
      const c = r.commits.get(sha);
      if (!c) return json(422, { message: `No commit found for SHA: ${x[1]}` });
      const now = r.trees.get(c.tree), before = c.parents[0] ? r.trees.get(r.commits.get(c.parents[0]).tree) : {};
      const files = [];
      for (const p of new Set([...Object.keys(now), ...Object.keys(before)])) {
        if (!before[p]) files.push({ filename: p, status: 'added' });
        else if (!now[p]) files.push({ filename: p, status: 'removed' });
        else if (before[p].sha !== now[p].sha) files.push({ filename: p, status: 'modified' });
      }
      return json(200, { sha, commit: { tree: { sha: c.tree } }, files: files.sort((a, b) => (a.filename < b.filename ? -1 : 1)) });
    }
    if ((x = /^\/contents\/(.+)$/.exec(rest))) {
      const p = x[1].split('/').map(decodeURIComponent).join('/');
      if (method === 'GET') {
        const ref = url.searchParams.get('ref') || r.branch;
        const c = r.commits.get(r.refs.get(ref) || ref);
        const e = c && r.trees.get(c.tree)[p];
        return e ? json(200, { type: 'file', path: p, sha: e.sha, encoding: 'base64', content: r.blobs.get(e.sha).toString('base64') }) : nope();
      }
      if (method === 'PUT') {
        const b = body.branch || r.branch;
        if (r.refs.get(b) && r.trees.get(r.commits.get(r.refs.get(b)).tree)[p] && !body.sha) return json(422, { message: '"sha" wasn\'t supplied.' });
        const sha = commitFiles(full, { [p]: Buffer.from(body.content, 'base64') }, { message: body.message, branch: b });
        return json(201, { content: { path: p }, commit: { sha, tree: { sha: r.commits.get(sha).tree } } });
      }
    }
    return nope();
  }

  function login(url, form) {
    if (url.pathname === '/login/device/code') {
      if (form.get('client_id') !== clientId) return json(404, { error: 'Not Found' });
      const deviceCode = crypto.randomBytes(10).toString('hex'), userCode = `WDJB-${String(devices.size + 1).padStart(4, '0')}`;
      devices.set(deviceCode, { userCode, state: 'pending', polls: 0, scope: form.get('scope') });
      scopes.push(form.get('scope'));
      return json(200, { device_code: deviceCode, user_code: userCode, verification_uri: 'https://github.com/login/device', expires_in: 900, interval });
    }
    if (url.pathname === '/login/oauth/access_token') {
      const d = devices.get(form.get('device_code'));
      if (form.get('client_id') !== clientId) return json(200, { error: 'incorrect_client_credentials' });
      if (!d) return json(200, { error: 'bad_verification_code' });
      d.polls++;
      if (d.state === 'denied') return json(200, { error: 'access_denied' });
      if (d.state !== 'authorized') return json(200, { error: 'authorization_pending' });
      devices.delete(form.get('device_code'));
      return json(200, { access_token: tokens[0], token_type: 'bearer', scope: d.scope });
    }
    return nope();
  }

  /** One request (method, a URL's path and query, its headers lower-cased, its body text) -> { status, body, headers }. */
  function handle(method, pathAndQuery, headers = {}, text = '') {
    const url = new URL(pathAndQuery, 'https://fake.github');
    requests.push({ method, url: url.pathname + url.search, headers: { ...headers } });
    const res = url.pathname.startsWith('/login/')
      ? login(url, new URLSearchParams(text))
      : api(method, url, headers, text ? JSON.parse(text) : undefined);
    return { ...res, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', ...res.headers } };
  }

  /** A fetch on this stand-in: its base (any: https://api.github.com, https://github.com) is ignored. */
  async function fetch(url, opts = {}) {
    const u = new URL(url);
    const headers = Object.fromEntries(Object.entries(opts.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const r = handle(opts.method || 'GET', u.pathname + u.search, headers, opts.body || '');
    return new Response(r.status === 204 ? null : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  }

  /** An HTTP server's route for this stand-in under a prefix of the page's own origin (the site's CSP: 'self'). */
  const route = prefix => async (req, res, body) => {
    if (!req.url.startsWith(prefix)) return false;
    const r = handle(req.method, req.url.slice(prefix.length) || '/', Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)])), body);
    res.writeHead(r.status, r.headers).end(r.status === 204 ? '' : JSON.stringify(r.body));
    return true;
  };

  const deviceOf = userCode => [...devices.values()].find(d => d.userCode === userCode);
  return {
    clientId, token: tokens[0], repos, requests, gists, seed, fork, commitFiles, filesAt, handle, fetch, route,
    codes: () => [...devices.values()].map(d => d.userCode),
    scopes: () => [...scopes],
    head: (full, branch) => repos.get(full).refs.get(branch || repos.get(full).branch),
    pulls: full => repos.get(full).pulls || [],   // (#9241)
    commitOf: (full, sha) => repos.get(full).commits.get(sha),
    authorize: userCode => { deviceOf(userCode).state = 'authorized'; },
    deny: userCode => { deviceOf(userCode).state = 'denied'; },
    revoke: t => valid.delete(t),
    // a commit's check runs, as GitHub Actions makes them (#3194): [{ name, status, conclusion, annotations: [{ level, title, message }] }]
    setChecks: (full, sha, runs) => { const r = repos.get(full); r.checks ||= new Map(); r.checks.set(sha, runs.map(c => ({ id: ++checkId, ...c }))); },
    // (#4237) a commit's workflow runs: [{ name, status, conclusion, jobs: [{ name, status, conclusion }] }]; its statuses:
    // [{ context, state ('success' | 'failure' | 'error' | 'pending'), description, url }]; the token a fine-grained one
    // ({ actions, statuses }: the permissions given) or not (null)
    setRuns: (full, sha, runs) => { const r = repos.get(full); r.runs ||= new Map(); r.runs.set(sha, runs.map(w => ({ id: ++checkId, ...w }))); },
    setStatuses: (full, sha, list) => { const r = repos.get(full); r.statuses ||= new Map(); r.statuses.set(sha, list); },
    fineGrained: (grants = null) => { fine = grants && { actions: !!grants.actions, statuses: !!grants.statuses }; },
  };
}
