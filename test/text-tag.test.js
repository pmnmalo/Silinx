// A file's revision as a writer read it (#5915, core/text-tag.js): its text's tag, the same for the same text and
// another for another; a write with that tag as its precondition (If-Match) written over the text read only, else
// refused (412) with the text now's tag, in the exact words, by the local server (writeFile and its route) and the
// browser edition's stores; no precondition, written as before; the MCP's edit_system still writes its System.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { textTag, changedMeanwhile, changedUnder, ownTexts, readSettled, saveOver } from '../core/text-tag.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { scratchEnv, startApp } from './server-helpers.js';

const SAID = "'s.sys.json' was changed meanwhile (by another window, tab or tool): not written over; reopen it to see that change, or save again to keep yours";

test('textTag: the same text the same tag, another text another; none for no text', () => {
  assert.match(textTag(''), /^t-[0-9a-f]{16}$/);
  assert.equal(textTag('{"a":1}\n'), textTag('{"a":1}\n'));
  const seen = new Set(['', 'a', 'b', 'ab', 'ba', '{"a":1}', '{"a":2}', '{"a":1} ', 'é', 'é', 'x'.repeat(1e5), `${'x'.repeat(1e5)}y`].map(textTag));
  assert.equal(seen.size, 12, 'each its own');
  assert.equal(textTag(null), null);
  assert.equal(textTag(undefined), null);
});

test('changedMeanwhile: no precondition or the same text, none; another text, or none now, said', () => {
  assert.equal(changedMeanwhile('s.sys.json', 'a', null), null);
  assert.equal(changedMeanwhile('s.sys.json', 'a', textTag('a')), null);
  assert.equal(changedMeanwhile('s.sys.json', 'b', textTag('a')), SAID);
  assert.equal(changedMeanwhile('s.sys.json', null, textTag('a')), SAID, 'removed meanwhile');
});

let tmp, P;
before(async () => { tmp = await scratchEnv('silinx-text-tag-'); P = await import('../server/projects.js'); });
after(() => fs.rm(tmp, { recursive: true, force: true }));

test('#5915 the local server: written over the text read only; else 412, the file kept, the tag now given; its route\'s If-Match', async () => {
  await P.createProject({ name: 'Tag' });
  await P.writeFile('Tag', 's.sys.json', 'one');
  await P.writeFile('Tag', 's.sys.json', 'two', { ifMatch: textTag('one') });
  await assert.rejects(P.writeFile('Tag', 's.sys.json', 'three', { ifMatch: textTag('one') }), e => e.status === 412 && e.message === SAID && e.tag === textTag('two'));
  assert.equal(await P.readFile('Tag', 's.sys.json'), 'two', 'kept');
  await P.writeFile('Tag', 's.sys.json', 'four');   // (no precondition: as before)
  const app = await startApp();
  try {
    const url = `/projects/Tag/file?path=${encodeURIComponent('s.sys.json')}`;
    let r = await app.call('PUT', url, 'five', { 'If-Match': textTag('four') });
    assert.deepEqual([r.status, r.body], [200, { ok: true, tag: textTag('five') }]);
    r = await app.call('PUT', url, 'six', { 'If-Match': textTag('four') });
    assert.deepEqual([r.status, r.body], [412, { error: SAID, tag: textTag('five') }]);
    assert.equal(await fs.readFile(path.join(P.projectDir('Tag'), 's.sys.json'), 'utf8'), 'five');
  } finally { await app.close(); }
});

