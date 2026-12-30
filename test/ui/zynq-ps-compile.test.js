// UI (#4687, parts 2 and 3b): a Zynq board's PS program compiled and run from the interface (Run PS Program: OpenOCD's
// stand-in, test/fixtures/openocd-stub). A single device project on the Zybo Z7: its PS row's
// process and its ps/ file's, Compile PS Program, run by the local server's arm-none-eabi-gcc (its stand-in,
// test/fixtures/arm-gcc-stub, config.json's path): its lines in the console, its warning by file and line; in
// Portuguese; the browser edition compiles it with clang and lld in WebAssembly (#5904), and says a server is needed to run
// it. A multi-device project: a Zynq node's row has it (a Basys 2's has
// not), its run says the node. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { browserEdition } from './browser-edition.mjs';
import { oldSystemProject } from './old-system.js';
import { ROOT } from '../server-helpers.js';


const STUB = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
const OCD = path.join(ROOT, 'test/fixtures/openocd-stub/openocd');
let env;
before(async () => {
  env = await setupUi();
  if (env?.server) fs.writeFileSync(path.join(env.server.configDir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { 'arm-none-eabi-gcc': STUB, openocd: OCD } }));
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const procs = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((l) => l.textContent.trim()).filter((t) => t !== 'Design Summary/Reports' && t !== 'Resumo do Projeto/Relatórios'));
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const MAIN = '#warning check the clock\nint main(void) { for (;;) { } }\n';
// (the record Compile PS Program leaves beside its ELF, #4690: each source's hash, SHA-256's first 16 digits)
const RECORD = (sources) => ({ sources: Object.fromEntries(Object.entries(sources).map(([f, t]) => [f, createHash('sha256').update(t).digest('hex').slice(0, 16)])) });
const ELF = (who, dir, elf) => `${who}: its PS program ${dir}/out/${elf}, 8 bytes loaded in the on-chip memory (16392 of its 192 KB used, its .bss and stack included), its entry 0x00000000.`;

