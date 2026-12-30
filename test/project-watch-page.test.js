// The page's look at what changed while it did not listen (#10113, web/js/project-watch.js, its real module and the real
// web/js/api.js; the server a stand-in): a file this page saved is not said changed outside Silinx, though the save's
// answer has not come when the page looks (#10226); another program's change is; a refused save's file too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { textTag } from '../core/text-tag.js';

const at = {
  command: false, reloads: [], said: [], sources: [], disk: {}, tree: [], held: null, refuse: false, stream: null,
  read() { at.sources.splice(0, at.sources.length, ...Object.entries(at.disk).map(([path, text]) => ({ path, text }))); at.tree.splice(0, at.tree.length, ...Object.keys(at.disk)); },
};
globalThis.__at = at;
// (the application around the module: what it reads and says only)
const STAND_IN = {
  app: 'export const S = { project: { name: "P" } }, activateDoc = () => {}, closeDoc = () => {}, history = { settled: () => !__at.command }, openFile = () => {}, refreshSummary = () => {}, setDirty = () => {}, flushDoc = () => {};',
  ui: 'export const h = () => {}, dialog = () => {};',
  console: 'export const appLog = t => __at.said.push(t), logError = appLog;',
  project: 'export const currentProject = async () => {}, reloadProject = async (render, opts) => { __at.reloads.push(opts); __at.read(); };',
  processes: 'export const restoreImplStatus = async () => {}, saveImplStatus = async () => {};',
  'collab-state': 'export const collab = {}, editsDrawingHere = () => false, editsHere = () => false;',
  'collab-editor': 'export const editorOf = () => null, modelOf = () => null;',
  'state-run': 'export const runState = {};',
  'state-design': 'export const designState = { sources: __at.sources, viewTexts: {}, symbolFiles: {} };',
  'state-docs': 'export const docsState = { docs: [], active: null };',
  'state-files': 'export const filesState = { diskTree: __at.tree };',
  'state-proc': 'export const procState = {};',
  'drawing-check': 'export const checkWhenQuiet = () => {};',
};
registerHooks({ resolve(s, c, next) {
  const m = /\/web\/js\/project-watch\.js$/.test(c.parentURL || '') && /^\.\/([\w-]+)\.js$/.exec(s);
  if (m && STAND_IN[m[1]]) return { url: `data:text/javascript,${encodeURIComponent(STAND_IN[m[1]])}`, shortCircuit: true };
  return next(/^\/core\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c);
} });
globalThis.addEventListener ??= () => {};
globalThis.dispatchEvent ??= () => true;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  if (/\/events$/.test(url)) return new Response(new ReadableStream({ start(c) { at.stream = c; } }));
  if (method !== 'PUT') throw new Error(`not expected: ${method} ${url}`);
  if (at.refuse) { await at.held; return json({ error: 'changed meanwhile' }, 412); }
  at.disk[new URL(url, 'http://x').searchParams.get('path')] = body;   // (written; its answer when the test says so)
  await at.held;
  return json({ ok: true, tag: textTag(body) });
};
const { watchProject, stopWatching, applyChanges } = await import('../web/js/project-watch.js');
const { api } = await import('../web/js/api.js');

const turn = () => new Promise(r => setTimeout(r, 20));
// the project read, `meanwhile` done, then the page listens at last, and looks -> what it said
async function lookBack(meanwhile, answer = () => {}) {
  at.said.length = 0; at.disk = { 'src/counter.v': '// theirs\n' }; at.read();
  const done = meanwhile();
  await watchProject('P');
  while (!at.stream) await turn();
  at.stream.enqueue(new TextEncoder().encode(': watching\n\n'));
  await turn();
  answer();
  await done;
  await turn();
  stopWatching();
  at.stream = null;
  return [...at.said];
}

test('#10226 a file this page saves while it looks back, the save answered after: not said changed outside Silinx', async () => {
  let answer;
  at.held = new Promise(r => { answer = r; });
  assert.deepEqual(await lookBack(() => api.writeFile('P', 'src/counter.v', '// mine\n'), answer), []);
  // (answered before: as it was)
  assert.deepEqual(await lookBack(() => api.writeFile('P', 'src/counter.v', '// mine\n')), []);
});

test('#10226 another program\'s change meanwhile: said, once; one after a save refused too', async () => {
  at.held = null;
  const SAID = ['Changed outside Silinx: src/counter.v.'];
  assert.deepEqual(await lookBack(async () => { at.disk['src/counter.v'] = '// another\n'; }), SAID);
  let answer;
  at.held = new Promise(r => { answer = r; });
  at.refuse = true;
  assert.deepEqual(await lookBack(async () => { at.disk['src/counter.v'] = '// another\n'; await assert.rejects(api.writeFile('P', 'src/counter.v', '// mine\n'), { status: 412 }); }, answer), SAID);
  at.refuse = false;
});

test('#11854 a file changed on the disk while a command runs: the project read again as it is, never an opening; with none, as before', async () => {
  at.said.length = 0; at.reloads.length = 0;
  const changed = () => applyChanges({ project: 'P', changes: [{ path: 'src/counter.v', kind: 'changed' }] });
  at.command = true;
  try { await changed(); } finally { at.command = false; }
  await changed();
  assert.deepEqual(at.reloads, [{ asIs: true }, { asIs: false }]);
  assert.deepEqual(at.said, Array(2).fill('Changed outside Silinx: src/counter.v.'));
});
