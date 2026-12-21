// UI (#9321): a source saved in Latin-1 opened with its accents, edited and saved in Latin-1, nothing said; a character that
// Latin-1 does not have makes it UTF-8, every accent kept, the console saying so, in Portuguese too. Compared by the
// file's bytes on the disk. A drawing and a symbol in Latin-1 the same, never taken as changed by another program (#9329).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newSymbol } from '../../core/symbol-layout.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = `-- sele\xe7\xe3o
library ieee; use ieee.std_logic_1164.all;
entity top is port (a : in std_logic; y : out std_logic); end top;
architecture rtl of top is begin y <= a; end rtl;
`;
const SRC = 'xc3s250e/src/top.vhd';

uiTest('#9321 a Latin-1 source keeps its accents and its encoding when saved; UTF-8, said, with a character it does not have; Portuguese', E, async (page) => {
  const file = (name) => path.join(env.server.workspace, name, SRC);
  const save = async (name, text) => {
    await page.eval((t) => window.Silinx.active.editor.setValue(t), text);
    await page.waitFor(() => window.Silinx.active.dirty === false, [], { what: 'saved' });
    return fs.readFile(file(name));
  };
  for (const [name, lang] of [['Latin', 'en'], ['Latim', 'pt']]) {
    await makeProject(env, { name, files: { [SRC]: TOP }, top: 'top' });
    await fs.writeFile(file(name), Buffer.from(TOP, 'latin1'));
    await page.openProject(name);
    await page.eval((p) => window.SilinxApp.openFile(p), SRC);
    await page.waitFor((p) => window.Silinx.active?.id === `file:${p}`, [SRC]);
    assert.equal(await page.eval(() => window.Silinx.active.editor.getValue()), TOP);
    assert.deepEqual(await save(name, `${TOP}-- opera\xe7\xe3o\n`), Buffer.from(`${TOP}-- opera\xe7\xe3o\n`, 'latin1'));
    const said = (await page.consoleText()).split(`Project "${name}" opened`);   // (this project's lines alone)
    assert.equal(said.length, 2);
    assert.doesNotMatch(said[1], /UTF-8/);
    if (lang === 'pt') await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    assert.deepEqual(await save(name, `${TOP}-- \u2713\n`), Buffer.from(`${TOP}-- \u2713\n`, 'utf8'));
    await page.waitConsole(lang === 'pt'
      ? /top\.vhd: guardado em UTF-8 a partir de agora: estava em Latin-1, que não tem '\u2713'; os seus acentos mantêm-se\./
      : /top\.vhd: saved in UTF-8 from now on: it was in Latin-1, which does not have '\u2713'; its accents are kept\./);
  }
});

uiTest('#9321 #9329 a drawing and a symbol in Latin-1: saved with nothing asked, the accents and the encoding kept; another program\'s change still asked about', E, async (page) => {
  const { generatedFile, ...asm } = JSON.parse(await fs.readFile(new URL('../../examples/lock-circuit/src/timer.asm.json', import.meta.url), 'utf8'));
  const json = (o) => `${JSON.stringify(o, null, 2)}\n`;
  // (a symbol has no text of its own: the accent in a field that Silinx does not know, which its save leaves out)
  const files = {
    'src/a.asm.json': ['asm', json({ ...asm, description: 'Contagem at\xe9 \xe0 posi\xe7\xe3o' }), true],
    'src/top.sym.json': ['sym', json({ ...newSymbol({ name: 'top', ports: [{ name: 'a', dir: 'in', width: 1 }] }), note: 'posi\xe7\xe3o' }), false],
  };
  await makeProject(env, { name: 'LatinDrawings', start: 'circuit', files: Object.fromEntries(Object.entries(files).map(([p, [, t]]) => [p, t])) });
  const at = (p) => path.join(env.server.workspace, 'LatinDrawings', p);
  for (const [p, [, t]] of Object.entries(files)) await fs.writeFile(at(p), Buffer.from(t, 'latin1'));
  await page.openProject('LatinDrawings');
  // (another program's change not told to the page: its save alone finds it)
  await page.eval(async () => (await import('/js/project-watch.js')).stopWatching());
  const change = (id) => page.eval(async (i) => (await import('/js/app.js')).setDirty(window.SilinxApp.findDoc(i), true, { user: true }), id);
  for (const [p, [kind, , accents]] of Object.entries(files)) {
    const id = `${kind}:${p}`;
    await page.eval((x) => window.SilinxApp.openFile(x), p);
    await page.waitFor((i) => !!window.SilinxApp.findDoc(i)?.save, [id], { what: `${p}'s editor` });
    for (let k = 0; k < 2; k++) {
      await change(id);
      await page.waitFor((i) => { const d = window.SilinxApp.findDoc(i); return !!document.querySelector('.disk-change-dlg') || (!d.dirty && !d._saving && !d._diskHeld); }, [id], { what: `${p} saved` });
      assert.equal(await page.eval(() => !!document.querySelector('.disk-change-dlg')), false, `${p}: nothing asked`);
    }
    const now = await fs.readFile(at(p));
    if (accents) assert.ok(now.includes(Buffer.from('at\xe9 \xe0 posi\xe7\xe3o', 'latin1')), `${p}: still Latin-1`);
    else assert.equal(now.some((b) => b > 0x7f), false, `${p}: no accent left`);
    const theirs = Buffer.concat([now, Buffer.from('\n')]);
    await fs.writeFile(at(p), theirs);
    await change(id);
    await page.waitDialog('File Changed on Disk');
    assert.deepEqual(await fs.readFile(at(p)), theirs, `${p}: not written over`);
    await page.dialogButton('Load from Disk');
    await page.waitNoDialog();
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.doesNotMatch(await page.consoleText(), /UTF-8/);
});
