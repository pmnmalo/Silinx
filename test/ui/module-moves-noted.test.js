// UI: a module's moves and copies, Implement in…, Remove with local copies (#11672) Convert to Schematic (#11711), a device's rename (#11712) and its change (#11713), as one noted change (#11619, core/library-moves.js asMove, core/whole-change.js), from its row's menu: a
// drawing moved to the bench and Make Local Copy each ask for their writes in one request, one step of Undo and Redo, the test bench
// that leaves the project's list back in it; a move that a stop left halfway finished as the project opens, said, in Portuguese
// too. (Each stop: test/module-moves-noted.test.js, test/change-note.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, readWs } from './harness.js';

let env, P, CASES;
before(async () => {
  env = await setupUi();
  if (env.skip) return;
  process.env.SILINX_WORKSPACE = env.server.workspace; process.env.SILINX_CONFIG_DIR = env.server.configDir;   // (the server's modules read here: its workspace, its key)
  P = await import('../../server/projects.js');
  ({ CASES } = await import('../fixtures/module-moves-cases.mjs'));
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const count = (page) => page.eval(() => {
  const real = window.fetch;
  window.__sent = [];
  window.fetch = (url, opts) => { if (opts?.method && opts.method !== 'GET') window.__sent.push(`${opts.method} ${String(url).replace(/^.*\/projects\/[^/]+/, '')}`); return real(url, opts); };
});
const sent = async (page) => (await page.eval(() => window.__sent)).filter((r) => r === 'PUT ' || /\/(change|rename|file)\b/.test(r));
const settled = (page, path_, there) => page.waitFor((f, t) => window.Silinx.fileTree.includes(f) === t && !window.SilinxApp.history.busy(), [path_, there], { what: `${path_} ${there ? 'there' : 'gone'}` });
const listed = (page) => page.eval(() => window.Silinx.project.files.map((f) => f.path).sort());
const problems = async (page, from = 0) => (await page.consoleText()).slice(from).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
// the module's row's menu's item `sub`, or `item` of its submenu
async function pick(page, mod, sub, item = null) {
  await page.waitFor((m) => document.querySelector(`#hier .row[data-module="${m}"]`), [mod], { what: `${mod}'s row` });
  await page.eval((m) => document.querySelector(`#hier .row[data-module="${m}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 40 })), mod);
  await page.waitForSelector('body > .menu-popup');
  if (!item) { await page.click('body > .menu-popup > .mi', { text: sub }); return; }
  await page.eval((t) => [...document.querySelectorAll('body > .menu-popup > .mi')].find((x) => x.querySelector('.lbl')?.textContent.trim() === t).dispatchEvent(new MouseEvent('mouseenter')), sub);
  await page.waitForSelector('body > .menu-popup > .menu-popup.sub');
  await page.click('body > .menu-popup > .menu-popup.sub .mi', { text: item });
}

uiTest('#11619 a drawing moved to the bench: one request, one step of Undo, its test bench out of the list and back', E, async (page) => {
  await CASES['a drawing to the bench'].make(P, 'ToBench');
  await page.openProject('ToBench');
  await count(page);
  const was = await listed(page);
  assert.deepEqual(was, ['basys2/sim/tb_gates.vhd', 'basys2/src/gates.vhd']);
  await pick(page, 'gates', 'Move to', 'Bench');
  await page.waitConsole(/^Move to the bench: gates \(basys2\/src\/gates\.sch\.json → src\/gates\.sch\.json\)/m);
  assert.deepEqual(await sent(page), ['POST /change']);
  await settled(page, 'src/gates.sch.json', true);
  assert.deepEqual(await listed(page), []);
  assert.deepEqual(await problems(page), ['WARNING: basys2/sim/tb_gates.vhd left out of the project: a bench has no HDL test bench, its simulation is Try it\'s (#8219); its file is kept.']);
  await page.eval(() => window.SilinxApp.history.undo());
  await settled(page, 'basys2/src/gates.vhd', true);
  assert.deepEqual(await listed(page), was);
  await page.eval(() => window.SilinxApp.history.redo());
  await settled(page, 'basys2/src/gates.vhd', false);
  assert.deepEqual(await listed(page), []);
});

uiTest('#11619 Make Local Copy: one request, one step of Undo', E, async (page) => {
  await CASES['Make Local Copy'].make(P, 'Local');
  await page.openProject('Local');
  await count(page);
  const from = (await page.consoleText()).length, pong = await readWs(env, 'Local', 'basys2/src/pong.v');
  await pick(page, 'debounce', 'Make Local Copy');   // (its device's row: that device's)
  await page.waitConsole(/^Make Local Copy: debounce copied into basys2 as debounce_basys2 /m);
  assert.deepEqual(await sent(page), ['POST /change']);
  await settled(page, 'basys2/src/debounce_basys2.v', true);
  assert.match(await readWs(env, 'Local', 'basys2/src/pong.v'), /\bdebounce_basys2 /);
  await page.eval(() => window.SilinxApp.history.undo());
  await settled(page, 'basys2/src/debounce_basys2.v', false);
  assert.equal(await readWs(env, 'Local', 'basys2/src/pong.v'), pong);
  assert.deepEqual(await problems(page, from), []);
});

const LINES = { en: 'Project "Half": the move of the module gates to the bench, stopped halfway, was finished.', pt: 'Projeto "Half": a passagem do módulo gates para a bancada, parada a meio, foi terminada.' };
uiTest('#11619 a move that a stop left halfway: finished as the project opens, said once, in Portuguese too', E, async (page) => {
  const c = CASES['a drawing to the bench'], { noteText } = await import('../../server/change-note.js');
  await c.make(P, 'Half');
  let change = null;
  await c.run({ ...P, commitChange: async (n, x) => { change = x; } }, 'Half');
  // (the state a stop leaves after the drawing moved and its HDL file was deleted: the description names both where they were)
  const dir = path.join(env.server.workspace, 'Half');
  await fs.mkdir(path.join(dir, '.silinx'), { recursive: true });
  await fs.writeFile(path.join(dir, '.silinx', 'command.json'), await noteText('Half', { change }, '.silinx/command.json'));
  await fs.mkdir(path.join(dir, 'src'), { recursive: true });
  await fs.rename(path.join(dir, 'basys2/src/gates.sch.json'), path.join(dir, 'src/gates.sch.json'));
  await fs.rm(path.join(dir, 'basys2/src/gates.vhd'));
  await page.openProject('Half');
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [LINES.en], { what: LINES.en });
  assert.deepEqual(await listed(page), []);
  assert.equal((await page.consoleText()).split(LINES.en).length, 2, 'said once');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [LINES.pt], { what: LINES.pt });
  assert.deepEqual(await problems(page), []);
});

const BENCH = 'bench.circ.json', UCF = 'basys2/constraints/gates.ucf', ED = '.doc:not([hidden]) .circuit-editor';
const chips = async (name) => JSON.parse(await readWs(env, name, BENCH)).parts.filter((p) => p.type === 'module:inv').map((p) => p.id);
uiTest('#11672 Implement in…: one request for the chip off the bench, its module in the device and its pins', E, async (page) => {
  await CASES['Implement in, the bench\'s module'].make(P, 'Implement');
  await page.openProject('Implement');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=CHIP1]`), [ED], { what: 'the chip drawn' });
  const from = (await page.consoleText()).length;
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'CHIP1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-implement-in`), [ED], { what: 'its Implement in' });
  await page.eval((ed) => { const s = document.querySelector(`${ed} .circ-implement-in`); s.value = 'basys2'; s.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  await count(page);
  await page.click(`${ED} .circ-implement-go`);
  await page.waitConsole(/^basys2\/constraints\/gates\.ucf: a on B2, y on A3$/m);
  assert.deepEqual(await sent(page), ['POST /change']);
  await settled(page, 'basys2/src/inv.v', true);
  assert.deepEqual([await chips('Implement'), /NET "a"\s+LOC = "B2"/.test(await readWs(env, 'Implement', UCF))], [[], true]);
  assert.equal(await page.eval(() => window.Silinx.fileTree.includes('src/inv.v')), false);
  assert.deepEqual(await problems(page, from), []);
});

const IMPLEMENTED = { en: 'Project "HalfIn": the implementation of the module inv in basys2, stopped halfway, was finished.', pt: 'Projeto "HalfIn": a implementação do módulo inv em basys2, parada a meio, foi terminada.' };
uiTest('#11672 Implement in… that a stop left with the chip gone and nothing else: finished as the project opens, said once, in Portuguese too', E, async (page) => {
  const c = CASES['Implement in, the bench\'s module'], { noteText } = await import('../../server/change-note.js');
  await c.make(P, 'HalfIn');
  let change = null;
  await c.run({ ...P, commitChange: async (n, x) => { change = x; } }, 'HalfIn');
  const dir = path.join(env.server.workspace, 'HalfIn');
  await fs.mkdir(path.join(dir, '.silinx'), { recursive: true });
  await fs.writeFile(path.join(dir, '.silinx', 'command.json'), await noteText('HalfIn', { change }, '.silinx/command.json'));
  await fs.writeFile(path.join(dir, BENCH), change.writes.find((w) => w.path === BENCH).text);
  await page.openProject('HalfIn');
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [IMPLEMENTED.en], { what: IMPLEMENTED.en });
  assert.equal((await page.consoleText()).split(IMPLEMENTED.en).length, 2, 'said once');
  assert.deepEqual([await chips('HalfIn'), await page.eval(() => window.Silinx.fileTree.filter((f) => /inv\.v$/.test(f))), /NET "a"\s+LOC = "B2"/.test(await readWs(env, 'HalfIn', UCF))], [[], ['basys2/src/inv.v'], true]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [IMPLEMENTED.pt], { what: IMPLEMENTED.pt });
  assert.deepEqual(await problems(page), []);
});

const LIB = 'lib/debounce.v', COPY = 'basys2/src/debounce_basys2.v';
uiTest('#11672 Remove and Delete File of a used Library module with Make Local Copies: one request, one step of Undo and Redo', E, async (page) => {
  await CASES['Remove with local copies, the files deleted'].make(P, 'Remove');
  await page.openProject('Remove');
  const row = '#hier .row[data-key="library"] + ul .row[data-module="debounce"] .lbl', asked = (text) => page.waitFor((t) => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].some((b) => b.textContent === t), [text], { what: text });
  await page.waitFor((r) => document.querySelector(r), [row], { what: 'the Library\'s row' });
  await count(page);
  const files = ['basys2/src/pong.v', BENCH], was = await Promise.all(files.map((f) => readWs(env, 'Remove', f))), from = (await page.consoleText()).length;
  await page.rightClick(row);
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await asked('Make Local Copies');
  await page.dialogButton('Make Local Copies');
  await asked('Remove and Delete File');
  await page.dialogButton('Remove and Delete File');
  await page.waitConsole(/^Make Local Copy: debounce copied into basys2 as debounce_basys2 /m);
  await settled(page, LIB, false);
  assert.deepEqual(await sent(page), ['POST /change']);
  const now = await Promise.all(files.map((f) => readWs(env, 'Remove', f)));
  assert.match(now[0], /\bdebounce_basys2 /);
  assert.doesNotMatch(now[1], /"module:debounce"/);
  await page.eval(() => window.SilinxApp.history.undo());
  await settled(page, LIB, true);
  assert.deepEqual([await Promise.all(files.map((f) => readWs(env, 'Remove', f))), await page.eval((f) => window.Silinx.fileTree.includes(f), COPY)], [was, false]);
  await page.eval(() => window.SilinxApp.history.redo());
  await settled(page, LIB, false);
  assert.deepEqual([await Promise.all(files.map((f) => readWs(env, 'Remove', f))), await page.eval((f) => window.Silinx.fileTree.includes(f), COPY)], [now, true]);
  assert.deepEqual(await problems(page, from), []);
});

const REMOVED = { en: 'Project "HalfOut": the removal of debounce, with local copies, stopped halfway, was finished.', pt: 'Projeto "HalfOut": a remoção de debounce, com cópias locais, parada a meio, foi terminada.' };
uiTest('#11672 a removal that a stop left with its copy made and nothing else: finished as the project opens, said once, in Portuguese too', E, async (page) => {
  const c = CASES['Remove with local copies, the files deleted'], { noteText } = await import('../../server/change-note.js');
  await c.make(P, 'HalfOut');
  let change = null;
  await c.run({ ...P, commitChange: async (n, x) => { change = x; } }, 'HalfOut');
  const dir = path.join(env.server.workspace, 'HalfOut');
  await fs.mkdir(path.join(dir, '.silinx'), { recursive: true });
  await fs.writeFile(path.join(dir, '.silinx', 'command.json'), await noteText('HalfOut', { change }, '.silinx/command.json'));
  await fs.writeFile(path.join(dir, COPY), change.writes.find((w) => w.path === COPY).text);
  await page.openProject('HalfOut');
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [REMOVED.en], { what: REMOVED.en });
  assert.equal((await page.consoleText()).split(REMOVED.en).length, 2, 'said once');
  assert.match(await readWs(env, 'HalfOut', 'basys2/src/pong.v'), /\bdebounce_basys2 /);
  assert.deepEqual(await page.eval(() => window.Silinx.fileTree.filter((f) => /debounce/.test(f)).sort()), change.writes.filter((w) => w.was === null).map((w) => w.path).sort());
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [REMOVED.pt], { what: REMOVED.pt });
  assert.deepEqual(await problems(page), []);
});

