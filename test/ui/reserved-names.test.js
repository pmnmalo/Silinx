// UI (#7426, the maintainer's decision on #7189): a project of before whose device is named as one of the root's own folders
// (src, sim, lib, constraints, build, labs): uart-avr's Uno named lib, its folder lib/, renamed lib_2 as the project opens, its folder,
// firmware and bench with it, the console's warning; in Portuguese too. (Its refusal on a rename: circuit-node-rename.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const WARN = "WARNING: the device lib renamed lib_2: lib is a reserved name of the project (its root's src, sim, lib, constraints, build, labs); its folder lib/ is lib_2/ now";
const WARN_PT = 'WARNING: o dispositivo lib passou a chamar-se lib_2: lib é um nome reservado do projeto (as pastas src, sim, lib, constraints, build e labs da sua raiz); a sua pasta lib/ é agora lib_2/';

// uart-avr with its Uno named lib, as a project of before could have it (written on the disk, past the checks)
async function withLib(name) {
  await makeProject(env, { name, template: 'uart-avr' });
  await env.server.api('GET', `/api/projects/${name}`);   // (opened once: its bench as the examples' migration leaves it)
  const dir = path.join(env.server.workspace, name);
  const b = JSON.parse(fs.readFileSync(path.join(dir, BENCH_PATH), 'utf8'));
  const uno = b.parts.find((p) => p.label === 'uno');
  uno.label = 'lib';
  if (uno.firmware) uno.firmware = uno.firmware.replace(/^uno\//, 'lib/');
  for (const c of b.cables ?? []) for (const k of ['a', 'b']) c[k] = c[k].replace(/^uno\./, 'lib.');
  fs.writeFileSync(path.join(dir, BENCH_PATH), JSON.stringify(b, null, 2));
  fs.renameSync(path.join(dir, 'uno'), path.join(dir, 'lib'));
  return dir;
}

uiTest('#7426 a device named lib: renamed lib_2 as its project opens, its folder and bench with it, warned; Portuguese', E, async (page) => {
  const dir = await withLib('LibDev');
  await page.openProject('LibDev');
  await page.waitConsole(new RegExp(`^${WARN.replace(/[()[\]/.]/g, '\\$&')}$`, 'm'));
  assert.ok(fs.existsSync(path.join(dir, 'lib_2/hello.asm')) && !fs.existsSync(path.join(dir, 'lib')), 'its folder renamed');
  const b = JSON.parse(fs.readFileSync(path.join(dir, BENCH_PATH), 'utf8'));
  assert.deepEqual(b.parts.filter((p) => p.label).map((p) => [p.label, p.firmware ?? null]), [['lib_2', 'lib_2/build/hello.hex'], ['fpga', null]]);
  assert.deepEqual(b.cables.map((c) => `${c.a} ${c.b}`), ['lib_2.Serial fpga.uart']);
  assert.ok((await page.eval(() => [...document.querySelectorAll('#console-log .ln.warn, #console-log .ln')].map((l) => l.textContent))).includes(WARN));
  // in Portuguese
  await withLib('LibDevPt');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.openProject('LibDevPt');
    await page.waitConsole(new RegExp(`^${WARN_PT.replace(/[()[\]/.]/g, '\\$&')}$`, 'm'));
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
