// UI (#6082): the Design tree drawn while the project open is not compiled yet (designState.lib null), as a follower's page
// draws the owner's tree (web/js/collab-activity.js applyDesign) between its project opened and its compile: its project's
// and device's rows and its files, no error; the compile draws it whole again.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent.trim()));

uiTest('#6082 the Design tree drawn before the project is compiled: its project\'s and device\'s rows and its files, no error; then every module', E, async (page) => {
  await makeProject(env, { name: 'Uncompiled', template: 'traffic-fpga' });
  await page.openProject('Uncompiled');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim().startsWith('top')), [], { what: 'the top module' });
  const whole = await rows(page);
  const lib = await page.eval(async () => {
    const was = window.SilinxApp.S.lib;
    window.SilinxApp.S.lib = null;
    try { (await import('/js/design.js')).renderHierarchy(); return [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent.trim()); } finally { window.SilinxApp.S.lib = was; }
  });
  // (its project and its device; with no module known, the files under the device, as with no top, #4591)
  assert.deepEqual(lib.slice(0, 2), ['Uncompiled', 'xc3s250e-4-cp132']);
  assert.ok(!lib.includes('top') && lib.includes('top.vhd'), lib.join(' '));
  await page.eval(async () => (await import('/js/design.js')).renderHierarchy());
  assert.deepEqual(await rows(page), whole);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