test('#9328 the local server, its files read as a page reads them: a byte order mark, CRLF or another encoding is no other writer\'s change; the tag of bytes written is the one of their text as read', async () => {
  await P.createProject({ name: 'Bom' });
  const app = await startApp();
  try {
    const url = '/projects/Bom/file?path=src%2Fa.vhd', at = path.join(P.projectDir('Bom'), 'src', 'a.vhd');
    // (a page's read: what the server answers, decoded as fetch's text(), its byte order mark left out; one in Latin-1 with
    // its accents, #9321)
    const read = async () => new TextDecoder().decode(new TextEncoder().encode(await P.readFile('Bom', 'src/a.vhd')));
    const own = ownTexts();
    const write = async (t, { ifMatch }) => {
      const r = await app.call('PUT', url, t, ifMatch ? { 'If-Match': ifMatch } : {});
      if (r.status !== 200) throw Object.assign(new Error(r.body.error), { status: r.status });
      own.note('Bom', 'src/a.vhd', r.body);
    };
    for (const bytes of [Buffer.from('\ufeff-- a\n'), Buffer.from('\ufeff-- a\r\n'), Buffer.from('-- caf\xe9\n', 'latin1')]) {
      await fs.mkdir(path.dirname(at), { recursive: true });
      await fs.writeFile(at, bytes);
      const had = (await read()).replace(/\r\n/g, '\n');
      assert.equal(await saveOver({ read, write, had, text: '-- mine\n' }), null, JSON.stringify(bytes.toString('latin1')));
      assert.equal(await read(), '-- mine\n');
      // (the page's own write of these bytes, an Undo's: known as its own)
      const put = await app.call('PUT', `${url}&bytes=1`, new Uint8Array(bytes), { 'content-type': 'application/octet-stream' });
      assert.deepEqual([put.status, Buffer.compare(await fs.readFile(at), bytes)], [200, 0]);
      own.note('Bom', 'src/a.vhd', put.body);
      assert.equal(changedUnder(await read(), { had: 'x', text: 'y', own: own.of('Bom', 'src/a.vhd') }), false, 'its own bytes');
      // another writer's still found
      await fs.writeFile(at, '\ufeff-- theirs\n');
      assert.equal(await saveOver({ read, write, had, text: '-- mine\n' }), 'changed');
      assert.equal(await fs.readFile(at, 'utf8'), '\ufeff-- theirs\n');
    }
    // (#9321: a Latin-1 file edited: no other writer's change, its bytes in Latin-1; one accent changed by another found)
    await fs.writeFile(at, Buffer.from('-- caf\xe9\n', 'latin1'));
    assert.equal(await saveOver({ read, write, had: '-- caf\xe9\n', text: '-- caf\xe9s\n' }), null);
    assert.deepEqual(await fs.readFile(at), Buffer.from('-- caf\xe9s\n', 'latin1'));
    await fs.writeFile(at, Buffer.from('-- caf\xe8s\n', 'latin1'));
    assert.equal(await saveOver({ read, write, had: '-- caf\xe9s\n', text: '-- mine\n' }), 'changed');
    assert.deepEqual(await fs.readFile(at), Buffer.from('-- caf\xe8s\n', 'latin1'));
  } finally { await app.close(); }
});

test('#5915 the browser edition\'s stores: the same precondition, refusal and tag', async () => {
  for (const store of [browserStore(memStorage()), folderStore(fakeDirectory('Silinx-projects'))]) {
    const ops = projectOps(() => store, {});
    await ops.create({ name: 'Tag', template: 'empty' });
    await ops.writeFile('Tag', 's.sys.json', 'one');
    assert.deepEqual(await ops.writeFile('Tag', 's.sys.json', 'two', { ifMatch: textTag('one') }), { ok: true, tag: textTag('two') });
    await assert.rejects(ops.writeFile('Tag', 's.sys.json', 'three', { ifMatch: textTag('one') }), e => e.status === 412 && e.message === SAID && e.tag === textTag('two'));
    assert.equal(await ops.readFile('Tag', 's.sys.json'), 'two', `${store.kind}: kept`);
  }
});

test('#9328 changedUnder: another writer\'s change under an open editor; none for its own text, line ends, a byte order mark, this page\'s own write', () => {
  const at = (now, o = {}) => changedUnder(now, { had: 'a\nb\n', text: 'a\nb\nmine\n', ...o });
  assert.equal(at('a\nb\n'), false, 'as it was read');
  assert.equal(at('a\r\nb\r\n'), false, 'a CRLF file, LF in the editor');
  assert.equal(at('\uFEFFa\nb\n'), false, 'a byte order mark');
  assert.equal(at('a\nb\nmine\n'), false, 'the text to save already there');
  assert.equal(at('a\nb\ntheirs\n'), true);
  assert.equal(at(null), true, 'deleted');
  assert.equal(at(''), true, 'emptied');
  assert.equal(at('command\n', { own: textTag('command\n') }), false, 'written by this page itself');
  assert.equal(at('theirs\n', { own: textTag('command\n') }), true, 'another writer after it');
});

