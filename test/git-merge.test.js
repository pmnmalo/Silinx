// A pull's drawings merged object by object through the system's git (#3197, server/git-merge.js, server/git.js gitPull)
// against a local bare repository (no network): the traffic example's state diagram changed on both sides. Different
// objects: merged at once (git's text merge of its JSON never used: the repository's info/attributes), its HDL made
// again from the merged drawing, a merge commit. The same object: nothing pulled, its conflict named (`drawings`), then
// resolved "theirs" by the choice, its HDL made again and simulated as its model, in VHDL (its file) and in Verilog. A
// resolution that is no valid drawing (a transition to a removed state) pulls nothing. A text file changed on both
// sides (#4214): apart, merged at once by its lines; the same lines, nothing pulled and its hunks named (`texts`), then
// resolved by the choices per hunk, never with git's markers; the merged HDL compiled, elaborated and simulated, the
// Verilog file and the VHDL one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scratchEnv, ROOT } from './server-helpers.js';
import { viewHdl } from '../core/view-hdl.js';
import { readStamp } from '../core/hdl-cache.js';
import { normalizeFsm, generateFsm } from '../core/fsm.js';
import { randomVectors, runHdl, runModel } from './fsm-sim.js';
import { simulate } from '../core/compile.js';

let tmp, ws, bare;
const G = await import('../server/git.js');
const { ensureDrawingAttributes } = await import('../server/git-merge.js');
const FSM = 'src/traffic.fsm.json';
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
// a drawing changed in a folder, its HDL made again from it (as its editor does)
function change(dir, fn) {
  const f = path.join(dir, FSM);
  const m = readJson(f);
  fn(m);
  fs.writeFileSync(f, `${JSON.stringify(m, null, 2)}\n`);
  const r = viewHdl(FSM, JSON.stringify(m), { linked: () => false });
  assert.deepEqual(r.errors, []);
  fs.writeFileSync(path.join(dir, m.generatedFile), r.text);
  return m;
}
let n = 0;
// another author: a fresh clone, a change, pushed
function theirs(fn) {
  const dir = path.join(tmp, 'theirs', String(++n));
  sh(tmp, 'clone', '--quiet', bare, dir);
  const m = change(dir, fn);
  sh(dir, 'commit', '--quiet', '-am', `Theirs ${n}`);
  sh(dir, 'push', '--quiet');
  return m;
}
const mine = async (fn) => { const m = change(path.join(ws, 'traffic'), fn); await G.gitCommit('traffic', `Mine ${++n}`); return m; };
const t = (m, id) => m.transitions.find((x) => x.id === id);

before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-git-merge-'));
  ws = process.env.SILINX_WORKSPACE;
  fs.writeFileSync(path.join(tmp, 'gitconfig'), '[user]\n\tname = Ana Aluna\n\temail = ana@example.com\n[init]\n\tdefaultBranch = main\n');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', HOME: tmp });
  G.GIT_TESTING.localRemotes = true;
  bare = path.join(tmp, 'traffic.git');
  fs.mkdirSync(bare);
  sh(bare, 'init', '--quiet', '--bare');
  sh(bare, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  const seed = path.join(tmp, 'seed');
  fs.cpSync(path.join(ROOT, 'examples', 'traffic-fpga'), seed, { recursive: true });
  sh(seed, 'init', '--quiet');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '--quiet', '-m', 'Starter');
  sh(seed, 'push', '--quiet', bare, 'HEAD:main');
  await G.gitClone({ url: bare, name: 'traffic' });
});
after(() => { G.GIT_TESTING.localRemotes = false; fs.rmSync(tmp, { recursive: true, force: true }); });

