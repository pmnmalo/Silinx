// UI (#8478, #8135: the Board Emulator's #4002 part 4 in Try it; the bench's Try it since #8372): a follower follows the
// owner's Try it on the bench's drawing, two participants in one test: the owner runs Try it (gates, on the Basys2): the
// follower's own starts on its bench's drawing; the owner's switches (clicked on the board) and a button (held, then let
// go) are the follower's board's too, its LEDs the same; the owner pauses and changes the rate (a factor of real time,
// then a clock's rate): the follower's Try it too; the owner stops: the follower's too. A follower's own click on its
// board is browsing alone (the owner's next switch not followed), and nothing of a follower's reaches the owner: not its
// switch, not its pause, not its stop (the owner's run neither paused, stopped nor started again): a viewer's and an
// editor's alike. Its own run is its own while it browses alone, as the old Try it view's was; Follow Ana puts the
// owner's back on it (its switches as the owner's, its run, its rate). One who joins while the owner's runs gets it as it
// is then (its switches set, running). The Spartan-3E Starter Kit's knob turned by the owner: the follower's as far (#8496).
// No warnings at either page.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { folderBase } from '../../core/import-source.js';
import { BENCH_DOC, boardArtOf, clickOnBoard, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BAR = '.doc:not([hidden]) .circuit-editor .circ-simbar';

const warnings = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|AVISO|ERROR|ERRO)/.test(l));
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
// the bench's run: its board's switches and buttons as set, its LEDs lit, running, its rate; null while it does not run
const look = (id) => {
  const ed = window.SilinxApp.findDoc(id)?.circuitEditor, s = ed?.simulating() ? ed.sim() : null;
  const p = ed?.getModel().parts.find((q) => q.type?.startsWith('fpga-')), leds = p && s?.boards?.()[p.id]?.leds;
  if (!s?.shared || !leds) return null;
  const sh = s.shared();
  return JSON.stringify({ inputs: Object.fromEntries(Object.entries(sh.boards).sort()), leds: leds.map((v) => Math.round(v)), running: sh.running, rate: sh.speed });
};
const board = async (page) => JSON.parse(await page.eval(look, BENCH_DOC));
// (the follower's board as the owner's, within 20 s)
const same = async (page, fp, what) => {
  const want = await page.eval(look, BENCH_DOC);
  let got;
  for (const end = Date.now() + 20000; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if ((got = await fp.eval(look, BENCH_DOC)) === want) return JSON.parse(want);
  assert.fail(`${what}: the follower's ${got}, the owner's ${want}`);
};
const settle = (page) => new Promise((r) => setTimeout(r, 800)).then(() => board(page));
const on = (b, res, k) => b.inputs[JSON.stringify(['basys2', res, k])] === true;
// the owner's run: its time, and whether it is the same run (not stopped and started again) as when `mark` was called
const mark = (page) => page.eval((id) => { window.__run = window.SilinxApp.findDoc(id).circuitEditor.sim(); }, BENCH_DOC);
const ownerRun = (page) => page.eval((id) => { const ed = window.SilinxApp.findDoc(id).circuitEditor; return { simulating: ed.simulating(), same: ed.sim() === window.__run, time: ed.sim()?.time ?? 0 }; }, BENCH_DOC);
// the owner shares gates (on the Basys2), a follower joins by `role`'s link, the owner runs Try it: both run it; `late`:
// the follower joins once the owner's runs, `before(page, sel)` done then
async function shared(page, name, role, { late = false, before = async () => {}, board = 'basys2', project = { template: 'gates-fpga' } } = {}) {
  await makeProject(env, { name, ...project });
  await page.setViewport(1440, 1000);
  await page.openProject(name);
  if (!project.template) assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  const link = await page.eval(async (r) => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return r === 'edit' ? m.editorsLink() : m.sharedLink(); }, role);
  let fp = late ? null : await join(link, 'Rui');
  await page.eval(() => { import('/js/try-it.js').then((m) => m.tryIt({})); });
  await page.waitFor((id) => window.SilinxApp.findDoc(id)?.circuitEditor?.sim()?.shared?.().running, [BENCH_DOC], { what: 'the owner\'s Try it', timeout: 120000 });
  if (late) { await before(page, await boardArtOf(page, board)); fp = await join(link, 'Rui'); }
  await fp.setViewport(1440, 1000);
  await fp.waitFor((id) => window.Silinx.active?.id === id && window.SilinxApp.findDoc(id)?.circuitEditor?.sim()?.shared?.().running, [BENCH_DOC], { what: 'the follower\'s Try it', timeout: 120000 });
  return { fp, sel: await boardArtOf(page, board), fsel: await boardArtOf(fp, board) };
}
const stopSharing = (page) => page.eval(async () => (await import('/js/collab-share.js')).stopSharing());
// the follower's Follow Ana (its toolbar's presence menu)
async function followAgain(fp) {
  await fp.click('.collab-presence .collab-btn');
  await fp.waitForSelector('body > .menu-popup');
  await fp.click('body > .menu-popup .mi', { text: 'Follow Ana' });
  await fp.waitConsole(/^Following Ana: their documents, views and selection\.$/m);
}

