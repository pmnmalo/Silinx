// UI: what the owner of a project shared live has typed and not saved yet, and what another program writes in its folder
// meanwhile (#9491): another file written, the owner's lines kept in both editors and on the disk, that file published;
// the same file written, which version to keep asked, as in a project not shared, a line an editor writes while it is
// asked kept with either answer, or said (in Portuguese too); an editor's text refused never left in the owner's editor. The exact console lines; no warnings but those asserted.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { waitBound } from './collab-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const hdl = name => `library ieee;\nuse ieee.std_logic_1164.all;\n\nentity ${name} is\n  port (a : in std_logic; y : out std_logic);\nend ${name};\n\narchitecture rtl of ${name} is\nbegin\n  y <= a;\nend rtl;\n`;
const A = 'xc3s250e/src/one.vhd', D = 'xc3s250e/src/two.vhd';
const until = async (fn, what, ms = 15000) => { for (const t = Date.now(); !(await fn());) { if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 100)); } };
const warnings = async page => (await page.consoleText()).split('\n').map(l => l.trim()).filter(l => /^(WARNING|ERROR)/.test(l) && !/^WARNING: Project "\w+" was changed by an editor/.test(l));
const type = (page, line, s) => page.eval((l, t) => { const ed = window.Silinx.active.editor; ed.setCursor({ line: l, ch: 0 }); ed.replaceSelection(t); }, line, s);
const outside = (name, f, text) => fs.writeFile(path.join(env.server.workspace, name, f), text);   // (another program's write)
const shows = (page, t, what) => page.waitFor(x => window.Silinx.active?.editor?.getValue() === x, [t], { what, timeout: 15000 });

// the project shared by Ana, followed by Rui, an editor; the file A open and bound at both
// (`maybe`: a warning Rui's page may say, by how long an undo takes)
async function shared(page, name, fn, maybe = null) {
  await makeProject(env, { name, top: 'one', files: { [A]: hdl('one'), [D]: hdl('two') } });
  await page.openProject(name);
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(n => window.Silinx?.project?.name === n && window.Silinx.startupChecked, [name], { what: 'the project open', timeout: 30000 });
    await page.eval(p => window.SilinxApp.openFile(p), A);
    await waitBound(page);
    await ep.waitFor(p => window.Silinx.active?.path === p && window.Silinx.active.liveBound, [A], { what: 'the file at Rui\'s, bound', timeout: 30000 });
    await fn(ep);
    assert.deepEqual([(await warnings(ep)).filter(l => l !== maybe), ep.errors], [[], []]);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
}
const same = async (page, ep, name, text, what) => {
  await until(async () => await readWs(env, name, A) === text, `${what}: on the disk`);
  await shows(page, text, `${what}: at Ana's`);
  await shows(ep, text, `${what}: at Rui's`);
  // (Ana's own save ended too: the disk may have had the text already, from Rui's change, before it)
  await page.waitFor(() => { const d = window.Silinx.active; return !d.dirty && !d._saving && !d._flush && !d._diskHeld; }, [], { what: `${what}: saved` });
};

uiTest('#9491 the owner of a live project types while another program writes another file: every line kept, at both and on the disk; the other file published', E, async (page) => {
  await shared(page, 'Typing', async (ep) => {
    let want = hdl('one'), k = 0;
    const line = async () => { const s = `-- line ${k++}\n`; want = s + want; await type(page, 0, s); };
    await line();
    const two = `${hdl('two')}-- written outside\n`;
    await outside('Typing', D, two);
    // (a line every 200 ms, sooner than the autosave: never saved until the other file's change was read)
    const seen = () => ep.eval(async (f, t) => { const { api } = await import('/js/api.js'); return await api.readFile(window.Silinx.project.name, f) === t; }, D, two);
    await until(async () => { await line(); await new Promise(r => setTimeout(r, 200)); return seen(); }, 'the other file\'s change at Rui\'s');
    await line();
    await same(page, ep, 'Typing', want, 'every line');
    assert.deepEqual(await warnings(page), []);
  });
});