test('different objects changed on both sides: merged at once, the HDL made again from the merged drawing, a merge commit', async () => {
  const dir = path.join(ws, 'traffic');
  theirs((m) => { t(m, 't2').cond = 'not req'; m.states[3].x += 30; });
  await mine((m) => { t(m, 't3').cond = 'req and not night'; m.states[0].x += 20; });
  const r = await G.gitPull('traffic');
  assert.deepEqual(r.resolved, [FSM]);
  assert.ok(r.files.includes(FSM));
  const m = readJson(path.join(dir, FSM));
  assert.deepEqual([t(m, 't2').cond, t(m, 't3').cond], ['not req', 'req and not night']);
  assert.equal(m.states[0].x, readJson(path.join(ROOT, 'examples', 'traffic-fpga', FSM)).states[0].x + 20);
  assert.equal(readStamp(fs.readFileSync(path.join(dir, m.generatedFile), 'utf8')).body, viewHdl(FSM, JSON.stringify(m), { linked: () => false }).text);   // (its silinx-sync line aside, #5872)
  // (git never merged the JSON as text: Silinx's attributes; the merge committed, nothing left to commit)
  assert.match(fs.readFileSync(path.join(dir, '.git', 'info', 'attributes'), 'utf8'), /^# Silinx \(#3197\)[^\n]*\n\*\.sch\.json merge=binary\n(?:\*\.\w+\.json merge=binary\n)*\*\.circ\.json merge=binary\n/);
  assert.equal(sh(dir, 'log', '-1', '--format=%P').trim().split(' ').length, 2);
  assert.deepEqual((await G.gitStatus('traffic')).files, []);
  await G.gitPush('traffic');
});

test('the same object changed differently: nothing pulled and its conflict named; resolved theirs, its HDL simulating as its model in VHDL and Verilog', async () => {
  const dir = path.join(ws, 'traffic');
  const want = theirs((m) => { t(m, 't1').cond = 'night or req'; });
  await mine((m) => { t(m, 't1').cond = 'night and not req'; });
  const head = sh(dir, 'rev-parse', 'HEAD');
  await assert.rejects(G.gitPull('traffic'), (e) => {
    assert.equal(e.message, `git pull: a conflict in ${FSM}, src/traffic.vhd: nothing was pulled, the project's files are as they were`);
    assert.equal(e.hint, 'The same objects of a drawing changed here and on GitHub: choose mine or theirs for each, then Pull again.');
    assert.deepEqual(e.drawings, [{ path: FSM, kind: 'fsm', conflicts: [{ id: 'transitions/t1', label: 'transitions t1', mine: 'changed (cond)', theirs: 'changed (cond)' }] }]);
    return true;
  });
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  assert.ok(!fs.existsSync(path.join(dir, '.git', 'MERGE_HEAD')));
  assert.equal(t(readJson(path.join(dir, FSM)), 't1').cond, 'night and not req');
  // a choice for an object that is not the conflict's: still asked
  await assert.rejects(G.gitPull('traffic', { resolve: { [FSM]: { 'states/s1': 'theirs' } } }), { status: 409 });
  const r = await G.gitPull('traffic', { resolve: { [FSM]: { 'transitions/t1': 'theirs' } } });
  assert.deepEqual(r.resolved, [FSM]);
  const m = readJson(path.join(dir, FSM));
  assert.deepEqual(t(m, 't1'), t(want, 't1'));
  const hdl = fs.readFileSync(path.join(dir, m.generatedFile), 'utf8');
  const fm = normalizeFsm(m);
  const vectors = randomVectors(fm, 100, 5);
  assert.deepEqual(runHdl(hdl, 'vhdl', fm, vectors), runModel(fm, vectors));
  assert.deepEqual(runHdl(generateFsm(fm, 'verilog').code, 'verilog', fm, vectors), runModel(fm, vectors));
  assert.deepEqual((await G.gitStatus('traffic')).files, []);
  await G.gitPush('traffic');
});

test('a resolution that is no valid drawing pulls nothing: a transition to a state the resolution removed', async () => {
  const dir = path.join(ws, 'traffic');
  theirs((m) => { m.states.find((s) => s.id === 's2').comment = 'theirs'; m.transitions.push({ id: 't99', from: 's1', to: 's2', cond: 'req and night', outputs: {} }); });
  await mine((m) => { m.states = m.states.filter((s) => s.id !== 's2'); m.transitions = m.transitions.filter((x) => x.from !== 's2' && x.to !== 's2'); });
  const head = sh(dir, 'rev-parse', 'HEAD');
  await assert.rejects(G.gitPull('traffic', { resolve: { [FSM]: { 'states/s2': 'mine' } } }), (e) => {
    assert.match(e.message, /^git pull: src\/traffic\.fsm\.json: the resolution is not a valid drawing: transitions t99: points at s2, which the resolution left out.*: nothing was pulled$/);
    assert.equal(e.hint, 'Choose the other side for an object, then Pull again.');
    assert.equal(e.status, 422);
    return true;
  });
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  assert.ok(!fs.existsSync(path.join(dir, '.git', 'MERGE_HEAD')));
  assert.equal(readJson(path.join(dir, FSM)).states.some((s) => s.id === 's2'), false);
  const r = await G.gitPull('traffic', { resolve: { [FSM]: { 'states/s2': 'theirs' } } });
  assert.deepEqual(r.resolved, [FSM]);
  assert.ok(readJson(path.join(dir, FSM)).transitions.some((x) => x.id === 't99'));
});

test('#4202 through git: a state and a transition both sides added under the same ids: merged at once, both kept, theirs renamed; simulated in VHDL and Verilog', async () => {
  const dir = path.join(ws, 'traffic');
  const add = (m, x, to) => {
    const s = `s${Math.max(...m.states.map((o) => +o.id.slice(1))) + 1}`, tr = `t${Math.max(...m.transitions.map((o) => +o.id.slice(1))) + 1}`;
    m.states.push({ id: s, name: 'S0', x, y: 600, outputs: {} });
    m.transitions.push({ id: tr, from: s, to, cond: 'done', outputs: {} });
    return [s, tr];
  };
  let ids;
  theirs((m) => { ids = add(m, 900, 's3'); });
  await mine((m) => { add(m, 700, 's1'); });
  const r = await G.gitPull('traffic');
  assert.deepEqual(r.resolved, [FSM]);
  const m = readJson(path.join(dir, FSM));
  const [s, tr] = ids, s2 = `s${+s.slice(1) + 1}`;
  assert.deepEqual(m.states.filter((o) => o.name === 'S0' || o.name === 'S1').map((o) => [o.id, o.name, o.x]), [[s, 'S0', 700], [s2, 'S1', 900]]);
  assert.deepEqual([t(m, tr).from, t(m, tr).to], [s, 's1']);
  assert.ok(m.transitions.some((o) => o.from === s2 && o.to === 's3' && o.id !== tr));
  const fm = normalizeFsm(m);
  const vectors = randomVectors(fm, 80, 3);
  assert.deepEqual(runHdl(fs.readFileSync(path.join(dir, m.generatedFile), 'utf8'), 'vhdl', fm, vectors), runModel(fm, vectors));
  assert.deepEqual(runHdl(generateFsm(fm, 'verilog').code, 'verilog', fm, vectors), runModel(fm, vectors));
  assert.deepEqual((await G.gitStatus('traffic')).files, []);
  await G.gitPush('traffic');
});

// a text file changed by another author (pushed) and here (committed)
function theirsText(f, fn) {
  const dir = path.join(tmp, 'theirs', String(++n));
  sh(tmp, 'clone', '--quiet', bare, dir);
  for (const [file, edit] of Object.entries(f)) fs.writeFileSync(path.join(dir, file), edit(fs.readFileSync(path.join(dir, file), 'utf8')));
  sh(dir, 'commit', '--quiet', '-am', `Theirs ${n}`);
  sh(dir, 'push', '--quiet');
}
async function mineText(f) {
  const dir = path.join(ws, 'traffic');
  for (const [file, edit] of Object.entries(f)) fs.writeFileSync(path.join(dir, file), edit(fs.readFileSync(path.join(dir, file), 'utf8')));
  await G.gitCommit('traffic', `Mine ${++n}`);
}
const SEG7 = "4'd7:  seg = 7'b1111000;";
test('#4214 text files changed on both sides: apart merged at once; the same lines resolved per hunk; the merged HDL simulated in Verilog and VHDL', async () => {
  const dir = path.join(ws, 'traffic');
  const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
  const before = { seg: read('src/sevenseg.v'), timer: read('src/timer.vhd') };
  // apart: git merges them itself, as Silinx would
  theirsText({ 'src/timer.vhd': (t) => t.replace('END_S    : integer := 3;', 'END_S    : integer := 4;') });
  await mineText({ 'src/timer.vhd': (t) => t.replace('YELLOW_S : integer := 2;', 'YELLOW_S : integer := 3;') });
  let r = await G.gitPull('traffic');
  assert.deepEqual([r.resolved, r.merged], [undefined, undefined]);
  assert.equal(read('src/timer.vhd'), before.timer.replace('END_S    : integer := 3;', 'END_S    : integer := 4;').replace('YELLOW_S : integer := 2;', 'YELLOW_S : integer := 3;'));
  await G.gitPush('traffic');
  // the same lines: nothing pulled, the hunks named; the conflict of the VHDL file's, apart, merged with it
  theirsText({ 'src/sevenseg.v': (t) => t.replace(SEG7, "4'd7:  seg = 7'b1011000;   // 7 with its top-left segment"), 'src/timer.vhd': (t) => t.replace('CARS_S   : integer := 5;', 'CARS_S   : integer := 6;') });
  await mineText({ 'src/sevenseg.v': (t) => t.replace(SEG7, "4'd7:  seg = 7'b1111000;   // 7: a, b, c"), 'src/timer.vhd': (t) => t.replace('CARS_S   : integer := 5;', 'CARS_S   : integer := 8;') });
  const head = sh(dir, 'rev-parse', 'HEAD');
  const mineSeg = read('src/sevenseg.v');
  await assert.rejects(G.gitPull('traffic'), (e) => {
    assert.equal(e.message, 'git pull: a conflict in src/sevenseg.v, src/timer.vhd: nothing was pulled, the project\'s files are as they were');
    assert.equal(e.hint, 'The same lines of a file changed here and on GitHub: choose mine, theirs or both for each conflict, or write its lines, then Pull again.');
    assert.equal(e.resolvable, true);
    assert.deepEqual(e.drawings, []);
    assert.deepEqual(e.texts.map((x) => [x.path, x.hunks.map((h) => [h.id, h.mine.map((l) => l.trim()), h.theirs.map((l) => l.trim()), h.at.mine])]), [
      ['src/sevenseg.v', [['h1', ["4'd7:  seg = 7'b1111000;   // 7: a, b, c"], ["4'd7:  seg = 7'b1011000;   // 7 with its top-left segment"], 53]]],
      ['src/timer.vhd', [['h1', ['constant CARS_S   : integer := 8;                -- cars green: at least 5 s'], ['constant CARS_S   : integer := 6;                -- cars green: at least 5 s'], 36]]]]);
    assert.equal(e.texts[0].mine, mineSeg);
    return true;
  });
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  assert.ok(!fs.existsSync(path.join(dir, '.git', 'MERGE_HEAD')));
  assert.equal(read('src/sevenseg.v'), mineSeg);
  // one file's choices only: still asked, for the other
  await assert.rejects(G.gitPull('traffic', { resolve: { 'src/sevenseg.v': { h1: 'theirs' } } }), (e) => { assert.deepEqual(e.texts.map((x) => x.path), ['src/timer.vhd']); return true; });
  r = await G.gitPull('traffic', { resolve: { 'src/sevenseg.v': { h1: 'theirs' }, 'src/timer.vhd': { h1: { text: '    constant CARS_S   : integer := 7;                -- cars green: at least 7 s\n' } } } });
  assert.deepEqual(r.merged, ['src/sevenseg.v', 'src/timer.vhd']);
  const seg = read('src/sevenseg.v'), timer = read('src/timer.vhd');
  assert.match(seg, /4'd7: {2}seg = 7'b1011000; {3}\/\/ 7 with its top-left segment\n/);
  assert.match(timer, /^ {4}constant CARS_S {3}: integer := 7; {16}-- cars green: at least 7 s$/m);
  for (const x of [seg, timer]) assert.doesNotMatch(x, /^(<<<<<<<|=======|>>>>>>>)/m);
  assert.deepEqual((await G.gitStatus('traffic')).files, []);
  assert.equal(sh(dir, 'log', '-1', '--format=%P').trim().split(' ').length, 2);
  // the merged HDL: the Verilog display shows its new 7, the VHDL timer elaborates and runs
  const tb = `module tb; reg clk = 0; always #1 clk = ~clk; wire [6:0] seg; wire dp; wire [3:0] an; reg [2:0] phase = 3'b000; reg rst = 1; wire done, blink; wire [3:0] left;
  sevenseg #(.REFRESH(1000)) d (.clk(clk), .digits(16'hfff7), .points(4'b0000), .seg(seg), .dp(dp), .an(an));
  timer #(.TICK(8)) t (.clk(clk), .rst(rst), .phase(phase), .done(done), .blink(blink), .left(left));
  initial begin #4 rst = 0; #4 $display("seg=%b an=%b", seg, an); #200 $display("done=%b left=%d", done, left); $finish; end endmodule`;
  const s = simulate([{ path: 'src/sevenseg.v', text: seg }, { path: 'src/timer.vhd', text: timer }, { path: 'tb.v', text: tb }], 'tb', { until: 1e6 });
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.design.diags.filter((d) => d.severity === 'warning').map((d) => d.message), []);
  assert.deepEqual(s.sim.log.map((e) => String(e.text).trim()), ['seg=1011000 an=1110', 'done=1 left= 0', 'simulation finished ($finish) at 208 ns']);
  await G.gitPush('traffic');
});

