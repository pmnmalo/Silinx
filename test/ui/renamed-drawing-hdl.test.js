// UI (#12230): a state diagram renamed (Rename…), another program changing its file as the rename is being done: the
// renamed one has the change and its HDL file is made from it at once, said; working alone, with the project shared, and its
// folder renamed just after such a change. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const A = 'basys2/src/traffic.fsm.json', B = 'basys2/src/lights.fsm.json';
const lines = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim());

// the move on the disk held until the other program has written the file (`go`)
const hold = (page) => page.eval(async () => {
  const { api } = await import('/js/api.js');
  const h = window.__move = { at: false, go: null };
  for (const k of ['renameFile', 'commitChange']) {
    const was = api[k];
    if (was) api[k] = async (...x) => { if (!h.at) { h.at = true; await new Promise((r) => { h.go = r; }); } return was(...x); };
  }
});
async function changedThen(page, name) {
  await page.waitFor(() => window.__move.at, [], { what: 'the move about to be done' });
  const f = path.join(env.server.workspace, name, A);
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll('"NIGHT"', '"DARK"'));
  await page.eval(() => window.__move.go());
}
async function made(page, name, drawing, hdl) {
  await page.waitConsole(new RegExp(`^${hdl} updated from ${drawing} \\(the drawing was changed outside Silinx\\)$`.replaceAll('.', '\\.'), 'm'));
  assert.match(await readWs(env, name, drawing), /"DARK"/);
  assert.match(await readWs(env, name, hdl), /S_DARK/);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
}
async function renamed(page, name) {
  await hold(page);
  await page.eval((f) => { import('/js/rename.js').then((m) => m.renameDialog(f)); }, A);
  const input = '.dlg-overlay input[type=text]';
  await page.waitFor((s) => [...document.querySelectorAll(s)].some((i) => i.value.endsWith('traffic.fsm.json')), [input], { what: 'Rename' });
  await page.eval((s) => { const i = [...document.querySelectorAll(s)].find((x) => x.value.endsWith('traffic.fsm.json')); i.value = i.value.replace('traffic.fsm.json', 'lights.fsm.json'); i.dispatchEvent(new Event('input', { bubbles: true })); }, input);
  await page.dialogButton('Rename');
  await changedThen(page, name);
  await made(page, name, B, 'basys2/src/traffic.vhd');
}

uiTest('#12230 a state diagram changed by another program as it is renamed: its HDL made from it at once', E, async (page) => {
  await makeProject(env, { name: 'RenHdl', template: 'traffic-fpga' });
  await page.openProject('RenHdl');
  await renamed(page, 'RenHdl');
});

uiTest('#12230 the same in a project shared live', E, async (page) => {
  await makeProject(env, { name: 'RenLive', template: 'traffic-fpga' });
  await page.openProject('RenLive');
  await page.eval(async () => { await (await import('/js/collab-share.js')).startSharing('Ana'); });
  await renamed(page, 'RenLive');
});

// (a change that falls in the middle of a folder's rename refuses it, said; this one comes just before, the page not told of it yet)
uiTest('#12230 its folder renamed, the drawing changed by another program just before: the same', E, async (page) => {
  await makeProject(env, { name: 'RenDir', template: 'traffic-fpga' });
  await page.eval(async () => {
    const { api } = await import('/js/api.js'), events = api.events;
    window.__held = false;
    api.events = (n, on, signal) => events(n, (ev) => { if (!window.__held || ev.watching) on(ev); }, signal);
  });
  await page.openProject('RenDir');
  await page.eval(() => { window.__held = true; });
  const f = path.join(env.server.workspace, 'RenDir', A);
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll('"NIGHT"', '"DARK"'));
  await page.eval(async () => { await (await import('/js/files-page.js')).moveFolder('basys2/src', 'basys2/hdl'); });
  await made(page, 'RenDir', 'basys2/hdl/traffic.fsm.json', 'basys2/hdl/traffic.vhd');
});

uiTest('#12230 a drawing with errors renamed: said once, its HDL file as it was', E, async (page) => {
  await makeProject(env, { name: 'RenErr', template: 'traffic-fpga' });
  const f = path.join(env.server.workspace, 'RenErr', A), m = JSON.parse(fs.readFileSync(f, 'utf8')), V = 'basys2/src/traffic.vhd';
  m.states[1].name = m.states[0].name;
  fs.writeFileSync(f, JSON.stringify(m));
  await page.openProject('RenErr');
  const was = await readWs(env, 'RenErr', V);
  await page.eval((a) => { import('/js/rename.js').then((r) => r.renameDialog(a)); }, A);
  const input = '.dlg-overlay input[type=text]';
  await page.waitFor((q) => [...document.querySelectorAll(q)].some((i) => i.value.endsWith('traffic.fsm.json')), [input], { what: 'Rename' });
  await page.eval((q) => { const i = [...document.querySelectorAll(q)].find((x) => x.value.endsWith('traffic.fsm.json')); i.value = i.value.replace('traffic.fsm.json', 'lights.fsm.json'); i.dispatchEvent(new Event('input', { bubbles: true })); }, input);
  await page.dialogButton('Rename');
  await page.waitConsole(/not updated: basys2\/src\/lights\.fsm\.json has errors: /);
  await new Promise((r) => setTimeout(r, 1500));   // (the folder's own check, which says it too if it was not said)
  const said = (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.equal(said.filter((l) => l.startsWith(`WARNING: ${V} not updated: ${B} has errors: `)).length, 1, said.join('\n'));
  assert.equal(said.length, 1, said.join('\n'));
  assert.equal(await readWs(env, 'RenErr', V), was);
});
