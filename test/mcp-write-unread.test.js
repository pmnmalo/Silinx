// The MCP's tools that write a whole file the assistant gives, over what it last read or wrote only (#9426,
// server/mcp-known.js): write_file refused, nothing written, when the user or another program changed the file since, or
// when it was never read; read again, written. A new file and the same text pass. The assistant's own other tools
// (set_top, set_fsm, a drawing's HDL made again, rename_file, rename_project) make no refusal, but where someone else had
// changed the file before them; what git or a version brings back is not known. import_source's replace, a PNML net's import.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp, exchange;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-write-unread-'));
  exchange = path.join(tmp, 'exchange');
  fs.mkdirSync(exchange);
  process.env.SILINX_MCP_FOLDER = exchange;
});
after(() => { delete process.env.SILINX_MCP_FOLDER; fs.rmSync(tmp, { recursive: true, force: true }); });
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const K = await import('../server/mcp-known.js');
let id = 0;
const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.content[0].text); return r; };
const refused = async (name, args, re) => { const r = await call(name, args); assert.equal(r.isError, true, r.content[0].text); assert.match(r.content[0].text, re); };
const project = async name => {
  await ok('new_project_from_example', { name, example: 'traffic-fpga' });
  const full = f => path.join(P.projectDir(name), f);
  return { full, disk: f => fs.readFileSync(full(f), 'utf8'), user: (f, t) => fs.writeFileSync(full(f), t), read: f => ok('read_file', { project: name, path: f }), write: (f, text) => ({ project: name, path: f, text }) };
};
const TIMER = 'basys2/src/timer.vhd', FSM = 'basys2/src/traffic.fsm.json';
const CHANGED = f => new RegExp(`'${f}' not written: it was changed since you last read or wrote it \\(by the user, or another program\\): read it again \\(read_file\\), then write your change of it`);
const UNREAD = f => new RegExp(`'${f}' not written: it is in the project already and you have not read it in this session: read it first \\(read_file\\), then write your change of it`);

test('#9426 write_file: a file the user changed since the reading refused, and left; read again, written; one never read refused; a new one and the same text pass', async () => {
  const p = await project('w1');
  const t0 = p.disk(TIMER);
  await refused('write_file', p.write(TIMER, '-- mine\n'), UNREAD(TIMER));
  assert.equal(p.disk(TIMER), t0);
  await ok('write_file', p.write(TIMER, t0));   // (the same text)
  await p.read(TIMER);
  p.user(TIMER, `${t0}-- the user's\n`);
  await refused('write_file', p.write(TIMER, `${t0}-- mine\n`), CHANGED(TIMER));
  assert.equal(p.disk(TIMER), `${t0}-- the user's\n`);
  await p.read(TIMER);
  await ok('write_file', p.write(TIMER, `${t0}-- the user's\n-- mine\n`));
  await ok('write_file', p.write(TIMER, `${t0}-- mine again\n`));   // (over what it wrote)
  p.user(TIMER, t0);
  await refused('write_file', p.write(TIMER, '-- x\n'), CHANGED(TIMER));
  // (a new file; deleted by the user and made again by them)
  await ok('write_file', p.write('basys2/src/new.vhd', '-- new\n'));
  await ok('write_file', p.write('basys2/src/new.vhd', '-- new 2\n'));
  fs.rmSync(p.full('basys2/src/new.vhd'));
  await ok('write_file', p.write('basys2/src/new.vhd', '-- new 3\n'));
  p.user('basys2/src/new.vhd', '-- theirs\n');
  await refused('write_file', p.write('basys2/src/new.vhd', '-- new 4\n'), CHANGED('basys2/src/new.vhd'));
});

