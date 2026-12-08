// UI (#5482): a System's PIC24 node's firmware compiled from the Design pane, by XC16 on the local server (a stand-in for
// it: test/fixtures/xc16-stub, config.json's paths.xc16 and xc16.mode local): the uart-fpga-pic24 example's pic node, given a C program, has
// Build (its Program still MPLAB IPE's, disabled); run, its lines in the console, its .hex the node's
// firmware, no warning; a program with a warning and an error: their exact lines in the console, by file and line, in the
// Errors and Warnings tabs' rows; in Portuguese; the browser edition builds its C in the page by Silinx's XC16 (#7813: its
// worker, the package's tarball the pinned one, kept by the local server and given to the page's Cache Storage), its .hex
// the node's firmware, and assembles its assembly alone in the page (#5932: silinx-pic24's assembler, the example's .hex).
// With no xc16.mode, the default, the local server's Build by Silinx's XC16 too (#7813): its lines, its .hex run.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pic24Main } from '../node-main-helpers.mjs';
import { setupUi, uiTest, makeProject } from './harness.js';
import { ROOT } from '../server-helpers.js';
import { XC16_OPEN, XC16_OPEN_NAME } from '../../core/xc16-pin.js';
import { Pic24Node } from '../../packages/silinx-pic24/src/index.js';

// (Silinx's XC16 kept once in the tests' shared folder, as test/xc16-open.test.js's: downloaded by the first run, as
// avr-gcc's tests download theirs)
process.env.SILINX_XC16_DIR ??= path.join(os.tmpdir(), 'silinx-xc16-tests', XC16_OPEN.version);
const { xc16OpenDir, xc16OpenFolder } = await import('../../server/xc16-open.js');
await xc16OpenFolder();
const OPEN = fs.readFileSync(path.join(xc16OpenDir(), 'package.tgz')).toString('base64');
// the page's Cache Storage given the package's tarball, as its worker keeps it after a download (web/js/xc16-worker.js)
const seedXc16 = (page) => page.eval(async (url, b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  await (await caches.open('silinx-xc16')).put(url, new Response(bytes));
}, XC16_OPEN.url, OPEN);

const STUB = path.join(ROOT, 'test/fixtures/xc16-stub/v2.10/bin');
const LCD_HEX = fs.readFileSync(path.join(ROOT, 'test/fixtures/xc16-stub/lcd_uart.hex'), 'utf8');
// (the example's program in assembly, as these tests knew it: its C, #7898, taken out)
const toAssembly = (dir) => {
  for (const f of ['lcd_uart.c', 'explorer.c', 'explorer.h']) fs.rmSync(path.join(dir, 'pic', f));
  fs.copyFileSync(path.join(ROOT, 'test/fixtures/pic24-asm/lcd_uart.asm'), path.join(dir, 'pic/lcd_uart.asm'));
};
let env;
before(async () => {
  env = await setupUi();
  if (env?.server) fs.writeFileSync(path.join(env.server.configDir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { xc16: STUB }, xc16: { mode: 'local' } }));
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const procs = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((l) => l.textContent.trim()).filter((t) => t !== 'Design Summary/Reports' && t !== 'Resumo do Projeto/Relatórios'));
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const said = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));

