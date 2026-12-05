// UI: a project of a newer Silinx version (#7190, core/doc-format.js newerProject, web/js/newer-project.js): opened
// read-only. The console's warning says why, once; every editor (the HDL and constraints text, the schematic, the state
// diagram, the ASM chart, the circuit) opens read-only with its notice, "Read-only, a project of a newer Silinx", at the
// right end of its toolbar; nothing of it is written (its silinx.json and files as they were, no bench made, no drawing's
// HDL written again); in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { PROJECT_VERSION } from '../../core/doc-format.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NEWER = PROJECT_VERSION + 1;
const FILES = ['basys2/src/top.vhd', 'basys2/constraints/lock.ucf', 'basys2/src/control.sch.json', 'basys2/src/lock.fsm.json', 'basys2/src/timer.asm.json', 'basys2/src/sync.circ.json'];
const logText = (page) => page.eval(() => document.getElementById('console-log').textContent);

// the project's files on the disk (silinx.json's text among them), but .silinx/'s
function disk(name) {
  const dir = path.join(env.server.workspace, name), out = {};
  for (const f of fs.readdirSync(dir, { recursive: true }).map((x) => String(x).split(path.sep).join('/'))) {
    if (!f.startsWith('.silinx') && fs.statSync(path.join(dir, f)).isFile()) out[f] = fs.readFileSync(path.join(dir, f), 'utf8');
  }
  return out;
}
// the document in front: its read-only notices' text and tip, a text editor's read-only state
const docState = (page) => page.eval(() => {
  const doc = document.querySelector('.doc:not([hidden])');
  const notices = [...doc.querySelectorAll('.gen-banner.read-only')].filter((b) => b.getClientRects().length).map((b) => [b.textContent, b.title]);
  return { notices, textRo: window.Silinx.active?.editor?.readOnly?.() ?? null };
});
async function open(page, f) {
  await page.eval((p) => window.SilinxApp.openFile(p), f);
  await page.waitFor((p) => window.Silinx.active?.path === p && document.querySelector('.doc:not([hidden]) .gen-banner.read-only'), [f], { what: f });
}
async function newerProject(name) {
  await makeProject(env, { name, template: 'lock-fpga' });
  const file = path.join(env.server.workspace, name, 'silinx.json');
  fs.writeFileSync(file, `${JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), version: NEWER, future: true }, null, 2)}\n`);
  return disk(name);
}

uiTest('#7190 a project of a newer Silinx: said once, every editor read-only with its notice, nothing written', E, async (page) => {
  const was = await newerProject('NewerRo');
  await page.openProject('NewerRo');
  await page.waitFor(() => /a project of a newer Silinx version/.test(document.getElementById('console-log').textContent));
  const log = await logText(page);
  assert.ok(log.includes(`WARNING: a project of a newer Silinx version (its format ${NEWER}; this one reads up to ${PROJECT_VERSION}): opened read-only, nothing of it written here: update Silinx to change it`), log);
  assert.equal((log.match(/a project of a newer Silinx version/g) || []).length, 1, 'said once');
  for (const f of FILES) {
    await open(page, f);
    assert.deepEqual(await docState(page), { notices: [['Read-only, a project of a newer Silinx', 'Update Silinx to change it']], textRo: /\.(vhd|ucf)$/.test(f) ? true : null }, f);
  }
  assert.deepEqual(await page.eval(() => window.Silinx.docs.filter((d) => d.dirty).map((d) => d.path)), []);
  await page.eval(() => window.SilinxApp.saveAll());
  assert.deepEqual(disk('NewerRo'), was, 'nothing written: its silinx.json, its files, no bench');
});

uiTest('#7190 a project of a newer Silinx: its notice and warning in Portuguese', E, async (page) => {
  await newerProject('NewerRoPt');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.openProject('NewerRoPt');
    await page.waitFor(() => /um projeto de uma versão mais recente do Silinx/.test(document.getElementById('console-log').textContent));
    assert.ok((await logText(page)).includes(`um projeto de uma versão mais recente do Silinx (o seu formato ${NEWER}; este lê até ao ${PROJECT_VERSION}): aberto só de leitura, nada dele escrito aqui: atualize o Silinx para o alterar`));
    for (const f of ['basys2/src/top.vhd', 'basys2/src/lock.fsm.json']) {
      await open(page, f);
      await page.waitFor(() => document.querySelector('.doc:not([hidden]) [data-newer-project-notice]')?.textContent === 'Só de leitura, um projeto de um Silinx mais recente', [], { what: f });
      assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) [data-newer-project-notice]').title), 'Atualize o Silinx para o alterar', f);
    }
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
