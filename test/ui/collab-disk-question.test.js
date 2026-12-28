// UI: File Changed on Disk in a project shared live (#11393): never asked for what the live sharing itself wrote (an
// editor's change written while the owner's save reads the file), asked for another program's change at the same moment, a
// text the sharing wrote before put back by it among them; Load from Disk loads the file as it is when it is answered, for the owner and the editors. And a file
// read before a save of the page's own that ended meanwhile is never put over what it wrote, in a project not shared
// (#11392). The exact warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { waitBound } from './collab-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const P = 'xc3s250e/src/top.vhd';
const TOP = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity top is\n  port (a : in std_logic; y : out std_logic);\nend top;\n\narchitecture rtl of top is\nbegin\n  y <= not a;\nend rtl;\n';
const END = TOP.split('\n').length - 1;
const TITLE = 'File Changed on Disk';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 20000) => { for (const t = Date.now(); !(await fn());) { if (Date.now() - t > ms) assert.fail(`timed out: ${what}`); await pause(50); } };
const type = (pg, line, s) => pg.eval((l, t) => { const ed = window.Silinx.active.editor; ed.setCursor({ line: l, ch: 0 }); ed.replaceSelection(t); }, line, s);
const has = (pg, s, what) => pg.waitFor((t) => window.Silinx.active.editor.getValue().includes(t), [s], { what });
const asked = (pg) => pg.eval(() => !!document.querySelector('.dlg-overlay'));
const warnings = async (pg) => (await pg.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|ERROR)/.test(l) && !/^WARNING: Project "\w+" was changed by an editor/.test(l));

// the project shared by Ana, followed by Rui, an editor; the file open and bound at both
async function shared(page, name, fn) {
  await makeProject(env, { name, top: 'top', files: { [P]: TOP } });
  await page.openProject(name);
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor((n) => window.Silinx?.project?.name === n && window.Silinx.startupChecked, [name], { what: 'the project open', timeout: 30000 });
    await page.eval((p) => window.SilinxApp.openFile(p), P);
    await waitBound(page);
    await ep.waitFor((p) => window.Silinx.active?.path === p && window.Silinx.active.liveBound, [P], { what: 'the file at Rui\'s, bound', timeout: 30000 });
    await fn(ep);
    assert.deepEqual([await warnings(page), await warnings(ep), ep.errors], [[], [], []]);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
}
const same = async (page, ep, name, text, what) => {
  await until(async () => await readWs(env, name, P) === text, `${what}: on the disk`);
  for (const pg of [page, ep]) await pg.waitFor((x) => window.Silinx.active?.editor?.getValue() === x, [text], { what, timeout: 15000 });
  await page.waitFor(() => { const d = window.Silinx.active; return !d.dirty && !d._saving && !d._flush && !d._diskHeld; }, [], { what: `${what}: saved` });
};

// Ana's next save: its read of the file sent when __save.read() is called, its answer given at __save.answer() (slow lines)
const holdSave = (page) => page.eval((p) => {
  const was = window.fetch, gate = () => { let open; const g = new Promise((r) => { open = r; }); return { g, open }; };
  const send = gate(), back = gate(), w = window.__save = { begun: false, got: false, read: send.open, answer: () => { window.fetch = was; back.open(); } };
  window.fetch = async (u, o) => {
    if (w.begun || !window.Silinx.active._saving || (o?.method || 'GET') !== 'GET' || !String(u?.url ?? u).includes(`/file?path=${encodeURIComponent(p)}`)) return was(u, o);
    w.begun = true;
    await send.g;
    const r = await was(u, o), text = await r.clone().text();
    w.got = true;
    await back.g;
    return new Response(text, { status: r.status, headers: r.headers });
  };
}, P);