uiTest('#5482 a PIC24 node\'s Build from its row: XC16, its .hex the node\'s firmware, its errors and warnings in the console; Portuguese; the browser edition', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-in for XC16 is a script run by its #! line)
  await makeProject(env, { name: 'PicFw', template: 'uart-fpga-pic24' });
  const dir = path.join(env.server.workspace, 'PicFw');
  toAssembly(dir);
  fs.writeFileSync(path.join(dir, 'pic/main.c'), '#include <xc.h>\n\nint main(void) {\n  for (;;);\n}\n');
  fs.mkdirSync(path.join(dir, 'pic/build'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'pic/build/lcd_uart.hex'), ':00000001FF\n');
  await page.openProject('PicFw');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'pic'), [], { what: 'the nodes' });
  await page.treeRow('#hier', 'pic', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Build'), [], { what: 'the node\'s processes' });
  assert.deepEqual(await procs(page), ['View/Edit Bench', 'Build', 'View Memory Report', 'Program', 'Try it', 'Simulate Node', 'Emulate Node']);
  await page.treeRow('#procs', 'Build', { exact: true, dbl: true });
  await page.waitConsole(/^Process "Build \(System node pic\)" completed successfully$/m, { timeout: 60000 });
  const all = await lines(page);
  for (const l of ['System node pic: its program (1 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by XC16 2.10 on this computer, -O1 (XC16\'s free licence: -O0 to -O2), in build/nodes/pic/firmware/.',
    'System node pic: its firmware pic/build/lcd_uart.hex, 267 program word(s).']) assert.ok(all.includes(l), all.join('\n'));
  assert.equal(fs.readFileSync(path.join(dir, 'pic/build/lcd_uart.hex'), 'utf8'), LCD_HEX);
  assert.deepEqual(await said(page), [], 'no warning');
  // a warning and an error: their lines, by file and line, the Errors and Warnings tabs' rows
  fs.writeFileSync(path.join(dir, 'pic/main.c'), '#warning check the baud\nint main(void) {\n  #error no main yet\n}\n');
  await page.treeRow('#procs', 'Build', { exact: true, dbl: true });
  await page.waitConsole(/^Process failed: the System node\(s\) pic failed$/m, { timeout: 60000 });
  assert.deepEqual(await said(page), [
    'ERROR: pic/main.c:3:4: #error no main yet',
    'WARNING: pic/main.c:1:2: #warning check the baud',
    'ERROR: System node pic: pic: its program did not compile (1 error(s), 1 warning(s))',
    'ERROR: the System node(s) pic failed',
  ]);
  await page.eval(() => new Promise((r) => setTimeout(r, 120)));   // (the tabs drawn at most every 50 ms)
  assert.deepEqual(await page.eval(() => window.Silinx.diags.filter((d) => d.file).map((d) => `${d.severity} ${d.file}:${d.line}`)), ['error pic/main.c:3', 'warning pic/main.c:1']);
  // (its Errors tab's row opens the C at its line)
  await page.eval(() => [...document.querySelectorAll('#console-errors .diag')].find((d) => /main\.c:3/.test(d.textContent)).click());
  await page.waitFor(() => window.Silinx.active?.path === 'pic/main.c' && window.Silinx.active.editor?.getCursor().line === 2, [], { what: 'main.c at line 3' });
  // Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Construir'), [], { what: 'Portuguese' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // the browser edition: its C built in the page by Silinx's XC16 (#7813), its warnings by file and line, its .hex the node's
  {
    await seedXc16(page);
    fs.writeFileSync(path.join(dir, 'pic/main.c'), '#include <xc.h>\n#pragma config JTAGEN = OFF\n#warning check the baud\nint main(void) {\n  TRISA = 0;\n  LATA = 0x5a;\n  for (;;);\n}\n');
    fs.writeFileSync(path.join(dir, 'pic/build/lcd_uart.hex'), ':00000001FF\n');
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); const { api } = await import('/js/api.js'); api.standalone = true; api.githubSignedIn = () => false; });
    const done = (await lines(page)).filter((l) => l === 'Process "Build (System node pic)" completed successfully').length;
    await page.treeRow('#procs', 'Build', { exact: true, dbl: true });
    await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === 'Process "Build (System node pic)" completed successfully').length > k, [done], { what: 'built in the page', timeout: 120000 });
    const all = await lines(page);
    const words = new Pic24Node({ hex: fs.readFileSync(path.join(dir, 'pic/build/lcd_uart.hex'), 'utf8') });
    words.run(1e9);
    assert.equal(words.mcu.get(0x0666) & 0xff, 0x5a, 'its .hex runs: LATA as main.c writes it');
    const at = all.lastIndexOf(`System node pic: its program (1 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by ${XC16_OPEN_NAME}, -O1 (XC16's free licence: -O0 to -O2).`);
    assert.ok(at >= 0, all.join('\n'));
    assert.deepEqual(all.slice(at + 1, at + 2), ['WARNING: pic/main.c:3:2: #warning check the baud']);
    assert.match(all[at + 2], /^System node pic: its firmware pic\/build\/lcd_uart\.hex, \d+ program word\(s\)\.$/);
    await page.eval(async () => { const { api } = await import('/js/api.js'); delete api.standalone; delete api.githubSignedIn; });
  }
  // its assembly alone (#5932): assembled in the page by silinx-pic24's assembler, its .hex the example's, no warning
  await page.eval(async () => { delete (await import('/js/api.js')).api.standalone; });
  fs.rmSync(path.join(dir, 'pic/main.c'));
  fs.mkdirSync(path.join(dir, 'pic/build'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'pic/build/lcd_uart.hex'), ':00000001FF\n');
  await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); const { api } = await import('/js/api.js'); api.standalone = true; api.githubSignedIn = () => false; });
  const before = (await lines(page)).filter((l) => l === 'Process "Build (System node pic)" completed successfully').length;
  await page.treeRow('#procs', 'Build', { exact: true, dbl: true });
  await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === 'Process "Build (System node pic)" completed successfully').length > k, [before], { what: 'assembled in the page', timeout: 60000 });
  assert.ok((await lines(page)).includes('System node pic: its program pic/lcd_uart.asm for the PIC24FJ1024GB610 (Explorer 16/32), by silinx-pic24\'s assembler.'));
  assert.equal(fs.readFileSync(path.join(dir, 'pic/build/lcd_uart.hex'), 'utf8'), LCD_HEX);
  await page.eval(async () => { const { api } = await import('/js/api.js'); delete api.standalone; delete api.githubSignedIn; });
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#7813 a PIC24 node\'s Build on the local server by Silinx\'s XC16 (the default: config.json\'s xc16.mode none): its lines, its warning by file and line, its .hex run', E, async (page) => {
  const cfg = path.join(env.server.configDir, 'config.json'), was = fs.readFileSync(cfg, 'utf8');
  fs.writeFileSync(cfg, JSON.stringify({ mode: 'silinx', editor: 'off' }));
  try {
    await makeProject(env, { name: 'PicOpen', template: 'uart-fpga-pic24' });
    const dir = path.join(env.server.workspace, 'PicOpen');
    toAssembly(dir);
    fs.writeFileSync(path.join(dir, 'pic/main.c'), '#include <xc.h>\n#pragma config JTAGEN = OFF\n\nint main(void) {\n  int unused;\n  TRISA = 0;\n  LATA = 0x3c;\n  for (;;);\n}\n');
    await page.openProject('PicOpen');
    await page.leftTab('design');
    await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'pic'), [], { what: 'the nodes' });
    await page.treeRow('#hier', 'pic', { exact: true });
    await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Build'), [], { what: 'the node\'s processes' });
    await page.treeRow('#procs', 'Build', { exact: true, dbl: true });
    await page.waitConsole(/^Process "Build \(System node pic\)" completed successfully$/m, { timeout: 120000 });
    const all = await lines(page);
    const at = all.indexOf(`System node pic: its program (1 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by ${XC16_OPEN_NAME}, -O1 (XC16's free licence: -O0 to -O2), in build/nodes/pic/firmware/.`);
    assert.ok(at >= 0, all.join('\n'));
    assert.deepEqual(all.slice(at).filter((l) => /^(WARNING|ERROR)/.test(l)), ['WARNING: pic/main.c:5:7: unused variable \'unused\'']);
    const node = new Pic24Node({ hex: fs.readFileSync(path.join(dir, 'pic/build/lcd_uart.hex'), 'utf8') });
    node.run(1e9);
    assert.equal(node.mcu.get(0x0666) & 0xff, 0x3c, 'its .hex runs: LATA as main.c writes it');
    assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  } finally { fs.writeFileSync(cfg, was); }
}, { timeout: 180000 });

