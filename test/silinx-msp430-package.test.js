// The MSP430 emulator's package, silinx-msp430 (#6648, its phase 1): an npm workspace of this repository,
// packages/silinx-msp430/, MIT (the rest of Silinx is AGPL-3.0-only), not published yet. It imports nothing of the IDE
// (core/, web/, server/) and no npm package: its modules import one another only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'packages', 'silinx-msp430');
const read = (f) => fs.readFileSync(f, 'utf8');
const pkg = JSON.parse(read(path.join(DIR, 'package.json')));
const root = JSON.parse(read(path.join(ROOT, 'package.json')));
const lock = JSON.parse(read(path.join(ROOT, 'package-lock.json')));

test('#6648 silinx-msp430: a workspace package, private until its releases, MIT, its own version, no dependency, its entry', () => {
  assert.deepEqual(root.workspaces, ['packages/*']);
  assert.equal(pkg.name, 'silinx-msp430');
  assert.equal(pkg.private, true, 'not published before a later phase of #6648');
  assert.deepEqual(pkg.files, ['src', 'LICENSE', 'README.md']);
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.author, 'Pedro Maló');
  assert.match(pkg.version, /^0\.\d+\.\d+$/, 'its own semver, 0.x');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.peerDependencies, undefined);
  assert.deepEqual(pkg.exports, { '.': './src/index.js' });
  assert.deepEqual(lock.packages['node_modules/silinx-msp430'], { resolved: 'packages/silinx-msp430', link: true });
  assert.deepEqual(lock.packages['packages/silinx-msp430'], { version: pkg.version, license: 'MIT' });
});

test('#6648 silinx-msp430: its LICENSE is MIT, Copyright 2026 Pedro Maló; its README, changelog and fragments; NOTICE names it', () => {
  const lic = read(path.join(DIR, 'LICENSE'));
  assert.ok(lic.startsWith('MIT License\n\nCopyright 2026 Pedro Maló\n\nPermission is hereby granted, free of charge,'));
  assert.match(read(path.join(DIR, 'README.md')), /^# silinx-msp430\n[\s\S]*Licence: MIT \(\[LICENSE\]\(LICENSE\)\)\.\n$/);
  assert.match(read(path.join(DIR, 'CHANGELOG.md')), /^# Changelog\n\nWhat changed in each version of silinx-msp430/);
  assert.match(read(path.join(DIR, 'changes', 'README.md')), /^# silinx-msp430's changelog fragments\n/);
  assert.match(read(path.join(ROOT, 'NOTICE')), /silinx-msp430 \(packages\/silinx-msp430[^)]*\), is\s+Copyright 2026 Pedro Maló too, under the MIT License/);
  assert.equal(root.license, 'AGPL-3.0-only');
});

const sources = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.m?js$/.test(e.name) ? [`${dir}/${e.name}`] : []));

test('#6648 silinx-msp430\'s modules import one another only: nothing of core/, web/, server/, no npm package, no node:', () => {
  const bad = [], files = sources('packages/silinx-msp430/src');
  assert.ok(files.includes('packages/silinx-msp430/src/index.js'));
  for (const f of files) {
    for (const [, a, b] of read(path.join(ROOT, f)).matchAll(/^\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/gm)) {
      const spec = a || b, target = path.posix.normalize(path.posix.join(path.posix.dirname(f), spec));
      if (!spec.startsWith('./') || !target.startsWith('packages/silinx-msp430/src/') || !fs.existsSync(path.join(ROOT, target))) bad.push(`${f}: ${spec}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('#6648 silinx-msp430\'s entry: the CPU, the devices, the loaders, the assembler; the README\'s example runs as it says', async () => {
  const api = await import('../packages/silinx-msp430/src/index.js');
  for (const k of ['Msp430', 'Bus', 'MSP430G2553', 'MSP430FR2433', 'DEVICES', 'deviceByName', 'parseHex', 'parseTiTxt', 'parseImage', 'writeTiTxt', 'assemble', 'MNEMONICS']) {
    assert.ok(api[k] !== undefined, k);
  }
  assert.deepEqual(Object.keys(api.DEVICES), ['MSP430G2553', 'MSP430FR2433']);
  const readme = read(path.join(DIR, 'README.md'));
  const code = /```js\n([\s\S]*?)```/.exec(readme)[1];
  const src = /assemble\(`([\s\S]*?)`, \{ x: false \}\)/.exec(code)[1];
  const cpu = new api.Msp430('MSP430G2553');
  cpu.load(api.assemble(src, { x: false }).bytes);
  cpu.run(1000);
  const said = /console\.log\(cpu\.r\[5\], cpu\.cycles, cpu\.sleeping\);\s+\/\/ (\d+) (\d+) (true|false)/.exec(code);
  assert.deepEqual([cpu.r[5], cpu.cycles, cpu.sleeping], [+said[1], +said[2], said[3] === 'true']);
  assert.deepEqual(cpu.log, []);
});
