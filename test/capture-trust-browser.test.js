// The browser edition's logic analyzer capture (web/js/api-local.js) on a project not trusted: refused before any board is
// taken, as the local server's (#6921, server/ila-board.js) and as programming its board; a trusted project's goes on to the
// board. The browser's USB is a stand-in that counts what is asked of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { memStorage } from './fixtures/mem-storage.js';

registerHooks({ resolve: (s, c, next) => {
  if (s === 'silinx-examples') return { url: 'data:text/javascript,export default {}', shortCircuit: true };
  return next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c);
} });
globalThis.localStorage ??= memStorage();
let asked = 0;
const usb = { getDevices: async () => { asked++; return []; }, requestDevice: async () => { asked++; throw Object.assign(new Error('No device selected.'), { name: 'NotFoundError' }); } };
Object.defineProperty(globalThis, 'navigator', { value: { usb }, configurable: true });
const { api } = await import('../web/js/api-local.js');

async function capture(name) {
  const { job } = await api.capture(name, { spec: { family: 'spartan3e', probes: [] }, probes: [], top: 'top', clock: 'clk' });
  let j = await api.job(job, 0);
  for (let k = 0; k < 400 && j.status === 'running'; k++) { await new Promise(r => setTimeout(r, 5)); j = await api.job(job, 0); }
  return j;
}

test('a capture of a project not trusted is refused, no board asked for; of a trusted one, its board asked for', async () => {
  await api.createProject({ name: 'cap', board: 'basys2' });
  const pj = await api.project('cap');
  await api.saveProject('cap', { ...pj, board: 'basys2' });
  let j = await capture('cap');
  assert.equal(j.status, 'error');
  assert.doesNotMatch(j.error, /trust/);
  assert.ok(asked > 0, 'its board asked for');
  asked = 0;
  await api.saveProject('cap', { ...await api.project('cap'), trusted: false });
  assert.equal((await api.project('cap')).trusted, false);
  j = await capture('cap');
  assert.equal(j.status, 'error');
  assert.equal(j.error, 'project \'cap\' came from outside (imported): the logic analyzer\'s capture runs only once you trust it (Trust Project, in the console when the project opens)');
  assert.equal(asked, 0);
});