uiTest('#11393 the owner\'s save reads the file between two editor\'s lines the sharing writes: nothing asked, every line kept; another program\'s change at that moment is asked about', E, async (page) => {
  await shared(page, 'Needless', async (ep) => {
    let want = TOP;
    for (const other of [false, true]) {
      const k = other ? 2 : 1, end = want.split('\n').length - 1;
      await holdSave(page);
      await type(page, 0, `-- Ana ${k}\n`);
      await page.waitFor(() => window.__save.begun, [], { what: 'Ana\'s save' });
      await type(ep, end + 1, `-- Rui ${k}a\n`);
      const first = `-- Ana ${k}\n${want}-- Rui ${k}a\n`;
      await until(async () => await readWs(env, 'Needless', P) === first, 'Rui\'s first line on the disk');
      await page.eval(() => window.__save.read());
      await page.waitFor(() => window.__save.got, [], { what: 'the file read' });
      if (!other) {
        want = `${first}-- Rui ${k}b\n`;
        await type(ep, end + 2, `-- Rui ${k}b\n`);
        await until(async () => await readWs(env, 'Needless', P) === want, 'Rui\'s second line on the disk');
        await pause(300);   // (its answer at Ana's)
        await page.eval(() => window.__save.answer());
        await page.waitFor(() => !window.Silinx.active._saving, [], { what: 'the save\'s end' });
        await type(page, 0, '-- Ana goes on\n');
        want = `-- Ana goes on\n${want}`;
        await pause(3000);   // (past the 1.5 s a change found by a save waits to be told)
        assert.equal(await asked(page), false, 'nothing asked');
        await same(page, ep, 'Needless', want, 'every line');
        assert.doesNotMatch(await page.consoleText(), /Changed outside Silinx/);
      } else {
        // (in the place of Ana's line: nothing merges the two)
        const theirs = first.replace('-- Ana 2\n', '-- outside\n');
        await type(page, 0, '-- Ana 3\n');
        await writeWs(env, 'Needless', P, theirs);
        await page.eval(() => window.__save.answer());
        assert.equal(await page.waitDialog(TITLE), TITLE);
        assert.equal(await readWs(env, 'Needless', P), theirs, 'not written over');
        await page.dialogButton('Load from Disk');
        await page.waitNoDialog();
        await same(page, ep, 'Needless', theirs, 'the other program\'s');
      }
    }
  });
});

uiTest('#11393 the sharing saves the owner\'s text while a change told reads the file: the document, clean by then, is not reloaded with the text from before; every line kept, nothing asked', E, async (page) => {
  await shared(page, 'Silent', async (ep) => {
    // the sharing's read for Rui's line held; Ana types, and a change is told, its read of the file (without either line)
    // held too; then the sharing writes both lines, and that read is answered
    await page.eval((p) => {
      const d = window.Silinx.active, was = window.fetch, gate = () => { let open; const g = new Promise((r) => { open = r; }); return { g, open }; };
      const gates = [gate(), gate()], w = window.__silent = { reads: 0, saving: null, told: false, lost: [] };
      const isFile = (u) => String(u?.url ?? u).includes(`/file?path=${encodeURIComponent(p)}`);
      const tell = async () => {
        const { applyChanges } = await import('/js/project-watch.js');
        d.editor.setCursor({ line: 0, ch: 0 });
        d.editor.replaceSelection('-- Ana\n');
        clearTimeout(d._autosave);   // (the sharing's write is what saves it)
        const shown = applyChanges({ project: window.Silinx.project.name, changes: [{ path: p, kind: 'changed' }] });
        while (w.reads < 2) await new Promise((r) => setTimeout(r, 10));
        gates[0].open();
        while (d.dirty) await new Promise((r) => setTimeout(r, 10));
        w.saving = !!d._saving;
        // (the shared text from here on, everyone's: whether a line leaves it, also for a moment)
        const doc = (await import('/js/collab-state.js')).collab.session.doc, look = () => {
          const t = doc.getMap('files').get(p).toString();
          for (const l of ['-- Ana', '-- Rui']) if (!t.includes(l) && !w.lost.includes(l)) w.lost.push(l);
        };
        look();
        doc.on('update', look);
        gates[1].open();
        await shown;
        window.fetch = was;
        w.told = true;
      };
      window.fetch = async (u, o) => {
        const r = await was(u, o);
        if (!isFile(u) || (o?.method || 'GET') !== 'GET' || w.reads >= 2) return r;
        const text = await r.clone().text(), g = gates[w.reads++];
        if (w.reads === 1) tell();
        await g.g;
        return new Response(text, { status: r.status, headers: r.headers });
      };
    }, P);
    await type(ep, END, '-- Rui\n');
    await page.waitFor(() => window.__silent.told, [], { what: 'the change shown' });
    assert.equal(await page.eval(() => window.__silent.saving), false, 'saved by the sharing, not by the owner\'s own save');
    assert.deepEqual(await page.eval(() => window.__silent.lost), [], 'no line taken out of the shared text');
    assert.equal(await page.eval(() => window.Silinx.active.editor.getValue()), `-- Ana\n${TOP}-- Rui\n`);
    assert.equal(await asked(page), false);
    await same(page, ep, 'Silent', `-- Ana\n${TOP}-- Rui\n`, 'both lines');
    assert.doesNotMatch(await page.consoleText(), /reloaded: changed/);
  });
});