const LOCK = (() => { const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/lock-fpga/src/lock.fsm.json'), 'utf8')); delete d.generatedFile; return d; })();
const badges = (page, label) => page.eval((l) => [...[...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl')?.textContent.trim() === l).querySelectorAll('.badge')].map((b) => [b.textContent, b.title, b.classList.contains('warn')]), label);

uiTest('#5552 a drawing in a PIC24 node: its C on the PIC24\'s registers made on opening, its row [FSM] [C]; Build builds it with the user\'s main.c calling it (#7197); Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-in for XC16 is a script run by its #! line)
  await makeProject(env, { name: 'PicDraw', template: 'uart-fpga-pic24', files: { 'pic/lock.fsm.json': JSON.stringify(LOCK, null, 2), 'pic/main.c': pic24Main('pic', [{ module: 'lock', file: 'pic/lock.fsm.json' }]) } });   // (its main.c the user's, #7197)
  const dir = path.join(env.server.workspace, 'PicDraw');
  toAssembly(dir);
  await page.openProject('PicDraw');
  await page.leftTab('design');
  await page.waitConsole(/^pic\/lock\.c generated from pic\/lock\.fsm\.json$/m);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'lock'), [], { what: 'the drawing\'s row' });
  const c = fs.readFileSync(path.join(dir, 'pic/lock.c'), 'utf8');
  assert.match(c, /^\/\/ lock: a (Moore|Mealy) machine, generated by Silinx from the state diagram lock\.fsm\.json/);
  assert.ok(c.includes('#include <xc.h>') && !c.includes('Arduino'), 'the PIC24\'s C');
  assert.match(fs.readFileSync(path.join(dir, 'pic/main.c'), 'utf8'), /\n {2}lock_init\(\);\n[^]*\n {6}lock_tick\(\);\n/);
  assert.deepEqual(await badges(page, 'lock'), [['FSM', 'Open', false], ['C', 'Generated from the state diagram', false]]);
  // (Build on the node's row: the drawing's C and main.c compiled)
  await page.treeRow('#hier', 'pic', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Build'), [], { what: 'the node\'s processes' });
  await page.treeRow('#procs', 'Build', { exact: true, dbl: true });
  await page.waitConsole(/^Process "Build \(System node pic\)" completed successfully$/m, { timeout: 60000 });
  assert.ok((await lines(page)).includes('System node pic: its program (2 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by XC16 2.10 on this computer, -O1 (XC16\'s free licence: -O0 to -O2), in build/nodes/pic/firmware/.'));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'build/nodes/pic/firmware/xc16-gcc.json'), 'utf8')).filter((a) => a.startsWith('src/')), ['src/lock.c', 'src/main.c']);
  assert.deepEqual(await said(page), [], 'no warning');
  // Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => [...document.querySelectorAll('#hier .badge')].some((b) => b.title === 'Gerado a partir do diagrama de estados'), [], { what: 'the badge in Portuguese' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((x) => x.type === 'error' || x.type === 'warning' || x.type === 'warn').map((x) => x.text), []);
}, { timeout: 180000 });