uiTest('#4687 a single device project on the Zybo Z7: Compile PS Program from its PS row and its ps/ file; its warning by file and line; Portuguese; the browser edition', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-in for arm-none-eabi-gcc is a script run by its #! line)
  await makeProject(env, { name: 'ZyboCc', template: 'empty', board: 'zybo-z7', files: { 'zybo_z7/ps/main.c': MAIN } });
  const pj = await env.server.api('GET', '/api/projects/ZyboCc');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/ZyboCc', { ...pj, ps: 'zybo_z7/ps/main.c' });
  await page.openProject('ZyboCc');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'PS'), [], { what: 'the PS row' });
  await page.treeRow('#hier', 'PS', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Compile PS Program'), [], { what: 'its process' });
  assert.deepEqual(await procs(page), ['Compile PS Program', 'Run PS Program', 'Write PYNQ Overlay']);
  await page.treeRow('#procs', 'Compile PS Program', { exact: true, dbl: true });
  await page.waitConsole(/^Process "Compile PS Program" completed successfully$/m);
  const run = (await lines(page)).filter((l) => /PS program|^WARNING|^ERROR/.test(l));
  assert.deepEqual(run, [
    'zybo_z7: its PS program (1 C and assembly file(s) of zybo_z7/ps/) for the Cortex-A9, by arm-none-eabi-gcc, with Silinx\'s startup code and Silinx\'s linker script (the on-chip memory), in build/nodes/zybo_z7/ps/.',
    'WARNING: zybo_z7/ps/main.c:1:2: #warning check the clock',
    ELF('zybo_z7', 'build/nodes/zybo_z7/ps', 'zybo_z7.elf'),
  ]);
  const psDir = path.join(env.server.workspace, 'ZyboCc/build/nodes/zybo_z7/ps');
  assert.ok(fs.existsSync(path.join(psDir, 'out/zybo_z7.elf')));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(psDir, 'built-from.json'), 'utf8')), { ...RECORD({ 'zybo_z7/ps/main.c': MAIN }), part: 'F1' });   // (its device's part on the bench, #11362)
  // Run PS Program: the ELF loaded over JTAG by OpenOCD (its stand-in), its lines in the console (#4687, part 3b)
  await page.treeRow('#procs', 'Run PS Program', { exact: true, dbl: true });
  await page.waitConsole(/^Process "Run PS Program" completed successfully$/m);
  assert.deepEqual((await lines(page)).filter((l) => /loaded over JTAG|its PL is|runs on CPU 0|OpenOCD:/.test(l)), [
    'zybo_z7: its PS program build/nodes/zybo_z7/ps/out/zybo_z7.elf (8 bytes) loaded over JTAG by OpenOCD 0.12.0, after ps7_init (26 register operations of the SLCR), CPU 0 started at 0x00000000; its script build/nodes/zybo_z7/ps/run/run.tcl.',
    'WARNING: OpenOCD: zynq.cpu1: ran after reset and before halt ...',
    'zybo_z7: its PL is configured: its level shifters enabled, its resets released.',   // (#10758)
    'zybo_z7: its PS program runs on CPU 0 (its UART on the board\'s USB serial port).',
  ]);
  // (its ps/ file's row: the same process)
  await page.treeRow('#hier', 'main.c', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Compile PS Program'), [], { what: 'the file\'s process' });
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Compilar o Programa do PS'), [], { what: 'Portuguese' });
  assert.deepEqual(await procs(page), ['Compilar o Programa do PS', 'Correr o Programa do PS', 'Escrever o Overlay PYNQ']);
  // Write PYNQ Overlay (#9247): refused with no register map, in Portuguese (its files: test/pynq-overlay.test.js)
  await page.treeRow('#procs', 'Escrever o Overlay PYNQ', { exact: true, dbl: true });
  await page.waitConsole(/zybo_z7: sem overlay PYNQ: não tem mapa de registos do PS \(nas suas propriedades, Mapa de registos do PS, um em AXI4-Lite\): o Python do overlay lê e escreve os seus registos$/m);
  assert.equal(fs.existsSync(path.join(env.server.workspace, 'ZyboCc/build/nodes/zybo_z7/pynq')), false);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // the browser edition (#5904): Compile PS Program by clang and lld in WebAssembly in the flow's worker (web/js/api-local-ps.js,
  // its package served here as the published editions download it), its lines as the server's, clang's warning by file
  // and line, its ELF kept with the browser's build; Run PS Program says a server is needed
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const { localPsProgram } = await import('/js/api-local-ps.js');
    const jobs = new Map(), job = api.job;
    let seq = 0;
    window.__psBuild = { files: {} };
    const store = { kind: 'browser', load: async (name) => {
      const json = await api.project(name);
      const paths = (json.fileTree || []).filter((f) => !f.startsWith('build/'));
      const files = Object.fromEntries(await Promise.all(paths.map(async (f) => [f, await api.readFile(name, f)])));
      delete json.fileTree;
      return { json, files };
    } };
    window.__serverPs = [api.psProgram, api.job];
    api.psProgram = localPsProgram({ store: () => store, addJob: (j) => { jobs.set(j.id, j); return j; }, jobId: () => `browser-${++seq}`, buildOf: () => window.__psBuild });
    api.job = async (id, since = 0) => { const j = jobs.get(id); return j ? { ...j, lines: j.lines.slice(+since), next: j.lines.length } : job(id, since); };
    globalThis.SILINX_ASSETS = new URL('/', location.href).href;   // (the bundle served by this server's /vendor/clang-arm, as LAYOUT's clangArm says)
  });
  await page.eval(browserEdition, true);
  // (its own run's end: one more line of a run's end, completed or failed, than the runs above left in the console, Write PYNQ
  // Overlay's refusal one of them, in English again; and one more completed)
  await page.waitConsole(/^Process failed: zybo_z7: no PYNQ overlay/m);
  const ended = () => page.eval(() => ['^Process "Compile PS Program" completed successfully$', '^Process "Compile PS Program" completed successfully$|^Process failed: ']
    .map((re) => (window.__console().match(new RegExp(re, 'gm')) || []).length));
  const [done, before] = await ended();
  await page.treeRow('#procs', 'Compile PS Program', { exact: true, dbl: true });
  await page.waitFor((n) => (window.__console().match(/^Process "Compile PS Program" completed successfully$|^Process failed: /gm) || []).length > n, [before], { what: 'the browser\'s Compile PS Program', timeout: 240000 })
    .catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-8).join('\n')}\n${page.console.map((c) => `${c.type}: ${c.text}`).slice(-8).join('\n')}`); });
  assert.deepEqual(await ended(), [done + 1, before + 1], (await lines(page)).slice(-6).join('\n'));
  const browserRun = (await lines(page)).filter((l) => /PS program|^WARNING|^ERROR/.test(l)).slice(-3);
  assert.equal(browserRun[0], 'zybo_z7: its PS program (1 C and assembly file(s) of zybo_z7/ps/) for the Cortex-A9, by clang and lld (LLVM 23.1.8, in WebAssembly) in this browser, with Silinx\'s startup code and Silinx\'s linker script (the on-chip memory), in build/nodes/zybo_z7/ps/.');
  assert.equal(browserRun[1], 'WARNING: zybo_z7/ps/main.c:1:2: check the clock [-W#warnings]');
  assert.match(browserRun[2], /^zybo_z7: its PS program build\/nodes\/zybo_z7\/ps\/out\/zybo_z7\.elf, \d+ bytes loaded in the on-chip memory \(\d+ of its 192 KB used, its \.bss and stack included\), its entry 0x00000000\.$/);
  // (its ELF and the record of what it was compiled from, #4690: the same as the server's)
  assert.deepEqual(await page.eval(() => Object.keys(window.__psBuild.files)), ['build/nodes/zybo_z7/ps/out/zybo_z7.elf', 'build/nodes/zybo_z7/ps/built-from.json', 'build/nodes/zybo_z7/ps/out/BOOT.bin']);
  assert.deepEqual(JSON.parse(await page.eval(() => window.__psBuild.files['build/nodes/zybo_z7/ps/built-from.json'])), RECORD({ 'zybo_z7/ps/main.c': MAIN }));
  // (its boot image, #4692: a process of the browser edition's alone, the file of the last compile downloaded; none yet, said)
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    window.__buildFile = Object.getOwnPropertyDescriptor(api, 'buildFile');
    window.__downloads = []; window.__noBoot = true;
    api.buildFile = async (name, f) => (window.__noBoot ? undefined : window.__psBuild.files[f]);
    const click = HTMLAnchorElement.prototype.click, url = URL.createObjectURL, blobs = new Map();
    URL.createObjectURL = (b) => { const u = url(b); blobs.set(u, b); return u; };
    HTMLAnchorElement.prototype.click = function () { if (!this.download) return click.call(this); const d = { name: this.download, size: null }; window.__downloads.push(d); d.size = blobs.get(this.href).size; };
  });
  await page.treeRow('#hier', 'PS', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Download BOOT.bin'), [], { what: 'the boot image\'s process' });
  assert.deepEqual(await procs(page), ['Compile PS Program', 'Run PS Program', 'Download BOOT.bin', 'Write PYNQ Overlay']);
  await page.treeRow('#procs', 'Download BOOT.bin', { exact: true, dbl: true });
  await page.waitConsole(/^ERROR: Download BOOT\.bin: no boot image yet: compile the PS program first \(Compile PS Program\)$/m);
  assert.deepEqual(await page.eval(() => { window.__noBoot = false; return window.__downloads; }), []);
  await page.treeRow('#procs', 'Download BOOT.bin', { exact: true, dbl: true });
  await page.waitFor(() => window.__downloads[0]?.size > 0, [], { what: 'BOOT.bin downloaded' });
  assert.deepEqual(await page.eval(() => window.__downloads), [{ name: 'BOOT.bin', size: await page.eval(() => window.__psBuild.files['build/nodes/zybo_z7/ps/out/BOOT.bin'].length) }]);
  // (the last compile another device's, that had its name, #11362: refused, nothing downloaded)
  await page.eval(() => { const f = 'build/nodes/zybo_z7/ps/built-from.json'; window.__psBuild.files[f] = JSON.stringify({ ...JSON.parse(window.__psBuild.files[f]), part: 'F9' }); });
  await page.treeRow('#procs', 'Download BOOT.bin', { exact: true, dbl: true });
  await page.waitConsole(/^ERROR: Download BOOT\.bin: build\/nodes\/zybo_z7\/ps\/out\/BOOT\.bin is another device's, which had the name zybo_z7: compile the PS program again \(Compile PS Program\)$/m);
  assert.equal(await page.eval(() => window.__downloads.length), 1);
  await page.eval(async () => { const { api } = await import('/js/api.js'); if (window.__buildFile) Object.defineProperty(api, 'buildFile', window.__buildFile); else delete api.buildFile; });
  await page.treeRow('#procs', 'Run PS Program', { exact: true, dbl: true });
  await page.waitConsole(/^ERROR: Run PS Program: a Zynq's PS program is loaded and started by the local server's OpenOCD for now \(the browser edition compiles it, it does not load it\): run Silinx's server$/m);
  await page.eval(async () => { const { api } = await import('/js/api.js'); delete globalThis.SILINX_ASSETS; [api.psProgram, api.job] = window.__serverPs; });
  await page.eval(browserEdition, false);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });

const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'zynq', nodes: [
  { id: 'zybo', kind: 'fpga', module: 'uart', board: 'zybo-z7', variant: '20', ps: 'zybo/ps/main.c', interfaces: [], x: 0, y: 0 },
  { id: 'b2', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', interfaces: [], x: 300, y: 0 },
], links: [] }, null, 2);

uiTest('#4687 a System\'s Zynq node: Compile PS Program in its row\'s processes (none on a Basys 2\'s); its run says the node; no warnings', E, async (page) => {
  if (process.platform === 'win32') return;
  await makeProject(env, { name: 'ZynqCc', template: 'uart-fpga', files: { 'zynq.sys.json': SYS, 'zybo/ps/main.c': 'int main(void) { for (;;) { } }\n' } });
  oldSystemProject(env, 'ZynqCc');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('ZynqCc');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'b2'), [], { what: 'the nodes' });
  await page.treeRow('#hier', 'b2', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'View/Edit Bench'), [], { what: 'b2\'s processes' });
  assert.ok(!(await procs(page)).includes('Compile PS Program'));
  await page.treeRow('#hier', 'zybo', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Compile PS Program'), [], { what: 'zybo\'s Compile PS Program' });
  await page.treeRow('#procs', 'Compile PS Program', { exact: true, dbl: true });
  await page.waitConsole(/^Process "Compile PS Program \(zybo\)" completed successfully$/m);
  assert.deepEqual((await lines(page)).filter((l) => /PS program|^WARNING|^ERROR/.test(l)), [
    'zybo: its PS program (1 C and assembly file(s) of zybo/ps/) for the Cortex-A9, by arm-none-eabi-gcc, with Silinx\'s startup code and Silinx\'s linker script (the on-chip memory), in build/nodes/zybo/ps/.',
    ELF('zybo', 'build/nodes/zybo/ps', 'zybo.elf'),
  ]);
  // (the node's PS row: the same process)
  await page.treeRow('#hier', 'PS', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Compile PS Program'), [], { what: 'the PS row\'s process' });
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });
