// #9761 One table of tests for the places a project is kept in: the local server's disk (server/projects.js), the browser's
// localStorage and the folder the user picks (projectOps of web/js/project-store.js). Each row is run on the three
// (test/stores-table-lib.mjs) and says what each gives: the same for all, or, for a difference between them, what each one
// gives today (`differs`, with its number in DIFFERENCES), so that a change of one place alone fails here.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { textTag } from '../core/text-tag.js';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { browserPlace, folderPlace, serverPlace, restore, FULL } from './stores-table-lib.mjs';

let tmp, PLACES;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-stores-'));
  const P = await import('../server/projects.js'), { migrateOnOpen } = await import('../server/bench-migrate.js');
  PLACES = { server: serverPlace(P, migrateOnOpen, tmp), browser: browserPlace, folder: folderPlace };
});
after(() => { restore(); fs.rmSync(tmp, { recursive: true, force: true }); });

/** The differences between the places, as they are today (#9761's step 3 decides each). */
const DIFFERENCES = {
  5: 'a damaged project opened: the browser\'s storage says it in words of its own, no file to correct in a text editor',
  13: 'silinx.json read as a file: by the server alone',
  17: 'bytes, and the text of a file that is not UTF-8: the browser\'s storage keeps text only',
  18: 'a deleted project or file: no .trash in the browser\'s storage',
  22: 'a step that fails halfway: what is left (the rows of failures)',
  26: 'a hidden file, or a folder that holds one, deleted: in the browser\'s storage alone, where one of before could not be removed otherwise',
};