uiTest('#11393 a text the sharing wrote, changed by another program, then put back by it: another program\'s change, asked about and not written over', E, async (page) => {
  await shared(page, 'Back', async (ep) => {
    const wrote = `${TOP}-- Rui\n`, theirs = `${TOP}-- outside\n`;
    await type(ep, END, '-- Rui\n');
    await same(page, ep, 'Back', wrote, 'Rui\'s line');
    await writeWs(env, 'Back', P, theirs);
    await same(page, ep, 'Back', theirs, 'the other program\'s');
    for (const answer of ['Load from Disk', 'Keep the Editor\'s']) {
      await type(page, 0, '-- Ana\n');
      await writeWs(env, 'Back', P, wrote);
      assert.equal(await page.waitDialog(TITLE), TITLE);
      assert.equal(await readWs(env, 'Back', P), wrote, 'not written over');
      await page.dialogButton(answer);
      await page.waitNoDialog();
      await same(page, ep, 'Back', answer === 'Load from Disk' ? wrote : `-- Ana\n${theirs}`, answer);
      await writeWs(env, 'Back', P, theirs);
      await same(page, ep, 'Back', theirs, 'the other program\'s again');
    }
  });
});

uiTest('#11403 another program writes the file again, the sharing\'s own read takes it in, and an editor types: both lines kept, for everyone and on the disk, nothing asked', E, async (page) => {
  await shared(page, 'Order', async (ep) => {
    let want = TOP;
    for (const n of [1, 2, 3]) {
      const theirs = `-- outside ${n}\n${want}`;
      await writeWs(env, 'Order', P, theirs);
      await page.eval(async () => (await import('/js/collab-state.js')).collab.settled());   // (its read of the disk)
      await has(ep, `-- outside ${n}\n`, 'the other program\'s line at Rui\'s');
      await type(ep, 0, `-- Rui ${n}\n`);
      want = `-- Rui ${n}\n${theirs}`;
      await same(page, ep, 'Order', want, `both lines (${n})`);
      // (told or not: the page's own write of Rui's line, made meanwhile, may be all that the server's watch sees)
      await new Promise((r) => setTimeout(r, 1500));
      await same(page, ep, 'Order', want, `both lines still (${n})`);
      assert.equal(await asked(page), false, 'nothing asked');
    }
  });
});

uiTest('#11393 Load from Disk loads the file as it is at the answer, at the owner\'s and the editor\'s: a line written while the question is open is not lost', E, async (page) => {
  await shared(page, 'Answer', async (ep) => {
    // (its events not listened to, as with the stream broken: what is loaded is the answer's own read)
    await page.eval(async () => (await import('/js/project-watch.js')).stopWatching());
    await writeWs(env, 'Answer', P, `-- outside\n${TOP}`);
    await type(page, 0, '-- Ana\n');
    assert.equal(await page.waitDialog(TITLE), TITLE);
    const now = `-- outside\n${TOP}-- written meanwhile\n`;
    await writeWs(env, 'Answer', P, now);
    await type(ep, 5, '  -- Rui\n');   // (a line of Rui's too, not on the disk yet)
    await has(page, '  -- Rui\n', 'Rui\'s line at Ana\'s');
    await page.dialogButton('Load from Disk');
    await page.waitNoDialog();
    await until(async () => (await readWs(env, 'Answer', P)).includes('  -- Rui\n'), 'Rui\'s line on the disk');
    const disk = await readWs(env, 'Answer', P);
    assert.equal(disk.replace('  -- Rui\n', ''), now);
    await same(page, ep, 'Answer', disk, 'the disk\'s, with Rui\'s line');
    assert.equal(await asked(page), false);
  });
});

