// UI: a project with no device's messages (#7892, after #3780): a drawing of its bench has no HDL file (#8219): the console
// names none when the project opens; a drawing with errors said by Check Syntax; Find in Project finds the drawing; a file
// of its HDL's name in the folder no clash ([No HDL] none, no warning); the exact warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, writeWs, readWs, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const FIND = '.doc:not([hidden]) .fp';
// the console's lines, the application's own first one left out (its banner, the same for every project)
const lines = async (page) => (await page.consoleText()).split('\n').filter((l) => !/^Silinx \S+ Project Navigator — /.test(l));
const warnings = async (page) => (await lines(page)).filter((l) => /WARNING|ERROR/.test(l));
const hdlNamed = async (page) => (await lines(page)).filter((l) => /\.vhdl?\b|\.v\b|\bHDL\b|HDLCompiler|VHDL|Verilog/.test(l));

uiTest('#7892 #8219 a project with no device\'s console: no HDL file made when it opens; a drawing with errors, Check Syntax; Find in Project', E, async (page) => {
  await makeProject(env, { name: 'DrawnMsg', start: 'circuit', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('DrawnMsg');
  await page.waitFor(() => document.querySelector('#hier .row.top-mod'), [], { what: 'the drawing\'s row' });
  await page.eval(async () => { await (await import('/js/project.js')).projectSettled(); });
  assert.deepEqual(await hdlNamed(page), []);
  // Check Syntax
  await page.eval(async () => (await import('/js/processes.js')).checkSyntax('traffic'));
  await page.waitConsole(/Process "Check Syntax" completed successfully(?! with)/);
  assert.deepEqual(await warnings(page), []);
  // the state diagram with an error (two states of one name): said by Check Syntax
  const bad = JSON.parse(FSM);
  bad.states[1].name = bad.states[0].name;
  await page.eval(async (m) => {
    const { api } = await import('/js/api.js');
    await api.writeFile(window.Silinx.project.name, 'src/traffic.fsm.json', JSON.stringify(m, null, 2));
    await (await import('/js/project.js')).reloadProject(false);
  }, bad);
  await page.eval(async () => (await import('/js/processes.js')).checkSyntax('traffic'));
  await page.waitConsole(/Process "Check Syntax" failed/);
  assert.deepEqual(await warnings(page), ['ERROR:Silinx - "src/traffic.fsm.json": its HDL cannot be made: Two states are named \'CARS\' (letter case does not count). Fix src/traffic.fsm.json (its HDL is then made).']);
  assert.ok(!(await page.eval(() => window.Silinx.fileTree)).includes('src/traffic.vhd'));
  // Find in Project: the drawing
  page.eval(async () => (await import('/js/find-project.js')).openFindInProject()).catch(() => {});
  await page.waitFor(() => window.Silinx.active?.id === 'find', [], { what: 'Find in Project' });
  await page.eval((d) => { const f = document.querySelector(`${d} .fp-find`); f.value = 'traffic'; f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); }, FIND);
  await page.waitFor((d) => +document.querySelector(d)?.dataset.searches > 0, [FIND], { what: 'the results' });   // (a search ended, #8602)
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .fp-file .fp-path`)].map((e) => e.textContent), FIND), ['bench.circ.json', 'src/traffic.fsm.json']);   // (its bench too: it names its top, format 6, #7925)
});

uiTest('#7892 #8219 a project with no device\'s drawing and a file of its HDL\'s name: no clash, no [No HDL], no warning; the file left as it is', E, async (page) => {
  // (src/traffic.vhd in the folder, holding something else: a drawing of the bench has no HDL file to write there)
  await makeProject(env, { name: 'DrawnClash', start: 'circuit', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await writeWs(env, 'DrawnClash', 'src/traffic.vhd', '-- my notes\n');
  await page.openProject('DrawnClash');
  await page.waitFor(() => document.querySelector('#hier .row.top-mod'), [], { what: 'the drawing\'s row' });
  await page.eval(async () => { await (await import('/js/project.js')).projectSettled(); });
  assert.deepEqual(await page.eval(() => [window.Silinx.hdlClash?.['src/traffic.fsm.json'] ?? null, [...document.querySelectorAll('#hier .badge')].some((x) => x.textContent === 'No HDL')]), [null, false]);
  assert.equal(await page.eval(async () => (await import('/js/drawings.js')).clashItem('src/traffic.fsm.json')?.label ?? null), null);
  assert.deepEqual(await warnings(page), []);
  assert.equal(await readWs(env, 'DrawnClash', 'src/traffic.vhd'), '-- my notes\n');
});
