// UI (#6274): the console's own lines in the interface's language: the start-up's line, a line written where a process's
// go (uiLog) and the System's run lines (bench-open.js's onMessage), drawn in Portuguese and again in English when the
// language changes; a tool's output (log) left as it is.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);

uiTest('#6274 the console\'s own lines in Portuguese and back in English; a tool\'s line as it is', E, async (page) => {
  await makeProject(env, { name: 'ConsPt', board: 'basys2' });
  await page.openProject('ConsPt');
  await page.eval(async () => {
    const c = await import('/js/console.js');
    c.uiLog('src/top.vhd saved.', 'ok');
    c.uiLog('Simulate Bench: uno, fpga ready, 2 wire(s).');
    c.uiLog('WARNING: basys2: its constraints not written: no top module (I/O Pin Planning)', 'warn');   // (Change…'s, web/js/device-change-ui.js; the Board Emulator's before #8051)
    c.log('src/top.vhd saved.', 'info', { src: 'impl' });   // (a tool's line: as it is)
  });
  const EN = ['src/top.vhd saved.', 'Simulate Bench: uno, fpga ready, 2 wire(s).',
    'WARNING: basys2: its constraints not written: no top module (I/O Pin Planning)', 'src/top.vhd saved.'];
  assert.deepEqual((await lines(page)).slice(-4), EN);
  await setLang(page, 'pt');
  assert.deepEqual((await lines(page)).slice(-4), ['src/top.vhd guardado.', 'Simular a Bancada: uno, fpga pronto(s), 2 fio(s).',
    'WARNING: basys2: as suas restrições não escritas: sem módulo de topo (Planeamento de Pinos de E/S)', 'src/top.vhd saved.']);
  // the start-up's line (a digital and embedded systems lab, #8609)
  assert.ok((await lines(page)).some((l) => /Project Navigator — um laboratório de sistemas digitais e embebidos: circuitos, HDL e desenhos/.test(l)), (await lines(page)).join('\n'));
  await setLang(page, 'en');
  assert.deepEqual((await lines(page)).slice(-4), EN);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#6274 a System\'s own error texts in the console in Portuguese: a run\'s module that does not compile, a link it does not have', E, async (page) => {
  await makeProject(env, { name: 'ConsSys', board: 'basys2' });
  await page.openProject('ConsSys');
  await page.eval(async () => {
    const c = await import('/js/console.js');
    c.uiLog("ERROR: Simulate Bench: fpga: its module counter does not compile: no module 'counter' that elaborates (Check Syntax says why)", 'err');
    c.uiLog("ERROR: Try it: bench: no cable 'serial' on the bench", 'err');
  });
  await setLang(page, 'pt');
  assert.deepEqual((await lines(page)).slice(-2), [
    "ERROR: Simular a Bancada: fpga: o seu módulo counter não compila: nenhum módulo 'counter' que elabore (Verificar Sintaxe diz porquê)",
    "ERROR: Experimentar: bancada: nenhum cabo 'serial' na bancada"]);
  await setLang(page, 'en');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#9542 a process\'s line that says a tool is missing, in Portuguese, its entry of the Errors tab too; the tool\'s own line as it is', E, async (page) => {
  await makeProject(env, { name: 'ConsTool', board: 'basys2' });
  await page.openProject('ConsTool');
  const own = 'ERROR: uno: its upload needs arduino-cli on the local server: arduino-cli not found (install it and its Arduino AVR core: arduino-cli core install arduino:avr)';
  await page.eval(async (l) => {
    const R = (await import('/js/console.js')).startRun({ process: 'Program', source: 'impl' });
    R.log('ERROR (arduino-cli): xst: command not found', 'err');
    R.log(l, 'err');
    R.failed('openFPGALoader not found on PATH. Install it or set its path in the toolchain settings.');
  }, own);
  const errors = () => page.eval(() => { const p = document.querySelector('.console-page[data-page=errors]'); return p.textContent; });
  assert.equal((await lines(page)).filter(Boolean).at(-2), own);
  await setLang(page, 'pt');
  const pt = 'uno: o seu carregamento precisa do arduino-cli no servidor local: arduino-cli não encontrado (instale-o, com o seu core Arduino AVR: arduino-cli core install arduino:avr)';
  assert.deepEqual((await lines(page)).filter(Boolean).slice(-3), ['ERROR (arduino-cli): xst: command not found', `ERROR: ${pt}`,
    'O processo falhou: openFPGALoader não encontrado no PATH. Instale-o ou defina o seu caminho nas definições da toolchain.']);
  await page.waitFor((x) => document.querySelector('.console-page[data-page=errors]').textContent.includes(x), [pt], { what: 'the Errors tab in Portuguese' });
  assert.doesNotMatch(await errors(), /its upload needs/);
  await setLang(page, 'en');
});