uiTest('#11393 an editor\'s line that is on the disk too by the time Load from Disk is answered: in the text once, for everyone', E, async (page) => {
  await shared(page, 'Once', async (ep) => {
    const line = '  -- Rui\n', at = TOP.replace('  port (', `${line}  port (`);
    await page.eval(async () => (await import('/js/project-watch.js')).stopWatching());
    await writeWs(env, 'Once', P, `-- outside\n${TOP}`);
    await type(page, 0, '-- Ana\n');
    assert.equal(await page.waitDialog(TITLE), TITLE);
    await type(ep, 5, line);
    await has(page, line, 'Rui\'s line at Ana\'s');
    const disk = `-- outside\n${at}`;
    await writeWs(env, 'Once', P, disk);
    await page.dialogButton('Load from Disk');
    await page.waitNoDialog();
    await same(page, ep, 'Once', disk, 'the disk\'s, Rui\'s line once');
    assert.equal(await asked(page), false);
  });
});

uiTest('#11392 a project not shared: the file read, for a change told, before the page\'s own save wrote it: the line just typed kept, in the editor and on the disk, nothing asked', E, async (page) => {
  await makeProject(env, { name: 'Plain', top: 'top', files: { [P]: TOP } });
  await page.openProject('Plain');
  await page.eval((p) => window.SilinxApp.openFile(p), P);
  await page.waitFor(() => !!window.Silinx.active?.editor, [], { what: 'the editor' });
  await page.eval(async (p) => {
    const { applyChanges } = await import('/js/project-watch.js');
    const d = window.Silinx.active, was = window.fetch, isFile = (u) => String(u?.url ?? u).includes(`/file?path=${encodeURIComponent(p)}`);
    let read, end, reload, reads = 0;
    const got = new Promise((r) => { read = r; }), ended = new Promise((r) => { end = r; });
    window.__reloaded = false;
    window.fetch = async (u, o) => {
      const put = isFile(u) && o?.method === 'PUT';
      if (put && !reload) { reload = applyChanges({ project: 'Plain', changes: [{ path: p, kind: 'changed' }] }); await got; }
      const r = await was(u, o);
      if (reload && isFile(u) && !put && reads++ === 0) { read(); await ended; }   // (read before the save wrote, answered after its end)
      return r;
    };
    d.editor.setCursor({ line: 0, ch: 0 });
    d.editor.replaceSelection('-- mine\n');
    const saved = async () => { while (!reload || d._saving || d.dirty) await new Promise((r) => setTimeout(r, 20)); };
    saved().then(async () => { end(); await reload; window.fetch = was; window.__reloaded = true; });
  }, P);
  await page.waitFor(() => window.__reloaded, [], { what: 'the change shown' });
  assert.equal(await page.eval(() => window.Silinx.active.editor.getValue()), `-- mine\n${TOP}`);
  assert.equal(await readWs(env, 'Plain', P), `-- mine\n${TOP}`);
  assert.equal(await asked(page), false);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#11403 a text the page wrote, changed by another program and loaded, then put back by it: another program\'s change, asked about and not written over', E, async (page) => {
  await makeProject(env, { name: 'PutBack', top: 'top', files: { [P]: TOP } });
  await page.openProject('PutBack');
  // (its events not listened to: the save finds each change)
  await page.eval(async () => (await import('/js/project-watch.js')).stopWatching());
  await page.eval((p) => window.SilinxApp.openFile(p), P);
  await page.waitFor(() => !!window.Silinx.active?.editor, [], { what: 'the editor' });
  const mine = `-- mine\n${TOP}`, theirs = `-- theirs\n${TOP}`;
  await type(page, 0, '-- mine\n');
  await until(async () => await readWs(env, 'PutBack', P) === mine, 'the page\'s text on the disk');
  await writeWs(env, 'PutBack', P, theirs);
  await type(page, 0, '-- more\n');
  assert.equal(await page.waitDialog(TITLE), TITLE);
  await page.dialogButton('Load from Disk');
  await page.waitNoDialog();
  await page.waitFor((t) => { const d = window.Silinx.active; return d.editor.getValue() === t && !d.dirty && !d._diskHeld; }, [theirs], { what: 'the other program\'s text' });
  await writeWs(env, 'PutBack', P, mine);
  await type(page, 0, '-- again\n');
  assert.equal(await page.waitDialog(TITLE), TITLE);
  assert.equal(await readWs(env, 'PutBack', P), mine, 'not written over');
  await page.dialogButton('Load from Disk');
  await page.waitNoDialog();
  await page.waitFor((t) => window.Silinx.active.editor.getValue() === t, [mine], { what: 'the text put back' });
  assert.deepEqual(await warnings(page), []);
});