const BOTH = 'basys2/src/both.v', SCH = 'basys2/src/g1.sch.json';
uiTest('#11711 Convert to Schematic of a module of a file of two: one request, one step of Undo and Redo', E, async (page) => {
  await CASES['Convert to Schematic, a module of a file of two'].make(P, 'Convert');
  await page.openProject('Convert');
  await count(page);
  const from = (await page.consoleText()).length, was = await readWs(env, 'Convert', BOTH);
  await pick(page, 'g1', 'Convert to Schematic (editable)…');
  await page.waitConsole(/^'g1' converted to the schematic basys2\/src\/g1\.sch\.json /m);
  assert.deepEqual(await sent(page), ['POST /change']);
  await settled(page, SCH, true);
  assert.doesNotMatch(await readWs(env, 'Convert', BOTH), /module g1/);
  await page.eval(() => window.SilinxApp.history.undo());
  await settled(page, SCH, false);
  assert.equal(await readWs(env, 'Convert', BOTH), was);
  await page.eval(() => window.SilinxApp.history.redo());
  await settled(page, SCH, true);
  assert.doesNotMatch(await readWs(env, 'Convert', BOTH), /module g1/);
  assert.deepEqual(await problems(page, from), []);
});

const CONVERTED = { en: 'Project "HalfSch": the conversion of the module g1 to a schematic, stopped halfway, was finished.', pt: 'Projeto "HalfSch": a conversão do módulo g1 num esquemático, parada a meio, foi terminada.' };
uiTest('#11711 a conversion that a stop left with the module\'s code in no file: finished as the project opens, said once, in Portuguese too', E, async (page) => {
  const c = CASES['Convert to Schematic, a module of a file of two'], { noteText } = await import('../../server/change-note.js');
  await c.make(P, 'HalfSch');
  let change = null;
  await c.run({ ...P, commitChange: async (n, x) => { change = x; } }, 'HalfSch');
  const dir = path.join(env.server.workspace, 'HalfSch');
  await fs.mkdir(path.join(dir, '.silinx'), { recursive: true });
  await fs.writeFile(path.join(dir, '.silinx', 'command.json'), await noteText('HalfSch', { change }, '.silinx/command.json'));
  await fs.writeFile(path.join(dir, BOTH), change.writes.find((w) => w.path === BOTH).text);
  await page.openProject('HalfSch');
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [CONVERTED.en], { what: CONVERTED.en });
  assert.equal((await page.consoleText()).split(CONVERTED.en).length, 2, 'said once');
  assert.deepEqual([JSON.parse(await readWs(env, 'HalfSch', SCH)).generatedFile, /module g1/.test(await readWs(env, 'HalfSch', 'basys2/src/g1.v'))], ['basys2/src/g1.v', true]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [CONVERTED.pt], { what: CONVERTED.pt });
  assert.deepEqual(await problems(page), []);
});

