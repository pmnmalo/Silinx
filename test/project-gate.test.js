// The gate the page's commands go through while a project opens (#9934, web/js/project-gate.js): at once with none opening;
// after the opening when one is; not run when the project it was chosen in is no longer the open one; the commands that
// choose or leave a project, or change the view, never held.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeGate, gateHooks, throughGate } from '../web/js/project-gate.js';

let project, said, ran;
const run = (name) => throughGate(name, () => { ran.push(`${name} in ${project}`); return name; });
const tick = () => new Promise((r) => setImmediate(r));
beforeEach(() => { project = 'A'; said = []; ran = []; gateHooks({ project: () => project, refused: (n) => { said.push(n); return 'refused'; } }); });

test('no project opening: the command runs at once, its result and its error its own', () => {
  assert.equal(run('Remove'), 'Remove');
  assert.deepEqual(ran, ['Remove in A']);
  assert.throws(() => throughGate('Remove', () => { throw new Error('no'); }), /^Error: no$/);
});

test('a command chosen in the project before is not run on the new one, and is said', async () => {
  const open = closeGate();
  const r = run('Remove');
  project = 'B';
  await tick();
  assert.deepEqual([ran, said], [[], []], 'held');
  open();
  assert.equal(await r, 'refused');
  assert.deepEqual([ran, said], [[], ['Remove']]);
});

test('a command chosen in the new project, its files not read yet, runs once they are', async () => {
  const open = closeGate();
  project = 'B';
  const r = run('Add Source…');
  await tick();
  assert.deepEqual(ran, []);
  open();
  assert.equal(await r, 'Add Source…');
  assert.deepEqual([ran, said], [['Add Source… in B'], []]);
});

test('an opening that opened nothing (Cancel, an error): the command runs in the project it was chosen in; with none open before, too', async () => {
  let open = closeGate();
  const a = run('Remove');
  open(); await a;
  project = null; open = closeGate();
  const b = run('Tell Us Who You Are…');
  project = 'B'; open(); await b;
  assert.deepEqual([ran, said], [['Remove in A', 'Tell Us Who You Are… in B'], []]);
});

test('the project closed by the opening that failed: not run', async () => {
  const open = closeGate(), r = run('Remove');
  project = null; open();
  assert.equal(await r, 'refused');
  assert.deepEqual(ran, []);
});

test('two openings asked for: held until the last ends; an opening\'s end told twice counts once', async () => {
  const first = closeGate(), second = closeGate();
  project = 'C';
  const r = run('Add Source…');
  first(); first();
  await tick();
  assert.deepEqual(ran, []);
  second(); await r;
  assert.deepEqual(ran, ['Add Source… in C']);
});

test('an opening asked for as the command was about to run: its end too', async () => {
  const first = closeGate(), r = run('Remove');
  first();
  const second = closeGate();
  await tick();
  assert.deepEqual(ran, []);
  second(); await r;
  assert.deepEqual(ran, ['Remove in A']);
});

test('the commands that choose, make or leave a project, and the view\'s, are not held', () => {
  const open = closeGate();
  for (const n of ['New Project…', 'Open Project…', 'Open Project', 'Import Project…', 'Close Project', 'Open from GitHub Repository…', 'Open Workspace Folder…', 'Use Browser Storage', 'Zoom In', 'Theme', 'About Silinx']) assert.equal(run(n), n);
  assert.equal(ran.length, 11);
  open();
});

test('a held command that fails is its caller\'s to say', async () => {
  const open = closeGate(), r = throughGate('Remove', () => { throw new Error('no'); });
  open();
  await assert.rejects(r, /^Error: no$/);
});

test('the gate opens again however the opening ends: done, refused, failed, two asked one after the other; the next command runs at once', async () => {
  // (as web/js/project.js openProject: the gate closed as it is asked for, opened in its finally)
  let line = Promise.resolve();
  const opening = (fn) => { const read = closeGate(), r = line.then(fn).finally(read); line = r.catch(() => {}); return r; };
  await opening(async () => { project = 'B'; });
  assert.equal(run('Remove'), 'Remove');
  await opening(async () => undefined);   // (refused: a process running, Cancel)
  assert.equal(run('Remove'), 'Remove');
  await assert.rejects(opening(async () => { throw new Error('gone'); }), /^Error: gone$/);
  assert.equal(run('Remove'), 'Remove');
  const two = [opening(async () => { throw new Error('gone'); }).catch(() => {}), opening(async () => { project = 'C'; })];
  const r = run('Add Source…');
  await Promise.all(two);
  assert.equal(await r, 'refused', 'chosen in B');
  assert.equal(run('Remove'), 'Remove');
  assert.deepEqual(ran, ['Remove in B', 'Remove in B', 'Remove in B', 'Remove in C']);
});

test('a command that opens a project itself does not wait on its own gate, nor what it runs after', async () => {
  const opens = (to) => async () => { const read = closeGate(); try { await tick(); project = to; } finally { read(); } ran.push(`in ${project}`); return throughGate('Set as Top Module', () => 'done'); };
  for (const [name, to] of [['Import Project…', 'B'], ['New Project…', 'C'], ['Rename Project…', 'D'], ['Undo Rename', 'E']]) assert.equal(await throughGate(name, opens(to)), 'done', name);
  assert.deepEqual([ran, said], [['in B', 'in C', 'in D', 'in E'], []]);
});
