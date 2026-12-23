// #10113 The browser edition's workspace folder: a project's events say that they are listened to (the page reads the
// project again when it was read before), as the local server's do; what another operation's read finds before that is told
// to nobody; after it, a file another program writes is told, Silinx's own write is not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { sleep } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';

// web/js/api-local.js as the page has it: its /core/ modules the repository's, no example
registerHooks({ resolve: (s, c, next) => (s === 'silinx-examples' ? { url: 'data:text/javascript,export default {}', shortCircuit: true }
  : next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c)) });
globalThis.localStorage ??= memStorage();
const { api } = await import('../web/js/api-local.js');

test('#10113 a workspace folder: the events say they are listened to; a change found before told to nobody, one after told', async () => {
  const root = fakeDirectory('ws');
  globalThis.showDirectoryPicker = async () => root;
  await api.openWorkspaceFolder();
  await api.createProject({ name: 'Out' });
  await api.writeFile('Out', 'src/a.vhd', 'one');
  const src = root._node.children.get('Out').children.get('src').children;
  const theirs = (text, at) => src.set('a.vhd', { kind: 'file', data: new TextEncoder().encode(text), lastModified: at });
  theirs('two', 5);
  assert.equal(await api.readFile('Out', 'src/a.vhd'), 'two');
  const seen = [], ctl = new AbortController(), end = api.events('Out', e => seen.push(e), ctl.signal);
  assert.deepEqual(seen, [{ project: 'Out', watching: true }]);
  await sleep(700);
  assert.equal(seen.length, 1, 'what was found before it listened is told no more');
  await api.writeFile('Out', 'src/a.vhd', 'mine');
  await sleep(700);
  assert.equal(seen.length, 1, 'its own write not told');
  theirs('three', 9);
  for (let k = 0; k < 40 && seen.length < 2; k++) await sleep(50);
  assert.deepEqual(seen.slice(1), [{ project: 'Out', changes: [{ path: 'src/a.vhd', kind: 'changed' }] }]);
  ctl.abort();
  await end;
  const none = [];
  await api.events('Out', e => none.push(e), AbortSignal.abort());
  assert.deepEqual(none, []);
});