uiTest('#11712 a device alone renamed: one request, its folder with it, its open file open at its new path; renamed again', E, async (page) => {
  await CASES['Rename of a device alone'].make(P, 'Alone');
  await page.openProject('Alone');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await count(page);
  const part = JSON.parse(await readWs(env, 'Alone', BENCH)).parts.find((p) => p.label === 'basys2').id;
  await page.eval(async (id) => (await import('/js/device-rename.js')).renameSingleDevice({ id, label: 'basys2' }, 'main', { show: false }), part);
  await settled(page, 'main/src/top.vhd', true);
  assert.deepEqual(await sent(page), ['POST /change']);
  const at = async () => [JSON.parse(await readWs(env, 'Alone', BENCH)).parts.map((p) => p.label), JSON.parse(await readWs(env, 'Alone', 'silinx.json')).files.map((f) => f.path.split('/')[0]).filter((d, i, l) => l.indexOf(d) === i), await page.eval(() => window.Silinx.docs.map((d) => d.path).filter((f) => /top\.vhd$/.test(f ?? '')))];
  assert.deepEqual(await at(), [['main'], ['main'], ['main/src/top.vhd']]);
  assert.match(await page.consoleText(), /^The device basys2 renamed main, its folder with it\.$/m);
  await page.eval(async (id) => (await import('/js/device-rename.js')).renameSingleDevice({ id, label: 'main' }, 'lights', { show: false }), part);
  await settled(page, 'lights/src/top.vhd', true);
  assert.deepEqual(await at(), [['lights'], ['lights'], ['lights/src/top.vhd']]);
  assert.deepEqual(await problems(page), []);
});

