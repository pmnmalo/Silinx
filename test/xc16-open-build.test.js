// A PIC24 node's C built by Silinx's XC16 (#7813, core/xc16-open-build.js), the browser edition's build and the local
// server's steps: openXc16Steps (the tools' steps for a build and for Try it's caller: each unit compiled in its order,
// -O1 -g -Wall, linked with the package's runtime, its .hex); buildPic24Node run by the package in this process (as the
// page's worker runs it, web/js/xc16-worker.js), on the uart-fpga-pic24 example's pic node: its exact lines (none a
// warning; gcc's warnings and errors by the project's file and line; the JTAG port's warning, #6027; a drawing's C it
// lists, #7388), its .hex the emulator's (its LEDs as the C says), its ELF; the worker's error when its package cannot
// be downloaded (its tarball a 404, offline).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openXc16Steps, runOpenXc16Steps, buildPic24Node, buildPic24Try } from '../core/xc16-open-build.js';
import { XC16_OPEN, XC16_OPEN_NAME } from '../core/xc16-pin.js';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';

const MCPU = '24FJ1024GB610';
const NODE = { id: 'pic', board: 'explorer-1632', firmware: 'pic/build/lcd_uart.hex' };

test('#7813 openXc16Steps: each unit compiled in its order (-O1, -g, -Wall), then linked to out/<id>.elf with the runtime, its .hex', () => {
  const s = openXc16Steps({ id: 'pic', mcpu: MCPU, units: ['src/main.c', 'src/b.c', 'src/isr.s'] });
  assert.deepEqual(s.map((x) => x.tool), ['cc1', 'as', 'cc1', 'as', 'as', 'ld', 'bin2hex']);
  assert.ok(s[0].args.includes('src/main.c') && s[0].args.includes('-O1') && s[0].args.includes('-g') && s[0].args.includes('-Wall'), s[0].args.join(' '));
  assert.deepEqual(s.filter((x) => x.tool === 'as').map((x) => x.args.at(-2)), ['out/main.c.o', 'out/b.c.o', 'out/isr.s.o']);
  const ld = s.at(-2).args;
  assert.deepEqual(ld.slice(ld.indexOf('-o'), ld.indexOf('--start-group')), ['-o', 'out/pic.elf', '/sysroot/silinx/lib/silinx-crt0.o', 'out/main.c.o', 'out/b.c.o', 'out/isr.s.o']);
  assert.deepEqual(s.at(-1).args.slice(0, 2), ['out/pic.elf', '-a']);
  // Try it's (#6652): main() renamed in each unit, the caller compiled and linked, no -g
  const t = openXc16Steps({ id: 'pic', mcpu: MCPU, units: ['src/main.c'], harness: 'try.c' });
  assert.ok(t[0].args.includes('-Dmain=__silinx_user_main') && !t[0].args.includes('-g'), t[0].args.join(' '));
  assert.ok(t[2].args.includes('try.c') && !t[2].args.includes('-Dmain=__silinx_user_main'));
  assert.deepEqual(t.at(-2).args.filter((a) => a.startsWith('out/')), ['out/pic.map', 'out/pic.elf', 'out/u0.o', 'out/try.o']);
});

test('#7813 runOpenXc16Steps: the steps in order, stopping at the first that fails; the out/ files made', async () => {
  const calls = [];
  const xc16 = { run: async (tool, args, work) => { calls.push(tool); return tool === 'as' ? { code: 1, log: 'src/a.s:2: Error: no', work } : { code: 0, log: '', work: { ...work, 'out/a.s': 'x' } }; } };
  const lines = [];
  const r = await runOpenXc16Steps(xc16, [{ tool: 'cc1', args: [] }, { tool: 'as', args: [] }, { tool: 'ld', args: [] }], { 'src/a.c': 'int x;' }, { log: (l) => lines.push(l) });
  assert.deepEqual([r.code, calls, lines, Object.keys(r.out)], [1, ['cc1', 'as'], ['src/a.s:2: Error: no'], ['out/a.s']]);
  // stopped: no step run
  assert.equal((await runOpenXc16Steps(xc16, [{ tool: 'cc1', args: [] }], {}, { cancelled: () => true })).code, 1);
});

// the package's toolchain in this process, over the folder kept (SILINX_XC16_DIR, the tests' shared one, or downloaded once)
process.env.SILINX_XC16_DIR ??= path.join(os.tmpdir(), 'silinx-xc16-tests', XC16_OPEN.version);
const xc16 = await (await import('../server/xc16-open.js')).serverXc16();
// the page's run, as web/js/xc16-browser.js and its worker do it
const run = async ({ files, id, mcpu, units, harness }) => {
  const lines = [];
  const r = await runOpenXc16Steps(xc16, openXc16Steps({ id, mcpu, units, harness }), files, { log: (l) => lines.push(l) });
  return { code: r.code, log: lines.join('\n'), out: r.out };
};
const prog = (files) => ({ device: { mcpu: MCPU }, sources: Object.keys(files).sort(), units: Object.keys(files).filter((f) => /\.(c|s|S)$/.test(f)).sort(), hex: 'pic/build/lcd_uart.hex' });
const HEAD = (n) => `System node pic: its program (${n} C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by ${XC16_OPEN_NAME}, -O1 (XC16's free licence: -O0 to -O2).`;

test('#7813 buildPic24Node: a PIC24 node\'s C built as the page builds it, its lines exact; its .hex the emulator\'s; its warnings and errors by file and line', { timeout: 300000 }, async () => {
  const files = {
    'pic/main.c': '#include <xc.h>\n#include "leds.h"\n#pragma config JTAGEN = OFF\n\nint main(void) {\n  TRISA = 0;\n  LATA = LEDS;\n  for (;;);\n}\n',
    'pic/leds.h': '#define LEDS 0xa5\n',
  };
  const read = async (f) => files[f];
  const r = await buildPic24Node(run, NODE, prog(files), read);
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.deepEqual(r.lines.slice(0, 2), [HEAD(1), `System node pic: its firmware pic/build/lcd_uart.hex, ${r.size} program word(s).`]);
  assert.deepEqual(r.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), [], 'no warning');
  assert.deepEqual([r.errors, r.warnings], [0, 0]);
  assert.ok(r.elf instanceof Uint8Array && r.elf[0] === 0x7f);
  // its .hex run: port A as main.c writes it (the JTAG port off)
  const node = new Pic24Node({ hex: r.hex });
  node.run(1e9);
  assert.equal(node.mcu.get(0x0666) & 0xff, 0xa5);   // (LATA)
  // the JTAG port left on while port A is used (#6027): warned
  files['pic/main.c'] = files['pic/main.c'].replace('#pragma config JTAGEN = OFF\n', '');
  const j = await buildPic24Node(run, NODE, prog(files), read);
  assert.deepEqual(j.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), ['WARNING: pic: its program leaves the JTAG port on (FICD\'s JTAGEN, erased) and pic/main.c uses port A: RA0, RA1, RA4 and RA5 (the LEDs D3, D4, D7, D8) are the JTAG port\'s TMS, TCK, TDI and TDO, not the program\'s (#pragma config JTAGEN = OFF; in assembly config __FICD, JTAGEN_OFF)']);
  assert.equal(j.warnings, 1);
  // gcc's warnings by the project's file and line
  files['pic/main.c'] = '#include <xc.h>\n#warning check the baud\nint main(void) {\n  int unused;\n  for (;;);\n}\n';
  const w = await buildPic24Node(run, NODE, prog(files), read);
  assert.deepEqual(w.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), ['WARNING: pic/main.c:2:2: #warning check the baud', 'WARNING: pic/main.c:4:7: unused variable \'unused\'']);
  // an error: not built, why
  files['pic/main.c'] = '#include <xc.h>\nint main(void) {\n  TRISQ = 0;\n}\n';
  const e = await buildPic24Node(run, NODE, prog(files), read);
  assert.deepEqual([e.ok, e.hex, e.error], [false, null, 'pic: its program did not compile (1 error(s), 0 warning(s))']);
  assert.deepEqual(e.lines.slice(1), ['ERROR: pic/main.c:3:3: \'TRISQ\' undeclared (first use in this function)']);
});

