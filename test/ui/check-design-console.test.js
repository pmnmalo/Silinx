// UI: Check Syntax's lines under the console's Design filter in a project with no device (#4716: its Check Design then,
// whose header web/js/messages.js's sourceOf took for Implementation's; Check Syntax since #7892). With Design picked
// (Projeto in Portuguese), Check Syntax run after another process's header: every line of it shown under Design, its
// drawing named (a module of the bench, its HDL made in memory, #8219), the filter left as it is, the other process's
// header hidden; no warnings. English and Portuguese (the process's header and result translated, #9178).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
// the console's lines: [text, source, shown]
const consoleLines = (page) => page.eval(() => [...document.getElementById('console-log').children].filter((l) => l.textContent.trim())
  .map((l) => [l.textContent.trim(), l.dataset.src, !l.classList.contains('mc-off')]));
const pressed = (page) => page.eval(() => [...document.querySelectorAll('#mc-filters .filt')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent));

for (const lang of ['en', 'pt']) {
  uiTest(`#4716 #7892 a project with no device's Check Syntax's lines under the Design filter (${lang})`, E, async (page) => {
    const name = `CheckDesign${lang}`;
    await makeProject(env, { name, start: 'circuit', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
    await page.openProject(name);
    await page.waitFor(() => document.querySelector('#hier .row.top-mod'), [], { what: 'the drawing\'s row' });   // (no HDL file: a module of the bench, #8219)
    if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    // another process's header (the lines after it its process's), then Design picked
    await page.eval(() => window.SilinxApp.log('Started : "Synthesize - XST".'));
    await page.click('#mc-filters .filt[data-src=check]');
    const design = lang === 'pt' ? 'Projeto' : 'Design';
    assert.deepEqual(await pressed(page), [design]);
    const before = (await consoleLines(page)).length;
    await page.eval(async () => (await import('/js/processes.js')).checkSyntax('traffic'));
    await page.waitConsole(lang === 'pt' ? /Processo "Verificar Sintaxe" concluído com sucesso(?! com)/ : /Process "Check Syntax" completed successfully(?! with)/);
    const run = (await consoleLines(page)).slice(before);
    assert.deepEqual(run, [
      // (the process's header and result in the interface's language, the tool's lines as written, #9178)
      [lang === 'pt' ? 'Iniciado : "Verificar Sintaxe".' : 'Started : "Check Syntax".', 'check', true],
      ['Parsing VHDL file "src/traffic.fsm.json" into library work', 'check', true],   // (its HDL made in memory, #8219)
      ['Elaborating top module <traffic>: 8 signals, 3 processes.', 'check', true],
      [lang === 'pt' ? 'Processo "Verificar Sintaxe" concluído com sucesso' : 'Process "Check Syntax" completed successfully', 'check', true],
    ]);
    assert.deepEqual(await pressed(page), [design]);   // (the filter left on Design, not turned to Implementation)
    const xst = lang === 'pt' ? 'Iniciado : "Sintetizar - XST".' : 'Started : "Synthesize - XST".';
    assert.deepEqual((await consoleLines(page)).filter(([t]) => t === xst), [[xst, 'impl', false]]);
    assert.deepEqual((await consoleLines(page)).filter(([t]) => /^(WARNING|ERROR)/.test(t)), []);
  });
}