const NAMED = { en: 'Project "HalfNamed": the rename of the device basys2 to main, stopped halfway, was finished.', pt: 'Projeto "HalfNamed": a mudança de nome do dispositivo basys2 para main, parada a meio, foi terminada.' };
uiTest('#11712 a rename that a stop left with its folder moved and its bench not: finished as the project opens, said once, in Portuguese too', E, async (page) => {
  const c = CASES['Rename of a device alone'], { noteText } = await import('../../server/change-note.js');
  await c.make(P, 'HalfNamed');
  let change = null;
  await c.run({ ...P, commitChange: async (n, x) => { change = x; } }, 'HalfNamed');
  await P.renameFile('HalfNamed', 'basys2', 'main');
  const dir = path.join(env.server.workspace, 'HalfNamed', '.silinx');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'command.json'), await noteText('HalfNamed', { change }, '.silinx/command.json'));
  await page.openProject('HalfNamed');
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [NAMED.en], { what: NAMED.en });
  assert.equal((await page.consoleText()).split(NAMED.en).length, 2, 'said once');
  assert.deepEqual([JSON.parse(await readWs(env, 'HalfNamed', BENCH)).parts.map((p) => p.label), await page.eval(() => window.Silinx.fileTree.filter((f) => f.includes('/') && !f.startsWith('main/')))], [['main'], []]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [NAMED.pt], { what: NAMED.pt });
  assert.deepEqual(await problems(page), []);
});

