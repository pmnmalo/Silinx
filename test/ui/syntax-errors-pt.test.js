// UI (#9995): a syntax error and the design checks in Portuguese in the console's lines, the Errors / Warnings tabs and the
// editor's tooltip, their English originals in their help; back in English, the messages as they were and no original.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const SYNTAX = 'module top(input a, output y);\n  assign y = a\nendmodule\n';
const CHECKS = 'module top(input en, input d, input spare, output reg q);\n  always @*\n    if (en) q = d;\nendmodule\n';
const PATH = 'xc3s250e/src/top.v';
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
const rows = (page, tab) => page.eval((x) => [...document.querySelectorAll(`#console-${x} .diag`)].map((d) => /Line \d+: ([^▸▾]*)/.exec(d.textContent)[1].trim()), tab);
const originals = (page, tab) => page.eval((x) => [...document.querySelectorAll(`#console-${x} .diag-original`)].map((d) => d.textContent), tab);
const checkSyntax = async (page, done) => { await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' }); await page.waitConsole(done); };
const tooltip = async (page, kind, has) => {
  await page.waitForSelector(`.doc:not([hidden]) .cm-lint-marker-${kind}`, { timeout: 8000 });
  await page.eval(() => document.querySelectorAll('.xl-lint-tip').forEach((t) => t.remove()));
  await page.hover('#task-switch');
  await page.hover(`.doc:not([hidden]) .cm-lint-marker-${kind}`);
  return page.waitFor((x) => [...document.querySelectorAll('.xl-lint-tip')].map((t) => t.textContent).find((t) => t.includes(x)), [has], { what: `a tooltip with ${has}` });
};
async function open(page, name, text) {
  await makeProject(env, { name, files: { [PATH]: text }, top: 'top' });
  await page.openProject(name);
  await page.eval((p) => window.SilinxApp.openFile(p), PATH);
  await page.waitFor((p) => window.Silinx.active?.id === `file:${p}` && window.Silinx.active.editor, [PATH]);
  await setLang(page, 'en');
}

uiTest('#9995 a syntax error in Portuguese, its English original in its help; in English as before', E, async (page) => {
  await open(page, 'SyntaxPt', SYNTAX);
  const EN = "expected ';' after 'a'", PT = "esperava-se ';' depois de 'a'";
  try {
    await checkSyntax(page, /Process "Check Syntax" failed/);
    assert.deepEqual(await rows(page, 'errors'), [EN]);
    assert.deepEqual(await originals(page, 'errors'), []);
    await setLang(page, 'pt');
    await page.waitFor((x) => document.querySelector('#console-errors .diag')?.textContent.includes(x), [PT], { what: 'the entry in Portuguese' });
    assert.deepEqual(await rows(page, 'errors'), [PT]);
    assert.ok((await page.consoleText()).includes(`Line 2: ${PT}`));
    assert.deepEqual(await originals(page, 'errors'), [`Em inglês: ${EN}`]);
    const tip = await tooltip(page, 'error', PT);
    assert.ok(tip.startsWith(PT) && tip.includes(`Em inglês: ${EN}`), tip);   // (its quick fix after it)
    assert.deepEqual(await page.eval(() => window.Silinx.active.editor.diagnostics().map((d) => d.message)), [EN], 'the message itself stays English');
    await setLang(page, 'en');
    await page.waitFor((x) => document.querySelector('#console-errors .diag')?.textContent.includes(x), [EN], { what: 'the entry in English again' });
    assert.deepEqual(await originals(page, 'errors'), []);
  } finally { await setLang(page, 'en'); }
});

uiTest('#9995 the design checks in Portuguese, their English originals in their help; in English as before', E, async (page) => {
  await open(page, 'ChecksPt', CHECKS);
  const EN = ['Found 1-bit latch for signal <q>. Latches may be generated from incomplete case or if statements.', 'Input <spare> is never used.'];
  const PT = ['Encontrado um latch de 1 bit para o sinal <q>. As instruções case ou if incompletas podem gerar latches.', 'A entrada <spare> nunca é usada.'];
  const listed = async () => (await rows(page, 'warnings')).sort();
  try {
    await checkSyntax(page, /completed successfully with 2 warning\(s\)/);
    assert.deepEqual(await listed(), [...EN].sort());
    await setLang(page, 'pt');
    await page.waitFor((x) => document.querySelector('#console-warnings')?.textContent.includes(x), [PT[0]], { what: 'the entries in Portuguese' });
    assert.deepEqual(await listed(), [...PT].sort());
    const text = await page.consoleText();
    for (const x of PT) assert.ok(text.includes(x), `${x}\n${text}`);
    assert.deepEqual((await originals(page, 'warnings')).sort(), EN.map((x) => `Em inglês: ${x}`).sort());
    assert.match(await tooltip(page, 'warning', 'Em inglês: '), /Em inglês: (?:Found 1-bit latch|Input <spare>)/);
    await setLang(page, 'en');
    await page.waitFor((x) => document.querySelector('#console-warnings')?.textContent.includes(x), [EN[0]], { what: 'the entries in English again' });
    assert.deepEqual(await listed(), [...EN].sort());
    assert.deepEqual(await originals(page, 'warnings'), []);
  } finally { await setLang(page, 'en'); }
});
