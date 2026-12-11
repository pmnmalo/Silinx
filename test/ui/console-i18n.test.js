// UI (#6274): the console's own lines in the interface's language: the start-up's line, a line written where a process's
// go (uiLog) and the System's run lines (system-open.js's onMessage), drawn in Portuguese and again in English when the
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
    c.uiLog('WARNING: Board Emulator: the project has no UCF: the ports are not connected to the board (use I/O Pin Planning).', 'warn');
    c.log('src/top.vhd saved.', 'info', { src: 'impl' });   // (a tool's line: as it is)
  });
  const EN = ['src/top.vhd saved.', 'Simulate Bench: uno, fpga ready, 2 wire(s).',
    'WARNING: Board Emulator: the project has no UCF: the ports are not connected to the board (use I/O Pin Planning).', 'src/top.vhd saved.'];
  assert.deepEqual((await lines(page)).slice(-4), EN);
  await setLang(page, 'pt');
  assert.deepEqual((await lines(page)).slice(-4), ['src/top.vhd guardado.', 'Simular a Bancada: uno, fpga pronto(s), 2 fio(s).',
    'WARNING: Emulador da Placa: o projeto não tem UCF: as portas não estão ligadas à placa (use o Planeamento de Pinos de E/S).', 'src/top.vhd saved.']);
  // the start-up's line
  assert.ok((await lines(page)).some((l) => /Project Navigator — projeto em HDL, esquemáticos, simulação comportamental/.test(l)), (await lines(page)).join('\n'));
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
    c.uiLog("ERROR: Try it: bench: no link 'serial' in the System", 'err');
  });
  await setLang(page, 'pt');
  assert.deepEqual((await lines(page)).slice(-2), [
    "ERROR: Simular a Bancada: fpga: o seu módulo counter não compila: nenhum módulo 'counter' que elabore (Verificar Sintaxe diz porquê)",
    "ERROR: Experimentar: bancada: nenhuma ligação 'serial' no Sistema"]);
  await setLang(page, 'en');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