uiTest('#11713 Change… of an FPGA beside others: one request, its folder and its open file with it, one step of Undo and Redo', E, async (page) => {
  await CASES['Change of an FPGA beside others for another board'].make(P, 'Other');
  await page.openProject('Other');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await count(page);
  await page.eval(() => { import('/js/device-change-ui.js').then((m) => m.changeDevice({ id: 'basys2' })); });
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .form-grid select').length === 6, [], { what: 'the Change dialog' });
  await page.eval(() => { const s = document.querySelector('.dlg-overlay .form-grid select'); s.value = 'nexys2'; s.dispatchEvent(new Event('change')); });
  await page.click('.dlg-overlay button', { text: 'Change' });
  await settled(page, 'nexys2/src/top.vhd', true);
  assert.deepEqual(await sent(page), ['POST /change']);
  const at = async () => [JSON.parse(await readWs(env, 'Other', BENCH)).parts.filter((p) => /^(basys2|nexys2)$/.test(p.label)).map((p) => p.type), await page.eval(() => [...new Set(window.Silinx.fileTree.map((f) => f.split('/')[0]))].filter((d) => /basys2|nexys2/.test(d))), await page.eval(() => [...window.Silinx.docs].map((d) => d.path).filter((f) => /top\.vhd$/.test(f ?? '')))];
  assert.deepEqual(await at(), [['fpga-nexys2'], ['nexys2'], ['nexys2/src/top.vhd']]);
  await page.eval(() => window.SilinxApp.history.undo());
  await settled(page, 'basys2/src/top.vhd', true);
  assert.deepEqual((await at()).slice(0, 2), [['fpga-basys2'], ['basys2']]);
  await page.eval(() => window.SilinxApp.history.redo());
  await settled(page, 'nexys2/src/top.vhd', true);
  assert.deepEqual((await at()).slice(0, 2), [['fpga-nexys2'], ['nexys2']]);
  assert.deepEqual(await problems(page), []);
});

