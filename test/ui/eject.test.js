// UI (#7193): Eject in a drawing's module's menu (the Design pane, web/js/eject-ui.js): traffic's state diagram's HDL made a
// source of its own, src/traffic_copy.vhd, its module traffic_copy; said in the console, opened, in the project's list; a
// module written by hand has no Eject; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const menuOf = async (page, mod) => {
  await page.eval((k) => document.querySelector(`#hier .row[data-module="${k}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 40 })), mod);
  await page.waitFor(() => document.querySelector('body > .menu-popup .mi'), [], { what: 'the menu' });
  return page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((m) => m.textContent.trim()));
};

uiTest('#7193 Eject: a drawing\'s HDL a source of its own, said and opened; none for a module written by hand; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EjUi', template: 'traffic-fpga' });
  await page.openProject('EjUi');
  await page.waitFor(() => document.querySelector('#hier .row[data-module="traffic"]'), [], { what: 'traffic\'s row' });
  assert.ok((await menuOf(page, 'traffic')).includes('Eject'));
  await page.key('Escape');
  assert.ok(!(await menuOf(page, 'top')).includes('Eject'), 'its top, written by hand: none');
  await page.key('Escape');
  await menuOf(page, 'traffic');
  await page.click('body > .menu-popup .mi', { text: 'Eject' });
  await page.waitConsole(/src\/traffic\.vhd ejected as basys2\/src\/traffic_copy\.vhd: the module traffic_copy, a source of its own, no longer made from basys2\/src\/traffic\.fsm\.json \(Rename… names it\)\./);
  await page.waitFor(() => window.Silinx.active?.path === 'basys2/src/traffic_copy.vhd', [], { what: 'opened' });
  assert.match(await readWs(env, 'EjUi', 'basys2/src/traffic_copy.vhd'), /entity traffic_copy is/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.ok((await menuOf(page, 'traffic')).includes('Ejetar'));
    await page.key('Escape');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});

// (#7725) a processor node's drawing's code ejected in its own language: pic/traffic_copy.c, its names renamed, said and
// opened, no .vhd; in Portuguese, its line
uiTest('#7725 Eject of a PIC node\'s state diagram\'s C: pic/traffic_copy.c, said and opened, no .vhd; Portuguese', E, async (page) => {
  const fs = await import('node:fs');
  const fsm = JSON.parse(fs.readFileSync(new URL('../../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8'));
  delete fsm.generatedFile;
  await makeProject(env, { name: 'EjPicUi', template: 'uart-fpga-pic24', files: { 'pic/traffic.fsm.json': JSON.stringify(fsm, null, 2) } });
  await page.openProject('EjPicUi');
  await page.waitFor(() => window.Silinx.hdlToSch?.['pic/traffic.c'] === 'pic/traffic.fsm.json', [], { what: 'its C made, linked' });
  await page.eval(() => import('/js/eject-ui.js').then((m) => m.ejectFile('pic/traffic.c')));
  await page.waitConsole(/^pic\/traffic\.c ejected as pic\/traffic_copy\.c: a source of its own, no longer made from pic\/traffic\.fsm\.json, its names traffic_copy_… so that both build\.$/m);
  await page.waitFor(() => window.Silinx.active?.path === 'pic/traffic_copy.c', [], { what: 'opened' });
  const text = await readWs(env, 'EjPicUi', 'pic/traffic_copy.c');
  assert.match(text, /^\/\/ traffic_copy: ejected from pic\/traffic\.fsm\.json's code/);
  assert.match(text, /\nvoid traffic_copy_tick\(void\) \{/);
  assert.equal(await page.eval(() => window.Silinx.fileTree?.some?.((f) => /traffic_copy\.vhd$/.test(f)) ?? false), false);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.eval(() => import('/js/eject-ui.js').then((m) => m.ejectFile('pic/traffic.c')));
    await page.waitConsole(/^pic\/traffic\.c ejetado como pic\/traffic_copy2\.c: uma fonte própria, já não feita a partir de pic\/traffic\.fsm\.json, os seus nomes traffic_copy2_… para que ambos se construam\.$/m);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