uiTest('#8478 a viewer follows the owner\'s Try it on the bench: its switches and a button, the LEDs, pause, rate and stop; its own click, pause and stop its own alone', E, async (page) => {
  const { fp, sel, fsel } = await shared(page, 'GatesTry', 'view');
  try {
    const first = await same(page, fp, 'the same board');
    // the owner's switches: the follower's too, its LEDs the same (SW1 and SW0 on: 3, a prime, gates' LEDs lit)
    await clickOnBoard(page, sel, 'sw0');
    await clickOnBoard(page, sel, 'sw1');
    await settle(page);
    const two = await same(page, fp, 'two switches on');
    assert.deepEqual([on(two, 'sw', 0), on(two, 'sw', 1)], [true, true]);
    assert.notDeepEqual(two.leds, first.leds, 'the switches changed the LEDs');
    // a button held, then let go
    const release = await clickOnBoard(page, sel, 'btn0', { hold: true });
    await settle(page);
    assert.equal(on(await same(page, fp, 'a button pressed'), 'btn', 0), true);
    await release();
    await settle(page);
    assert.equal(on(await same(page, fp, 'the button let go'), 'btn', 0), false);
    // the owner pauses, then changes the rate: a factor of real time, then a clock's rate
    await page.click(`${BAR} .sysemu-run`);
    assert.equal((await same(page, fp, 'paused')).running, false);
    const rate = (v) => page.eval((b, x) => { const s = document.querySelector(`${b} select.sysemu-speed`); s.value = x; s.dispatchEvent(new Event('change')); }, BAR, v);
    await rate('0.01');
    assert.equal((await same(page, fp, 'a factor of real time')).rate, '0.01');
    await rate('hz:1000');
    assert.equal((await same(page, fp, 'a clock\'s rate')).rate, 'hz:1000');
    await page.click(`${BAR} .sysemu-run`);
    assert.equal((await same(page, fp, 'running again')).running, true);
    // the owner stops, then runs it again: the follower's too
    await stopBench(page);
    await fp.waitFor((id) => !window.SilinxApp.findDoc(id)?.circuitEditor?.simulating(), [BENCH_DOC], { what: 'the follower\'s Try it stopped', timeout: 30000 });
    await page.eval(() => { import('/js/try-it.js').then((m) => m.tryIt({})); });
    await page.waitFor((id) => window.SilinxApp.findDoc(id)?.circuitEditor?.sim()?.shared?.().running, [BENCH_DOC], { what: 'the owner\'s Try it again', timeout: 120000 });
    await same(page, fp, 'its Try it again');
    // the follower's own click on its board: browsing alone; nothing of it on the owner's; the owner's next switch not followed
    await mark(page);
    await clickOnBoard(fp, fsel, 'sw3');
    await fp.waitConsole(/^Browsing alone: Ana is no longer followed \(Follow Ana, in the toolbar, follows them again\)\.$/m);
    await clickOnBoard(page, sel, 'sw2');
    await new Promise((r) => setTimeout(r, 1000));
    const [mine, theirs] = [await board(fp), await board(page)];
    assert.deepEqual([on(mine, 'sw', 2), on(mine, 'sw', 3)], [false, true], 'its own switch, not the owner\'s next');
    assert.deepEqual([on(theirs, 'sw', 2), on(theirs, 'sw', 3)], [true, false], 'the follower\'s switch not the owner\'s');
    // its own pause, then its own stop: the owner's run neither paused nor stopped, nor started again
    const t0 = (await ownerRun(page)).time;
    await fp.click(`${BAR} .sysemu-run`);
    await fp.waitFor((id) => window.SilinxApp.findDoc(id)?.circuitEditor?.sim()?.shared?.().running === false, [BENCH_DOC], { what: 'the follower paused' });
    await stopBench(fp);
    await new Promise((r) => setTimeout(r, 1500));
    const after = await ownerRun(page);
    assert.deepEqual([after.simulating, after.same, (await board(page)).running], [true, true, true]);
    assert.ok(after.time > t0, `the owner's run went on: ${t0} → ${after.time}`);
    // Follow Ana: the owner's run on its own again, its own switch off, the owner's on
    await followAgain(fp);
    const again = await same(page, fp, 'the owner\'s run again');
    assert.deepEqual([on(again, 'sw', 2), on(again, 'sw', 3), again.running], [true, false, true]);
    assert.deepEqual(await warnings(fp), []);
    assert.deepEqual(await warnings(page), []);
    assert.deepEqual(fp.errors, []);
  } finally { await fp.close(); await stopSharing(page); }
}, { timeout: 420000 });