test('#9328 ownTexts: what the page wrote last in each file of each project', () => {
  const own = ownTexts(), r = { ok: true, tag: textTag('x') };
  assert.equal(own.of('P', 'a.vhd'), null);
  assert.equal(own.note('P', 'a.vhd', r), r);
  assert.equal(own.of('p', 'a.vhd'), textTag('x'), 'the project\'s name in any case, as its folder');
  assert.equal(own.of('Q', 'a.vhd'), null);
  own.note('P', 'a.vhd', undefined);
  assert.equal(own.of('P', 'a.vhd'), textTag('x'));
});

test('#9474 ownTexts: a file its store wrote again for this page\'s project save is its own, over the text the editor had or its own write only', () => {
  const own = ownTexts(), w = (was, now) => ({ was: textTag(was), now: textTag(now) });
  own.rewrote('P', 'b', null);
  assert.equal(own.of('P', 'b', 'a'), null, 'nothing written again');
  own.rewrote('P', 'b', w('a', 'a1'));
  assert.equal(own.of('p', 'b', 'a'), textTag('a1'));
  assert.equal(own.of('P', 'b', 'other'), null, 'made over a text the editor had not');
  own.rewrote('P', 'b', w('a1', 'a2'));
  assert.equal(own.of('P', 'b', 'a'), textTag('a2'), 'one after another');
  own.rewrote('P', 'b', w('theirs', 'theirs2'));
  assert.equal(own.of('P', 'b', 'a'), null, 'another program\'s change between the two');
  own.note('P', 'b', { tag: textTag('mine') });
  assert.equal(own.of('P', 'b', 'a'), textTag('mine'), 'its own write since');
  own.rewrote('P', 'b', w('mine', 'mine2'));
  assert.equal(own.of('P', 'b', 'a'), textTag('mine2'), 'over its own write');
});

// a file on a store with If-Match, as the local server and the browser edition have
const fileOf = (text) => {
  const f = { text, writes: 0, tag: null };
  f.read = async () => f.text;
  f.write = async (t, { ifMatch } = {}) => {
    f.between?.();
    const no = changedMeanwhile('a.vhd', f.text, ifMatch);
    if (no) throw Object.assign(new Error(no), { status: 412 });
    f.text = t; f.writes++;
  };
  f.save = (had, t, o = {}) => saveOver({ read: f.read, write: f.write, had, text: t, ...o });
  return f;
};

test('#9328 saveOver: written over the text the editor had; another writer\'s change found, never written over', async () => {
  let f = fileOf('a\r\nb\r\n');
  assert.equal(await f.save('a\nb\n', 'mine\n'), null, 'a CRLF file');
  assert.equal(f.text, 'mine\n');
  f = fileOf('theirs\n');
  assert.equal(await f.save('a\n', 'mine\n'), 'changed');
  assert.deepEqual([f.text, f.writes], ['theirs\n', 0]);
  f = fileOf(null);
  assert.equal(await f.save('a\n', 'mine\n'), 'deleted');
  assert.deepEqual([f.text, f.writes], [null, 0]);
});

test('#9328 saveOver: a change between the read and the write refused (412), kept too; asked again with keep', async () => {
  const f = fileOf('a\n');
  f.between = () => { f.text = 'theirs\n'; };
  assert.equal(await f.save('a\n', 'mine\n'), 'changed');
  assert.equal(f.text, 'theirs\n');
  f.text = 'a\n';
  assert.equal(await f.save('a\n', 'mine\n', { keep: { over: 'a\n' } }), 'changed', 'a newer one than the one the user saw');
  assert.equal(f.text, 'theirs\n');
});

test('#9328 saveOver: two tabs saving the same text at once: refused (412), the text already there, nothing to ask', async () => {
  const f = fileOf('a\n');
  f.between = () => { f.text = 'mine\r\n'; };
  assert.equal(await f.save('a\n', 'mine\n'), null);
  assert.deepEqual([f.text, f.writes], ['mine\r\n', 0]);
});