test('#9426 a long file read in parts: known once all of them were read, in any order, of one text; until then refused, the part to read on said', async () => {
  const p = await project('w7'), F = 'basys2/src/long.txt', LINE = '0123456789abcde\n', MAX = 20000;
  const part = (start, project_ = 'w7') => ok('read_file', { project: project_, path: F, ...(start === undefined ? {} : { start }) });
  const on = n => new RegExp(`'${F}' not written: you have read a part of it only: read on from its character ${n} \\(read_file, start: ${n}\\), to its end, then write your change of it`);
  const long = n => LINE.repeat(Math.ceil(n / LINE.length)).slice(0, n);
  // (20,000 characters exactly: whole)
  p.user(F, long(MAX));
  let r = await part();
  assert.deepEqual(r.structuredContent.next, undefined);
  assert.ok(r.content[0].text.startsWith(long(MAX)) && !r.content[0].text.includes('more characters'));
  await ok('write_file', p.write(F, 'short\n'));
  // (one more)
  p.user(F, long(MAX + 1));
  r = await part();
  assert.deepEqual([r.structuredContent.length, r.structuredContent.next], [MAX + 1, MAX]);
  assert.match(r.content[0].text, /\n… \(1 more characters: the next part with start: 20000\)/);
  await refused('write_file', p.write(F, 'short\n'), on(MAX));
  assert.equal(p.disk(F), long(MAX + 1));
  r = await part(MAX);
  assert.deepEqual([r.structuredContent.start, r.structuredContent.next, r.content[0].text.slice(0, 1)], [MAX, undefined, long(MAX + 1).at(-1)]);
  await ok('write_file', p.write(F, 'short\n'));
  // (three parts out of order, one of them twice)
  p.user(F, long(50000));
  await part(40000); await part(0); await part(0);
  await refused('write_file', p.write(F, 'short\n'), on(MAX));
  await part(MAX);
  await ok('write_file', p.write(F, 'short\n'));
  // (changed between two parts, the same length: from the start again)
  p.user(F, long(30000));
  await part(0);
  p.user(F, long(30000).replace('0', 'x'));
  await refused('write_file', p.write(F, 'short\n'), CHANGED(F));
  await part(MAX);
  await refused('write_file', p.write(F, 'short\n'), on(0));
  await part(0);
  await ok('write_file', p.write(F, 'short\n'));
  // (a character of two units at the cut: whole in the next part)
  p.user(F, `${long(MAX - 1)}😀end`);
  r = await part();
  assert.equal(r.structuredContent.next, MAX - 1);
  assert.ok((await part(MAX - 1)).content[0].text.startsWith('😀end'));
  await ok('write_file', p.write(F, 'short\n'));
  await refused('read_file', { project: 'w7', path: F, start: 7 }, /start: 7 is past the end of 'basys2\/src\/long\.txt' \(6 characters\)/);
});

test('#9426 a report of build/ is never known: its text may be redacted', async () => {
  const p = await project('w8'), full = p.full('build/notes.txt');
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, 'a report\n');
  await p.read('build/notes.txt');
  assert.match(K.unreadRefusal(full, 'build/notes.txt', 'a report\n', 'x'), UNREAD('build/notes.txt'));
});

test('#9426 a Latin-1 file, its byte order mark or its case in the path: the same file, no refusal', async () => {
  const p = await project('w2'), F = 'basys2/src/notes.vhd';
  fs.writeFileSync(p.full(F), Buffer.from('-- acentuação\n', 'latin1'));
  await p.read(F);
  await ok('write_file', p.write(F, '-- acentuação 2\n'));
  assert.deepEqual(fs.readFileSync(p.full(F)), Buffer.from('-- acentuação 2\n', 'latin1'));
  await ok('write_file', p.write('./basys2//src/notes.vhd', '-- acentuação 3\n'));
  p.user(F, '\ufeff-- bom\n');
  await p.read(F);
  p.user(F, '-- bom\n');
  await ok('write_file', p.write(F, '-- bom 2\n'));
});

test('#9426 the assistant\'s own other tools: what they change of a file it knows makes no refusal; of one the user changed before, refused still', async () => {
  const p = await project('w3'), HDL = JSON.parse(p.disk(FSM)).generatedFile;
  await p.read(FSM); await p.read(HDL);
  const look = () => JSON.parse(p.disk(FSM));
  // (a state added by edit_fsm: the diagram and its HDL, both written by the tool)
  const was = p.disk(FSM), hdl = p.disk(HDL);
  await ok('edit_fsm', { project: 'w3', path: FSM, action: 'add_state', name: 'EXTRA' });
  assert.notEqual(p.disk(FSM), was);
  await ok('write_file', p.write(FSM, JSON.stringify({ ...look(), title: undefined }, null, 2)));
  // (its HDL made again from the diagram the assistant writes)
  const m = look();
  m.states[0].name = 'FIRST';
  await ok('write_file', p.write(FSM, JSON.stringify(m, null, 2)));
  assert.notEqual(p.disk(HDL), hdl);
  // (the user's change, then the tool's over it: the user's is not known)
  const u = look();
  u.states[1].name = 'USERS';
  p.user(FSM, JSON.stringify(u, null, 2));
  await ok('edit_fsm', { project: 'w3', path: FSM, action: 'add_state', name: 'MORE' });
  await refused('write_file', p.write(FSM, JSON.stringify(m, null, 2)), CHANGED(FSM));
  assert.ok(look().states.some(s => s.name === 'USERS'));
  // (the file renamed by the assistant, the project too: known still; and the user's change of it seen)
  await p.read(TIMER);
  await ok('rename_file', { project: 'w3', from: TIMER, to: 'basys2/src/tick.vhd' });
  await ok('write_file', p.write('basys2/src/tick.vhd', '-- tick\n'));
  await ok('rename_project', { project: 'w3', to: 'w3b' });
  await ok('write_file', { project: 'w3b', path: 'basys2/src/tick.vhd', text: '-- tick 2\n' });
  fs.writeFileSync(path.join(P.projectDir('w3b'), 'basys2/src/tick.vhd'), '-- theirs\n');
  await refused('write_file', { project: 'w3b', path: 'basys2/src/tick.vhd', text: '-- tick 3\n' }, CHANGED('basys2/src/tick.vhd'));
});

