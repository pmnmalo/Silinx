// UI (#7531, the maintainer's decision: "devia ser ×3"): a Library module's uses count each place the project uses it, a
// device whose top it is too. A multi-device project, two Basys2 (xc3s250e and F2) both of the Library's Boolean algebra
// bool, a chip U1 of it on the bench: its Library row says ×3, its tip names each place; in Portuguese its tip.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env, handle;
before(async () => {
  env = await setupUi();
  if (env.server?.workspace) {
    process.env.SILINX_WORKSPACE = env.server.workspace;
    ({ handle } = await import('../../server/mcp.js'));
  }
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
let id = 0;
const mcp = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return r;
};
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// the Library's rows: each module's count, its tip
const libRows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row[data-key="library"] + ul > li > .row[data-module]')]
  .map((r) => [r.dataset.module, r.querySelector('.mod-uses')?.textContent, r.querySelector('.mod-uses')?.title]));

uiTest('#7531 a Library module the top of two devices and a chip of the bench: ×3, its tip naming each place; Portuguese', E, async (page) => {
  await mcp('new_project', { name: 'Uses7531', start: 'multi' });
  await mcp('new_source', { project: 'Uses7531', type: 'boolean', name: 'bool', node: 'lib' });
  await mcp('edit_circuit', { project: 'Uses7531', path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'xc3s250e' },
    { op: 'add', type: 'fpga-basys2', at: [0, 80], label: 'F2' }, { op: 'set', id: 'F1', module: 'bool' }, { op: 'set', id: 'F2', module: 'bool' },
    { op: 'add', type: 'module:bool', at: [60, 40] }] });
  // (the MCP's project_info says the same)
  const info = await mcp('project_info', { project: 'Uses7531' });
  assert.ok(info.content[0].text.split('\n').includes('  library (lib/, its modules\' uses): bool (bool.bool.json) ×3'), info.content[0].text);
  await page.openProject('Uses7531');
  await page.leftTab('design');
  // (its rows as they are drawn at last: waited for, the hierarchy drawn again meanwhile on a slow run, #7672)
  const rowsAre = (want, what) => page.waitFor((w) => JSON.stringify([...document.querySelectorAll('#hier .row[data-key="library"] + ul > li > .row[data-module]')]
    .map((r) => [r.dataset.module, r.querySelector('.mod-uses')?.textContent, r.querySelector('.mod-uses')?.title])) === w, [JSON.stringify(want)], { what, timeout: 30000 });
  await rowsAre([['bool', '×3', 'Used 3 time(s): top of xc3s250e, top of F2, U1 in bench.circ.json']], 'the Library\'s count');
  assert.deepEqual(await libRows(page), [['bool', '×3', 'Used 3 time(s): top of xc3s250e, top of F2, U1 in bench.circ.json']]);
  try {
    await lang(page, 'pt');
    await rowsAre([['bool', '×3', 'Usado 3 vez(es): topo de xc3s250e, topo de F2, U1 em bench.circ.json']], 'its tip in Portuguese');
  } finally {
    await lang(page, 'en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
