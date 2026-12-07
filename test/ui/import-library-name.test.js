// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#7732): Import Source (Add Source's Import Files) of a file declaring a Library module's name: refused, an ERROR naming
// the Library module (#7428's takenMessage), the file not written; another name imported. In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const MOD = (n) => `module ${n}(input clk, input i, output reg o); always @(posedge clk) o <= i; endmodule\n`;
// the files `files` ([name, text]) imported as Add Source's Import Files does
const imp = (page, files) => page.eval(async (fs) => (await import('/js/wizards.js')).importSources(fs.map(([n, t]) => new File([t], n))), files);
const errors = async (page) => (await page.consoleText()).split('\n').filter((l) => /^ERROR\b/.test(l));

uiTest('#7732 Import Source of a file declaring a Library module\'s name: refused with an ERROR, nothing written; another name imported; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ImpLib', template: 'pong-fpga' });
  await env.server.api('POST', '/api/projects/ImpLib/rename', { from: 'basys2/src/debounce.v', to: 'lib/debounce.v' });
  await page.openProject('ImpLib');
  await page.waitFor(() => (window.Silinx.modules || []).some((m) => m.file === 'lib/debounce.v'), [], { what: 'the Library\'s debounce', timeout: 30000 });
  await imp(page, [['db.v', MOD('debounce')]]);
  await page.waitConsole(/^ERROR: .*db\.v: not imported: 'debounce' is a Library module/m);
  assert.deepEqual(await errors(page), ["ERROR: Add Source: db.v: not imported: 'debounce' is a Library module (lib/debounce.v): a device's or the bench's module cannot have its name. Choose another name."]);
  assert.ok(!fs.existsSync(`${env.server.workspace}/ImpLib/basys2/src/db.v`));
  // (another name: imported)
  await imp(page, [['db2.v', MOD('debounce2')]]);
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'basys2/src/db2.v'), [], { what: 'db2.v imported' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await imp(page, [['db3.v', MOD('debounce')]]);
    await page.waitConsole(/^ERROR: .*db3\.v: não importado: 'debounce' é um módulo da Biblioteca/m);   // (its level's word kept)
    assert.equal((await errors(page)).at(-1), "ERROR: Adicionar Fonte: db3.v: não importado: 'debounce' é um módulo da Biblioteca (lib/debounce.v): um módulo de um dispositivo ou da bancada não pode ter o seu nome. Escolha outro nome.");
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.ok(!fs.existsSync(`${env.server.workspace}/ImpLib/basys2/src/db3.v`));
});
