// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#11288): Synthesize of an FPGA that uses a Library module its Modules do not list: listed on the bench and said in the
// console, in Portuguese too, the open bench following it; a second Synthesize says nothing of it.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#11288 Synthesize lists the Library module the device uses, once; Portuguese; the open bench not left behind', E, async (page) => {
  await makeProject(env, { name: 'UsedLib', files: { 'basys2/src/top.v': 'module top(input sw, output led);\n  gate u(.a(sw), .y(led));\nendmodule\n', 'lib/gate.v': 'module gate(input a, output y);\n  assign y = ~a;\nendmodule\n',
    'basys2/constraints/top.ucf': 'NET "sw" LOC = "P11";\nNET "led" LOC = "M5";\n' }, top: 'top', board: 'basys2', constraints: 'basys2/constraints/top.ucf' });
  const parts = () => JSON.parse(fs.readFileSync(`${env.server.workspace}/UsedLib/bench.circ.json`, 'utf8')).parts;
  const label = parts().find((p) => /^fpga-/.test(p.type)).label;
  await page.openProject('UsedLib');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  const synth = () => page.eval(async () => (await import('/js/implement.js')).runImpl('top', ['synth']));
  try {
    await synth();
    await page.waitConsole(new RegExp(`^${label}: gate \\(lib/gate\\.v\\) em uso e fora dos seus Módulos: acrescentado$`, 'm'));
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(parts().find((p) => p.label === label).modules, ['gate']);
  await page.waitFor((l) => { const d = window.Silinx.docs?.find((x) => x.circuitEditor) ?? window.Silinx.active; return d.circuitEditor?.getModel().parts.find((p) => p.label === l)?.modules?.includes('gate'); }, [label], { what: 'the open bench on what was written' });
  await synth();
  assert.equal((await page.consoleText()).match(/used and not in its Modules|fora dos seus Módulos/g).length, 1);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^ERROR\b/.test(l)), []);
});
