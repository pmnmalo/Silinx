// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#7736): Make Local Copy on the bench's use of a Library module (a chip of it, its row under the bench): a copy
// <module>_bench in the root's src/, the bench's chips of it retargeted, the Library keeping its module; one Undo; the console
// in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#7736 Make Local Copy on a bench chip\'s row of a Library module: debounce_bench in src/, the chips retargeted, the Library\'s kept; one Undo; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchCopy', template: 'pong-fpga' });
  await env.server.api('POST', '/api/projects/BenchCopy/rename', { from: 'basys2/src/debounce.v', to: 'lib/debounce.v' });
  const bp = `${env.server.workspace}/BenchCopy/bench.circ.json`, b = JSON.parse(fs.readFileSync(bp, 'utf8'));
  b.parts.push({ id: 'U9', type: 'module:debounce', x: 0, y: 400 });
  fs.writeFileSync(bp, JSON.stringify(b, null, 2));
  await page.openProject('BenchCopy');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('#hier .row[data-key="m:chip:U9"]'), [], { what: 'the chip\'s row', timeout: 30000 });
    await page.rightClick('#hier .row[data-key="m:chip:U9"] .lbl');
    const its = await page.waitFor(() => { const x = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return x.length ? x : null; }, [], { what: 'its menu' });
    assert.ok(its.includes('Fazer Cópia Local') && !its.includes('Mover para a Biblioteca'), its.join(', '));
    await page.click('body > .menu-popup .mi', { text: 'Fazer Cópia Local' });
    await page.waitConsole(/^Fazer Cópia Local: debounce copiado para a bancada como debounce_bench \(src\/debounce_bench\.v\); os seus 1 chip\(s\) na bancada agora de debounce_bench\.$/m);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.match(fs.readFileSync(`${env.server.workspace}/BenchCopy/src/debounce_bench.v`, 'utf8'), /module debounce_bench\b/);
  assert.equal(JSON.parse(fs.readFileSync(bp, 'utf8')).parts.find((p) => p.id === 'U9').type, 'module:debounce_bench');
  assert.ok(fs.existsSync(`${env.server.workspace}/BenchCopy/lib/debounce.v`), 'the Library keeps debounce');
  // one Undo: the copy gone, the chip of debounce again
  await page.menu('Edit', 'Undo Make Local Copy');
  await page.waitConsole(/^Undo: Make Local Copy\.$/m);
  assert.equal(JSON.parse(fs.readFileSync(bp, 'utf8')).parts.find((p) => p.id === 'U9').type, 'module:debounce');
  assert.ok(!fs.existsSync(`${env.server.workspace}/BenchCopy/src/debounce_bench.v`));
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)\b/.test(l)), []);
});
