// UI (#11829): Change… a device alone on its bench (traffic-fpga's Basys2) to its own chip, then back to a board: its
// constraints the board's pins, the console's lines, one Undo putting the chip and its pins back; no warning nor error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const read = (f) => { try { return fs.readFileSync(path.join(env.server.workspace, 'ChipUi', f), 'utf8'); } catch { return null; } };
const until = async (f, what) => { for (let t0 = Date.now(); Date.now() - t0 < 20000; await new Promise((r) => setTimeout(r, 100))) if (f()) return; assert.fail(`timed out waiting for ${what}`); };
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const settled = (page, undo) => page.waitFor((u) => { const h = window.SilinxApp.history; return !window.Silinx.actions && h.settled() && h.undoLabel() === u; }, [undo], { what: `${undo} done` });

// the bench's part's menu's Change…, its board or (none) its family, device and package chosen
async function change(page, { board, family, part, pkg }) {
  const sel = '.doc:not([hidden]) .circuit-editor [data-kind=part][data-id=F1]';
  await page.waitFor((s) => !!document.querySelector(s), [sel], { what: 'the bench' });
  const at = await page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  await page.click(at, { button: 'right' });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Change…' });
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .form-grid select').length === 6, [], { what: 'the Change dialog' });
  await page.eval((values) => {
    const s = document.querySelectorAll('.dlg-overlay .form-grid select');
    for (const [i, v] of values.entries()) if (v != null) { s[i].value = v; s[i].dispatchEvent(new Event('change')); }
  }, [board, family, part, pkg]);
  await page.click('.dlg-overlay button', { text: 'Change' });
}

uiTest('#11829 Change… a device alone to its own chip, then to a board: the board\'s pins, its lines, one Undo', E, async (page) => {
  await makeProject(env, { name: 'ChipUi', template: 'traffic-fpga' });
  await page.openProject('ChipUi');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await change(page, { board: '', family: 'spartan3e', part: 'xc3s500e', pkg: 'fg320' });
  await until(() => read('xc3s500e/constraints/top.ucf'), 'the chip\'s constraints file');
  await settled(page, 'Change Device basys2');
  const chip = read('xc3s500e/constraints/top.ucf'), n = (await lines(page)).length;
  await change(page, { board: 'nexys2' });
  await page.waitConsole(/^nexys2: nexys2\/constraints\/top\.ucf written for the Digilent Nexys2: 0 I\/O\(s\) on the pins of the same names, 24 by Auto-assign from Board$/m);
  await settled(page, 'Change Device xc3s500e');
  const said = (await lines(page)).slice(n);
  for (const l of ['xc3s500e: its XC3S500E FG320 the Digilent Nexys2 (500) now, where it was', 'Its device\'s folder xc3s500e/ renamed nexys2/ with its board.', 'Device set to xc3s500e-4-fg320 (board nexys2).']) assert.ok(said.includes(l), `${l}\n${said.join('\n')}`);
  assert.match(read('nexys2/constraints/top.ucf'), /NET "led<0>"\s+LOC = "J14"/);
  await page.menu('Edit', 'Undo Change Device xc3s500e');
  await until(() => read('xc3s500e/constraints/top.ucf') === chip && read('nexys2/constraints/top.ucf') === null, 'undone');
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => /^(error|warn|warning)$/.test(c.type)).map((c) => c.text), []);
}, { timeout: 180000 });
