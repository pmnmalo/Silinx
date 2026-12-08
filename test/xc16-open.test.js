// A System's PIC24 node's C built by Silinx's XC16 (#7813, server/xc16-open.js): Microchip's XC16 v2.10 in WebAssembly, the
// package @silinx/xc16 pinned (core/xc16-pin.js), kept in SILINX_XC16_DIR (the tests' shared folder; downloaded from
// npm's registry when it is not there). It is the default, config.json's xc16.mode none: detectXc16 and toolchain_info say
// so; not there and not downloadable (its tarball not published, offline), Build's error says so; Build of the uart-fpga-pic24 example's pic node (its C, its .hex in its folder run by the PIC24 emulator), the job's
// exact lines (its warnings by the project's file and line, none when there is none; an error, the build refused); the
// MCP's run_process firmware; Try it's program; a drawing's C (#5552) with the node's main.c.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig, ROOT } from './server-helpers.js';
import { parseHex } from '../packages/silinx-pic24/src/hex.js';
import { XC16_OPEN, XC16_OPEN_NAME } from '../core/xc16-pin.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-xc16-open-'); await writeConfig({ mode: 'silinx' }); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startFirmwareCompile } = await import('../server/avr-compile.js');
const { detectXc16 } = await import('../server/xc16-compile.js');
const { xc16OpenFolder } = await import('../server/xc16-open.js');
const { TOOLS } = await import('../server/mcp.js');
const tool = n => TOOLS.find(t => t.name === n);

// (the package kept, or downloaded once: offline with none kept, the tests that build are skipped, said why)
let kept = null;
try { kept = await xc16OpenFolder(); } catch (e) { kept = e; }
const NONE = kept instanceof Error ? `Silinx's XC16 is not here (${kept.message})` : false;

const MAIN = '#include <xc.h>\n#pragma config JTAGEN = OFF\n\nint main(void) {\n  TRISA = 0;\n  for (;;) LATA = 0x55;\n}\n';
let made = 0;
async function project(files = { 'pic/main.c': MAIN }) {
  const name = `xo${++made}`;
  await P.createProject({ name, template: 'uart-fpga-pic24' });
  for (const [f, t] of Object.entries(files)) await P.writeFile(name, f, t);
  return name;
}
const run = async (name, node = 'pic') => waitJob(jobs, (await startFirmwareCompile(name, { node })).id, { timeoutMs: 120000 });
const fileOf = (name, f) => fs.readFileSync(path.join(P.projectDir(name), f), 'utf8');
const HEAD = n => `System node pic: its program (${n} C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by ${XC16_OPEN_NAME}, -O1 (XC16's free licence: -O0 to -O2), in build/nodes/pic/firmware/.`;

test('#7813 detectXc16 with no xc16.mode: Silinx\'s XC16, built in; toolchain_info says so', async () => {
  const d = await detectXc16();
  assert.deepEqual([d.available, d.via, d.version, d.bin, d.image], [true, 'silinx', '2.10', null, null]);
  assert.equal(d.reason, `Silinx's XC16 v2.10 (Microchip's XC16 in WebAssembly, @silinx/xc16 ${XC16_OPEN.version})${NONE ? ', downloaded by its first build' : ''}`);
  assert.deepEqual([d.local.reason, d.remote.reason], ['not used (Silinx\'s XC16 builds)', 'not used (Silinx\'s XC16 builds)']);
  const t = await tool('toolchain_info').run({});
  assert.equal(t.text.split('\n').find(l => l.startsWith('XC16')), `XC16 2.10 (a PIC24's Build): available, built in (#7813): ${d.reason}.`);
  assert.deepEqual(t.data.xc16, { available: true, via: 'silinx', version: '2.10', reason: d.reason, local: 'not used (Silinx\'s XC16 builds)', remote: 'not used (Silinx\'s XC16 builds)' });
});

test('#7813 Silinx\'s XC16 not kept and not downloadable (its tarball a 404, or offline): Build\'s error says so, nothing built', async () => {
  const dir = process.env.SILINX_XC16_DIR, real = globalThis.fetch, asked = [];
  process.env.SILINX_XC16_DIR = path.join(tmp, 'no-xc16');
  globalThis.fetch = async (url) => { asked.push(url); return new Response('Not Found', { status: 404 }); };
  try {
    const name = await project();
    const j = await run(name);
    assert.equal(j.status, 'error');
    assert.deepEqual(asked, [XC16_OPEN.url]);
    assert.deepEqual(j.lines, [HEAD(1),
      `ERROR: System node pic: Silinx's XC16 (@silinx/xc16) is not in this installation and could not be downloaded from ${XC16_OPEN.url} (HTTP 404): connect to the Internet once`,
      'ERROR: the System node(s) pic failed']);
    assert.equal(fs.existsSync(path.join(P.projectDir(name), 'pic/build/lcd_uart.hex')), false);
  } finally {
    globalThis.fetch = real;
    if (dir === undefined) delete process.env.SILINX_XC16_DIR; else process.env.SILINX_XC16_DIR = dir;
  }
});