uiTest('#9491 the same file written by another program while the owner has text not saved: asked which to keep; an editor\'s line written meanwhile kept, or said; Portuguese', E, async (page) => {
  await shared(page, 'Same', async (ep) => {
    const asked = async (typed, disk) => {
      await type(page, 0, typed);
      await outside('Same', A, disk);
      assert.equal(await page.waitDialog('File Changed on Disk'), 'File Changed on Disk');
    };
    const rui = async (n, s) => { await type(ep, n, s); await page.waitFor(t => window.Silinx.active.editor.getValue().includes(t), [s], { what: 'Rui\'s line at Ana\'s' }); };
    // Load from Disk: the other program's version, Rui's line of meanwhile in it
    const one = hdl('one');
    await asked('-- Ana 1\n', `${one}-- outside 1\n`);
    await rui(5, '  -- Rui 1\n');
    await page.dialogButton('Load from Disk');
    await page.waitNoDialog();
    const loaded = `${one.replace('  port (', '  -- Rui 1\n  port (')}-- outside 1\n`;
    await same(page, ep, 'Same', loaded, 'loaded');
    // Keep the Editor's: Ana's and Rui's
    await asked('-- Ana 2\n', `${loaded}-- outside 2\n`);
    await rui(6, '  -- Rui 2\n');
    await page.dialogButton('Keep the Editor\'s');
    await page.waitNoDialog();
    const kept = `-- Ana 2\n${loaded.replace('  -- Rui 1\n', '  -- Rui 1\n  -- Rui 2\n')}`;
    await same(page, ep, 'Same', kept, 'kept');
    // Load from Disk, Rui's line where the other program wrote: the disk's, said
    const last = kept.replace('-- Ana 2\n', '-- outside 3\n');
    await asked('-- Ana 3\n', last);
    await rui(1, '-- Rui 3\n');
    await page.dialogButton('Load from Disk');
    await page.waitNoDialog();
    await same(page, ep, 'Same', last, 'the disk\'s');
    // an editor's text that the import gate refuses, the owner's own not saved in the same file: never on the disk nor left
    // in her editor, whose autosave would write it
    await type(page, 0, '-- Ana 4\n');
    await ep.eval(() => { const ed = window.Silinx.active.editor; ed.setCursor({ line: 3, ch: 0 }); ed.replaceSelection('bad\0text\n'); });
    await page.waitConsole(/an editor's change not written: binary content \(a NUL byte\) in a text file\.$/m, { timeout: 15000 });
    await page.waitFor(() => !window.Silinx.active.editor.getValue().includes('\0'), [], { what: 'the refused text gone at Ana\'s' });
    await new Promise(r => setTimeout(r, 1500));   // (past the autosave)
    assert.equal((await readWs(env, 'Same', A)).includes('\0'), false);
    assert.equal(await ep.eval(() => window.Silinx.active.editor.getValue().includes('\0')), false);
    const said = `WARNING: ${A}: what the editors of the shared project wrote meanwhile, in the same places, is not in the version loaded from the disk.`;
    assert.deepEqual(await warnings(page), [said, `WARNING: ${A}: an editor's change not written: binary content (a NUL byte) in a text file.`]);
    const pt = await page.eval(async line => { const m = await import('/js/i18n.js'); await m.lateDictionaries; m.setLanguage('pt'); const r = m.t(line); m.setLanguage('en'); return r; }, said.replace('WARNING: ', ''));
    assert.equal(pt, `${A}: o que os editores do projeto partilhado escreveram entretanto, nos mesmos sítios, não está na versão carregada do disco.`);
  }, `WARNING: Follow a shared project: ${A}: not shown: binary content (a NUL byte) in a text file.`);
});

// the owner's reads of A that have `mark` in them held until end() (a slow disk or line)
const hold = (page, mark) => page.eval((p, m) => {
  const was = window.fetch;
  let end, got = false;
  const ended = new Promise(r => { end = r; });
  window.__read = { got: () => got, end: () => { window.fetch = was; end(); } };
  window.fetch = async (u, o) => {
    const r = await was(u, o);
    if ((o?.method || 'GET') === 'GET' && String(u?.url ?? u).includes(`/file?path=${encodeURIComponent(p)}`) && (await r.clone().text()).includes(m)) { got = true; await ended; }
    return r;
  };
}, A, mark);

uiTest('#9516 an editor\'s line that comes while the owner\'s page reads what another program wrote in the same file: both kept, in the documents and on the disk, nothing asked', E, async (page) => {
  await shared(page, 'Pulled', async (ep) => {
    let want = hdl('one');
    for (const n of [1, 2]) {
      await hold(page, `-- pulled ${n}`);
      await outside('Pulled', A, `${want}-- pulled ${n}\n`);
      await page.waitFor(() => window.__read.got(), [], { what: 'the file read again', timeout: 30000 });
      await type(ep, 5, `  -- Rui ${n}\n`);
      await page.waitFor(t => window.Silinx.active.editor.getValue().includes(t), [`-- Rui ${n}`], { what: 'Rui\'s line at Ana\'s' });
      await page.eval(() => window.__read.end());
      const lines = want.split('\n');
      lines.splice(5, 0, `  -- Rui ${n}`);
      want = `${lines.join('\n')}-- pulled ${n}\n`;
      await same(page, ep, 'Pulled', want, `both (${n})`);
      assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false, 'nothing asked: Ana typed nothing');
    }
    assert.deepEqual(await warnings(page), []);
    // both in the same line: the owner asked, the other program's text on the disk until the answer; then the same everywhere
    for (const answer of ['Load from Disk', 'Keep the Editor\'s']) {
      const theirs = `-- pulled 3\n${want}`, mine = `-- Rui 3\n${want}`;
      await hold(page, '-- pulled 3');
      await outside('Pulled', A, theirs);
      await page.waitFor(() => window.__read.got(), [], { what: 'the file read again', timeout: 30000 });
      await type(ep, 0, '-- Rui 3\n');
      await page.waitFor(() => window.Silinx.active.editor.getValue().includes('-- Rui 3'), [], { what: 'Rui\'s line at Ana\'s' });
      await page.eval(() => window.__read.end());
      assert.equal(await page.waitDialog('File Changed on Disk'), 'File Changed on Disk');
      assert.equal(await readWs(env, 'Pulled', A), theirs);
      await page.dialogButton(answer);
      await page.waitNoDialog();
      await same(page, ep, 'Pulled', answer === 'Load from Disk' ? theirs : mine, answer);
      await outside('Pulled', A, want);
      await same(page, ep, 'Pulled', want, 'as before');
      // (the sharing's own read of the disk for it ended: one still going would take the next text in, and leave nothing to ask)
      await page.eval(async () => (await import('/js/collab-state.js')).collab.settled());
    }
    assert.deepEqual(await warnings(page), [`WARNING: ${A}: what the editors of the shared project wrote meanwhile, in the same places, is not in the version loaded from the disk.`]);
  });
});
