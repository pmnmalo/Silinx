// UI: the owner's page of a project shared live loaded again before what is in the shared project is on the disk (#12008): its writes
// held, as on a slow disk. What an editor typed is on the disk and on both pages once it is back, nothing said but the project untrusted;
// what the owner typed and had not saved too, said, in Portuguese; an editor's page loaded again as it typed in a document just opened
// loses nothing (#12009). The exact warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { waitBound } from './collab-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const PATH = 'xc3s250e/src/top.vhd';
const TOP = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity top is\n  port (a : in std_logic; y : out std_logic);\nend top;\n\narchitecture rtl of top is\nbegin\n  y <= not a;\nend rtl;\n';
const warnings = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|AVISO|ERROR|ERRO)/.test(l));
const type = (page, s) => page.eval((t) => { const ed = window.Silinx.active.editor; ed.setCursor({ line: 0, ch: 0 }); ed.replaceSelection(t); }, s);
const shows = (page, text, what) => page.waitFor((p, t) => window.Silinx.active?.path === p && window.Silinx.active.editor?.getValue() === t, [PATH, text], { what, timeout: 30000 });
const disk = async (project, text) => { for (let t = Date.now(); Date.now() - t < 10000 && await readWs(env, project, PATH) !== text;) await new Promise((r) => setTimeout(r, 100)); assert.equal(await readWs(env, project, PATH), text); };
// (the page's writes of the file asked for, and never sent)
const hold = (page) => page.eval(() => { const real = window.fetch; window.fetch = (url, o) => (o?.method === 'PUT' && /top\.vhd/.test(decodeURIComponent(String(url?.url ?? url))) ? new Promise(() => {}) : real(url, o)); });

async function shared(page, name) {
  await makeProject(env, { name, top: 'top', files: { [PATH]: TOP } });
  await page.openProject(name);
  await page.eval((p) => window.SilinxApp.openFile(p), PATH);
  const link = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await ep.goto(`${new URL(link).origin}/?f=1${new URL(link).hash}`);
  await ep.waitDialog('Follow a Shared Project');
  await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
  await ep.dialogButton('Follow');
  await shows(ep, TOP, 'the owner\'s file followed');
  await Promise.all([waitBound(page, 'bound at the owner\'s'), waitBound(ep, 'bound at the editor\'s')]);
  return ep;
}

uiTest('#12008 what an editor typed, not on the disk yet as the owner\'s page is loaded again, is there once it is back; #12009 the editor\'s page loaded again as it types in a document just opened', E, async (page) => {
  const ep = await shared(page, 'Unwritten');
  try {
    await hold(page);
    await type(ep, '-- by Rui\n');
    const one = `-- by Rui\n${TOP}`;
    await shows(page, one, 'the editor\'s change at the owner\'s');
    assert.equal(await readWs(env, 'Unwritten', PATH), TOP);
    await page.waitConsole(/^WARNING: Project "Unwritten" was changed by an editor of its shared link/m);
    await page.reload();
    await page.waitConsole(/^Sharing project "Unwritten" again after the page was reloaded/m, 30000);
    await disk('Unwritten', one);
    await page.eval((p) => window.SilinxApp.openFile(p), PATH);
    await shows(page, one, 'the owner\'s page');
    await ep.waitConsole(/^Ana is back: "Unwritten" as it is now\.$/m, 30000);
    await shows(ep, one, 'the editor\'s page');
    assert.deepEqual(await warnings(page), []);   // (the project untrusted before the page went, said there; untrusted still)
    assert.equal(await page.eval(() => window.Silinx.project.trusted), false);
    // the editor's page: its document opened again, typed in at once, the page loaded again
    await ep.eval(async (p) => {
      const { closeDoc } = await import('/js/app.js');
      await closeDoc(window.Silinx.active);
      await window.SilinxApp.openFile(p);
      const ed = window.Silinx.active.editor;
      ed.setCursor({ line: 0, ch: 0 });
      ed.replaceSelection('-- at once\n');
    }, PATH);
    await ep.reload();
    await ep.waitConsole(/^Editing Ana's project "Unwritten" with them again after the page was reloaded\.$/m, 30000);
    await disk('Unwritten', `-- at once\n${one}`);
    await shows(page, `-- at once\n${one}`, 'what was typed at once, at the owner\'s');
    assert.deepEqual(await warnings(ep), []);
  } finally { await ep.close(); }
});

uiTest('#12008 what the owner typed and had not saved as the page is loaded again is saved, and said, in Portuguese', E, async (page) => {
  const ep = await shared(page, 'UnwrittenPt');
  try {
    await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
    await hold(page);
    await type(page, '-- by Ana\n');
    const one = `-- by Ana\n${TOP}`;
    await shows(ep, one, 'the owner\'s change at the editor\'s');
    assert.equal(await readWs(env, 'UnwrittenPt', PATH), TOP);
    await page.reload();
    await page.waitConsole(/^xc3s250e\/src\/top\.vhd: alterado no projeto partilhado e não guardado antes de a página ser carregada de novo: guardado agora\.$/m, 30000);
    await disk('UnwrittenPt', one);
    await shows(ep, one, 'the editor\'s page');
    assert.deepEqual(await warnings(page), []);   // (the owner's own change: the project trusted still)
  } finally { await ep.close(); }
});
