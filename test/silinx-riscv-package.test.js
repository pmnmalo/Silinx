// The RISC-V emulator's package, silinx-riscv (#9232, phase 1): an npm workspace of this
// repository, packages/silinx-riscv/, MIT (the rest of Silinx is AGPL-3.0-only), not published yet (private, until
// its peripherals and its release workflow). It imports nothing of the IDE (core/, web/, server/) and no npm package:
// its modules import one another only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'packages', 'silinx-riscv');
const read = (f) => fs.readFileSync(f, 'utf8');
const pkg = JSON.parse(read(path.join(DIR, 'package.json')));
const lock = JSON.parse(read(path.join(ROOT, 'package-lock.json')));

test('#9232 silinx-riscv: a workspace package, private for now, MIT, its own version, no dependency, its entry', () => {
  assert.equal(pkg.name, 'silinx-riscv');
  assert.equal(pkg.private, true);
  assert.deepEqual(pkg.files, ['src', 'LICENSE', 'README.md']);
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.author, 'Pedro Maló');
  assert.match(pkg.version, /^0\.\d+\.\d+$/);
  assert.equal(pkg.dependencies, undefined);
  assert.deepEqual(pkg.exports, { '.': './src/index.js' });
  assert.deepEqual(lock.packages['node_modules/silinx-riscv'], { resolved: 'packages/silinx-riscv', link: true });
  assert.deepEqual(lock.packages['packages/silinx-riscv'], { version: pkg.version, license: 'MIT' });
});

test('#9232 silinx-riscv: its LICENSE is MIT, Copyright 2026 Pedro Maló; its README, changelog and fragments; NOTICE names it', () => {
  const lic = read(path.join(DIR, 'LICENSE'));
  assert.ok(lic.startsWith('MIT License\n\nCopyright 2026 Pedro Maló\n\nPermission is hereby granted, free of charge,'));
  assert.match(read(path.join(DIR, 'README.md')), /^# silinx-riscv\n[\s\S]*Licence: MIT \(\[LICENSE\]\(LICENSE\)\)\.\n$/);
  assert.match(read(path.join(DIR, 'CHANGELOG.md')), /^# Changelog\n\nWhat changed in each version of silinx-riscv/);
  assert.match(read(path.join(DIR, 'changes', 'README.md')), /^# silinx-riscv's changelog fragments\n/);
  assert.match(read(path.join(ROOT, 'NOTICE')), /silinx-riscv \(packages\/silinx-riscv[^)]*\),\s+is Copyright 2026 Pedro\s+Maló too, under the MIT License/);
});

const sources = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.m?js$/.test(e.name) ? [`${dir}/${e.name}`] : []));

test('#9232 silinx-riscv\'s modules import one another only: nothing of core/, web/, server/, no npm package, no node:', () => {
  const bad = [], files = sources('packages/silinx-riscv/src');
  assert.ok(files.includes('packages/silinx-riscv/src/index.js'));
  for (const f of files) {
    for (const [, a, b] of read(path.join(ROOT, f)).matchAll(/^\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/gm)) {
      const spec = a || b, target = path.posix.normalize(path.posix.join(path.posix.dirname(f), spec));
      if (!spec.startsWith('./') || !target.startsWith('packages/silinx-riscv/src/') || !fs.existsSync(path.join(ROOT, target))) bad.push(`${f}: ${spec}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('#9232 silinx-riscv\'s entry: what it exports, and its README\'s example run', async () => {
  const api = await import('../packages/silinx-riscv/src/index.js');
  assert.deepEqual(Object.keys(api).sort(), ['Bus', 'BusError', 'CORES', 'Cpu', 'DRAM', 'Esp32c3', 'Esp32c3Node', 'IRAM', 'MEI', 'MSI', 'MTI', 'SRAM_SIZE', 'StandardInterrupts', 'exceptionName']);
  const [, code] = read(path.join(DIR, 'README.md')).match(/```js\nimport [^\n]*\n([\s\S]*?)```/);
  const cpu = new Function('Cpu', 'Bus', `${code}\nreturn cpu;`)(api.Cpu, api.Bus);
  assert.deepEqual([cpu.x[10], cpu.halted, cpu.log], [6, { reason: 'breakpoint', pc: 0x80000004 }, []]);
});
