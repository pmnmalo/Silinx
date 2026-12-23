// UI (#10178): pins left on the part of an FPGA that names its constraints file, as regs-zynq's was made: the file's are the
// device's. A pin changed in the file before the project's first opening in the app: the opening keeps it, takes the part's
// off and says which were others. A device alone on its bench, its pins on its part and no file named: moved into its file,
// named on its part, said; Check Constraints then has it. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BENCH = 'bench.circ.json', XDC = 'zybo/counter.xdc';
const PINS = { 'led<0>': 'M14', 'led<1>': 'M15', 'led<2>': 'G14', 'led<3>': 'D18' };
const put = (name, f, text) => env.server.api('PUT', `/api/projects/${name}/file?path=${encodeURIComponent(f)}`, text);
const zybo = async (name) => JSON.parse(await readWs(env, name, BENCH)).parts.find((p) => p.type === 'fpga-zybo-z7');
const lines = async (page, re) => (await page.consoleText()).split('\n').filter((l) => re.test(l));
const PROBLEM = /^\s*(ERROR|WARNING|ERRO|AVISO)/;
// regs-zynq, its bench's parts changed by `change` (null: taken off)
async function project(name, change) {
  await makeProject(env, { name, template: 'regs-zynq' });
  const { cables, ...m } = JSON.parse(await readWs(env, name, BENCH));
  const parts = m.parts.map(change).filter(Boolean);
  await put(name, BENCH, JSON.stringify({ ...m, parts, ...(parts.length === m.parts.length ? { cables } : {}) }, null, 2));
}

uiTest('#10178 a pin changed in the constraints file, older ones left on the part: the opening keeps the file\'s, the part\'s taken off, said', E, async (page) => {
  await project('FilePins', (p) => (p.type === 'fpga-zybo-z7' ? { ...p, pins: PINS } : p));
  // (LD0 and LD1 the other way round)
  const mine = (await readWs(env, 'FilePins', XDC)).replace(/\bM14\b/, 'PIN').replace(/\bM15\b/, 'M14').replace(/\bPIN\b/, 'M15');
  await put('FilePins', XDC, mine);
  await page.openProject('FilePins');
  assert.equal(await readWs(env, 'FilePins', XDC), mine, 'the file as the user left it');
  const p = await zybo('FilePins');
  assert.deepEqual([p.pins ?? null, p.constraints], [null, XDC]);
  assert.deepEqual(await lines(page, /its pins/), [`${BENCH}: zybo: its pins are its constraints file ${XDC}'s; the older ones left on its part taken off (led<0> M14, the file's M15; led<1> M15, the file's M14).`]);
  assert.deepEqual(await lines(page, PROBLEM), []);
});

uiTest('#10178 a device alone on its bench, its pins on its part and no constraints file named: moved into its file, named, said; checked with it', E, async (page) => {
  await project('LonePins', (p) => { if (p.type !== 'fpga-zybo-z7') return null; const { constraints, ...r } = p; return { ...r, pins: PINS }; });
  await page.openProject('LonePins');
  const p = await zybo('LonePins');
  assert.deepEqual([p.pins ?? null, p.constraints ?? null], [null, XDC]);
  assert.match(await readWs(env, 'LonePins', XDC), /M14/);
  assert.deepEqual(await lines(page, /its pins/), [`${BENCH}: zybo: its pins set in its constraints file ${XDC} (a bench's pins are in its FPGAs' constraints files now).`]);
  assert.deepEqual(await lines(page, PROBLEM), []);
});
