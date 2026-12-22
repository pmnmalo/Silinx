// UI (#5933): an Arduino node's assembly program (its folder's .asm, no sketch) built by Build with Silinx's AVR
// assembler, no arduino-cli (config.json's path to it a missing file): the uart-avr example's uno node assembled from its
// row, its lines in the console, its .hex the example's, byte for byte, no warning; an error and a warning: their exact
// lines, by file and line, the Errors and Warnings tabs' rows; the browser edition assembles it in the page (its .hex
// written, the node's firmware set when it had none); a node with neither a sketch nor an .asm said, in Portuguese too.
// Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { avrAssemble } from '../../core/avr-asm.js';

let env;
before(async () => {
  env = await setupUi();
  if (env?.server) fs.writeFileSync(path.join(env.server.configDir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { 'arduino-cli': '/nowhere/arduino-cli' } }));
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const said = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
// (a run says its result before it has ended, the project read again after it: another asked meanwhile is refused)
const idle = (page) => page.waitFor(async () => !(await import('/js/state-proc.js')).procState.busy, [], { what: 'the last run ended' });
const compile = async (page, label = 'Build') => { await idle(page); await page.treeRow('#procs', label, { exact: true, dbl: true }); };
// (the console keeps every run's lines: the n-th time a line is written)
const nth = (page, text, n) => page.waitFor((t, k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length >= k, [text, n], { what: `${text} (${n})`, timeout: 60000 });
// (the program written, or deleted, by the page itself: written by the test it is another program's change, which the
// watch tells in the console and reloads the project for whenever it sees it, in the middle of a build on a slow machine)
const write = (page, project, text) => page.eval(async (p, t) => { await (await import('/js/api.js')).api.writeFile(p, 'uno/hello.asm', t); }, project, text);
const remove = (page, project) => page.eval(async (p) => { await (await import('/js/api.js')).api.deleteFile(p, 'uno/hello.asm'); }, project);
const DONE = 'Process "Build (uno)" completed successfully';

uiTest('#5933 an Arduino node\'s .asm assembled by Build, no arduino-cli: its .hex, its errors and warnings by line; the browser edition; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'AsmFw', template: 'uart-avr' });
  const dir = path.join(env.server.workspace, 'AsmFw');
  const shipped = avrAssemble(fs.readFileSync(path.join(dir, 'uno/hello.asm'), 'utf8')).hex;   // (Silinx's assembler's, as the example shipped it until #7787)
  fs.rmSync(path.join(dir, 'uno/build/hello.hex'), { force: true });
  await page.openProject('AsmFw');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno'), [], { what: 'the nodes' });
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Build'), [], { what: 'the node\'s processes' });
  await compile(page);
  await page.waitConsole(/^Process "Build \(uno\)" completed successfully$/m, { timeout: 60000 });
  const all = await lines(page);
  for (const l of ['uno: its program uno/hello.asm for arduino-uno, by Silinx\'s AVR assembler.', 'uno: its firmware uno/build/hello.hex, 148 bytes of the flash.']) assert.ok(all.includes(l), all.join('\n'));
  assert.equal(fs.readFileSync(path.join(dir, 'uno/build/hello.hex'), 'utf8'), shipped);
  assert.deepEqual(await said(page), [], 'no warning');
  // an error and a warning: their lines, by file and line, the Errors and Warnings tabs' rows
  await write(page, 'AsmFw', 'ld r26, X+\nfrob r1\nrjmp PC\n');
  await compile(page);
  await page.waitConsole(/^Process failed: the device\(s\) uno failed$/m, { timeout: 60000 });
  assert.deepEqual(await said(page), [
    'ERROR: uno/hello.asm:2: no instruction frob',
    'WARNING: uno/hello.asm:1: ld with r26, a byte of the pointer X+ it changes: the result is undefined',
    'ERROR: uno: uno: its program did not assemble (1 error(s), 1 warning(s))',
    'ERROR: the device(s) uno failed',
  ]);
  await page.eval(() => new Promise((r) => setTimeout(r, 120)));   // (the tabs drawn at most every 50 ms)
  assert.deepEqual(await page.eval(() => window.Silinx.diags.filter((d) => d.file).map((d) => `${d.severity} ${d.file}:${d.line}`)), ['error uno/hello.asm:2', 'warning uno/hello.asm:1']);
  // the browser edition: assembled in the page, its .hex written
  await write(page, 'AsmFw', 'loop: rjmp loop\n');
  await page.eval(async () => { (await import('/js/api.js')).api.standalone = true; });
  try {
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await compile(page);
    await nth(page, DONE, 2);
    assert.ok((await lines(page)).includes('uno: its firmware uno/build/hello.hex, 2 bytes of the flash.'));
    assert.equal(fs.readFileSync(path.join(dir, 'uno/build/hello.hex'), 'utf8'), ':02000000FFCF30\n:00000001FF\n');
    // neither a sketch nor an .asm: said; in Portuguese too (a sketch is built here too: test/ui/system-firmware-sketch, #5934)
    await remove(page, 'AsmFw');
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await compile(page);
    await page.waitConsole(/^ERROR: Build: the node has no sketch \(an \.ino\) nor assembly program \(an \.asm\) in its folder uno\/: write one, or give the node a \.hex made elsewhere$/m);
    // (the language changed with the server's api: the page redrawn as it is)
    await page.eval(async () => { const { api } = await import('/js/api.js'); delete api.standalone; (await import('/js/i18n.js')).setLanguage('pt'); api.standalone = true; });
    await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Construir'), [], { what: 'Portuguese' });
    await compile(page, 'Construir');
    await page.waitConsole(/^ERROR: .+: o nó não tem sketch \(um \.ino\) nem programa em assembly \(um \.asm\) na sua pasta uno\/: escreva um, ou dê ao nó um \.hex feito noutro lado$/m);
  } finally {
    await page.eval(async () => { delete (await import('/js/api.js')).api.standalone; (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#9463 a device\'s own Build in Portuguese: its lines, its errors, the local server\'s and the browser edition\'s; English again', E, async (page) => {
  await makeProject(env, { name: 'AsmPt', template: 'uart-avr' });
  const dir = path.join(env.server.workspace, 'AsmPt');
  await page.openProject('AsmPt');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno'), [], { what: 'the nodes' });
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Construir'), [], { what: 'Portuguese' });
  const build = () => compile(page, 'Construir');
  // (the last run's lines, the empty ones apart)
  const run = async () => { const l = await lines(page); return l.slice(l.lastIndexOf('Iniciado : "Construir (uno)".')).filter((x) => x.trim()); };
  const OK = ['Iniciado : "Construir (uno)".', 'uno: o seu programa uno/hello.asm para arduino-uno, pelo assembler AVR do Silinx.', 'uno: o seu firmware uno/build/hello.hex, 148 bytes da flash.',
    'Memória de uno (ATmega328P, Arduino Uno):', '  Flash: 148 de 32256 bytes (0%)', '  RAM: desconhecida (2048 bytes): a de um programa em assembly é a que ele usa ao correr', 'Processo "Construir (uno)" concluído com sucesso'];
  const BAD = ['Iniciado : "Construir (uno)".', 'uno: o seu programa uno/hello.asm para arduino-uno, pelo assembler AVR do Silinx.', 'ERROR: uno/hello.asm:1: no instruction frob',
    'ERROR: uno: uno: o seu programa não foi assemblado (1 erro(s), 0 aviso(s))', 'O processo falhou: o(s) dispositivo(s) uno falhou(aram)'];
  const DONE_PT = OK.at(-1), FAILED_PT = BAD.at(-1), good = fs.readFileSync(path.join(dir, 'uno/hello.asm'), 'utf8');
  try {
    for (const [k, standalone] of [[1, false], [2, true]]) {
      await page.eval(async (on) => { const { api } = await import('/js/api.js'); if (on) { api.standalone = true; api.githubSignedIn = () => false; } }, standalone);   // (the browser edition's API has it: its git menu asks)
      await write(page, 'AsmPt', good);
      await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
      await build();
      await nth(page, DONE_PT, k);
      assert.deepEqual(await run(), OK, `built, ${standalone ? 'the browser edition' : 'the local server'}`);
      await write(page, 'AsmPt', 'frob r1\n');
      await build();
      await nth(page, FAILED_PT, k);
      // (the local server's job says its error too)
      assert.deepEqual(await run(), standalone ? BAD : BAD.toSpliced(-1, 0, 'ERROR: o(s) dispositivo(s) uno falhou(aram)'), `failed, ${standalone ? 'the browser edition' : 'the local server'}`);
    }
  } finally {
    await page.eval(async () => { const { api } = await import('/js/api.js'); delete api.standalone; delete api.githubSignedIn; (await import('/js/i18n.js')).setLanguage('en'); });
  }
  // (the lines said drawn again in English)
  await nth(page, DONE, 2);
  assert.ok((await lines(page)).includes('uno: its firmware uno/build/hello.hex, 148 bytes of the flash.'));
}, { timeout: 180000 });
