// A run test's regular expression that backtracks without end (#9764): Time Limit Exceeded in the page's run too. The page
// tries a text's pattern in a Worker (core/pattern-worker.js, here on Node's threads) and ends it when the test's time is
// over; core/grade-program.js takes its answer (`matches`) in a graded test and in Expected from the Reference; the
// grader's own process (server/grade.js) is stopped as before, and its next test graded.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { Worker as Thread } from 'node:worker_threads';
import { resolveObjectURL } from 'node:buffer';
import { gradeTests, summarize } from '../core/grade.js';
import { programExpected } from '../core/grade-program.js';
import { textPattern } from '../core/grade-program-format.js';
import { matchInWorker } from '../core/pattern-worker.js';
import { gradeSubmission } from '../server/grade.js';

// a browser's Worker on a thread of Node's: its script a Blob's, its messages' `data`
let ended = 0, started = 0;
class PageWorker {
  constructor(url) {
    started++;
    this.thread = resolveObjectURL(url).text().then(src => {
      const t = new Thread(`const { parentPort } = require('node:worker_threads'); const postMessage = m => parentPort.postMessage(m); let onmessage; parentPort.on('message', data => onmessage({ data })); ${src}`, { eval: true });
      t.on('message', data => this.onmessage({ data }));
      t.on('error', e => this.onerror(e));
      return t;
    });
  }
  postMessage(m) { this.thread.then(t => t.postMessage(m)); }
  terminate() { ended++; this.thread.then(t => t.terminate()); }
}
const WORKER = globalThis.Worker;
after(() => { globalThis.Worker = WORKER; });

const LETTERS = 40;   // (each letter more doubles the pattern's time: at 40, hours)
const NO_END = '/^(a+)+$/';
const exercise = (tests) => ({ silinxExercise: 1, id: 'lamp', title: 'Lamp', program: { board: 'arduino-uno' }, tests });
const run = (more = {}) => ({ id: 'run', visible: true, points: 10, kind: 'run', ms: 60, ...more });
const project = { name: 'lamp', version: 2, profile: 'embedded', board: 'arduino-uno', files: [] };
const bench = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', system: 'lamp', parts: [{ id: 'UNO', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }], wires: [] });
// (sends `n` letters a, then !, at 9600 baud: about 1 ms each)
const sends = n => ({ name: 's', project, files: new Map(Object.entries({ 'silinx.json': JSON.stringify(project), 'bench/bench.circ.json': bench,
  'uno/lamp.asm': `ldi r16, 103\nsts 0xC4, r16\nldi r16, 0x08\nsts 0xC1, r16\nldi r18, ${n}\nnext:\nldi r17, 0x61\nrcall send\ndec r18\nbrne next\nldi r17, 0x21\nrcall send\nloop:\nrjmp loop\nsend:\nlds r16, 0xC0\nsbrs r16, 5\nrjmp send\nsts 0xC6, r17\nret\n` })) });
const page = async (ex, sub, matches) => summarize(ex, 's', await gradeTests(ex, sub, { matches }));
const said = r => [r.verdict, r.design.messages, r.design.warnings, r.tests.map(t => [t.verdict, ...t.messages])];
const LATE = ['TLE', 'the test took more than 2 s'];

test('#9764 a pattern whose time is over: Time Limit Exceeded, the next test graded; one that is met or not, as before; a plain text not asked', async () => {
  const asked = [];
  const ex = exercise([run({ limits: { seconds: 2 }, expect: [{ text: NO_END }] }), run({ id: 'met', expect: [{ text: '/^a+!$/' }] }), run({ id: 'not', expect: [{ text: '/b/' }] }), run({ id: 'plain', expect: [{ text: 'a!' }] })]);
  const r = await page(ex, sends(5), async (re, text, ms) => { asked.push([String(re), text, ms > 0 && ms <= 60000]); return re.source === '^(a+)+$' ? null : re.test(text); });
  assert.deepEqual(said(r), ['TLE', [], [], [LATE, ['AC'], ['WA', 'at 60 ms: the serial port has not sent anything like /b/ (it has sent "aaaaa!")'], ['AC']]]);
  assert.deepEqual(asked, [[NO_END, 'aaaaa!', true], ['/^a+!$/', 'aaaaa!', true], ['/b/', 'aaaaa!', true]]);
  assert.equal(textPattern('a').re, null);
});

test('#9764 Expected from the Reference: a pattern whose time is over fills nothing and says so', async () => {
  const t = run({ expect: [{ pin: 'D7' }, { text: NO_END }] });
  assert.deepEqual(await programExpected(exercise([t]), t, sends(5), { seconds: 2, matches: async () => null }), { expect: null, pins: 0, unmet: [], problems: [LATE[1]] });
});

test('#9764 the page\'s Worker: a match and none, its Worker ended; a pattern without end stopped at its time, the thread that asked free meanwhile; no Worker, in place', { timeout: 60000 }, async () => {
  globalThis.Worker = PageWorker;
  assert.deepEqual([await matchInWorker(/^a+!$/i, 'AAA!', 30000), await matchInWorker(/b/, 'aaa!', 30000)], [true, false]);
  assert.deepEqual([started, ended], [2, 2]);
  let ticks = 0;
  const beat = setInterval(() => ticks++, 20);
  try {
    const ex = exercise([run({ limits: { seconds: 2 }, expect: [{ text: NO_END }] }), run({ id: 'next', expect: [{ text: '/!$/' }] })]);
    assert.deepEqual(said(await page(ex, sends(LETTERS), matchInWorker)), ['TLE', [], [], [LATE, ['AC']]]);
  } finally { clearInterval(beat); }
  assert.ok(ticks > 5, `${ticks} ticks`);
  assert.deepEqual([started, ended], [4, 4]);
  globalThis.Worker = class { constructor() { throw new Error('refused'); } };
  assert.deepEqual([await matchInWorker(/a/, 'a', 1000), await matchInWorker(/b/, 'a', 1000)], [true, false]);
});

test('#9764 the grader\'s own process: the same verdict, the next test graded', { timeout: 120000 }, async () => {
  const r = await gradeSubmission(exercise([run({ limits: { seconds: 4 }, expect: [{ text: NO_END }] }), run({ id: 'next', expect: [{ text: '/!$/' }] })]), sends(LETTERS));
  assert.deepEqual(said(r), ['TLE', [], [], [['TLE', 'the test took more than 4 s'], ['AC']]]);
});
