// The Cortex-M emulator's package, silinx-cortexm (#6647, the STM32 boards' phase 1): an npm workspace of this
// repository, packages/silinx-cortexm/, MIT (the rest of Silinx is AGPL-3.0-only), not published yet (private, until
// its peripherals and its release workflow). It imports nothing of the IDE (core/, web/, server/) and no npm package:
// its modules import one another only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'packages', 'silinx-cortexm');
const read = (f) => fs.readFileSync(f, 'utf8');
const pkg = JSON.parse(read(path.join(DIR, 'package.json')));
const lock = JSON.parse(read(path.join(ROOT, 'package-lock.json')));

test('#6647 silinx-cortexm: a workspace package, private for now, MIT, its own version, no dependency, its entry', () => {
  assert.equal(pkg.name, 'silinx-cortexm');
  assert.equal(pkg.private, true);
  assert.deepEqual(pkg.files, ['src', 'LICENSE', 'README.md']);
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.author, 'Pedro Maló');
  assert.match(pkg.version, /^0\.\d+\.\d+$/);
  assert.equal(pkg.dependencies, undefined);
  assert.deepEqual(pkg.exports, { '.': './src/index.js' });
  assert.deepEqual(lock.packages['node_modules/silinx-cortexm'], { resolved: 'packages/silinx-cortexm', link: true });
  assert.deepEqual(lock.packages['packages/silinx-cortexm'], { version: pkg.version, license: 'MIT' });
});

test('#6647 silinx-cortexm: its LICENSE is MIT, Copyright 2026 Pedro Maló; its README, changelog and fragments; NOTICE names it', () => {
  const lic = read(path.join(DIR, 'LICENSE'));
  assert.ok(lic.startsWith('MIT License\n\nCopyright 2026 Pedro Maló\n\nPermission is hereby granted, free of charge,'));
  assert.match(read(path.join(DIR, 'README.md')), /^# silinx-cortexm\n[\s\S]*Licence: MIT \(\[LICENSE\]\(LICENSE\)\)\.\n$/);
  assert.match(read(path.join(DIR, 'CHANGELOG.md')), /^# Changelog\n\nWhat changed in each version of silinx-cortexm/);
  assert.match(read(path.join(DIR, 'changes', 'README.md')), /^# silinx-cortexm's changelog fragments\n/);
  assert.match(read(path.join(ROOT, 'NOTICE')), /silinx-cortexm \(packages\/silinx-cortexm[^)]*\),\s+is Copyright 2026 Pedro Maló too, under the MIT License/);
});

const sources = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.m?js$/.test(e.name) ? [`${dir}/${e.name}`] : []));

test('#6647 silinx-cortexm\'s modules import one another only: nothing of core/, web/, server/, no npm package, no node:', () => {
  const bad = [], files = sources('packages/silinx-cortexm/src');
  assert.ok(files.includes('packages/silinx-cortexm/src/index.js'));
  for (const f of files) {
    for (const [, a, b] of read(path.join(ROOT, f)).matchAll(/^\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/gm)) {
      const spec = a || b, target = path.posix.normalize(path.posix.join(path.posix.dirname(f), spec));
      if (!spec.startsWith('./') || !target.startsWith('packages/silinx-cortexm/src/') || !fs.existsSync(path.join(ROOT, target))) bad.push(`${f}: ${spec}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('#6647 silinx-cortexm\'s entry: a part made, a program run from its bytes', async () => {
  const api = await import('../packages/silinx-cortexm/src/index.js');
  assert.deepEqual(Object.keys(api.PARTS), ['stm32f103c8', 'stm32f401re', 'stm32f411ce', 'stm32f446re']);
  const mcu = api.createMcu('stm32f103c8');
  // the vector table (SP, reset at 0x08000009), then MOVS r0, #42; ADDS r0, #1; BKPT #0
  mcu.load(api.readBinary(new Uint8Array([0x00, 0x50, 0x00, 0x20, 0x09, 0x00, 0x00, 0x08, 0x2a, 0x20, 0x01, 0x30, 0x00, 0xbe]), api.FLASH_BASE));
  assert.equal(mcu.cpu.run(100), 3);
  assert.deepEqual([mcu.cpu.r[0], mcu.cpu.halted.reason, mcu.cpu.instructions], [43, 'breakpoint', 3]);
  assert.equal(api.exceptionName(15), 'SysTick');
  assert.equal(api.exceptionName(16 + 37), 'IRQ37');
});