test('#9328 saveOver: the user\'s choice writes over; this page\'s own write is no change; another error is the caller\'s', async () => {
  let f = fileOf('theirs\n');
  assert.equal(await f.save('a\n', 'mine\n', { keep: { over: 'theirs\n' } }), null);
  assert.equal(f.text, 'mine\n');
  f = fileOf(null);
  assert.equal(await f.save('a\n', 'mine\n', { keep: { over: null } }), null, 'written again');
  assert.equal(f.text, 'mine\n');
  f = fileOf('command\n');
  assert.equal(await f.save('a\n', 'mine\n', { own: () => textTag('command\n') }), null);
  assert.equal(f.text, 'mine\n');
  f.read = async () => { throw new Error('offline'); };
  await assert.rejects(f.save('mine\n', 'more\n'), /offline/);
  assert.equal(f.text, 'mine\n');
});

test('#9474 saveOver: this page\'s project save between the read and the write is written over; another program\'s is found', async () => {
  for (const [first, want, left] of [['a', null, 'mine'], ['theirs', 'changed', 'theirs+top']]) {
    const f = fileOf('a'), own = ownTexts();
    let once = true;
    f.between = () => {
      if (!once) return;
      once = false;
      own.rewrote('P', 'a.vhd', { was: textTag(first), now: textTag(`${first}+top`) });
      f.text = `${first}+top`;
    };
    assert.equal(await f.save('a', 'mine', { own: () => own.of('P', 'a.vhd', 'a') }), want, first);
    assert.equal(f.text, left);
  }
});

test('#9497 saveOver: the editor\'s kept over the version the user was asked about only: a newer one, a deletion since, a file made again found', async () => {
  for (const [over, now, want] of [['theirs\n', 'newer\n', 'changed'], ['theirs\n', null, 'deleted'], [null, 'newer\n', 'changed'],
    ['theirs\n', 'theirs\r\n', null], ['theirs\n', 'a\n', null], ['theirs\n', 'mine\n', null]]) {
    const f = fileOf(now);
    assert.equal(await f.save('a\n', 'mine\n', { keep: { over } }), want, JSON.stringify([over, now]));
    assert.equal(f.text, want ? now : 'mine\n');
  }
  // made again between the read (no file) and the write
  const f = fileOf(null);
  f.between = () => { f.text = 'newer\n'; };
  assert.equal(await f.save('a\n', 'mine\n', { keep: { over: null } }), 'changed');
  assert.equal(f.text, 'newer\n');
});

// the live sharing's writes of the editors' changes, this page's own, around a save's read: what it read is the one before
// the last (#11393)
test('#11393 saveOver: the text of a write of this page\'s own, another one ended while it was read: read again, nothing to ask; another program\'s is found', async () => {
  for (const [last, want, left] of [['a rui 2', null, 'mine'], ['theirs', 'changed', 'theirs']]) {
    const f = fileOf('a rui 1'), own = ownTexts();
    own.note('P', 'a.vhd', { tag: textTag('a rui 1') });
    let reads = 0;
    f.read = async () => {
      const text = f.text;
      if (++reads === 1) { own.note('P', 'a.vhd', { tag: textTag('a rui 2') }); f.text = last; }
      return text;
    };
    assert.equal(await f.save('a', 'mine', { own: () => own.of('P', 'a.vhd', 'a'), sent: own.sent }), want, last);
    assert.deepEqual([f.text, reads], [left, 2]);
  }
});

test('#11393 saveOver: a write of this page\'s own on the disk, its answer not come yet: waited for, nothing to ask; another program\'s after it is found', async () => {
  for (const [after, want, left] of [[null, null, 'mine'], ['theirs', 'changed', 'theirs']]) {
    const f = fileOf('a'), own = ownTexts();
    f.text = after ?? 'a rui';
    let answer;
    own.send(new Promise(r => { answer = r; }).then(() => own.note('P', 'a.vhd', { tag: textTag('a rui') })), 'P', 'a.vhd');
    setTimeout(() => answer(), 20);
    assert.equal(await f.save('a', 'mine', { own: () => own.of('P', 'a.vhd', 'a'), sent: () => own.sent('p', 'a.vhd') }), want);
    assert.equal(f.text, left);
  }
});