const VHDL = 'entity a is end;\narchitecture r of a is begin end;\n';
const BENCH = 'bench.circ.json', UCF = 'basys2/constraints/top.ucf';
const latin = (...b) => new Uint8Array(b);
const stamp = (s) => s.replace(/\d{12,}/g, 'TIME');
// (what a JSON parser says of a text changes with its version)
const said = (e) => stamp(e.message).replace(/(cannot be read: )(?!not an object)[\s\S]*?( \(correct it|$)/, '$1…$2').replace(/open '.*\.tmp'/, 'open …');

/** A refusal: its message, and its status. */
const refused = (message, status) => ({ refused: message, status });
const outcome = async (fn) => { try { return { value: await fn() }; } catch (e) { return { refused: said(e), status: e.status }; } };
const differs = (n, each) => ({ difference: n, each });
const plain = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

function check(kind, got, want) {
  if (want?.refused === undefined) {
    assert.equal(got.refused, undefined, `${kind}: refused: ${got.refused}`);
    assert.deepEqual(plain(got.value), plain(want), kind);
  } else {
    assert.equal(got.refused, want.refused, `${kind}: ${JSON.stringify(got.value)}`);
    assert.equal(got.status, want.status, `${kind}: its status`);
  }
}

// the project `p` every row starts from: a Basys2's, two sources, one in a folder of a folder, and a text file
async function started(kind) {
  const place = PLACES[kind]();
  await place.ops.create({ name: 'p', board: 'basys2' });
  await place.ops.write('p', 'src/a.vhd', VHDL);
  await place.ops.write('p', 'src/sub/b.vhd', VHDL);
  await place.ops.write('p', 'notes.txt', 'hi\n');
  return place;
}
// a project's files, its entries (in one order: two writers' is any) and its constraints file
const state = async ({ ops }, name = 'p') => { const p = await ops.project(name); return { tree: p.fileTree, files: p.files.map((f) => `${f.path} ${f.lang} ${f.role}`).sort(), constraints: p.constraints, ...(p.excluded?.length ? { excluded: p.excluded } : {}) }; };
const A = 'src/a.vhd vhdl design', B = 'src/sub/b.vhd vhdl design';
const TREE = [BENCH, 'notes.txt', 'src/a.vhd', 'src/sub/b.vhd'];
const with_ = (tree, files, more = {}) => ({ tree: [...tree].sort(), files: [...files].sort(), constraints: UCF, ...more });
const START = with_(TREE, [A, B]);
const kept = async (place, re) => Object.keys(await place.disk()).map(stamp).filter((f) => re.test(f)).sort();

const used = new Set();
/** A row: `run(place)` on the three, `want` its outcome (or `differs(n, { server, browser, folder })`). */
function row(what, run, want) {
  if (want?.difference) used.add(want.difference);
  test(`#9761 ${what}${want?.difference ? ` (difference ${want.difference})` : ''}`, async () => {
    const each = want?.difference ? want.each : { server: want, browser: want, folder: want };
    for (const kind of ['server', 'browser', 'folder']) check(kind, await outcome(async () => run(await started(kind))), each[kind]);
    if (want?.difference) assert.ok(new Set(Object.values(each).map((x) => JSON.stringify(x))).size > 1, 'a difference: not the same for all');
  });
}
const web = (server, browser) => ({ server, browser, folder: browser });
// a call's refusal with the project's state after it
const then = (fn, after) => async (place) => { const r = await outcome(() => fn(place)); return [r.refused ?? 'done', await after(place)]; };

// ---- create
row('create: its silinx.json and its bench, no other file', async ({ ops, disk }) => { await ops.create({ name: 'n', board: 'nexys2' }); const d = await disk(); return [Object.keys(d).filter((f) => /^n\//.test(f)).sort(), d['n/silinx.json'].includes('"name": "n"')]; }, [['n/bench.circ.json', 'n/silinx.json'], true]);
test('#9761 create, write, rename, delete, save: the three places hold the same files, byte for byte', async () => {
  const all = {};
  for (const kind of Object.keys(PLACES)) {
    const place = await started(kind), { ops } = place;
    await ops.rename('p', 'src/sub', 'src/low');
    await ops.write('p', 'src/top.v', 'module top; endmodule\n');
    await ops.remove('p', 'src/a.vhd');
    const pj = await ops.open('p');
    await ops.save('p', { ...pj, top: 'top', junk: 7, excluded: ['notes.txt'] });
    const d = await place.disk();
    all[kind] = Object.fromEntries(Object.keys(d).sort().map((k) => [k, d[k]]));
  }
  assert.deepEqual(all.browser, all.server);
  assert.deepEqual(all.folder, all.server);
  assert.deepEqual(Object.keys(all.server), ['p/bench.circ.json', 'p/notes.txt', 'p/silinx.json', 'p/src/low/b.vhd', 'p/src/top.v']);
});
// (#10276: the browser edition's kept the default chip, xc3s250e)
for (const [board, want] of [['atlys', ['spartan6', 'xc6slx45', 'atlys/constraints/top.ucf']], ['icestick', ['ice40', 'ice40hx1k', 'icestick/constraints/top.pcf']], ['no-such-board', ['spartan3e', 'xc3s250e', null]]]) {
  row(`create: the board ${board} alone, no device`, async ({ ops }) => { const p = await ops.create({ name: 'n', board }).then(() => ops.project('n')); return [p.device.family, p.device.part, want[2] && p.constraints]; }, want);
}
row('create: a board and a device given: that device', async ({ ops }) => { await ops.create({ name: 'n', board: 'nexys2', device: { family: 'spartan3e', part: 'xc3s1200e', package: 'fg320', speed: '-4' } }); return (await ops.project('n')).device.part; }, 'xc3s1200e');
row('create: a circuit or a multi-device project with a board: the board not its device', async ({ ops }) => { const out = []; for (const start of ['circuit', 'multi']) { await ops.create({ name: `n-${start}`, board: 'atlys', start }); out.push((await ops.project(`n-${start}`)).device?.part ?? null); } return out; }, ['xc3s250e', 'xc3s250e']);
// (#12125: New Project's Circuit Type, by one rule)
row('create: an empty circuit of each Circuit Type, its bench\'s parts', async ({ ops, disk }) => { for (const t of ['digital', 'analog']) await ops.create({ name: `c-${t}`, start: 'circuit', circuitType: t }); const d = await disk(); return ['digital', 'analog'].map((t) => JSON.parse(d[`c-${t}/bench.circ.json`]).parts.length); }, [2, 4]);
row('create: a Circuit Type with another start', ({ ops }) => ops.create({ name: 'q', circuitType: 'analog' }), refused('circuit type analog: a circuit\'s alone (start circuit)', 400));
row('create: an example of the other Circuit Type', ({ ops }) => ops.create({ name: 'q', start: 'circuit', template: 'rc-circuit', circuitType: 'digital' }), refused('rc-circuit is an example of circuit type analog, not digital', 400));
row('create: a name there in another case', ({ ops }) => ops.create({ name: 'P' }), refused('project \'p\' already exists', 409));
row('create: no project\'s name', ({ ops }) => ops.create({ name: '1 x' }), refused('invalid project name \'1 x\': a letter, then up to 63 letters, digits, - and _', 400));
row('create: no such template', ({ ops }) => ops.create({ name: 'q', template: 'nope' }), refused('unknown template \'nope\'', 400));
row('create: no such start', ({ ops }) => ops.create({ name: 'q', start: 'bad' }), refused('no start \'bad\' (the starts: circuit, single, multi)', 400));
row('create: over a damaged project', async ({ ops, put }) => { await put('d/silinx.json', '{ <<<'); return ops.create({ name: 'd' }); }, refused('project \'d\' already exists', 409));
row('a refusal\'s status', async ({ ops }) => { try { await ops.read('p', 'no'); } catch (e) { return e.status ?? 'none'; } }, 404);

// ---- open, list
row('open: no such project', ({ ops }) => ops.open('zz'), refused('project \'zz\' not found', 404));
const badName = 'invalid project name \'../x\': a letter, then up to 63 letters, digits, - and _';
row('open: no project\'s name', ({ ops }) => ops.open('../x'), refused(badName, 400));
test('#9761 a project of before whose name is no project\'s name any more: opened, changed, renamed and deleted in the browser\'s storage', async () => {
  const place = await started('browser'), { ops } = place, d = await place.disk();
  for (const f of ['silinx.json', BENCH]) await place.put(`1 old/${f}`, d[`p/${f}`].replace('"name": "p"', '"name": "1 old"'));
  assert.equal((await ops.open('1 old')).name, '1 old');
  await ops.write('1 old', 'src/a.vhd', VHDL);
  assert.equal((await ops.save('1 old', { ...await ops.open('1 old'), top: 'a' })).top, 'a');
  await ops.renameProject('1 old', 'good');
  assert.equal(await ops.read('good', 'src/a.vhd'), VHDL);
  assert.deepEqual(await kept(place, /^1 old/), []);
  await ops.removeProject('good');
  assert.deepEqual(await kept(place, /^good/), []);
});
const damaged = (text) => async ({ ops, put }) => { await put('d/silinx.json', text); return Object.keys(await ops.open('d')); };
const isDamaged = (why) => { const m = refused(`the project 'd' is damaged: its silinx.json cannot be read: ${why} (correct it in a text editor, or delete the project)`, 422); return differs(5, { server: m, browser: refused('project \'d\' is damaged in the browser storage: not read (nor written over)', 422), folder: m }); };
row('open: a silinx.json with a merge\'s marks', damaged('<<<<<<< ours\n{}\n'), isDamaged('…'));
row('open: a silinx.json that is a list', damaged('[1]'), isDamaged('not an object'));
row('list: a damaged project', async ({ ops, put }) => { await put('d/silinx.json', '{ <<<'); return (await ops.list()).map((p) => [p.name, !!p.damaged]); }, [['d', true], ['p', false]]);
row('list: a project whose silinx.json is a list', async ({ ops, put }) => { await put('d/silinx.json', '[1]'); return (await ops.list()).map((p) => [p.name, !!p.damaged]); }, [['d', true], ['p', false]]);
row('list: a project\'s fields', async ({ ops }) => { const [p] = await ops.list(); assert.ok(p.modified > 0); return [p.name, p.board, p.top, p.device.part, Object.keys(p).sort().join(' ')]; },
  ['p', 'basys2', '', 'xc3s250e', 'board constraints device modified name onBench top']);
row('list: a folder that is no project', async ({ ops, put, disk, folders = true }) => { await put('other/x.txt', 'x'); assert.equal(!!(await disk())['other/x.txt'], folders); return (await ops.list()).map((p) => p.name); }, ['p']);
row('list, read: a project of before, its bench in bench/, not opened yet', async ({ ops, put, disk }) => {
  const bench = (await disk())[`p/${BENCH}`];
  await put('old/silinx.json', JSON.stringify({ name: 'old', version: 3, files: [] }));
  await put(`old/bench/${BENCH}`, bench);
  const listed = (await ops.list()).find((p) => p.name === 'old');
  return [listed.onBench?.map((d) => d.board) ?? 'none', (await ops.project('old')).onBench?.map((d) => d.board) ?? 'none'];
}, [['basys2'], ['basys2']]);
row('sources: a listed file that is not there', async ({ ops }) => {
  const p = await ops.open('p');
  await ops.save('p', { ...p, files: [...p.files, { path: 'gone.vhd', lang: 'vhdl', role: 'design' }] });
  return (await ops.sources('p')).map((s) => [s.path, s.text, s.missing ?? 'no word']);
}, [['src/a.vhd', VHDL, false], ['src/sub/b.vhd', VHDL, false], ['gone.vhd', '', true]]);
row('list: a circuit, its bench with no device', async ({ ops }) => { await ops.create({ name: 'c', start: 'circuit' }); return (await ops.list()).find((p) => p.name === 'c').onBench ?? 'none'; }, []);
row('sources: a file its description spells in another case', async ({ ops, put, disk }) => {
  const p = JSON.parse((await disk())['p/silinx.json']);
  await put('p/silinx.json', JSON.stringify({ ...p, files: [{ path: 'SRC/A.vhd', lang: 'vhdl', role: 'design' }] }));
  await ops.open('p');
  return (await ops.sources('p')).map((s) => [s.path, s.text, !!s.missing]);
}, [['SRC/A.vhd', VHDL, false]]);
// (a place that tells the names' case apart: the browser's, a workspace folder's here, the server's disk on Linux)
test('#9761 two files whose names differ only in case: each found by its exact name, none written over nor deleted through the other', async () => {
  const other = VHDL.replaceAll('a', 'A');
  for (const kind of Object.keys(PLACES)) {
    const place = await started(kind), { ops, put, disk } = place;
    await put('p/src/A.vhd', other);
    if (Object.keys(await disk()).filter((f) => /^p\/src\/a\.vhd$/i.test(f)).length < 2) { assert.equal(kind, 'server'); continue; }   // (one file on macOS, Windows)
    const p = JSON.parse((await disk())['p/silinx.json']);
    await put('p/silinx.json', JSON.stringify({ ...p, files: ['src/A.vhd', 'src/a.vhd', 'SRC/A.vhd'].map((path) => ({ path, lang: 'vhdl', role: 'design' })) }));
    await ops.open('p');
    assert.deepEqual((await ops.sources('p')).map((s) => [s.path, s.text]), [['src/A.vhd', other], ['src/a.vhd', VHDL], ['SRC/A.vhd', other]], kind);
    await ops.write('p', 'SRC/A.vhd', 'one');
    let d = await disk();
    assert.deepEqual([d['p/src/A.vhd'], d['p/src/a.vhd'], Object.keys(d).filter((f) => f.startsWith('p/SRC'))], ['one', VHDL, []], kind);
    await ops.remove('p', 'src/A.vhd');
    d = await disk();
    assert.deepEqual([d['p/src/A.vhd'], d['p/src/a.vhd']], [undefined, VHDL], kind);
  }
});

// ---- save
row('save: a field Silinx does not know kept; its id and origin never the page\'s to change', async ({ ops }) => { const p = await ops.open('p'); await ops.save('p', { ...p, id: 'x', origin: { a: 1 }, junk: 7 }); const q = await ops.open('p'); return [q.id ?? null, q.origin ?? null, q.junk]; }, [null, null, 7]);
row('save: over another revision', then(async ({ ops }) => { const p = await ops.open('p'), ifMatch = ops.etag(p); assert.ok(ifMatch); await ops.write('p', 'src/c.vhd', VHDL); return ops.save('p', p, { ifMatch }); }, state),
  ['the project \'p\' was changed meanwhile (by another tab or process)', with_([...TREE, 'src/c.vhd'], [A, B, 'src/c.vhd vhdl design'])]);
row('save: a project that is not there', async (place) => { const r = await outcome(() => place.ops.save('zz', { name: 'zz', files: [] })); return [r.refused, r.status, await kept(place, /zz/)]; }, ['project \'zz\' not found', 404, []]);
for (const key of ['top', 'simTop']) row(`save: a ${key} that is no identifier`, async (place) => { const r = await outcome(async () => place.ops.save('p', { ...await place.ops.open('p'), [key]: 'a b' })); return [r.refused, r.status, (await place.ops.open('p'))[key]]; },
  [`invalid ${key === 'top' ? 'top' : 'simulation top'} module name 'a b' (a letter or _, then letters, digits and _)`, 400, '']);
test('#9761 a project of before whose top is no identifier: its other changes saved in the browser edition', async () => {
  for (const kind of ['browser', 'folder']) {
    const place = await started(kind), { ops } = place, pj = JSON.parse((await place.disk())['p/silinx.json']);
    await place.put('p/silinx.json', JSON.stringify({ ...pj, top: 'a b' }));
    await ops.rename('p', 'src/a.vhd', 'src/c.vhd');
    assert.equal((await ops.save('p', { ...await ops.open('p'), excluded: ['notes.txt'] })).top, 'a b', kind);
    await assert.rejects(ops.save('p', { ...await ops.open('p'), top: 'c d' }), { status: 400, message: /^invalid top module name 'c d'/ }, kind);
    assert.equal((await ops.save('p', { ...await ops.open('p'), top: 'c' })).top, 'c', kind);
  }
});
row('save: an untrusted project stays so until the user trusts it', async ({ ops, put, disk }) => {
  const p = await ops.open('p');
  await put('p/silinx.json', JSON.stringify({ ...JSON.parse((await disk())['p/silinx.json']), trusted: false }));
  const read = (await ops.open('p')).trusted;
  await ops.save('p', p);
  const saved = (await ops.open('p')).trusted;
  await ops.trust('p');
  return [read, saved, (await ops.open('p')).trusted ?? 'trusted'];
}, [false, false, 'trusted']);
const NEWER = 'project of a newer Silinx version (its format 99; this one writes 7): not written, which would lose what that Silinx added: update Silinx to change it';
row('a project of a newer Silinx: opened, nothing of it written but build/', async (place) => {
  const { ops, put, disk } = place;
  await put('p/silinx.json', JSON.stringify({ ...JSON.parse((await disk())['p/silinx.json']), version: 99 }));
  assert.equal((await ops.open('p')).version, 99);
  const was = await disk();
  for (const f of [() => ops.write('p', 'a.txt', 'x'), () => ops.rename('p', 'notes.txt', 'n'), () => ops.remove('p', 'notes.txt'), async () => ops.save('p', await ops.project('p'))]) {
    const r = await outcome(f);
    assert.equal(r.refused, `'p' is a ${NEWER}`);
    assert.equal(r.status, 409);
  }
  assert.deepEqual(await disk(), was);
  await ops.write('p', 'build/x', 'x');
  return state(place).then((s) => s.files);
}, [A, B]);

// ---- read, write
row('read: a file that is not there', ({ ops }) => ops.read('p', 'no.vhd'), refused('file \'no.vhd\' not found', 404));
row('read: a folder', ({ ops }) => ops.read('p', 'src'), refused('file \'src\' not found', 404));
row('read: no path', ({ ops }) => ops.read('p', ''), refused('missing path', 400));
for (const [what, f] of [['read', ({ ops }) => ops.read('p', '../x')], ['write', ({ ops }) => ops.write('p', '../x', 'x')], ['rename', ({ ops }) => ops.rename('p', 'notes.txt', '../x')], ['delete', ({ ops }) => ops.remove('p', '../x')]])
  row(`${what}: a path that leaves the project`, f, refused('\'../x\': invalid path: path leaves the project (\'..\')', 400));
row('read: a name in another case', ({ ops }) => ops.read('p', 'SRC/A.VHD'), VHDL);
row('write: a name in another case is the file there', then(({ ops }) => ops.write('p', 'SRC/A.vhd', 'x'), async (place) => [await state(place), await place.ops.read('p', 'src/a.vhd')]), ['done', [START, 'x']]);
row('read: silinx.json', async ({ ops }) => JSON.parse(await ops.read('p', 'silinx.json')).name, differs(13, web('p', refused('file \'silinx.json\' not found', 404))));
row('write: silinx.json, in any case', ({ ops }) => ops.write('p', 'SILINX.json', '{}'), refused('silinx.json is the project\'s description', 400));
row('write: a name no system has', ({ ops }) => ops.write('p', 'src/a:b.vhd', 'x'), refused('\'src/a:b.vhd\': not written: character not allowed in a name (< > : " | ? *): \'a:b.vhd\'', 400));
row('write: a hidden file', ({ ops }) => ops.write('p', '.git/hooks', 'x'), refused('\'.git/hooks\': not written: hidden file or folder (\'.git\')', 400));
row('write: a project that is not there', ({ ops }) => ops.write('zz', 'a.txt', 'x'), refused('project \'zz\' not found', 404));
row('write: over a text the writer did not read', then(({ ops }) => ops.write('p', 'notes.txt', 'new', { ifMatch: 't-0' }), ({ ops }) => ops.read('p', 'notes.txt')),
  ['\'notes.txt\' was changed meanwhile (by another window, tab or tool): not written over; reopen it to see that change, or save again to keep yours', 'hi\n']);
row('write: an entry removed from the project is back in it', async (place) => { const { ops } = place; const p = await ops.open('p'); await ops.save('p', { ...p, files: p.files.slice(1), excluded: ['notes.txt'] }); await ops.write('p', 'notes.txt', '2'); await ops.write('p', 'src/a.vhd', VHDL); return state(place); }, START);
row('write: line ends as they are', async ({ ops, disk }) => { await ops.write('p', 'c.txt', 'a\r\nb\r\n'); return [await ops.read('p', 'c.txt'), (await disk())['p/c.txt']]; }, ['a\r\nb\r\n', 'a\r\nb\r\n']);
row('write: at a folder\'s name', then(({ ops }) => ops.write('p', 'src', 'x'), state), ['\'src\' is a folder, not a file', START]);
row('write: inside a file', then(({ ops }) => ops.write('p', 'notes.txt/x.vhd', 'x'), state), ['\'notes.txt\' is a file, not a folder', START]);
row('write: inside a file, two folders down', then(({ ops }) => ops.write('p', 'src/a.vhd/in/x.vhd', 'x'), state), ['\'src/a.vhd\' is a file, not a folder', START]);
row('write: a new file in new folders', async ({ ops }) => { await ops.write('p', 'n/e/w.txt', 'x'); return ops.read('p', 'n/e/w.txt'); }, 'x');
row('write: neither text nor bytes', ({ ops }) => ops.write('p', 'a.txt', undefined), refused('text: the whole text of the file', 400));
row('rename: a file of build/, which no list has, is found', async (place) => { await place.put('p/build/x.v', 'm'); await place.ops.rename('p', 'build/x.v', 'src/x.v'); return [(await place.disk())['p/src/x.v'], await kept(place, /build/)]; }, ['m', []]);
row('write: a file of build/, never listed, read back once the project is opened again', async (place) => {
  const { ops } = place; await ops.write('p', 'build/open/x.v', 'm'); await ops.open('p');
  return [(await state(place)).tree, await ops.read('p', 'build/open/x.v'), await kept(place, /build/)];
}, [TREE, 'm', ['p/build/open/x.v']]);
row('read: a file of build/ that is not there', async ({ ops }) => ops.read('p', 'build/none.v'), refused('file \'build/none.v\' not found', 404));
row('read: a file of build/ another program writes again', async ({ ops, put }) => { await ops.write('p', 'build/x.v', 'm'); await put('p/build/x.v', 'n'); return ops.read('p', 'build/x.v'); }, 'n');
row('read: a hidden file', async ({ ops, put }) => { await put('p/.git/config', 'x'); return ops.read('p', '.git/config'); }, refused('\'.git/config\': not read: hidden file or folder (\'.git\')', 400));
row('read: a hidden file\'s bytes, one that is not there', ({ ops }) => ops.bytes('p', './src/.env'), refused('\'./src/.env\': not read: hidden file or folder (\'.env\')', 400));
row('read: a short (8.3) name, which may be a hidden folder\'s', ({ ops }) => ops.read('p', 'GIT~1/config'), refused('\'GIT~1/config\': not read: hidden file or folder (\'GIT~1\')', 400));

// ---- bytes that are not UTF-8
row('read: a Latin-1 file, with its accents', async ({ ops, put }) => { await put('p/l.txt', latin(0x63, 0xe3, 0x6f, 10)); return ops.read('p', 'l.txt'); }, 'cão\n');
const over = (text) => async ({ ops, put, disk }) => { await put('p/l.txt', latin(0x63, 0xe3, 0x6f, 10)); await ops.open('p'); const { converted = null } = await ops.write('p', 'l.txt', text); return [Buffer.from((await disk())['p/l.txt'], 'latin1').toString('hex'), converted]; };
row('write: over a Latin-1 file', over('não\n'), differs(17, { server: ['6ee36f0a', null], browser: ['6ec3a36f0a', null], folder: ['6ee36f0a', null] }));
row('write: over a Latin-1 file, a character it has not', over('Ω\n'), differs(17, { server: ['cea90a', 'Ω'], browser: ['cea90a', null], folder: ['cea90a', 'Ω'] }));
row('write: bytes', async ({ ops }) => { await ops.write('p', 'b.bin', latin(0, 255, 1)); return [...await ops.bytes('p', 'b.bin')]; }, differs(17, { server: [0, 255, 1], browser: refused('b.bin: the browser\'s storage keeps text files only', 400), folder: [0, 255, 1] }));
row('read: a file\'s bytes', async ({ ops }) => [...await ops.bytes('p', 'notes.txt')], differs(17, { server: [104, 105, 10],
  browser: refused('notes.txt: the browser\'s storage keeps text files only: an .elf needs a workspace folder (File ▸ Open Workspace Folder…), or give the firmware\'s .hex', 400), folder: [104, 105, 10] }));
row('read: a byte order mark, left out of the text', async ({ ops, put }) => { await put('p/b.txt', '\ufeffx'); return ops.read('p', 'b.txt'); }, 'x');
row('write: over a file with a byte order mark, which stays, once', async ({ ops, put, disk }) => {
  await put('p/b.txt', '\ufeffx'); await ops.open('p');
  const out = [], now = async () => out.push(Buffer.from((await disk())['p/b.txt'], 'latin1').toString('hex'));
  for (const text of ['y', 'não', '\ufeffz']) { await ops.write('p', 'b.txt', text, { ifMatch: textTag(await ops.read('p', 'b.txt')) }); await now(); }
  return [...out, await ops.read('p', 'b.txt')];
}, ['efbbbf79', 'efbbbf6ec3a36f', 'efbbbf7a', 'z']);
row('write: over a file with none, none added', async ({ ops, disk }) => { await ops.write('p', 'notes.txt', 'y'); return (await disk())['p/notes.txt']; }, 'y');
row('the sources: a byte order mark left out', async ({ ops, put }) => { await put('p/src/a.vhd', `\ufeff${VHDL}`); await ops.open('p'); return (await ops.sources('p')).find((f) => f.path === 'src/a.vhd').text; }, VHDL);

// ---- rename
row('rename: a file, its entry and its language with it', async (place) => { await place.ops.rename('p', 'src/a.vhd', 'src/z.v'); return state(place); }, with_([BENCH, 'notes.txt', 'src/sub/b.vhd', 'src/z.v'], ['src/z.v verilog design', B]));
row('rename: a folder, its entries with it', async (place) => { await place.ops.rename('p', 'src', 'rtl'); return state(place); }, with_([BENCH, 'notes.txt', 'rtl/a.vhd', 'rtl/sub/b.vhd'], ['rtl/a.vhd vhdl design', 'rtl/sub/b.vhd vhdl design']));
row('rename: its case alone', async (place) => { await place.ops.rename('p', 'src/a.vhd', 'src/A.vhd'); return [await state(place), await kept(place, /a\.vhd/i)]; }, [with_([BENCH, 'notes.txt', 'src/A.vhd', 'src/sub/b.vhd'], ['src/A.vhd vhdl design', B]), ['p/src/A.vhd']]);
row('rename: the name it has', async (place) => { await place.ops.rename('p', 'notes.txt', 'notes.txt'); return state(place); }, START);
row('rename: onto a file, in another case', then(({ ops }) => ops.rename('p', 'src/a.vhd', 'NOTES.txt'), state), ['\'NOTES.txt\' already exists', START]);
row('rename: a folder into itself', ({ ops }) => ops.rename('p', 'src', 'src/x'), refused('cannot move \'src\' into itself', 400));
row('rename: a file that is not there', ({ ops }) => ops.rename('p', 'q', 'r'), refused('file \'q\' not found', 404));
row('rename: to a hidden name', ({ ops }) => ops.rename('p', 'notes.txt', '.x'), refused('\'.x\': not renamed: hidden file or folder (\'.x\')', 400));
for (const [what, a, b] of [['silinx.json', 'silinx.json', 'r'], ['to silinx.json', 'notes.txt', 'silinx.json']])
  row(`rename: ${what}`, ({ ops }) => ops.rename('p', a, b), refused('silinx.json cannot be renamed', 400));
row('rename: a file into a file', then(({ ops }) => ops.rename('p', 'src/a.vhd', 'notes.txt/a.vhd'), state), ['\'notes.txt\' is a file, not a folder', START]);
row('rename: a file into itself', then(({ ops }) => ops.rename('p', 'src/a.vhd', 'src/a.vhd/b.vhd'), state), ['\'src/a.vhd\' is a file, not a folder', START]);
row('rename: a folder into a file', then(({ ops }) => ops.rename('p', 'src', 'notes.txt/src'), state), ['\'notes.txt\' is a file, not a folder', START]);
row('rename: a folder that holds a hidden file', then(async ({ ops, put }) => { await put('p/src/.keep', 'x'); return ops.rename('p', 'src', 'rtl'); }, (place) => kept(place, /keep|a\.vhd/)), ['\'src\': not renamed: the folder holds a hidden file or folder (\'src/.keep\')', ['p/src/.keep', 'p/src/a.vhd']]);
row('rename: a folder that holds a Mac\'s .DS_Store alone', then(async ({ ops, put }) => { await put('p/src/.DS_Store', 'x'); return ops.rename('p', 'src', 'rtl'); }, (place) => kept(place, /a\.vhd/)), ['done', ['p/rtl/a.vhd']]);

// ---- delete
row('delete: a file, its entry with it', async (place) => { await place.ops.remove('p', 'src/a.vhd'); return state(place); }, with_([BENCH, 'notes.txt', 'src/sub/b.vhd'], [B]));
row('delete: a folder, its entries with it', async (place) => { await place.ops.remove('p', 'src'); return state(place); }, with_([BENCH, 'notes.txt'], []));
// (#9757: the bench of several devices, then of its FPGA alone: its settings its part's still)
row('the last instrument taken off a bench: its FPGA\'s top, constraints and PS program kept', async ({ ops }) => {
  await ops.create({ name: 'z', board: 'zybo-z7' });
  const b = JSON.parse(await ops.read('z', BENCH)), [fpga] = b.parts, set = { ...fpga, module: 'a', ps: 'zybo/ps/main.c' };
  await ops.write('z', BENCH, JSON.stringify({ ...b, parts: [set, { id: 'T1', type: 'terminal', x: 0, y: 0, label: 'term' }] }));
  await ops.write('z', BENCH, JSON.stringify({ ...b, parts: [set] }));
  const p = await ops.project('z'), [now] = JSON.parse(await ops.read('z', BENCH)).parts;
  assert.ok(fpga.constraints, 'its constraints on its part');
  return [now.module, now.constraints === fpga.constraints, now.ps, p.top, p.constraints === fpga.constraints];
}, ['a', true, 'zybo/ps/main.c', 'a', true]);
row('delete: the bench that holds the device', ({ ops }) => ops.remove('p', BENCH), refused('bench.circ.json holds the project\'s device (its board, device and settings): not deleted; take the device off the bench first', 409));
row('delete: the project\'s folder', ({ ops }) => ops.remove('p', '.'), refused('\'.\': invalid path: the project\'s folder, not a file\'s path', 400));
row('delete: a file that is not there', ({ ops }) => ops.remove('p', 'no', { mustExist: true }), refused('no file or folder \'no\' in the project \'p\'', 404));
row('delete: a folder, which has to be there', then(({ ops }) => ops.remove('p', 'src', { mustExist: true }), (place) => kept(place, /\.vhd/)), ['done', []]);
row('delete: a file that is not there, nothing to do for a command\'s step', async (place) => { await place.ops.remove('p', 'no', { mustExist: false }); return state(place); }, START);
row('delete: silinx.json', ({ ops }) => ops.remove('p', 'silinx.json'), refused('silinx.json cannot be deleted', 400));
row('delete: a folder to the trash', then(({ ops }) => ops.remove('p', 'src', { trash: true }), (place) => kept(place, /\.vhd/)), differs(18, {
  server: ['done', ['.trash/p-TIME/src/a.vhd', '.trash/p-TIME/src/sub/b.vhd']], browser: ['done', []], folder: ['done', ['.trash/p-TIME/src/a.vhd', '.trash/p-TIME/src/sub/b.vhd']] }));
for (const [what, path] of [['folder', '.git'], ['file', '.git/config']]) row(`delete: a hidden ${what}, but in the browser's storage, where nothing else can`, then(async ({ ops, put }) => { await put('p/.git/config', 'x'); return ops.remove('p', path); }, (place) => kept(place, /git/)),
  differs(26, { server: [`'${path}': not deleted: hidden file or folder ('.git')`, ['p/.git/config']], browser: ['done', []], folder: [`'${path}': not deleted: hidden file or folder ('.git')`, ['p/.git/config']] }));
row('rename: a hidden file', then(async ({ ops, put }) => { await put('p/.env', 'x'); return ops.rename('p', '.env', 'env.txt'); }, (place) => kept(place, /env/)), ['\'.env\': not renamed: hidden file or folder (\'.env\')', ['p/.env']]);
row('delete: a folder that holds a hidden file', then(async ({ ops, put }) => { await put('p/src/.keep', 'x'); return ops.remove('p', 'src'); }, (place) => kept(place, /keep|a\.vhd/)),
  differs(26, { server: ['\'src\': not deleted: the folder holds a hidden file or folder (\'src/.keep\')', ['p/src/.keep', 'p/src/a.vhd']], browser: ['done', []], folder: ['\'src\': not deleted: the folder holds a hidden file or folder (\'src/.keep\')', ['p/src/.keep', 'p/src/a.vhd']] }));
row('delete: a folder that holds a hidden folder, two down', then(async ({ ops, put }) => { await put('p/src/sub/.git/config', 'x'); return ops.remove('p', 'src', { trash: true }); }, (place) => kept(place, /config/)),
  differs(26, { server: ['\'src\': not deleted: the folder holds a hidden file or folder (\'src/sub/.git\')', ['p/src/sub/.git/config']], browser: ['done', []], folder: ['\'src\': not deleted: the folder holds a hidden file or folder (\'src/sub/.git\')', ['p/src/sub/.git/config']] }));

// ---- a project renamed, deleted
const under = (dir, name) => [BENCH, 'notes.txt', 'silinx.json', 'src/a.vhd', 'src/sub/b.vhd'].map((f) => `${dir}${name}/${f}`);
for (const [what, to] of [['renamed', 'q'], ['renamed in its case alone', 'P']])
  row(`a project ${what}`, async (place) => { const r = await place.ops.renameProject('p', to); return [r, await kept(place, /./), JSON.parse((await place.disk())[`${to}/silinx.json`]).name, (await place.ops.open(to)).trusted ?? 'trusted']; }, [{ name: to }, under('', to), to, 'trusted']);
row('a project renamed, its .xise with it', async (place) => { await place.put('p/p.xise', '<x/>'); await place.ops.open('p'); await place.ops.renameProject('p', 'q'); return kept(place, /xise/); }, ['q/q.xise']);
row('a project renamed to one there in another case', async ({ ops }) => { await ops.create({ name: 'Q' }); return ops.renameProject('p', 'q'); }, refused('a project named \'Q\' already exists: choose another name', 409));
row('a project renamed to its name', ({ ops }) => ops.renameProject('p', 'p'), refused('\'p\' is the project\'s name already', 400));
row('a project renamed to no project\'s name', ({ ops }) => ops.renameProject('p', 'a b'), refused('invalid project name \'a b\': a letter, then up to 63 letters, digits, - and _', 400));
row('a project that is not there renamed', ({ ops }) => ops.renameProject('zz', 'b'), refused('project \'zz\' not found', 404));
row('a project deleted', async (place) => { await place.ops.removeProject('p'); return [await kept(place, /./), (await place.ops.list()).length]; }, differs(18, { server: [under('.trash/', 'p-TIME'), 0], browser: [[], 0], folder: [under('.trash/', 'p-TIME'), 0] }));
row('a folder that is no project deleted as one', then(async ({ ops, put }) => { await put('misc/x.txt', 'x'); return ops.removeProject('misc'); }, async (place) => (await kept(place, /misc/)).join() === (place.folders === false ? '' : 'misc/x.txt')), ['project \'misc\' not found', true]);
row('a damaged project deleted', async (place) => { await place.put('d/silinx.json', '{ <<<'); await place.ops.removeProject('d'); return [await kept(place, /(^|\/)d[-/]/), (await place.ops.list()).map((p) => p.name)]; },
  differs(18, { server: [['.trash/d-TIME/silinx.json'], ['p']], browser: [[], ['p']], folder: [['.trash/d-TIME/silinx.json'], ['p']] }));

// ---- a project of before
const OLD = { device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, board: 'basys2', top: 'a', simTop: '', files: [{ path: 'src/a.vhd', lang: 'vhdl', role: 'design' }], constraints: 'constraints/top.ucf', stimuli: {}, impl: {} };
// the project `name` opened as an earlier Silinx left it, in place of the one there: its files, what its opening said, what it is
async function opened({ ops, put, disk }, name, more = {}) {
  for (const f of Object.keys(await disk()).filter((x) => x.startsWith(`${name}/`))) await put(f, null);
  await put(`${name}/src/a.vhd`, VHDL);
  await put(`${name}/constraints/top.ucf`, 'NET "x" LOC = "B8";\n');
  for (const [f, text] of Object.entries(more)) await put(`${name}/${f}`, text);
  await put(`${name}/silinx.json`, JSON.stringify({ name, ...OLD }));
  const { moved } = await ops.open(name), again = await ops.open(name), d = await disk();
  return [Object.keys(d).filter((f) => f.startsWith(`${name}/`) && !/\/\./.test(f)).sort(), moved, again.moved ?? null, [again.top, again.board, again.constraints, again.files.map((f) => f.path).join()], JSON.parse(d[`${name}/silinx.json`]).version ?? 1];
}
const movedOld = (name) => [[`${name}/basys2/constraints/a.ucf`, `${name}/basys2/src/a.vhd`, `${name}/bench.circ.json`, `${name}/silinx.json`],
  `Project "${name}": its files moved into its device's folder, basys2/ (constraints, src), its version before kept.\nProject "${name}": basys2: its constraints file basys2/constraints/top.ucf renamed basys2/constraints/a.ucf, its top a's (a constraints file per top module, #8302), its version before kept.`,
  null, ['a', 'basys2', 'basys2/constraints/a.ucf', 'basys2/src/a.vhd'], 7];
row('a project of before (format 1, its files at its root) opened: moved, the same project', async (place) => { await place.ops.create({ name: 'old', start: 'circuit' }); return opened(place, 'old'); }, movedOld('old'));
row('a project of before, its device\'s folder there with nothing in it, opened', (place) => opened(place, 'p'), movedOld('p'));
for (const file of ['constraints/mine.txt', 'constraints/.keep']) row(`a project of before, its device's folder with a file in it (${file}), opened: the file left there`, async (place) => {
  await opened(place, 'p', { [`basys2/${file}`]: 'mine' });
  const d = await place.disk(); return [d[`p/basys2/${file}`], Object.keys(d).filter((f) => /a\.vhd$/.test(f)).length];
}, ['mine', 1]);

// ---- two writers
const C = (x) => `src/${x}.vhd vhdl design`;
row('two writers: four files at once', async (place) => { await Promise.all(['c', 'd', 'e', 'f'].map((x) => place.ops.write('p', `src/${x}.vhd`, VHDL))); return state(place); },
  with_([...TREE, 'src/c.vhd', 'src/d.vhd', 'src/e.vhd', 'src/f.vhd'], [A, B, C('c'), C('d'), C('e'), C('f')]));
row('two writers: a file renamed, another written', async (place) => { await Promise.all([place.ops.rename('p', 'src/a.vhd', 'src/a2.vhd'), place.ops.write('p', 'src/c.vhd', VHDL)]); return state(place); },
  with_([BENCH, 'notes.txt', 'src/a2.vhd', 'src/c.vhd', 'src/sub/b.vhd'], [B, C('a2'), C('c')]));
row('two writers: a file deleted, another written', async (place) => { await Promise.all([place.ops.remove('p', 'src/a.vhd'), place.ops.write('p', 'src/c.vhd', VHDL)]); return state(place); },
  with_([BENCH, 'notes.txt', 'src/c.vhd', 'src/sub/b.vhd'], [B, C('c')]));
row('two writers: one after the other', async (place) => { await place.ops.write('p', 'src/c.vhd', VHDL); await place.ops.write('p', 'src/d.vhd', VHDL); return state(place); }, with_([...TREE, 'src/c.vhd', 'src/d.vhd'], [A, B, C('c'), C('d')]));
row('two writers: a project renamed, a file written in it after', async (place) => {
  const [r, w] = await Promise.all([outcome(() => place.ops.renameProject('p', 'q')), outcome(() => place.ops.write('p', 'src/c.vhd', VHDL))]);
  // (whichever has the project's lock first: the write refused, its file nowhere; or its file, whole, gone with the project,
  // its entry too. Never one said written and lost)
  const written = !w.refused, now = await place.disk();
  assert.deepEqual(await state(place, 'q'), written ? with_([...TREE, 'src/c.vhd'], [A, B, C('c')]) : START);
  assert.deepEqual(Object.entries(now).filter(([f]) => /c\.vhd$/.test(f)), written ? [['q/src/c.vhd', VHDL]] : []);
  assert.equal(now['q/src/a.vhd'], VHDL);
  return [r.value, w.refused ?? 'project \'p\' not found', await kept(place, /^p\//)];
}, [{ name: 'q' }, 'project \'p\' not found', []]);
row('two writers: two saves over one revision', async ({ ops }) => { const p = await ops.open('p'), ifMatch = ops.etag(p); return [...(await Promise.all(['t1', 't2'].map((top) => outcome(() => ops.save('p', { ...p, top }, { ifMatch }))))).map((r) => r.refused ?? r.value.top), (await ops.open('p')).top]; },
  ['t1', 'the project \'p\' was changed meanwhile (by another tab or process)', 't1']);
row('two writers: two New Projects of one name', async ({ ops, meanwhile }) => {
  const make = () => outcome(() => ops.create({ name: 'n' }));
  let other;
  // (the server's second one asked between the first one's check of the name and its folder)
  if (meanwhile) meanwhile(() => (other = make())); else other = make();
  return [await make(), await other].map((r) => r.refused ?? 'made').sort();
}, ['made', 'project \'n\' already exists']);

// ---- a step that fails halfway: each change of the place failing in turn, once
/** What the failures of `run` leave, each different state once, in the order of the steps: '' as it was, else the files
 *  changed (~), new (+), gone (-) and its error when it is not the place's; `loses`: the operation removes files. */
async function failures(kind, run, { loses = false } = {}) {
  const states = [];
  for (let k = 1; ; k++) {
    const place = await started(kind), now = async () => Object.fromEntries(Object.entries(await place.disk()).map(([f, t]) => [stamp(f), t]));
    const was = await now(), { error, steps } = await place.failing(k, () => run(place));
    if (steps < k) { assert.equal(error, null); return states; }
    assert.ok(k < 80, 'its steps end');
    const is = await now(), all = [...new Set([...Object.keys(was), ...Object.keys(is)])].sort(), left = all.filter((f) => was[f] !== is[f]);
    // (never a file's text lost: at its path, or at another)
    if (!loses) for (const [f, t] of Object.entries(was)) if (!/silinx\.json$|bench\.circ\.json$|notes\.txt$/.test(f)) assert.ok(Object.values(is).filter((x) => x === t).length >= Object.values(was).filter((x) => x === t).length, `${kind}, step ${k}: ${f} lost`);
    const own = !error ? 'NO ERROR ' : error.message.includes(FULL) ? '' : `${said(error)} `;
    const text = `${own}${left.map((f) => `${was[f] === undefined ? '+' : is[f] === undefined ? '-' : '~'}${f}${is[f] === '' ? ' (empty)' : ''}`).join(' ')}`.trim();
    if (!states.includes(text)) states.push(text);
  }
}
const WHOLE = { server: [''], browser: [''], folder: [''] };   // (as it was, in every place)
function failing(what, run, each, opts) {
  used.add(22);
  test(`#9761 ${what}, each step failing: what is left (difference 22)`, async () => {
    for (const kind of ['server', 'browser', 'folder']) assert.deepEqual(await failures(kind, run, opts), each[kind], kind);
  });
}
failing('a new project', ({ ops }) => ops.create({ name: 'n', board: 'basys2' }), WHOLE);   // (the picked folder's: #9801)
failing('a file written over', ({ ops }) => ops.write('p', 'notes.txt', 'new'), WHOLE);
failing('a project saved, its top on its bench', async ({ ops }) => ops.save('p', { ...await ops.project('p'), top: 'tt' }), WHOLE);
// (the server's: its note, .silinx/change.json, written before the first step and removed after the last, #11406: either
// one refused, the change is made all the same, and the note left says only what is so already)
const NOTE = '+p/.silinx/change.json';
const byPath = (a, b) => (a.slice(1) < b.slice(1) ? -1 : 1), done = (left) => `NO ERROR ${left}`;
const noted = (left) => ({ ...WHOLE, server: [done(left), '', done([...left.split(' '), NOTE].sort(byPath).join(' '))] });
failing('a new file written', ({ ops }) => ops.write('p', 'src/n.vhd', 'new'), noted('~p/silinx.json +p/src/n.vhd'));   // (#11517)
failing('a file renamed', ({ ops }) => ops.rename('p', 'src/a.vhd', 'src/z.vhd'), noted('~p/silinx.json -p/src/a.vhd +p/src/z.vhd'));
// (#9798: never left under the name it goes through)
failing('a file renamed in its case alone', ({ ops }) => ops.rename('p', 'src/a.vhd', 'src/A.vhd'), noted('~p/silinx.json +p/src/A.vhd -p/src/a.vhd'));
failing('a folder renamed', ({ ops }) => ops.rename('p', 'src', 'rtl'), noted('+p/rtl/a.vhd +p/rtl/sub/b.vhd ~p/silinx.json -p/src/a.vhd -p/src/sub/b.vhd'));
// (deleted, what was held aside for it in the .trash not removed: it goes with the trash's old ones; in the picked folder,
// where it could not be held there, its bytes held in memory: deleted, nothing left)
const GONE = ['', 'NO ERROR +.trash/p-TIME/src/a.vhd ~p/silinx.json -p/src/a.vhd'], HELD = { server: ['NO ERROR ~p/silinx.json -p/src/a.vhd', ...GONE, `NO ERROR ${NOTE} ~p/silinx.json -p/src/a.vhd`], browser: [''], folder: ['NO ERROR ~p/silinx.json -p/src/a.vhd', ...GONE] };
failing('a file deleted', ({ ops }) => ops.remove('p', 'src/a.vhd'), HELD, { loses: true });
failing('a folder deleted to the trash', ({ ops }) => ops.remove('p', 'src', { trash: true }), noted('+.trash/p-TIME/src/a.vhd +.trash/p-TIME/src/sub/b.vhd ~p/silinx.json -p/src/a.vhd -p/src/sub/b.vhd'), { loses: true });
failing('a project renamed', ({ ops }) => ops.renameProject('p', 'q'), {
  server: [''],
  browser: [''],   // (never there twice, #9799)
  folder: ['', '-p/silinx.json +q/bench.circ.json +q/notes.txt +q/silinx.json +q/src/a.vhd +q/src/sub/b.vhd'] });
failing('a project renamed in its case alone', ({ ops }) => ops.renameProject('p', 'P'), {
  server: [''],
  browser: [''],   // (never there twice, #9799)
  folder: ['', '~p/silinx.json', 'NO ERROR +.rename-P-TIME/bench.circ.json +.rename-P-TIME/notes.txt +.rename-P-TIME/silinx.json +.rename-P-TIME/src/a.vhd +.rename-P-TIME/src/sub/b.vhd +P/bench.circ.json +P/notes.txt +P/silinx.json +P/src/a.vhd +P/src/sub/b.vhd -p/bench.circ.json -p/notes.txt -p/silinx.json -p/src/a.vhd -p/src/sub/b.vhd'] });
failing('a project deleted', ({ ops }) => ops.removeProject('p'), WHOLE, { loses: true });

test('#9761 every difference listed has its row', () => assert.deepEqual([...used].sort((a, b) => a - b), Object.keys(DIFFERENCES).map(Number)));
