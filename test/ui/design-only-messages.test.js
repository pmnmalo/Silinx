// UI: a project with no device's messages name its HDL as an FPGA project's (#7892, which retired #3891's rule, after
// #3780): the console when the project opens and its drawings' HDL is made; a drawing with errors (its HDL file not up to
// date); Check Syntax's errors; Find in Project with the generated HDL; a drawing whose HDL file name is taken ([No HDL],
// Generate HDL File…); the exact warnings. As an FPGA project's (test/ui/hdl-clash.test.js, test/ui/find-project.test.js…).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, writeWs, ROOT } from './harness.js';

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

uiTest('#7892 a project with no device\'s console: its HDL named when it opens; a drawing with errors, Check Syntax; Find in Project', E, async (page) => {
  await makeProject(env, { name: 'DrawnMsg', kind: 'design', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('DrawnMsg');
  await page.waitFor(() => window.Silinx.hdlToSch?.['src/traffic.vhd'] === 'src/traffic.fsm.json', [], { what: 'the drawing\'s HDL' });
  assert.deepEqual(await hdlNamed(page), ['src/traffic.vhd generated from src/traffic.fsm.json (its HDL file src/traffic.vhd is no longer in the project folder)']);
  // Check Syntax
  await page.eval(async () => (await import('/js/processes.js')).checkSyntax('traffic'));
  await page.waitConsole(/Process "Check Syntax" completed successfully(?! with)/);
  assert.deepEqual(await warnings(page), []);
  // the state diagram with an error (two states of one name): its HDL file not made again, said
  const bad = JSON.parse(FSM);
  bad.states[1].name = bad.states[0].name;
  await page.eval(async (m) => {
    const { api } = await import('/js/api.js');
    await api.writeFile(window.Silinx.project.name, 'src/traffic.fsm.json', JSON.stringify({ ...m, generatedFile: 'src/traffic.vhd' }, null, 2));
    await (await import('/js/drawings.js')).syncDrawingHdl('src/traffic.fsm.json');
  }, bad);
  await page.eval(async () => (await import('/js/processes.js')).checkSyntax('traffic'));
  await page.waitConsole(/Process "Check Syntax" failed/);
  assert.deepEqual(await warnings(page), ["WARNING: src/traffic.vhd not updated: src/traffic.fsm.json has errors: Two states are named 'CARS' (letter case does not count)",
    'ERROR:Silinx - "src/traffic.vhd" Line 1: src/traffic.vhd is not up to date: src/traffic.fsm.json cannot generate it, it has errors: Two states are named \'CARS\' (letter case does not count). Fix src/traffic.fsm.json (its HDL is then generated again).']);
  // Find in Project: the drawing and its HDL
  page.eval(async () => (await import('/js/find-project.js')).openFindInProject()).catch(() => {});
  await page.waitFor(() => window.Silinx.active?.id === 'find', [], { what: 'Find in Project' });
  await page.eval((d) => { const f = document.querySelector(`${d} .fp-find`); f.value = 'traffic'; f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); }, FIND);
  await page.waitFor((d) => document.querySelector(`${d} .fp-status`)?.textContent, [FIND], { what: 'the results' });
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .fp-file .fp-path`)].map((e) => e.textContent), FIND), ['bench.circ.json', 'src/traffic.fsm.json', 'src/traffic.vhd']);   // (its bench too: it names its top, format 6, #7925)
});

uiTest('#7892 a project with no device\'s drawing whose HDL file name is taken: [No HDL], its tip, Generate HDL File…, its warning; Portuguese', E, async (page) => {
  // (src/traffic.vhd in the folder, holding something else: the drawing's HDL file not written)
  await makeProject(env, { name: 'DrawnClash', kind: 'design', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await writeWs(env, 'DrawnClash', 'src/traffic.vhd', '-- my notes\n');
  await page.openProject('DrawnClash');
  await page.waitFor(() => window.Silinx.hdlClash?.['src/traffic.fsm.json'], [], { what: 'the clash' });
  await page.waitConsole(/WARNING: src\/traffic\.fsm\.json has no HDL file/);
  assert.deepEqual(await warnings(page), ['WARNING: src/traffic.fsm.json has no HDL file: src/traffic.vhd exists already and holds something else. Generate HDL File… (its right-click menu in the Design pane) writes its HDL to src/traffic_fsm.vhd.']);
  const badge = await page.waitFor(() => { const b = [...document.querySelectorAll('#hier .badge')].find((x) => x.textContent === 'No HDL'); return b ? b.title : null; }, [], { what: 'the badge' });
  assert.equal(badge, 'No HDL file: src/traffic.vhd holds something else. Generate HDL File… (right-click) writes its HDL to src/traffic_fsm.vhd.');
  assert.equal(await page.eval(async () => (await import('/js/drawings.js')).clashItem('src/traffic.fsm.json')?.label), 'Generate HDL File…');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => [...document.querySelectorAll('#hier .badge')].some((x) => x.textContent === 'Sem HDL' && x.title.startsWith('Sem ficheiro HDL: src/traffic.vhd contém outra coisa.')), [], { what: 'the badge in Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