test('#4203: an older Silinx\'s attributes (no circuit) made the current ones, the repository\'s other lines kept; written once', async () => {
  const gitDir = path.join(tmp, 'attrs');
  fs.mkdirSync(path.join(gitDir, 'info'), { recursive: true });
  const f = path.join(gitDir, 'info', 'attributes');
  fs.writeFileSync(f, '*.png binary\n# Silinx (#3197): the drawings are merged by their objects, never as text\n*.sch.json merge=binary\n*.asm.json merge=binary\n*.fsm.json merge=binary\n*.tt.json merge=binary\n*.bool.json merge=binary\n*.pn.json merge=binary\n*.vhd text\n');
  assert.equal(await ensureDrawingAttributes(gitDir), true);
  assert.equal(fs.readFileSync(f, 'utf8'), `*.png binary\n# Silinx (#3197): the drawings are merged by their objects, never as text\n${['sch', 'asm', 'fsm', 'tt', 'bool', 'pn', 'circ'].map((k) => `*.${k}.json merge=binary\n`).join('')}*.vhd text\n`);
  assert.equal(await ensureDrawingAttributes(gitDir), false);
  // (git itself says a circuit is merged as binary)
  sh(tmp, 'init', '--quiet', 'attrs-repo');
  await ensureDrawingAttributes(path.join(tmp, 'attrs-repo', '.git'));
  assert.equal(sh(path.join(tmp, 'attrs-repo'), 'check-attr', 'merge', 'src/breadboard.circ.json').trim(), 'src/breadboard.circ.json: merge: binary');
});
