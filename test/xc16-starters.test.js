// A PIC24's new sources built by the real XC16 (#6093): New Source's main.c (XC16's starter: the JTAG port off, the LEDs on)
// and its Assembly (a .s in xc16-as's syntax, its entry __reset and the stack), each alone in a PIC24 node's folder with a
// C Header beside it, compiled by Compile Firmware with no warning; the main.c's .hex run on silinx-pic24 on the Explorer
// 16/32: its LEDs D3 to D10 lit, the emulator silent. XC16: Silinx's, or Microchip's when asked for (SILINX_TEST_COMPILERS,
// test/compilers-lib.mjs); the Assembly's, which includes Microchip's own .inc, with Microchip's alone, else skipped, said why.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig } from './server-helpers.js';
import { ASKED_OR_SILINX, assertThere, compilersConfig, microchipOnly } from './compilers-lib.mjs';
import { sourceText } from '../core/new-source-text.js';
import { Explorer1632, Pic24Node } from '../packages/silinx-pic24/src/index.js';

const tmp = await scratchEnv('silinx-xc16-starters-');
await writeConfig({ mode: 'silinx', ...compilersConfig(ASKED_OR_SILINX) });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { detectXc16 } = await import('../server/xc16-compile.js');
const { startFirmwareCompile } = await import('../server/avr-compile.js');
const xc16 = await detectXc16();

// a project of the uart-fpga-pic24 example whose PIC24 node's program is `files` ({ name: its kind of source }) alone
// (the example's own C removed: a second main()); its compile's job
async function build(name, files) {
  await P.createProject({ name, template: 'uart-fpga-pic24' });
  for (const f of ['explorer.c', 'explorer.h', 'lcd_uart.c']) fs.rmSync(path.join(P.projectDir(name), 'pic', f));
  for (const [file, kind] of Object.entries(files)) {
    await P.writeFile(name, `pic/${file}`, await sourceText(kind, { file: file.replace(/\.\w+$/, ''), device: 'pic24' }));
  }
  return waitJob(jobs, (await startFirmwareCompile(name, { node: 'pic' })).id, { timeoutMs: 280000 });
}

test('#6093 New Source\'s main.c and C Header for a PIC24 built by XC16 with no warning; its .hex lights the Explorer 16/32\'s LEDs', { timeout: 600000 }, async () => {
  assertThere(xc16, 'XC16', ASKED_OR_SILINX);
  const j = await build('st-c', { 'main.c': 'c_source', 'io.h': 'c_header' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  const node = new Pic24Node({ hex: fs.readFileSync(path.join(P.projectDir('st-c'), 'pic/build/lcd_uart.hex'), 'utf8') });
  const board = new Explorer1632(node.device);
  node.run(5e9);
  assert.deepEqual(Object.entries(board.leds()).filter(([, on]) => on).map(([d]) => d), ['D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10']);
  assert.deepEqual(node.messages().filter((m) => m.kind !== 'info'), []);
});

test('#6093 New Source\'s Assembly for a PIC24 (a .s, xc16-as\'s) built by XC16 with no warning', { skip: microchipOnly(xc16), timeout: 600000 }, async () => {
  assertThere(xc16, 'XC16', ASKED_OR_SILINX);
  const j = await build('st-s', { 'blink.s': 'assembly' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
});
