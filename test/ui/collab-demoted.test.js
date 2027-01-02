// UI: an editor made a viewer with a change on its way (#12003). Rui types, what they send held; Ana makes them a viewer; what they typed goes
// then, past the relay's new list: nobody takes it. Rui's page is loaded again: the project as Ana has it, read only, the console saying that
// what they changed last was not taken. Made an editor again, what they type reaches Ana's disk (before, nothing more of theirs did).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { waitBound } from './collab-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const F = 'xc3s250e/src/top.vhd';
const TOP = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity top is\n  port (a : in std_logic; y : out std_logic);\nend top;\n\narchitecture rtl of top is\nbegin\n  y <= not a;\nend rtl;\n';
const type = (page, s) => page.eval((t) => { const ed = window.Silinx.active.editor; ed.setCursor({ line: 0, ch: 0 }); ed.replaceSelection(t); }, s);
const open = async (page) => {
  await page.eval((f) => window.SilinxApp.openFile(f), F);
  await page.waitFor((f) => window.Silinx.active?.path === f && window.Silinx.active.editor, [F], { what: 'top.vhd open' });
};
// a participant opens a link in a page of their own
async function join(link, name) {
  const p = await env.newPage(env.server.url);
  await p.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await p.goto(`${new URL(link).origin}/?f=1${new URL(link).hash}`);
  await p.waitDialog('Follow a Shared Project');
  await p.fill('.dlg-overlay input[data-field=name]', name);
  await p.dialogButton('Follow');
  await p.waitFor(() => window.Silinx?.project?.name && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
  return p;
}
// Ana's Collaboration tab: Rui's role chosen
const choose = (page, role) => page.click(`#collab-page .collab-peer .collab-role-state[data-role="${role}"]`);
const role = async (page, to) => { await page.leftTab('collab'); await choose(page, to); };

uiTest('#12003 an editor made a viewer with a change on its way: not taken, said, their page as the project is; an editor again, what they type arrives', E, async (page) => {
  await makeProject(env, { name: 'Demoted', files: { [F]: TOP }, top: 'top' });
  await page.openProject('Demoted');
  await open(page);
  const link = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const rp = await join(link, 'Rui');
  await open(rp);
  await rp.waitFor(() => !window.Silinx.active.editor.readOnly(), [], { what: 'Rui\'s editor editable' });
  await Promise.all([waitBound(page, 'bound at Ana\'s'), waitBound(rp, 'bound at Rui\'s')]);

  await rp.eval(() => {
    const send = WebSocket.prototype.send, held = [];
    WebSocket.prototype.send = function (d) { if (held.on) held.push([this, d]); else send.call(this, d); };
    held.on = true;
    window.__free = () => { held.on = false; for (const [w, d] of held.splice(0)) send.call(w, d); };
    window.__before = true;
  });
  await type(rp, '-- too late\n');
  await new Promise((r) => setTimeout(r, 300));
  await role(page, 'viewer');
  await rp.waitConsole(/^Ana made you a viewer: you follow the project, read only\.$/m);
  await rp.eval(() => window.__free());
  await rp.waitFor(() => !window.__before && window.Silinx?.project?.name && window.Silinx.startupChecked, [], { what: 'the page loaded again, the project in it', timeout: 30000 });
  await rp.waitConsole(/^WARNING: Ana made you a viewer as you were changing the project: what you changed last was not taken\. The page was loaded again: you follow the project, read only\.$/m);
  await open(rp);
  assert.deepEqual(await rp.eval(() => [window.Silinx.active.editor.getValue(), window.Silinx.active.editor.readOnly()]), [TOP, true]);
  assert.equal(await readWs(env, 'Demoted', F), TOP);

  await role(page, 'editor');
  await rp.waitConsole(/^Ana made you an editor: you edit the project's text files and drawings with them\.$/m);
  await rp.waitFor((f) => window.Silinx.active?.path === f && window.Silinx.active.editor && !window.Silinx.active.editor.readOnly(), [F], { what: 'editable again' });
  await waitBound(rp, 'bound again');
  await type(rp, '-- in time\n');
  for (let t = Date.now(); Date.now() - t < 8000 && await readWs(env, 'Demoted', F) !== `-- in time\n${TOP}`;) await new Promise((r) => setTimeout(r, 100));
  assert.equal(await readWs(env, 'Demoted', F), `-- in time\n${TOP}`);
  assert.equal(await page.eval(() => window.Silinx.active.editor.getValue()), `-- in time\n${TOP}`);
  const warnings = async (p) => (await p.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|ERROR)/.test(l));
  const mine = await warnings(page);
  assert.equal(mine.length, 1, mine.join('\n'));
  assert.match(mine[0], /^WARNING: Project "Demoted" was changed by an editor of its shared link: /);   // (#3355)
  assert.deepEqual(await warnings(rp), ['WARNING: Ana made you a viewer as you were changing the project: what you changed last was not taken. The page was loaded again: you follow the project, read only.']);
});