test('#9426 a version put back, and what is written when no call runs, are not the assistant\'s: read first', async () => {
  const p = await project('w4');
  await p.read(TIMER);
  await ok('versions', { project: 'w4', action: 'save', name: 'before' });
  const [v] = (await ok('versions', { project: 'w4', action: 'list' })).structuredContent.versions;
  await ok('write_file', p.write(TIMER, '-- mine\n'));
  await ok('versions', { project: 'w4', action: 'restore', version: v.id, path: TIMER });
  assert.notEqual(p.disk(TIMER), '-- mine\n');
  await refused('write_file', p.write(TIMER, '-- mine 2\n'), CHANGED(TIMER));
  await p.read(TIMER);
  await P.writeFile('w4', TIMER, '-- another\'s, in this process\n');
  await refused('write_file', p.write(TIMER, '-- mine 2\n'), CHANGED(TIMER));
});

test('#9426 a call\'s writes after it ended are not its own', async () => {
  const f = path.join(tmp, 'late.txt');
  let go;
  const late = new Promise(r => { go = r; });
  let end;
  await K.asOwn(true, async () => { K.wrote(f, 'one'); end = late.then(() => K.wrote(f, 'two')); });
  fs.writeFileSync(f, 'one');
  assert.equal(K.unreadRefusal(f, 'late.txt', 'one', 'x'), null);
  go(); await end;
  assert.match(K.unreadRefusal(f, 'late.txt', 'two', 'x'), /changed since you last read or wrote it/);
});

test('#9426 a change between the check and the write: refused, the change kept', async () => {
  const p = await project('w5');
  await p.read(TIMER);
  const { writeWhole } = await import('../server/mcp-util.js');
  // (the project's lock held as the write waits, its check done: the file changed meanwhile)
  const t0 = p.disk(TIMER);
  let release;
  const held = P.lockProject('w5', () => new Promise(r => { release = r; }));
  while (!release) await new Promise(r => setImmediate(r));
  const write = writeWhole('w5', TIMER, '-- mine\n');
  for (let i = 0; i < 50; i++) await new Promise(r => setImmediate(r));
  p.user(TIMER, `${t0}-- the user's\n`);
  release(); await held;
  assert.match((await write).refusal, CHANGED(TIMER));
  assert.equal(p.disk(TIMER), `${t0}-- the user's\n`);
  p.user(TIMER, t0);
  const { textTag, NO_FILE } = await import('../core/text-tag.js');
  await assert.rejects(P.writeFile('w5', TIMER, '-- x\n', { ifMatch: NO_FILE }), e => e.status === 412 && e.tag === textTag(p.disk(TIMER)));
  await P.writeFile('w5', 'basys2/src/n.vhd', '-- n\n', { ifMatch: NO_FILE });
  assert.deepEqual(await writeWhole('w5', TIMER, '-- known\n'), { converted: undefined });
});

test('#9426 import_source with replace, and a PNML net in place of a net: the same rule', async () => {
  const p = await project('w6');
  fs.writeFileSync(path.join(exchange, 'timer.vhd'), '-- the copy\n');
  const args = { project: 'w6', files: ['timer.vhd'], replace: true };
  const r = await call('import_source', args);
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, UNREAD(TIMER));
  await p.read(TIMER);
  await ok('import_source', args);
  assert.equal(p.disk(TIMER), '-- the copy\n');
  // the net
  await ok('new_source', { project: 'w6', type: 'petri', name: 'net' });
  const NET = (await P.fileTree('w6')).find(f => /net\.pn\.json$/.test(f));
  await ok('pnml', { project: 'w6', action: 'export', path: NET, file: 'net.pnml' });
  await ok('pnml', { project: 'w6', action: 'import', path: NET, file: 'net.pnml' });
  const n = JSON.parse(p.disk(NET));
  p.user(NET, JSON.stringify({ ...n, places: [...n.places, { id: 'pu', name: 'PU', x: 40, y: 40, tokens: 1 }] }, null, 2));
  await refused('pnml', { project: 'w6', action: 'import', path: NET, file: 'net.pnml' }, CHANGED(NET));
  assert.ok(JSON.parse(p.disk(NET)).places.some(x => x.name === 'PU'));
});
