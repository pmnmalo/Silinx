// UI (#7923): Files ▸ bench.circ.json ▸ Remove ▸ Remove and Delete File on a single device's project: refused, said in the console (its
// board, device and settings are on its bench's part), the file and the board kept; in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const onDisk = (pj, f) => fs.access(path.join(env.server.workspace, pj, f)).then(() => true, () => false);
async function fileMenu(page, file, item) {
  const i = await page.waitFor((f) => { const k = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.dataset.file === f); return k >= 0 ? k + 1 : 0; }, [file], { what: file }).then((k) => k - 1);
  await page.rightClick('#files-page tr', { index: i });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: item });
}

for (const [lang, T] of [['en', { del: 'Remove', dlg: 'Remove Source', ok: 'Remove and Delete File', line: 'cannot delete bench.circ.json: bench.circ.json holds the project\'s device (its board, device and settings): not deleted; take the device off the bench first' }],
  ['pt', { del: 'Remover', dlg: 'Remover Fonte', ok: 'Remover e Apagar Ficheiro', line: 'não foi possível apagar bench.circ.json: bench.circ.json tem o dispositivo do projeto (a sua placa, dispositivo e definições): não apagado; retire primeiro o dispositivo da bancada' }]]) {
  uiTest(`#7923 Files: a single device's bench.circ.json not deleted, said; its board kept (${lang})`, E, async (page) => {
    const name = `BenchDel${lang}`;
    await makeProject(env, { name, board: 'basys2' });
    await page.openProject(name);
    if (lang === 'pt') await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.leftTab('files');
    await fileMenu(page, 'bench.circ.json', T.del);
    await page.waitDialog(T.dlg);
    await page.dialogButton(T.ok);
    await page.waitNoDialog();
    await page.waitFor((l) => window.__console().split('\n').some((x) => /^\S+: /.test(x) && x.endsWith(`: ${l}`)), [T.line], { what: 'the refusal said' });
    assert.ok(await onDisk(name, 'bench.circ.json'));
    assert.equal((await env.server.api('GET', `/api/projects/${name}`)).board, 'basys2');
    assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  }, { timeout: 90000 });
}
