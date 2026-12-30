// #11854 The browser edition's page reads a project in the middle of a command as it is (`asIs`, #9369): its bench left as the
// command has it; an opening names the bench's device by its folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { memStorage } from './fixtures/mem-storage.js';

// web/js/api-local.js as the page has it: its /core/ modules the repository's, no example
registerHooks({ resolve: (s, c, next) => (s === 'silinx-examples' ? { url: 'data:text/javascript,export default {}', shortCircuit: true }
  : next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c)) });
globalThis.localStorage ??= memStorage();
const { api } = await import('../web/js/api-local.js');

test('#11854 the browser edition: a project read as it is keeps the bench the command left; opened, its device named by its folder', async () => {
  const dir = path.join(import.meta.dirname, '../examples/traffic-fpga'), BENCH = 'bench.circ.json';
  await api.createProject({ name: 'Mid' });
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const f = path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/');
    if (e.isFile() && f !== 'silinx.json' && !/(^|\/)\./.test(f)) await api.writeFile('Mid', f, fs.readFileSync(path.join(dir, f), 'utf8'));
  }
  await api.saveProject('Mid', { ...JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), name: 'Mid' });
  const labels = async () => JSON.parse(await api.readFile('Mid', BENCH)).parts.map((p) => p.label).filter(Boolean);
  await api.project('Mid');
  const [was, ...others] = await labels();   // (its opening made its bench, and its device's folder)
  assert.deepEqual([others, (await api.project('Mid')).fileTree.includes(`${was}/src/top.vhd`)], [[], true]);
  await api.renameFile('Mid', was, 'lights');
  const m = JSON.parse(await api.readFile('Mid', BENCH));
  m.parts.find((p) => p.label === was).constraints = 'lights/constraints/top.ucf';
  await api.writeFile('Mid', BENCH, JSON.stringify(m, null, 2));
  await api.project('Mid', { asIs: true });
  assert.deepEqual(await labels(), [was], 'as the command left it');
  await api.project('Mid');
  assert.deepEqual(await labels(), ['lights']);
});
