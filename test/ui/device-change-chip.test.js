// UI (#7657, found by the maintainer): Change… a multi-device project's FPGA (uart-fpga-pic24's Basys2) to its own chip, with
// None Specified: its node kept in the System (a chip part was dropped by the bench's reader, its modules then under the
// project). Its Design pane row stays: its name, its language badge, its chip as its meta (XC3S250E CP132) and [Add], its top
// `uart` and its instances under it; its menu's Change… back to a Basys2 gives the board's row again. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NAME = 'ChipBack';
const part = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, NAME, 'bench.circ.json'), 'utf8')).parts.find((p) => p.label === 'fpga');
const until = async (f, what) => { for (let t0 = Date.now(); Date.now() - t0 < 20000; await new Promise((r) => setTimeout(r, 100))) if (f()) return; assert.fail(`timed out waiting for ${what}`); };
// the fpga row: its badges, meta, tags, and the rows under it
const fpgaRow = (page) => page.eval(() => {
  const r = document.querySelector('#hier .row[data-key$=":fpga"]');
  if (!r) return null;
  const under = [...(r.closest('li')?.querySelectorAll(':scope ul .row .lbl') ?? [])].map((l) => l.textContent.trim());
  return { badges: [...r.querySelectorAll('.badge')].map((b) => b.textContent), meta: r.querySelector('.meta')?.textContent ?? null, tags: [...r.querySelectorAll('.row-tag')].map((t) => t.textContent), under };
});
async function change(page, { board, part: p = null }) {
  await page.leftTab('design');
  await page.treeRow('#hier', 'fpga', { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Change…' });
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .form-grid select').length === 6, [], { what: 'the Change dialog' });
  await page.eval((b, pt) => {
    const [bs, , ps] = document.querySelectorAll('.dlg-overlay .form-grid select');
    const set = (s, v) => { s.value = v; s.dispatchEvent(new Event('change')); };
    set(bs, b);
    if (pt) set(ps, pt);
  }, board, p);
  await page.click('.dlg-overlay button', { text: 'Change' });
  await page.waitNoDialog();
}

uiTest('#7657 Change… to its own chip: its device row kept (badge, chip meta, Add, its modules under it); back to a board', E, async (page) => {
  await makeProject(env, { name: NAME, template: 'uart-fpga-pic24' });
  await page.openProject(NAME);
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row[data-key$=":fpga"]'), [], { what: 'its fpga row' });
  // (None Specified: the XC3S250E in its CP132, its own chip)
  await change(page, { board: '' });
  await until(() => part()?.type === 'chip:xc3s250e-cp132', 'its chip on the bench');
  await page.waitFor(() => document.querySelector('#hier .row[data-key$=":fpga"] .meta')?.textContent === '(XC3S250E CP132)', [], { what: 'its chip row' });
  const r = await fpgaRow(page);
  assert.ok(r.badges.some((b) => /^VHDL-(93|2008)$/.test(b)), r.badges.join(', '));
  assert.deepEqual(r.tags, ['Add']);
  assert.deepEqual(r.under.slice(0, 2), ['uart', 'button : debounce']);
  assert.ok(!(await page.eval(() => [...document.querySelectorAll('#hier > ul > li > ul > li > .row .lbl')].map((l) => l.textContent.trim()))).includes('uart'), 'not under the project');
  // (Change… back to a Basys2: its board's row)
  await change(page, { board: 'basys2', part: 'xc3s250e' });
  await until(() => part()?.type === 'fpga-basys2', 'the Basys2 back');
  await page.waitFor(() => /Basys2/.test(document.querySelector('#hier .row[data-key$=":fpga"] .meta')?.textContent ?? ''), [], { what: 'its board row' });
  assert.deepEqual((await fpgaRow(page)).under.slice(0, 1), ['uart']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