test('#7813 Build of a PIC24 node\'s C by Silinx\'s XC16: its .hex in its folder, the emulator\'s; no warning; its warnings and errors by file and line', { skip: NONE, timeout: 300000 }, async () => {
  const name = await project();
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  const hex = parseHex(fileOf(name, 'pic/build/lcd_uart.hex'));
  assert.ok(hex.words > 10 && !hex.warnings.length, `a program of the flash (${hex.words} words)`);
  const words = hex.words;
  assert.deepEqual(j.lines.slice(0, 2), [HEAD(1), `System node pic: its firmware pic/build/lcd_uart.hex, ${words} program word(s).`]);
  assert.deepEqual(j.lines.filter(l => /^(ERROR|WARNING)/.test(l)), [], 'no warning');
  // (its ELF kept, the debugger's, #7069)
  assert.ok(fs.existsSync(path.join(P.projectDir(name), 'build/nodes/pic/firmware/out/pic.elf')));
  // a warning: gcc's, by the project's file and line; -Wall's too
  await P.writeFile(name, 'pic/main.c', '#include <xc.h>\n#pragma config JTAGEN = OFF\n#warning check the baud\nint main(void) {\n  int unused;\n  for (;;);\n}\n');
  const w = await run(name);
  assert.equal(w.status, 'ok', w.lines.join('\n'));
  assert.deepEqual(w.lines.filter(l => /^(ERROR|WARNING)/.test(l)), ['WARNING: pic/main.c:3:2: #warning check the baud', 'WARNING: pic/main.c:5:7: unused variable \'unused\'']);
  // an error: the build refused, its line
  await P.writeFile(name, 'pic/main.c', '#include <xc.h>\nint main(void) {\n  TRISQ = 0;\n}\n');
  const e = await run(name);
  assert.equal(e.status, 'error');
  assert.deepEqual(e.lines.filter(l => /^(ERROR|WARNING)/.test(l)), ['ERROR: pic/main.c:3:3: \'TRISQ\' undeclared (first use in this function)',
    'ERROR: System node pic: pic: its program did not compile (1 error(s), 0 warning(s))', 'ERROR: the System node(s) pic failed']);
});

test('#7813 MCP: run_process firmware on a PIC24 node by Silinx\'s XC16, its warnings and locations as the console\'s; an error', { skip: NONE, timeout: 300000 }, async () => {
  const name = await project({ 'pic/main.c': '#include <xc.h>\n#pragma config JTAGEN = OFF\n#warning check the baud\nint main(void) { for (;;); }\n' });
  const r = await tool('run_process').run({ project: name, process: 'firmware', node: 'pic' });
  assert.equal(r.isError, false, r.text);
  assert.ok(r.text.includes('Process "firmware" of <node pic> completed successfully with 1 warning(s) (XC16).'), r.text);
  assert.ok(r.text.includes(HEAD(1)), r.text);
  assert.deepEqual([r.data.toolchain, r.data.ok, r.data.errors, r.data.warnings], ['xc16', true, [], ['WARNING: pic/main.c:3:2: #warning check the baud']]);
  assert.deepEqual(r.data.locations, [{ severity: 'warning', text: 'WARNING: pic/main.c:3:2: #warning check the baud', file: 'pic/main.c', line: 3, col: 2 }]);
  await P.writeFile(name, 'pic/main.c', 'int main(void) {\n#error nope\n}\n');
  const e = await tool('run_process').run({ project: name, process: 'firmware', node: 'pic' });
  assert.equal(e.isError, true);
  assert.deepEqual([e.data.errors, e.data.warnings], [['ERROR: pic/main.c:2:2: #error nope', 'ERROR: System node pic: pic: its program did not compile (1 error(s), 0 warning(s))', 'ERROR: the System node(s) pic failed'], []]);
});

test('#7813 MCP: try_it a PIC24\'s C function built by Silinx\'s XC16: its result, globals, pins and cycles as XC16 2.10\'s -O1 code', { skip: NONE, timeout: 300000 }, async () => {
  const { TRY_C } = await import('./fixtures/xc16-stub/try-stub.mjs');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (n, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: n, arguments: args } })).result;
  await call('tool_sets', { enable: ['verify'] });
  assert.equal((await call('new_project_from_example', { example: 'uart-fpga-pic24', name: 'xtry' })).isError, false);
  await P.writeFile('xtry', 'pic/main.c', TRY_C);
  await P.trustProject('xtry');
  const r = await call('try_it', { project: 'xtry', file: 'pic/main.c', routine: 'add', arguments: [200, 100] });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(r.content[0].text.split('\n'), ['add(200, 100) returned 300 after 5 cycle(s).', 'Globals changed: count 0 → 1.', 'Pins changed: none.']);
  const led = await call('try_it', { project: 'xtry', file: 'pic/main.c', routine: 'led', arguments: [1] });
  assert.deepEqual(led.content[0].text.split('\n'), ['led(1) returned after 11 cycle(s).', 'Globals changed: none.', 'Pins changed: RA2 z → 1.']);
});