test('#7813 buildPic24Node: a drawing\'s C it lists (#7388) built beside its own, after them', { timeout: 300000 }, async () => {
  const files = { 'pic/main.c': '#include <xc.h>\n#pragma config JTAGEN = OFF\nvoid lamp_init(void);\nint main(void) {\n  lamp_init();\n  for (;;);\n}\n' };
  const listed = [{ file: 'lamp.c', text: '#include <xc.h>\nvoid lamp_init(void) { TRISA = 0; LATA = 0x81; }\n', from: 'lib/lamp.fsm.json' }];
  const r = await buildPic24Node(run, NODE, prog(files), async (f) => files[f], listed);
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.deepEqual(r.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  const node = new Pic24Node({ hex: r.hex });
  node.run(1e9);
  assert.equal(node.mcu.get(0x0666) & 0xff, 0x81);   // (LATA)
});

test('#7897 buildPic24Try: Try it\'s program built as the page builds it, called on the emulated PIC24: the local server\'s results and cycles (test/xc16-open.test.js); its errors by file and line', { timeout: 300000 }, async () => {
  const { TRY_C } = await import('./fixtures/xc16-stub/try-stub.mjs');
  const { tryPic24Function } = await import('../core/try-c-pic24.js');
  const files = { 'pic/main.c': TRY_C };
  const read = async (f) => files[f];
  const call = (fn, args) => tryPic24Function({ build: (o) => buildPic24Try(run, NODE, prog(files), read, o.harness), board: NODE.board, files: { 'main.c': files['pic/main.c'] }, file: 'main.c', fn, args });
  assert.deepEqual((await call('add', [200, 100])).lines, ['add(200, 100) returned 300 after 5 cycle(s).', 'Globals changed: count 0 → 1.', 'Pins changed: none.']);
  assert.deepEqual((await call('led', [1])).lines, ['led(1) returned after 11 cycle(s).', 'Globals changed: none.', 'Pins changed: RA2 z → 1.']);
  // (the caller built with the program: an error of the program by its file and line, the function not called)
  const t = await buildPic24Try(run, NODE, prog({ 'pic/main.c': 'int add(int a, int b) { return a + q; }\n' }), async () => 'int add(int a, int b) { return a + q; }\n', 'int main(void) { return 0; }\n');
  assert.equal(t.ok, false);
  assert.match(t.log, /^ERROR: pic\/main\.c:1:\d+: 'q' undeclared/);
});

test('#7813 the browser edition\'s worker and the single-file edition: the worker runs the steps it is given; it is embedded', () => {
  const ROOT = path.join(import.meta.dirname, '..');
  const worker = fs.readFileSync(path.join(ROOT, 'web/js/xc16-worker.js'), 'utf8');
  assert.ok(worker.includes("import { XC16_OPEN } from '/core/xc16-pin.js'") && worker.includes('checkIntegrity(bytes, XC16_OPEN.integrity)'));
  const standalone = fs.readFileSync(path.join(ROOT, 'scripts/build-standalone.mjs'), 'utf8');
  assert.ok(standalone.includes("'web/js/xc16-worker.js'") && standalone.includes('window.SILINX_XC16_WORKER_SRC'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'web/js/xc16-browser.js'), 'utf8').includes('globalThis.SILINX_XC16_WORKER_SRC'));
});

test('#7813 the browser edition\'s worker, its package not kept and not downloadable (its tarball a 404, offline): the build\'s error says so, for the console', async () => {
  const ROOT = path.join(import.meta.dirname, '..');
  // (the worker's module run in this process: its imports the repository's files, `self` and fetch stand-ins, no Cache Storage)
  const src = fs.readFileSync(path.join(ROOT, 'web/js/xc16-worker.js'), 'utf8')
    .replace(/from '\/(core|packages)\//g, (m, d) => `from '${new URL(`../${d}/`, import.meta.url).href}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-xc16-worker-'));
  const file = path.join(tmp, 'xc16-worker.mjs');
  fs.writeFileSync(file, src);
  const sent = [], asked = [], was = { self: globalThis.self, fetch: globalThis.fetch };
  globalThis.self = { postMessage: (m) => sent.push(m) };
  try {
    await import(new URL(`file://${file}`).href);
    for (const fails of [false, true]) {
      globalThis.fetch = async (url) => { asked.push(url); if (fails) throw new Error('fetch failed'); return new Response('Not Found', { status: 404 }); };
      sent.length = 0;
      await globalThis.self.onmessage({ data: { id: 7, steps: [], work: {} } });
      assert.deepEqual(sent, [
        { id: 7, line: `xc16: downloading ${XC16_OPEN.package} ${XC16_OPEN.version} (about ${XC16_OPEN.mb} MB, once: the PIC24's C compiler) from npm's registry…` },
        { id: 7, error: fails ? `Silinx's XC16 (@silinx/xc16) could not be downloaded from ${XC16_OPEN.url} (fetch failed): connect to the Internet once`
          : `Silinx's XC16 (@silinx/xc16) could not be downloaded from ${XC16_OPEN.url} (HTTP 404)` }]);
    }
    assert.deepEqual(asked, [XC16_OPEN.url, XC16_OPEN.url]);   // (a failed download tried again by the next build)
  } finally {
    globalThis.self = was.self; globalThis.fetch = was.fetch;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  // (the page's side: the worker's error rejects the build, whose process says it in the console, an ERROR line and an
  // entry of the Errors tab, web/js/system-firmware-ui.js failedRun, #7946)
  assert.ok(fs.readFileSync(path.join(ROOT, 'web/js/xc16-browser.js'), 'utf8').includes('if (error) job.reject(new Error(error))'));
  const ui = fs.readFileSync(path.join(ROOT, 'web/js/system-firmware-ui.js'), 'utf8');
  assert.ok(ui.includes('R.log(`ERROR: System node ${id}: ${e.message}`, \'err\')') && ui.includes('failedRun(R, what, node.id, e)'));
});
