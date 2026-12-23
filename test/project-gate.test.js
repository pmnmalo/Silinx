// The gate the page's commands go through while a project opens (#9934, web/js/project-gate.js): at once with none opening;
// after the opening when one is; not run when the project it was chosen in is no longer the open one; the commands that
// choose or leave a project, or change the view, never held.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { changing, closeGate, commandsEnded, gateHooks, loadedFor, projectLeft, projectsLeft, throughGate } from '../web/js/project-gate.js';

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

// (a history whose commands end one after the other, as web/js/history.js says them)
const historyOf = (...labels) => {
  const line = labels.map((label) => { let end; const over = new Promise((r) => { end = r; }); return { label, over, end: () => { line.shift(); end(); } }; });
  return { changing: (passes) => (line.length && !passes(line[0].label) ? line[0].label : null), ended: () => line[0].over, end: () => line[0].end() };
};

test('#9938 leaving a project waits for the command that changes it and those behind it; one not ended in time is named', async () => {
  const h = historyOf('Remove', 'Undo / Redo');
  let over = false;
  const r = commandsEnded(h).then((x) => { over = true; return x; });
  h.end(); await tick();
  assert.deepEqual([over, changing(h)], [false, 'Undo / Redo']);
  h.end();
  assert.equal(await r, null);
  assert.equal(await commandsEnded(h), null);
  assert.equal(await commandsEnded(historyOf('Add Source'), { limit: 5 }), 'Add Source');
});

test('#9938 a command that opens or leaves a project itself is not waited for: it would wait for its own end', async () => {
  for (const n of ['Import Project', 'New Project', 'Keep a Copy', 'Use Browser Storage', 'Reopen Lab']) assert.equal(await commandsEnded(historyOf(n)), null, n);
  const n = projectsLeft();
  projectLeft();
  assert.equal(projectsLeft(), n + 1);
});

test('#9938 what is waited for is told once when it is not over soon; nothing for a command that ends before', async () => {
  const told = [], waits = (n) => told.push(n), h = historyOf('Remove');
  const r = commandsEnded(h, { soon: 1, waits });
  while (!told.length) await new Promise((ok) => setTimeout(ok, 1));
  h.end();
  assert.equal(await r, null);
  const quick = historyOf('Add'), q = commandsEnded(quick, { soon: 5, waits });
  quick.end(); await q;
  await new Promise((ok) => setTimeout(ok, 15));
  assert.deepEqual(told, ['Remove']);
});

// (#10173: Check Bench's module still loading, another project opened: it checked that one, its files not read)
test('#10173 a command whose module is loaded first: run in its project; not on one opened, or opening, meanwhile, and said', async () => {
  const loading = () => { let done; const module = new Promise((r) => { done = () => r({ check: (f) => { ran.push(`${f} in ${project}`); return f; } }); }); return { module, done }; };
  const check = (l) => loadedFor('Check Bench', l.module, (m) => m.check('bench'));
  let l = loading(), r = check(l);
  assert.deepEqual(ran, [], 'its module first');
  l.done();
  assert.equal(await r, 'bench');
  assert.deepEqual([ran, said], [['bench in A'], []]);
  // B is the open project before the module is there, its files not read yet
  l = loading(); r = check(l);
  let open = closeGate();
  project = 'B'; l.done();
  assert.equal(await r, 'refused');
  assert.deepEqual([ran, said], [['bench in A'], ['Check Bench']]);
  open();
  // the module there first, C opened after it: held, then not done
  l = loading(); r = check(l); open = closeGate(); l.done();
  await tick();
  assert.deepEqual(ran, ['bench in A'], 'held');
  project = 'C'; open();
  assert.equal(await r, 'refused');
  assert.deepEqual([ran, said], [['bench in A'], ['Check Bench', 'Check Bench']]);
  // a module that cannot be loaded: its error
  await assert.rejects(loadedFor('Check Bench', Promise.reject(new Error('offline')), () => ran.push('no')), /^Error: offline$/);
  assert.deepEqual(ran, ['bench in A']);
});

// (#10173, #9938: from a menu the command is one the project left waits for, the gate closed after it only)
test('#10173 a command whose module is loaded first, chosen from a menu: the opening waits for it, and it for no opening', async () => {
  const h = historyOf('Check Bench');
  let done;
  const module = new Promise((r) => { done = () => r({ check: () => ran.push(`check in ${project}`) }); });
  const r = loadedFor('Check Bench', module, (m) => m.check()).then(() => h.end());
  const opening = commandsEnded(h).then((name) => { assert.equal(name, null); const open = closeGate(); project = 'B'; open(); });
  await tick();
  assert.equal(project, 'A');
  done(); await r; await opening;
  assert.deepEqual([ran, said, project], [['check in A'], [], 'B']);
});