uiTest('#8478 an editor joins while the owner\'s Try it runs on the bench: its run as it is; its own button and stop its own alone, not the owner\'s', E, async (page) => {
  // (SW0 on and the rate 1/10 of real time before the editor joins)
  const { fp, fsel } = await shared(page, 'GatesTryEd', 'edit', { late: true, before: async (p, s) => {
    await clickOnBoard(p, s, 'sw0');
    await p.eval((b) => { const x = document.querySelector(`${b} select.sysemu-speed`); x.value = '0.1'; x.dispatchEvent(new Event('change')); }, BAR);
    await settle(p);
  } });
  try {
    const now = await same(page, fp, 'the owner\'s run as it is');
    assert.deepEqual([on(now, 'sw', 0), now.rate, now.running], [true, '0.1', true]);
    await mark(page);
    const t0 = (await ownerRun(page)).time, leds = (await board(page)).leds;
    // the editor's own button, held then let go: browsing alone, the owner's board as it was
    const release = await clickOnBoard(fp, fsel, 'btn0', { hold: true });
    await fp.waitConsole(/^Browsing alone: Ana is no longer followed \(Follow Ana, in the toolbar, follows them again\)\.$/m);
    assert.equal(on(await board(fp), 'btn', 0), true);
    await release();
    const theirs = await board(page);
    assert.deepEqual([on(theirs, 'btn', 0), theirs.leds], [false, leds]);
    // its own stop: the owner's run goes on, the same one
    await stopBench(fp);
    await new Promise((r) => setTimeout(r, 1500));
    const after = await ownerRun(page);
    assert.deepEqual([after.simulating, after.same, (await board(page)).running], [true, true, true]);
    assert.ok(after.time > t0, `the owner's run went on: ${t0} → ${after.time}`);
    assert.deepEqual(await warnings(fp), []);
    assert.deepEqual(await warnings(page), []);
    assert.deepEqual(fp.errors, []);
    // the owner stops; one who joins then: no Try it of its own (a fresh run is not the owner's)
    await stopBench(page);
    const link = await page.eval(async () => (await import('/js/collab-share.js')).sharedLink());
    const vp = await join(link, 'Eva');
    try {
      await vp.waitFor((id) => window.Silinx.active?.id === id, [BENCH_DOC], { what: 'the bench\'s drawing in front', timeout: 60000 });
      await new Promise((r) => setTimeout(r, 3000));
      assert.equal(await vp.eval((id) => window.SilinxApp.findDoc(id).circuitEditor.simulating(), BENCH_DOC), false);
      assert.deepEqual(await warnings(vp), []);
    } finally { await vp.close(); }
  } finally { await fp.close(); await stopSharing(page); }
}, { timeout: 300000 });

// (#8496) the Spartan-3E Starter Kit's knob: its LEDs its detents (ROT_A rising, ROT_B low clockwise)
const KNOB = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity knob is
  port (clk, rot_a, rot_b : in std_logic; led : out std_logic_vector(7 downto 0));
end knob;
architecture rtl of knob is
  signal a0 : std_logic := '1';
  signal n : unsigned(7 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      a0 <= rot_a;
      if a0 = '0' and rot_a = '1' then if rot_b = '0' then n <= n + 1; else n <= n - 1; end if; end if;
    end if;
  end process;
  led <= std_logic_vector(n);
end rtl;
`;

uiTest('#8478 a viewer follows the owner\'s knob on the bench (the Spartan-3E Starter Kit\'s): its detents, its LEDs, its mark', E, async (page) => {
  const name = 'KnobShared', b = 's3e-starter';
  const { fp, sel, fsel } = await shared(page, name, 'view', { board: folderBase(b), project: { board: b, device: resolveBoard(b).device, files: { [`${folderBase(b)}/src/knob.vhd`]: KNOB }, top: 'knob' } });
  try {
    const knob = (p, s) => p.eval((x) => document.querySelector(`${x} .circ-bd-knob .circ-enc-mark`)?.getAttribute('transform').match(/^rotate\(([-\d.]+) /)[1], s);
    // two detents clockwise on the owner's board: the follower's knob turned as far, its LEDs 2
    await clickOnBoard(page, sel, 'rot-cw');
    await clickOnBoard(page, sel, 'rot-cw');
    // (the owner's design's count first: its detents run on the board's time)
    const counted = (n) => page.waitFor((id, x) => { const ed = window.SilinxApp.findDoc(id).circuitEditor, p = ed.getModel().parts.find((q) => q.type?.startsWith('fpga-')); const l = ed.sim()?.boards?.()[p.id]?.leds; return l && l.slice(0, 2).map(Math.round).join() === x; }, [BENCH_DOC, n], { what: `LEDs ${n}`, timeout: 30000 });
    await counted('0,1');
    const theirs = await same(page, fp, 'the knob turned twice');
    assert.deepEqual([theirs.leds.slice(0, 2), await knob(page, sel)], [[0, 1], '36']);
    assert.equal(await knob(fp, fsel), '36');
    // one back: both at a detent
    await clickOnBoard(page, sel, 'rot-ccw');
    await counted('1,0');
    assert.deepEqual((await same(page, fp, 'the knob turned back')).leds.slice(0, 2), [1, 0]);
    assert.equal(await knob(fp, fsel), '18');
    assert.deepEqual([await warnings(page), await warnings(fp)], [[], []]);
  } finally { await fp.close(); await stopSharing(page); }
}, { timeout: 300000 });
