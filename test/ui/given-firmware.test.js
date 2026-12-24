// UI (#10453): a device's .hex made outside Silinx, its firmware with its .asm beside it: the Implementation tab says it given
// and keeps the device's Build (not "Firmware: …", nothing to build); that Build leaves the .hex as it was, makes its own the
// device's firmware and says so; the tree then up to date. The local server's, then the browser edition's, in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { browserEdition } from './browser-edition.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env, MINE = ':0400000001020304F2\n:00000001FF\n', HEX = 'uno/build/hello.hex', BENCH = 'bench.circ.json';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const idle = (page) => page.waitFor(async () => !(await import('/js/state-proc.js')).procState.busy, [], { what: 'the last run ended' });
// the Uno's row's tip, and the labels of the rows under it
const uno = (page) => page.eval(() => {
  const rows = [...document.querySelectorAll('#procs .row')], name = (r) => r.querySelector('.lbl').textContent.trim(), at = rows.findIndex((r) => name(r) === 'uno');
  return at < 0 ? null : { tip: rows[at].title, rows: rows.slice(at + 1).map(name) };
});
const tip = (page, start) => page.waitFor((s) => [...document.querySelectorAll('#procs .row')].some((r) => r.title.startsWith(s)), [start], { what: start, timeout: 60000 });

uiTest('#10453 a .hex made outside Silinx with its source beside it: given, its Build there; Build leaves it and says so; the browser edition the same, in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Given', template: 'uart-avr' });
  const dir = path.join(env.server.workspace, 'Given'), at = (f) => path.join(dir, f), own = fs.readFileSync(at(BENCH), 'utf8').replace(HEX, 'uno/mine.hex');
  assert.ok(own.includes('uno/mine.hex'));
  fs.writeFileSync(at('uno/mine.hex'), MINE);
  fs.writeFileSync(at(BENCH), own);
  await page.openProject('Given');
  await page.implementation();
  try {
    for (const [edition, label, given, now, done] of [
      ['server', 'Build', 'uno: given (its .hex uno/mine.hex, made outside Silinx)', `uno: its firmware is now ${HEX}; uno/mine.hex, made outside Silinx, is left as it is`, 'uno: up to date'],
      ['browser', 'Construir', 'uno: dado (o seu .hex uno/mine.hex, feito fora do Silinx)', `uno: o seu firmware é agora ${HEX}; uno/mine.hex, feito fora do Silinx, fica como está`, 'uno: atualizado'],
    ]) {
      if (edition === 'browser') {
        // (the other .hex chosen again, by the page itself)
        await page.eval(async (b, t) => { await (await import('/js/api.js')).api.writeFile('Given', b, t); await (await import('/js/project.js')).reloadProject(); (await import('/js/bench-implement-tree.js')).planChanged({ draw: true }); }, BENCH, own);
        await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
      }
      await tip(page, given);
      const { rows } = await uno(page);
      assert.ok(rows.includes(label), rows.join(', '));
      assert.deepEqual(rows.filter((r) => /mine\.hex/.test(r)), []);
      if (edition === 'browser') await page.eval(browserEdition, true);
      await idle(page);
      await page.treeRow('#procs', label, { exact: true, dbl: true });
      // (the first run's line is drawn again in Portuguese: this run's is the second)
      await page.waitFor((t, k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length >= k, [now, edition === 'browser' ? 2 : 1], { what: now, timeout: 60000 });
      await idle(page);
      if (edition === 'browser') await page.eval(browserEdition, false);
      assert.equal(fs.readFileSync(at('uno/mine.hex'), 'utf8'), MINE);
      assert.match(fs.readFileSync(at(HEX), 'utf8'), /^:[0-9A-F]{10,}/);
      assert.ok(fs.readFileSync(at(BENCH), 'utf8').includes(HEX));
      await tip(page, done);
    }
  } finally {
    await page.eval(browserEdition, false);
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
}, { timeout: 180000 });
