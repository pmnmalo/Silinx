// UI (#5934): an Arduino node's sketch built by Build with Silinx's avr-gcc (Arduino's toolchain in WebAssembly,
// @silinx/avr-gcc), with no arduino-cli (config.json names none): the uart-avr example's uno node with a sketch, its lines in
// the console (the compiler said, its warning by file and line, its firmware), its .hex in its folder; an error at its file
// and line, the Errors tab's row; the browser edition builds it in the page (the package downloaded by the page from npm's
// registry, kept in Cache Storage), its .hex written; a drawing its bench part lists made in the page's build too (#7388).
// Portuguese. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { AVR_GCC } from '../../core/avr-gcc-pin.js';
import { nodeMain } from '../node-main-helpers.mjs';

// (the package downloaded once by the server into the tests' shared folder, as test/avr-compile-server.test.js's)
process.env.SILINX_AVR_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);
let env;
before(async () => {
  env = await setupUi();
  if (env?.server) fs.writeFileSync(path.join(env.server.configDir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off' }));
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const said = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
const compile = (page) => page.treeRow('#procs', 'Build', { exact: true, dbl: true });
const nth = (page, text, n) => page.waitFor((t, k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length >= k, [text, n], { what: `${text} (${n})`, timeout: 240000 });
const DONE = 'Process "Build (System node uno)" completed successfully';
const BY = 'System node uno: its sketch uno/hello.ino (1 file(s) of uno/) for arduino-uno, by Silinx\'s avr-gcc 7.3.0 (Arduino\'s toolchain in WebAssembly, @silinx/avr-gcc 0.1.0).';

uiTest('#5934 an Arduino node\'s sketch built by Silinx\'s avr-gcc, no arduino-cli: its .hex, its warning and error by line; the browser edition builds it; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SketchFw', template: 'uart-avr' });
  const dir = path.join(env.server.workspace, 'SketchFw');
  fs.rmSync(path.join(dir, 'uno/hello.asm'));
  fs.rmSync(path.join(dir, 'uno/build/hello.hex'), { force: true });
  fs.writeFileSync(path.join(dir, 'uno/hello.ino'), '#warning check the baud\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  Serial.println("hello");\n  delay(1000);\n}\n');
  await page.openProject('SketchFw');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno'), [], { what: 'the nodes' });
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Build'), [], { what: 'the node\'s processes' });
  await compile(page);
  await nth(page, DONE, 1);
  const all = await lines(page);
  assert.ok(all.includes(BY), all.join('\n'));
  assert.ok(all.some((l) => /^System node uno: its firmware uno\/build\/hello\.hex, \d{4} bytes of the flash\.$/.test(l)), all.join('\n'));
  assert.deepEqual(await said(page), ['WARNING: uno/hello.ino:1:2: #warning check the baud [-Wcpp]']);
  assert.match(fs.readFileSync(path.join(dir, 'uno/build/hello.hex'), 'utf8'), /^:100000000C94[\s\S]*:00000001FF\r?\n$/);
  // an error: its file and line, the Errors tab's row
  fs.writeFileSync(path.join(dir, 'uno/hello.ino'), 'void setup() {\n  digitalWrit(13, HIGH);\n}\nvoid loop() {}\n');
  await compile(page);
  await page.waitConsole(/^Process failed: the System node\(s\) uno failed$/m, { timeout: 120000 });
  assert.ok((await said(page)).includes('ERROR: uno/hello.ino:2:3: \'digitalWrit\' was not declared in this scope'), (await said(page)).join('\n'));
  await page.eval(() => new Promise((r) => setTimeout(r, 120)));   // (the tabs drawn at most every 50 ms)
  assert.ok((await page.eval(() => window.Silinx.diags.filter((d) => d.file).map((d) => `${d.severity} ${d.file}:${d.line}`))).includes('error uno/hello.ino:2'));
  // the browser edition: built in the page, its .hex written
  fs.writeFileSync(path.join(dir, 'uno/hello.ino'), 'void setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, !digitalRead(13)); delay(500); }\n');
  fs.rmSync(path.join(dir, 'uno/build/hello.hex'), { force: true });
  // (the project read again first: the file tree without the .hex; then the browser edition's api)
  // (and the Git panel's question the browser edition's api answers: signed in to GitHub, no)
  await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); const { api } = await import('/js/api.js'); api.standalone = true; api.githubSignedIn = () => false; });
  try {
    await compile(page);
    await nth(page, DONE, 2);
    assert.ok((await lines(page)).filter((l) => l === BY).length >= 2);
    assert.match(fs.readFileSync(path.join(dir, 'uno/build/hello.hex'), 'utf8'), /^:100000000C94[\s\S]*:00000001FF\r?\n$/);
    // a state diagram outside the node's folder its bench part lists (#7193, #7388): its C made in the page's build for
    // its pins, compiled with the sketch that calls it; nothing written beside the drawing
    const fsm = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8'));
    delete fsm.generatedFile;
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });   // (the Library, #7428)
    fs.writeFileSync(path.join(dir, 'lib/traffic.fsm.json'), JSON.stringify(fsm, null, 2));
    const bench = JSON.parse(fs.readFileSync(path.join(dir, 'bench.circ.json'), 'utf8'));
    bench.parts.find((x) => /arduino-uno/.test(x.type)).modules = ['traffic'];
    fs.writeFileSync(path.join(dir, 'bench.circ.json'), JSON.stringify(bench, null, 2));
    fs.writeFileSync(path.join(dir, 'uno/hello.ino'), nodeMain('uno', [{ module: 'traffic', file: 'lib/traffic.fsm.json', code: '', cpp: false }]).code);
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await compile(page);
    await nth(page, DONE, 3);
    assert.ok((await lines(page)).includes('System node uno: its Library modules, made for its pins: traffic.c (lib/traffic.fsm.json)'), (await lines(page)).join('\n'));
    // (its C nowhere beside the drawing: the build's alone; its HDL the design's, as any drawing's)
    assert.deepEqual(fs.readdirSync(path.join(dir, 'src')).filter((f) => /\.(c|cpp|h)$/.test(f)), [], 'no C beside the drawing');
    // Portuguese
    await page.eval(async () => { const { api } = await import('/js/api.js'); delete api.standalone; delete api.githubSignedIn; (await import('/js/i18n.js')).setLanguage('pt'); });
    await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Construir'), [], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => { const { api } = await import('/js/api.js'); delete api.standalone; delete api.githubSignedIn; (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 420000 });
