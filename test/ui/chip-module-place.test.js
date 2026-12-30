// UI (#11308): a chip of a module two devices have, clicked in the Circuit editor's Parts panel or pasted: not placed, the reason in the
// console, in Portuguese too; once the bench has its own of that name, placed, its pins and its run the bench's module's.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const gate = (op, extra = '') => `module gate(input a, input b${extra}, output y);\n  assign y = a ${op} b;\nendmodule\n`;
const PART = '.circ-lib-part[data-part="module:gate"]', NAME = 'ChipTwin';

uiTest('#11308 a chip of two devices\' module is not placed, the reason said; the bench\'s own then is', () => env, async (page) => {
  await makeProject(env, { name: NAME, template: 'uart-two-fpga' });
  const file = `/api/projects/${NAME}/file?path=`, put = (f, text) => env.server.api('PUT', file + encodeURIComponent(f), text);
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`, undefined, { text: true }));
  await put('bench.circ.json', JSON.stringify({ ...own, parts: ['aa', 'bb'].map((label, k) => ({ id: `N${k + 1}`, type: 'fpga-basys2', x: k * 400, y: 0, label, module: 'gate' })), wires: [] }, null, 2));
  await put('aa/src/gate.v', gate('&'));
  await put('bb/src/gate.v', gate('|'));
  await page.openProject(NAME);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const parts = () => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.type));
  const pick = async () => { await page.waitFor((s) => document.querySelector(s), [PART], { what: 'the module in the Parts panel' }); await page.eval((s) => document.querySelector(s).click(), PART); };
  const chosen = () => page.eval((s) => document.querySelector(s).classList.contains('active'), PART);
  await pick();
  await page.waitConsole(/bench\.circ\.json: 'gate' is a module of aa and of bb: a chip on the bench could not say whose it is\. Rename this one, or move it to the bench \(its row's Move to ▸\)/);
  assert.equal(await chosen(), false);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await pick();
  await page.waitConsole(/'gate' é um módulo de aa e de bb: um chip na bancada não poderia dizer de qual é\./);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // a chip of it copied elsewhere, pasted
  const paste = () => page.eval(async () => {
    const { writeClip } = await import('/js/clipboard.js');
    writeClip('circuit', { parts: [{ id: 'U1', type: 'module:gate', x: 0, y: 300 }], wires: [] });
    window.Silinx.active.circuitEditor.paste();
  });
  const said = async () => (await page.consoleText()).split(/'gate' is a module of aa and of bb/).length - 1, had = await said();
  await paste();
  for (let k = 0; k < 100 && await said() === had; k++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(await said(), had + 1);
  assert.deepEqual(await parts(), ['fpga-basys2', 'fpga-basys2']);
  // the bench's own, one input more than the devices'
  await put('src/gate.v', gate('^', ', input o'));
  await page.eval(() => window.SilinxApp.reloadProject());
  await page.waitFor(async () => (await import('/core/circuit-parts.js')).partDef('module:gate')?.fromModule === 'src/gate.v', [], { what: 'the bench\'s module the part' });
  assert.deepEqual(await page.eval(async () => (await import('/core/circuit-parts.js')).partDef('module:gate').pins.map((q) => q.name).sort()), ['a', 'b', 'o', 'y']);
  await pick();
  assert.equal(await chosen(), true);
  await paste();
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.length === 3, [], { what: 'the chip pasted' });
  assert.deepEqual(await parts(), ['fpga-basys2', 'fpga-basys2', 'module:gate']);
}, { timeout: 180000 });