test('#11393 saveOver: refused by this page\'s own writes, one after another: saved after the last; a file refused with none is not tried for ever', async () => {
  let f = fileOf('a'), n = 0;
  const own = ownTexts(), o = { own: () => own.of('P', 'a.vhd', 'a'), sent: own.sent };
  f.between = () => { if (n < 9) { f.text = `a rui ${++n}`; own.note('P', 'a.vhd', { tag: textTag(f.text) }); } };
  assert.equal(await f.save('a', 'mine', o), null);
  assert.deepEqual([f.text, f.writes, n], ['mine', 1, 9]);
  f = fileOf('a');
  let tries = 0;
  f.write = async () => { tries++; throw Object.assign(new Error('no'), { status: 412 }); };
  assert.equal(await f.save('a', 'mine', o), 'changed');
  assert.equal(tries, 4);
});

test('#11392 readSettled: read again when a write of this page\'s own ended meanwhile, as many times as it takes; an error is the caller\'s', async () => {
  let n = 0, tag = 0;
  const read = async () => { const t = `text ${n}`; if (n < 3) { n++; tag++; } return t; };
  assert.equal(await readSettled({ read, own: () => tag }), 'text 3');
  assert.equal(await readSettled({ read: async () => null }), null, 'no file');
  n = 0;
  assert.equal(await readSettled({ read, own: () => tag, settled: t => t === 'text 0' }), 'text 0', 'one that needs no other look');
  await assert.rejects(readSettled({ read: async () => { throw new Error('offline'); } }), /offline/);
});

test('#11393 a write of the page\'s own that never answers, or fails, does not hold a save: another file\'s is not waited for, its own file\'s for a time', async () => {
  const never = () => new Promise(() => {}), within = p => Promise.race([p, new Promise((_, no) => { setTimeout(() => no(new Error('held')), 2000).unref(); })]);
  // another file's: not waited for
  let own = ownTexts(), f = fileOf('theirs');
  own.send(never(), 'P', 'b.vhd');
  const o = { own: () => own.of('P', 'a.vhd', 'a'), sent: () => own.sent('P', 'a.vhd') };
  assert.equal(await within(f.save('a', 'mine', o)), 'changed');
  assert.equal(f.text, 'theirs');
  // the file's own, failed: the change found all the same, the text as it was
  own = ownTexts(); f = fileOf('theirs');
  own.send(new Promise((_, no) => { setTimeout(() => no(new Error('offline')), 20); }), 'P', 'a.vhd').catch(() => {});
  assert.equal(await within(f.save('a', 'mine', o)), 'changed');
  assert.equal(f.text, 'theirs');
  // the file's own, never answered: waited for `wait` ms, then the text read taken as it is; a save that finds none waits for nothing
  own = ownTexts();
  own.send(never(), 'P', 'a.vhd');
  assert.equal(await within(readSettled({ read: async () => 'theirs', own: o.own, sent: o.sent, wait: 30 })), 'theirs');
  assert.equal(await within((f = fileOf('a')).save('a', 'mine', o)), null);
  assert.equal(f.text, 'mine');
});

test('#11393 saveOver: its write or its read again failing is the caller\'s error, never tried for ever', async () => {
  for (const at of ['write', 'read']) {
    const f = fileOf('a');
    let writes = 0, reads = 0;
    f.write = async () => { writes++; throw Object.assign(new Error(at === 'write' ? 'offline' : 'changed'), { status: at === 'write' ? 0 : 412 }); };
    f.read = async () => { if (++reads === 2) throw new Error('offline'); return 'a'; };
    await assert.rejects(f.save('a', 'mine'), /offline/);
    assert.deepEqual([writes, reads], [1, at === 'write' ? 1 : 2]);
  }
});

