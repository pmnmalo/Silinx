// Thin REST client for the Silinx server.

import { prefKey } from './prefs.js';
import { ownTexts } from '../../core/text-tag.js';
import { revisionedSaves } from '../../core/project-desc-merge.js';
import { VERSION } from '../../core/version.js';
import { toBase64 } from '../../core/base64.js';
import { QEMU_PATH, QEMU_PROTOCOL } from '../../core/qemu-wire.js';

// The server answers only with its token, made at every start (#2564) and given in the address it
// prints (…/#token=…); the address a launcher opens has a one-time code instead (…/#code=…, #2955: not the token,
// on the opener's command line), which the page exchanges for the token. The token is kept for this browser
// (another tab opened at the plain address has it too, until the server restarts), sent with every request.
// Only an address whose hash is the token alone, or the code alone, sets it: a link with other options (#2826) does
// not (#2829); and an address's token replaces the one kept only if the server accepts it (#2955).
const TOKEN_KEY = prefKey('silinx-token');
const store = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: t => { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* not kept: this page only */ } },
};
let TOKEN = store.get();
// the capture's body as the server takes it (server/http-errors.js's CAPTURE_BODY, #4753): its own options only, not
// the core's spec, probes, top and clock the page gives the browser edition's capture (web/js/api-local.js, #5128)
export const captureBody = ({ arm, timeoutS, device, node } = {}) => ({ arm, timeoutS, device, ...(node == null ? {} : { node }) });
const READY = (async () => {
  let m;
  try { m = /^#(token|code)=([\w-]+)$/.exec(location.hash); } catch { return; }
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  const token = await tokenOf(m[1], m[2], fetch);
  if (token) { TOKEN = token; store.set(token); }
})();
// this page (a tab, until it is closed or reloaded): its own writes are not told back to it, but to the project's
// other pages (#3972)
const CLIENT = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const auth = (headers = {}) => ({ ...headers, 'X-Silinx-Client': CLIENT, 'X-Silinx-Version': VERSION, ...(TOKEN ? { 'X-Silinx-Token': TOKEN } : {}) });
const authed = async (headers = {}) => { await READY; return auth(headers); };

// a server of another version (#4754): it says its own (X-Silinx-Version) to a page that sent another; the page left
// open across an upgrade told once, a 'silinx-stale' event ({ page, server }) the app offers a reload on
let staleTold = false;
export function staleCheck(r) {
  const server = r?.headers?.get?.('X-Silinx-Version');
  if (server && server !== VERSION && !staleTold) {
    staleTold = true;
    globalThis.dispatchEvent?.(new CustomEvent('silinx-stale', { detail: { page: VERSION, server } }));
  }
  return r;
}
// what a write has to say besides its result (#10853, server/said.js): told to the app's console, a 'silinx-said' event
export function saidCheck(r) {
  const said = r?.headers?.get?.('X-Silinx-Said');
  if (said) globalThis.dispatchEvent?.(new CustomEvent('silinx-said', { detail: JSON.parse(decodeURIComponent(said)) }));
  return r;
}
const call = async (url, opts) => saidCheck(staleCheck(await again(await fetch(url, opts), url, opts)));
// the server started again (#11445): it refuses the token it had before, whatever is asked (403, nothing done). Its new
// address opened in this browser has kept the new one: this page goes on with it, the request sent once more
const NEEDS_TOKEN = /^this Silinx server needs its token:/;
async function again(r, url, opts) {
  const sent = opts?.headers?.['X-Silinx-Token'];
  if (r.status !== 403 || !sent) return r;
  const kept = store.get();
  // (its token refused, before anything is done: no other 403, a file that cannot be written may come after others were)
  if (!kept || kept === sent || !NEEDS_TOKEN.test((await r.clone().json().catch(() => null))?.error)) return r;
  const r2 = await fetch(url, { ...opts, headers: { ...opts.headers, 'X-Silinx-Token': kept } });
  if (r2.status !== 403) TOKEN = kept;
  return r2;
}
const NOT_RUNNING = 'the Silinx server is not running (start it with: node bin/silinx.js serve)';
/** The server's refusal of a page it had answered before, said as what it is (#11445). */
const RESTARTED = 'the Silinx server was started again: open the address it shows in this browser, in another tab, and this page goes on by itself';
let answered = false;   // (this page's token was the server's)

/** A zip (a Blob or bytes) in base64, for a JSON body. */
async function base64Of(zip) {
  return toBase64(zip instanceof Uint8Array ? zip : new Uint8Array(await new Response(zip).arrayBuffer()));
}

/** The token an address gives (null when refused or the server is not reached): a one-time code exchanged for it
 *  (POST /api/token), or a token the server accepts (GET /api/workspace with it). */
export async function tokenOf(kind, value, f = fetch) {
  try {
    if (kind === 'code') {
      const r = await f('/api/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: value }) });
      const j = r.ok ? await r.json() : null;
      return typeof j?.token === 'string' ? j.token : null;
    }
    const r = await f('/api/workspace', { headers: { 'X-Silinx-Token': value } });
    return r.ok ? value : null;
  } catch { return null; }
}

// a zip posted as the body (the import's, the merge's), JSON back
async function zipPost(url, zip, headers = {}) {
  const r = await call(url, { method: 'POST', headers: await authed({ 'Content-Type': 'application/zip', ...headers }), body: zip });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { status: r.status });
  return j;
}
// (tagged: the answer with its revision, { body, etag }, #4726)
async function req(method, url, body, { text = false, bytes = false, headers = {}, tagged = false } = {}) {
  const opts = { method, headers: await authed(headers) };
  if (body !== undefined) {
    if (body instanceof Uint8Array) { opts.body = body; opts.headers['Content-Type'] = 'application/octet-stream'; }
    else if (typeof body === 'string') { opts.body = body; opts.headers['Content-Type'] = 'text/plain'; }
    else { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
  }
  let r;
  try { r = await call(url, opts); }
  catch { throw Object.assign(new Error(NOT_RUNNING), { offline: true }); }
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`, more = {};
    // (git's failures carry a hint for the console, and a conflict its files: #3195)
    try { const j = await r.json(); if (j.error) msg = j.error; if (j.hint) more.hint = j.hint; if (j.files) more.files = j.files; if (j.drawings) more.drawings = j.drawings; if (j.texts) more.texts = j.texts; if (j.resolvable !== undefined) more.resolvable = j.resolvable; if (j.existing) more.existing = j.existing; if (j.project && j.etag) Object.assign(more, { project: j.project, etag: j.etag }); if (j.tag !== undefined) more.tag = j.tag; } catch { /* not json */ }
    if (r.status === 403 && answered && NEEDS_TOKEN.test(msg)) msg = RESTARTED;
    throw Object.assign(new Error(msg), { status: r.status }, more);
  }
  if (TOKEN) answered = true;
  if (text) return r.status === 204 ? null : r.text();   // (no such file, asked with ifAny)
  if (bytes) return new Uint8Array(await r.arrayBuffer());
  const ct = r.headers.get('content-type') || '';
  const out = await (ct.includes('json') ? r.json() : r.text());
  return tagged ? { body: out, etag: r.headers.get('ETag'), bench: r.headers.get('X-Silinx-Bench') } : out;
}

// (a project's description written over the revision the page read only, #4726: core/project-desc-merge.js)
// (on its way, the bench is read as it was or as it writes it: neither another program's, #11403)
const saves = revisionedSaves((name, body, etag) => own.send((async () => {
  const r = await req('PUT', `/api/projects/${enc(name)}`, body, { tagged: true, headers: etag ? { 'If-Match': etag } : {} });
  // (its bench written again with it, this page's own: its tags before and now, #9474)
  const [was, now] = r.bench?.split(' ') ?? [];
  if (now) own.rewrote(name, 'bench.circ.json', { was, now });
  return { saved: r.body, etag: r.etag };
})(), name, 'bench.circ.json'));
// (asIs: read in the middle of a command, never migrated as an opening is, #9369)
async function readProject(name, { asIs = false } = {}) {
  const { body, etag } = await req('GET', `/api/projects/${enc(name)}${asIs ? '?asis=1' : ''}`, undefined, { tagged: true });
  saves.read(name, etag, body);
  return body;
}

const own = ownTexts();   // (what this page wrote last, #9328)
const enc = encodeURIComponent;

export const api = {
  notRunning: NOT_RUNNING,   // (what a page's module that cannot be fetched means, #11445: web/js/documents.js)
  // shared projects (#3181): this server's relay (server/collab-relay.js) opens a room with the token
  collab: true,
  collabToken: async () => { await READY; return TOKEN; },
  // the QEMU of a device of the bench (#9773, server/qemu-socket.js): its socket; the browser edition has none, nor this
  qemuSocket: async () => { await READY; return new WebSocket(new URL(QEMU_PATH, location.href.replace(/^http/, 'ws')), [QEMU_PROTOCOL, ...(TOKEN ? [`token.${TOKEN}`] : [])]); },
  // (the other relays its pages may use: config.json's relay.relays, #3227)
  collabRelays: async () => (await req('GET', '/api/collab/relays')).relays,
  projects: () => req('GET', '/api/projects'),
  workspace: () => req('GET', '/api/workspace'),
  // (the Start page's Change Folder…, #8876: the folder changed, and the folder browser's folders on the server's disk)
  setWorkspace: folder => req('PUT', '/api/workspace', { folder }),
  workspaceFolders: (path = '') => req('GET', `/api/workspace/folders${path ? `?path=${enc(path)}` : ''}`),
  templates: () => req('GET', '/api/templates'),
  exampleFiles: name => req('GET', `/api/templates/${enc(name)}/files`),
  createProject: p => req('POST', '/api/projects', p),
  project: readProject,
  saveProject: saves.save,
  trustProject: name => req('POST', `/api/projects/${enc(name)}/trust`),
  deleteProject: name => req('DELETE', `/api/projects/${enc(name)}`),
  renameProject: (name, to) => req('POST', `/api/projects/${enc(name)}/rename-project`, { to }),   // (Rename Project…, #4641)
  // (ifAny: a file that may not be there, the build's state: null then, no refused request, #11496)
  readFile: (name, path, { ifAny = false } = {}) => own.read(name, path, () => req('GET', `/api/projects/${enc(name)}/file?path=${enc(path)}${ifAny ? '&ifAny=1' : ''}`, undefined, { text: true })),
  // a file's bytes (a firmware's .elf, #5198): a Uint8Array
  readFileBytes: (name, path) => req('GET', `/api/projects/${enc(name)}/file?path=${enc(path)}&bytes=1`, undefined, { bytes: true }),
  // (ifMatch: the tag of the text read, core/text-tag.js, #5915: written over it only, else a 412 whose `tag` is the text now's)
  // (`text`: or its bytes, a Uint8Array, written as they are, #9291; own.note: what this page wrote last, #9328)
  writeFile: (name, path, text, { ifMatch = null } = {}) => own.send(req('PUT', `/api/projects/${enc(name)}/file?path=${enc(path)}${text instanceof Uint8Array ? '&bytes=1' : ''}`, text, ifMatch ? { headers: { 'If-Match': ifMatch } } : {}).then(r => own.note(name, path, r)), name, path),
  ownTag: own.of,
  ownSent: own.sent,   // (its writes on their way answered, all or a file's, #10226)
  renameFile: (name, from, to) => req('POST', `/api/projects/${enc(name)}/rename`, { from, to }),
  // (a command's writes as one change, noted by the server, #11544: core/whole-change.js; `tags`: what this page wrote)
  commitChange: async (name, change) => {
    const sent = req('POST', `/api/projects/${enc(name)}/change`, { change });
    for (const w of change.writes) own.send(sent.then(r => own.note(name, w.path, { tag: r.tags[w.path] })), name, w.path).catch(() => {});
    const r = await sent;
    for (const [path, tag] of Object.entries(r.tags)) own.note(name, path, { tag });
    return r;
  },
  // (trash: the user's Delete File / Delete Folder, into the workspace's .trash -> { trashed }, #3364)
  deleteFile: (name, path, { trash = false } = {}) => req('DELETE', `/api/projects/${enc(name)}/file?path=${enc(path)}${trash ? '&trash=1' : ''}`),
  sources: name => own.readAll(name, () => req('GET', `/api/projects/${enc(name)}/sources`)),
  // KiCad's libraries, fetched by the server (#4285: a browser cannot, no CORS)
  kicadLibraries: (refresh = false) => req('GET', `/api/kicad/libraries${refresh ? '?refresh=1' : ''}`),
  kicadLibrary: id => req('GET', `/api/kicad/libraries/${enc(id)}`),
  kicadImport: (name, body) => req('POST', `/api/projects/${enc(name)}/kicad/import`, body),
  kicadCataloguePart: (name, body) => req('POST', `/api/projects/${enc(name)}/kicad/catalogue`, body),
  // a synthesis test of the project's exercise, graded on the server (#3216, server/grade-routes.js): { result }
  ngspice: (netlist) => req('POST', '/api/ngspice', { netlist }),   // (#5386, server/ngspice-routes.js)
  gradeSynthesis: (name, exercise, test) => req('POST', `/api/projects/${enc(name)}/grade/synthesis`, { exercise, test }),
  // a short link's gist (#3223): made by the server with its GitHub token
  gistAvailable: () => req('GET', '/api/gist').then(r => !!r.available, () => false),
  gistAccount: (name = null) => req('GET', `/api/gist/account${name ? `?project=${enc(name)}` : ''}`),   // (#3995: where a short link is made)
  gistList: () => req('GET', '/api/gists'),   // (#3635: the short links of the server's token)
  gistDelete: ({ ids = [], expired = false } = {}) => req('POST', '/api/gists/delete', { ids, expired }).then(r => r.deleted),
  gistSave: (design, days = 0) => req('POST', '/api/gist', { design, ...(days ? { expiresDays: days } : {}) }),
  // Open in VS Code (#4017, the server edition: server/open-editor.js): whether a page here can, and a file opened
  editorInfo: () => req('GET', '/api/editor'),
  openInEditor: (name, path = null, line = null) => req('POST', `/api/projects/${enc(name)}/editor/open`, { ...(path ? { path } : {}), ...(line ? { line } : {}) }),
  // git (#3195, the server editions: server/git-routes.js)
  gitEnabled: () => req('GET', '/api/git'),
  // (opts: ifExists, discardChanges: a project of the name opened, replaced or both kept, #4618)
  gitRepositories: () => req('GET', '/api/git/repositories'),   // (#4653)
  gitClone: (url, name = null, opts = {}) => req('POST', '/api/git/clone', { url, ...(name ? { name } : {}), ...opts }),
  gitStatus: name => req('GET', `/api/projects/${enc(name)}/git/status`),
  gitInit: (name, remote = null) => req('POST', `/api/projects/${enc(name)}/git/init`, remote ? { remote } : {}),
  gitCommit: (name, message) => req('POST', `/api/projects/${enc(name)}/git/commit`, { message }),
  gitPush: name => req('POST', `/api/projects/${enc(name)}/git/push`, {}),
  gitPull: (name, { resolve = null } = {}) => req('POST', `/api/projects/${enc(name)}/git/pull`, resolve ? { resolve } : {}),
  gitLog: (name, limit = 100) => req('GET', `/api/projects/${enc(name)}/git/log?limit=${limit}`),
  gitChecks: name => req('GET', `/api/projects/${enc(name)}/git/checks`),   // (#3194)
  gitPullRequest: name => req('GET', `/api/projects/${enc(name)}/git/pull-request`),   // (#9241)
  gitSubmitPull: (name, { title, body = '' }) => req('POST', `/api/projects/${enc(name)}/git/pull-request`, { title, body }),
  gitBranches: name => req('GET', `/api/projects/${enc(name)}/git/branches`),   // (#4213)
  gitNewBranch: (name, branch) => req('POST', `/api/projects/${enc(name)}/git/branch`, { branch }),
  gitSwitch: (name, branch) => req('POST', `/api/projects/${enc(name)}/git/switch`, { branch }),
  gitMerge: (name, branch, { resolve = null } = {}) => req('POST', `/api/projects/${enc(name)}/git/merge`, { branch, ...(resolve ? { resolve } : {}) }),
  gitShow: (name, commit, path) => req('GET', `/api/projects/${enc(name)}/git/show?commit=${enc(commit)}&path=${enc(path)}`),
  gitBetween: (name, from, to) => req('GET', `/api/projects/${enc(name)}/git/between?from=${enc(from)}&to=${enc(to)}`),   // (#9240)
  devices: () => req('GET', '/api/devices'),
  toolchain: (project = null) => req('GET', `/api/toolchain${project ? `?project=${enc(project)}` : ''}`),
  saveToolchain: (cfg, project = null) => req('PUT', `/api/toolchain${project ? `?project=${enc(project)}` : ''}`, cfg),
  openStatus: name => req('GET', `/api/projects/${enc(name)}/open-status`),
  implement: (name, body) => req('POST', `/api/projects/${enc(name)}/implement`, body),
  firmware: (name, node) => req('POST', `/api/projects/${enc(name)}/firmware`, { node }),   // (an Arduino node's, #5503)
  tryC: (name, body) => req('POST', `/api/projects/${enc(name)}/try-c`, body),   // (a PIC24's C function tried, XC16's, #6652)
  psProgram: (name, node) => req('POST', `/api/projects/${enc(name)}/ps`, node ? { node } : {}),   // (a Zynq's PS program, #4687)
  psRun: (name, node) => req('POST', `/api/projects/${enc(name)}/ps-run`, node ? { node } : {}),   // (… loaded over JTAG and started)
  pynqOverlay: (name, node) => req('POST', `/api/projects/${enc(name)}/pynq`, node ? { node } : {}),   // (… its PL as a PYNQ overlay, #9247)
  buildPlan: name => req('GET', `/api/projects/${enc(name)}/build-plan`),   // (a System's, #5489)
  connectedBoards: name => req('GET', `/api/projects/${enc(name)}/boards`),   // (a System's nodes and their boards, #5489)
  programPlan: (name, node) => req('GET', `/api/projects/${enc(name)}/program-plan?node=${enc(node)}`),   // (a System's, #5489)
  programSystem: (name, node, chosen = {}) => req('POST', `/api/projects/${enc(name)}/program-system`, { node, chosen }),
  buildSystem: (name, node) => req('POST', `/api/projects/${enc(name)}/build`, { node }),
  // (Identify, #8232: a device's candidate boards, one made to signal ({ job }), the one picked stored on this computer, or
  // null: forgotten; this computer's serial numbers of the project's devices)
  identifyCandidates: (name, node) => req('GET', `/api/projects/${enc(name)}/identify?node=${enc(node)}`),
  identify: (name, node, number) => req('POST', `/api/projects/${enc(name)}/identify`, { node, number }),
  rememberBoard: (name, node, serial) => req('PUT', `/api/projects/${enc(name)}/board-serial`, { node, serial }),
  boardSerials: name => req('GET', `/api/projects/${enc(name)}/board-serials`),
  // the logic analyzer's capture on the board (#3176): { job }, its result { capture, file }
  capture: (name, opts) => req('POST', `/api/projects/${enc(name)}/capture`, captureBody(opts)),
  reports: (name, node) => req('GET', `/api/projects/${enc(name)}/reports${node ? `?node=${encodeURIComponent(node)}` : ''}`),   // (a System's FPGA node's, #5632)
  fpgaView: (name, node) => req('GET', `/api/projects/${enc(name)}/fpga-view${node ? `?node=${enc(node)}` : ''}`),   // (a bench's FPGA's, #11281)
  bitinfo: name => req('GET', `/api/projects/${enc(name)}/bitinfo`),
  // (the project in the address, as every project's route, #4754)
  program: ({ project, ...body }) => (project ? req('POST', `/api/projects/${enc(project)}/program`, body) : req('POST', '/api/program', body)),
  scan: body => req('POST', '/api/jtag/scan', body),
  prom: ({ project, ...body }) => (project ? req('POST', `/api/projects/${enc(project)}/prom`, body) : req('POST', '/api/prom', body)),
  job: (id, since = 0) => req('GET', `/api/jobs/${enc(id)}?since=${since}`),
  cancelJob: id => req('POST', `/api/jobs/${enc(id)}/cancel`),
  importXise: body => req('POST', '/api/import-xise', body),
  // whole project as a zip (.xise + silinx.json + all files)
  // (backup: Export Project (.zip)…'s, a Silinx project's recorded as its back-up, #4971)
  exportZip: async (name, kind = 'xilinx', { copy = false, backup = false } = {}) => {
    const r = await call(`/api/projects/${enc(name)}/export.zip?kind=${enc(kind)}${copy ? '&copy=1' : ''}${backup ? '&backup=1' : ''}`, { headers: await authed() });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
    let warnings = [];
    try { warnings = JSON.parse(decodeURIComponent(r.headers.get('X-Silinx-Warnings') || '[]')); } catch { /* none */ }
    return { blob: await r.blob(), filename: kind === 'silinx' ? `${name}-silinx.zip` : `${name}.zip`, warnings };
  },
  importZip: async (name, file) => {
    const r = await call(`/api/import-zip?name=${enc(name)}`, { method: 'POST', headers: await authed({ 'Content-Type': 'application/zip' }), body: file });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  },
  syncXise: (name, direction) => req('POST', `/api/projects/${enc(name)}/sync-xise`, { direction }),
  // Merge Contribution… (#4206): a contribution's zip (Blob) compared with the project, merged (resolve: the choices),
  // the last merge undone
  mergePreview: (name, zip) => zipPost(`/api/projects/${enc(name)}/merge-preview`, zip),
  // (the choices in the body, with the zip, not in a header: no limit of a header's size, #4754)
  mergeContribution: async (name, zip, resolve = {}, label = '') => req('POST', `/api/projects/${enc(name)}/merge`, { zip: await base64Of(zip), resolve, label }),
  undoMerge: name => req('POST', `/api/projects/${enc(name)}/undo-merge`),
  // the project's versions (#5740): listed ({ versions }), one kept ({ label, author, reason }), read, restored ({ path,
  // author }: its writes told to the page as another process's); a file's versions ({ path }, #6529)
  listVersions: (name, { path = null } = {}) => req('GET', `/api/projects/${enc(name)}/versions${path ? `?path=${encodeURIComponent(path)}` : ''}`),
  saveVersion: (name, opts = {}) => req('POST', `/api/projects/${enc(name)}/versions`, opts),
  readVersion: (name, id) => req('GET', `/api/projects/${enc(name)}/versions/${enc(id)}`),
  versionDiff: (name, id) => req('GET', `/api/projects/${enc(name)}/versions/${enc(id)}/diff`),   // (#5741)
  restoreVersion: (name, id, opts = {}) => req('POST', `/api/projects/${enc(name)}/versions/${enc(id)}/restore`, opts),
  // what another process changes in the project (#2843): onEvent({ project, changes: [{ path, kind }] }) for each,
  // until the stream ends or `signal` aborts; onEvent({ project, watching: true }) once it tells what changes (#10113) (server-sent events read through fetch: the token in a header, not in the URL)
  events: async (name, onEvent, signal) => {
    const r = await call(`/api/projects/${enc(name)}/events`, { headers: await authed(), signal });
    if (!r.ok || !r.body) throw Object.assign(new Error(`${r.status} ${r.statusText}`), { status: r.status });
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf('\n\n')) >= 0) {
        if (buf.slice(0, k) === ': watching') onEvent({ project: name, watching: true });
        const data = buf.slice(0, k).split('\n').filter(l => l.startsWith('data: ')).map(l => l.slice(6)).join('\n');
        buf = buf.slice(k + 2);
        if (data) { try { onEvent(JSON.parse(data)); } catch { /* not an event */ } }
      }
    }
  },
};

// Poll a server job until it finishes, streaming log lines.
export async function followJob(id, onLine, { signal } = {}) {
  let since = 0, cancelled = false;
  for (;;) {
    const j = await api.job(id, since);
    for (const l of j.lines || []) onLine(l);
    since = j.next ?? since + (j.lines?.length || 0);
    if (j.status !== 'running') return j;
    // (once: the job is told to stop, then followed to its end)
    if (signal?.aborted && !cancelled) { cancelled = true; await api.cancelJob(id).catch(() => {}); }
    await new Promise(r => setTimeout(r, 350));
  }
}