const CHANGED = { en: 'Project "HalfChanged": the change of the device basys2, stopped halfway, was finished.', pt: 'Projeto "HalfChanged": a troca do dispositivo basys2, parada a meio, foi terminada.' };
uiTest('#11713 a change that a stop left with its folder moved and its bench not: finished as the project opens, said once, in Portuguese too', E, async (page) => {
  const c = CASES['Change of an FPGA beside others for another board'], { noteText } = await import('../../server/change-note.js');
  await c.make(P, 'HalfChanged');
  let change = null;
  await c.run({ ...P, commitChange: async (n, x) => { change = x; } }, 'HalfChanged');
  await P.renameFile('HalfChanged', 'basys2', 'nexys2');
  const dir = path.join(env.server.workspace, 'HalfChanged', '.silinx');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'command.json'), await noteText('HalfChanged', { change }, '.silinx/command.json'));
  await page.openProject('HalfChanged');
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [CHANGED.en], { what: CHANGED.en });
  assert.equal((await page.consoleText()).split(CHANGED.en).length, 2, 'said once');
  assert.ok(JSON.parse(await readWs(env, 'HalfChanged', BENCH)).parts.some((p) => p.type === 'fpga-nexys2' && p.label === 'nexys2'));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [CHANGED.pt], { what: CHANGED.pt });
  assert.deepEqual(await problems(page), []);
});

uiTest('#11753 #11754 a program and a constraints file renamed in the Files view: the bench follows, one request, one step of Undo and Redo', E, async (page) => {
  await CASES['Rename of the program a microcontroller runs'].make(P, 'Named');
  await page.openProject('Named');
  await count(page);
  const held = async (label, field) => JSON.parse(await readWs(env, 'Named', BENCH)).parts.find((p) => p.label === label)[field];
  for (const [label, field, from, to, was, now] of [
    ['uno', 'firmware', 'uno/src/other.asm', 'uno/src/prog.asm', 'uno/build/other.hex', 'uno/build/prog.hex'],
    ['two', 'constraints', 'two/constraints/top.ucf', 'two/constraints/pins.ucf', 'two/constraints/top.ucf', 'two/constraints/pins.ucf'],
  ]) {
    await page.eval(() => { window.__sent.length = 0; });
    await page.waitFor((f) => document.querySelector(`#files-page tr[data-file="${f}"]`), [from], { what: `${from}'s row` });
    await page.eval((f) => document.querySelector(`#files-page tr[data-file="${f}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })), from);
    await page.click('body > .menu-popup .mi', { text: 'Rename…' });
    await page.waitDialog('Rename');
    await page.eval((t) => { const i = document.querySelector('.dlg-overlay .form-grid input[type=text]'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); }, to);
    await page.dialogButton('Rename');
    await settled(page, to, true);
    assert.deepEqual(await sent(page), ['POST /change']);
    assert.equal(await held(label, field), now);
    await page.eval(() => window.SilinxApp.history.undo());
    await settled(page, to, false);
    assert.equal(await held(label, field), was);
    await page.eval(() => window.SilinxApp.history.redo());
    await settled(page, to, true);
    assert.equal(await held(label, field), now);
  }
  assert.deepEqual(await problems(page), []);
});