test('#11412 readSettled: a wait for the page\'s own writes that fails counts as answered; an own() that is an object as none, never read again for it', async () => {
  let reads = 0;
  const read = async () => { reads++; return 'theirs'; };
  for (const sent of [async () => { throw new Error('read only'); }, () => { throw new Error('read only'); }, () => undefined]) assert.equal(await readSettled({ read, sent }), 'theirs');
  assert.equal(reads, 3);
  for (const own of [() => ({}), () => Promise.resolve('t-1'), () => undefined, () => null]) assert.equal(await Promise.race([readSettled({ read, own }), new Promise(r => setTimeout(r, 500, 'read again and again'))]), 'theirs');
  assert.equal(reads, 7);
});

test('#11403 ownTexts: a text of this page\'s, another program\'s read there since, is no longer its own when it is put back; a read a write of its own ended during tells nothing', async () => {
  const own = ownTexts(), note = t => own.note('P', 'a.vhd', { tag: textTag(t) }), read = t => own.read('P', 'a.vhd', async () => t), of = (had = null) => own.of('P', 'a.vhd', had);
  assert.equal(await read('B'), 'B', 'nothing written: nothing to forget');
  note('A');
  assert.equal(await read('A'), 'A');
  assert.equal(of(), textTag('A'), 'its own read');
  await read('B');
  assert.equal(of(), null);
  // the save after it: A put back is asked about
  const f = fileOf('A');
  assert.equal(await f.save('B', 'mine', { own: of }), 'changed');
  assert.equal(f.text, 'A');
  // a read sent before a write of its own, answered after it; one while a write is on its way
  note('A');
  assert.equal(await own.read('P', 'a.vhd', async () => { note('A2'); return 'A'; }), 'A');
  assert.equal(of(), textTag('A2'));
  let end;
  const write = own.send(new Promise(r => { end = r; }), 'P', 'a.vhd');
  await read('A3');
  assert.equal(of(), textTag('A2'));
  end(); await write;
  // another file's write on its way does not matter; the store's own rewrite of the bench is its own too, until another's is read
  own.send(new Promise(() => {}), 'P', 'b.vhd');
  own.rewrote('P', 'a.vhd', { was: textTag('A2'), now: textTag('A2+top') });
  await read('A2+top');
  assert.equal(of('A2'), textTag('A2+top'));
  await read('B');
  assert.equal(of('A2'), null);
  await assert.rejects(own.read('P', 'a.vhd', async () => { throw new Error('offline'); }), /offline/);
});

test('#11403 ownTexts: a project\'s files read at once tell the same; the bench read while the project\'s save rewrites it, nothing', async () => {
  const own = ownTexts(), of = (p, had = null) => own.of('P', p, had);
  for (const p of ['a.vhd', 'b.vhd', 'c.vhd', 'd.vhd']) own.note('P', p, { tag: textTag('A') });
  own.note('Q', 'a.vhd', { tag: textTag('A') });
  const files = [{ path: 'a.vhd', text: 'A' }, { path: 'b.vhd', text: 'B' }, { path: 'c.vhd', text: '', missing: true }, { path: 'd.vhd', text: 'A' }, { path: 'e.vhd', text: 'E' }];
  assert.equal(await own.readAll('p', async () => { own.note('P', 'd.vhd', { tag: textTag('A2') }); return files; }), files);
  assert.deepEqual(['a.vhd', 'b.vhd', 'c.vhd', 'd.vhd', 'e.vhd'].map(p => of(p)), [textTag('A'), null, textTag('A'), textTag('A2'), null]);
  assert.equal(own.of('Q', 'a.vhd'), textTag('A'), 'another project\'s');
  // a command wrote the bench, its editor has the text before it; the project's save writes the bench again, read before its answer
  const bench = 'bench.circ.json';
  own.note('P', bench, { tag: textTag('command') });
  let answer;
  const save = own.send((async () => { await new Promise(r => { answer = r; }); own.rewrote('P', bench, { was: textTag('command'), now: textTag('command+top') }); })(), 'P', bench);
  await own.read('P', bench, async () => 'command+top');
  assert.equal(of(bench, 'editor'), textTag('command'));
  answer(); await save;
  assert.equal(of(bench, 'editor'), textTag('command+top'));
  await own.read('P', bench, async () => 'theirs');
  assert.equal(of(bench, 'editor'), null);
});
