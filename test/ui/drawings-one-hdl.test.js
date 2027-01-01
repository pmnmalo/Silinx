// UI (#12238): two drawings of a project that name the same HDL file: Check Syntax warns of them, the one it uses named, once
// in the Warnings tab however many runs; in Portuguese; one removed in the Design pane (Remove from Project), the HDL file
// stays and the next run has no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const A = 'basys2/src/traffic.fsm.json', Z = 'basys2/src/zlights.fsm.json', V = 'basys2/src/traffic.vhd';
const TWICE = `WARNING: ${V} is made from 2 drawings, ${A}, ${Z}: this run uses ${Z}. Remove from the project those you do not want, and run again.`;
const check = (page) => page.eval(async () => (await import('/js/processes.js')).checkSyntax(window.Silinx.project.top));
const lines = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim());
const inTab = (page) => page.eval(async () => (await import('/js/state-proc.js')).procState.diags.filter((d) => d.severity === 'warning').map((d) => d.message));

uiTest('#12238 two drawings of one HDL file: Check Syntax warns, in Portuguese too; one removed: no warning, its HDL the other\'s', E, async (page) => {
  await makeProject(env, { name: 'TwoDraw', template: 'traffic-fpga' });
  const at = (f) => path.join(env.server.workspace, 'TwoDraw', f), text = fs.readFileSync(at(A), 'utf8');
  fs.writeFileSync(at(Z), text.replaceAll('"NIGHT"', '"DARK"'));
  await page.openProject('TwoDraw');
  assert.deepEqual((await lines(page)).filter((l) => /^WARNING/.test(l)), []);
  assert.equal(await check(page), true);
  await page.waitConsole(/^WARNING: basys2\/src\/traffic\.vhd is made from 2 drawings/m);
  assert.equal(await check(page), true);
  assert.deepEqual([...new Set((await lines(page)).filter((l) => /^WARNING/.test(l)))], [TWICE]);
  assert.equal((await inTab(page)).length, 1);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await check(page);
    await page.waitConsole(/^(AVISO|WARNING): basys2\/src\/traffic\.vhd é gerado a partir de 2 desenhos, basys2\/src\/traffic\.fsm\.json, basys2\/src\/zlights\.fsm\.json: esta execução usa basys2\/src\/zlights\.fsm\.json\. Retire do projeto os que não quer e execute de novo\.$/m);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // the first by name, whose HDL file the Design pane has it as
  await page.eval(async (file, hdl) => (await import('/js/design-remove.js')).removeSources([{ file, hdl }], 'keep'), A, V);
  await page.waitConsole(/^Removed basys2\/src\/traffic\.fsm\.json from the project \(the file is kept in the project folder\)\.$/m);
  const n = (await lines(page)).filter((l) => /is made from 2 drawings/.test(l)).length;
  assert.equal(await check(page), true);
  assert.equal((await lines(page)).filter((l) => /is made from 2 drawings/.test(l)).length, n);
  assert.deepEqual(await inTab(page), []);
  assert.match(await readWs(env, 'TwoDraw', V), /S_DARK/);
});
