// A device's own Build on the local server chooses by Build All's table (#7899, server/bench-build-all.js buildOf, buildTools,
// makeFirmware; server/avr-compile.js startFirmwareCompile): every kind with a compiler has its row, the compilers of this
// computer looked for once, its job's toolchain named, of one device and of several; a device made outside Silinx refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, scratchEnv, writeConfig } from './server-helpers.js';
import { BUILDS, MCU_KINDS, compiles } from '../core/device-classes.js';
import { MCU_BOARDS, boardKind } from '../core/bench-doc.js';
import { firmwareRefusal } from '../core/avr-compile.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-own-build-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { BUILD_TOOLCHAINS, FIRMWARE_BUILDS, buildOf, buildTools } = await import('../server/bench-build-all.js');

const WIN = process.platform === 'win32' ? 'the stand-in for arm-none-eabi-gcc is a script run by its #! line, not on Windows' : false;
// a bench of the boards `boards`, each with its files: [its System, its nodes]
function bench(boards, pj = {}) {
  const nodes = boards.map(([board, file, lang], i) => ({ kind: 'mcu', id: `n${i}`, board, firmware: null, ...(lang ? { lang } : {}), file: `n${i}/${file}` }));
  return [{ pj, files: nodes.map((n) => n.file) }, nodes];
}
const named = async (boards, pj) => (await buildTools(...bench(boards, pj))).toolchain;

test('#7899 every build of a firmware has its toolchain, and the builds of one kind are one function\'s: its first is as good as another', () => {
  assert.deepEqual(Object.keys(BUILD_TOOLCHAINS).sort(), Object.keys(FIRMWARE_BUILDS).sort());
  for (const [kind, { builds }] of Object.entries(MCU_KINDS)) {
    const own = builds.filter((b) => BUILDS[b].firmware);
    assert.ok(new Set(own.map((b) => FIRMWARE_BUILDS[b])).size <= 1 && new Set(own.map((b) => BUILD_TOOLCHAINS[b])).size <= 1, kind);
  }
});

test('#7899 every processor board its Build takes, in each language: made by the table; one built outside Silinx: refused', () => {
  const refused = new Set();
  for (const b of MCU_BOARDS) for (const lang of [null, 'c']) {
    const n = { kind: 'mcu', id: 'n', board: b.id, ...(lang ? { lang } : {}) };
    if (firmwareRefusal(n)) { if (lang) refused.add(boardKind(b)); continue; }
    assert.ok(FIRMWARE_BUILDS[buildOf(n)], `${b.id} ${lang}`);
  }
  assert.deepEqual([...refused].sort(), Object.keys(MCU_KINDS).filter((k) => !compiles(k, 'c')).sort());
});

test('#7899 a job\'s toolchain: each device\'s, an assembly program\'s by no compiler looked for; several devices\' at once', async () => {
  for (const [board, file, want, lang] of [['arduino-uno', 'a.asm', 'avr-asm'], ['arduino-uno', 'a.ino', 'avr-gcc'], ['explorer-1632', 'main.c', 'xc16'], ['explorer-1632', 'a.asm', 'pic24-asm'],
    ['uno-r4-wifi', 'main.c', 'clang-arm'], ['msp-exp430g2et', 'main.c', 'msp430-gcc'], ['pico', 'main.c', 'clang-arm', 'c'], ['xiao-esp32c3', 'main.c', 'clang-riscv', 'c'], ['picdem4', 'main.c', 'pic16-cc']]) {
    assert.equal(await named([[board, file, lang]]), want, `${board} ${file}`);
  }
  assert.equal(await named([['picdem4', 'main.c'], ['arduino-uno', 'a.asm'], ['arduino-nano', 'a.ino']]), 'avr-gcc');
  assert.equal(await named([['explorer-1632', 'main.c'], ['arduino-uno', 'a.asm']]), 'arduino+xc16');
  assert.equal(await named([['picdem4', 'main.c'], ['msp-exp430g2et', 'main.c']]), 'msp430-gcc');
});

test('#7899 this computer\'s compilers: what is not there said, in the table\'s order; arm-none-eabi-gcc a trusted project\'s alone', { skip: WIN }, async () => {
  const none = path.join(tmp, 'none'), arm = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
  await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': none, xc16: none, 'arm-none-eabi-gcc': arm }, xc16: { mode: 'local' }, armGcc: { mode: 'local' } });
  try {
    const r = await buildTools(...bench([['explorer-1632', 'main.c'], ['arduino-uno', 'a.ino']]));
    assert.deepEqual(r.missing.map((m) => m.split(':')[0]), ['arduino-cli on the local server', 'XC16 on the local server or the ISE machine']);
    // (an assembly program needs neither)
    assert.deepEqual((await buildTools(...bench([['explorer-1632', 'a.asm'], ['arduino-uno', 'a.asm']]))).missing, []);
    assert.equal(await named([['nucleo-f401re', 'main.c'], ['uno-r4-minima', 'main.c']]), 'arm-gcc');
    assert.equal(await named([['nucleo-f401re', 'main.c']], { trusted: false, madeBy: 'mcp' }), 'clang-arm');
    assert.equal(await named([['uno-r4-minima', 'main.c']]), 'clang-arm');
  } finally { await writeConfig({ mode: 'silinx' }); }
});
