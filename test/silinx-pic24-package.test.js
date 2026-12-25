// The PIC24 emulator's package, silinx-pic24 (#5480, the roadmap #5479's phase 1): an npm workspace of this
// repository, packages/silinx-pic24/, published on npm from its own tags (#5509), MIT (the rest of Silinx is
// AGPL-3.0-only). It imports nothing of the IDE (core/, web/, server/) and no npm package: its modules import one
// another only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'packages', 'silinx-pic24');
const read = (f) => fs.readFileSync(f, 'utf8');
const pkg = JSON.parse(read(path.join(DIR, 'package.json')));
const root = JSON.parse(read(path.join(ROOT, 'package.json')));
const lock = JSON.parse(read(path.join(ROOT, 'package-lock.json')));

test('#5480 silinx-pic24: a workspace package, published (#5509), MIT, its own version, no dependency, its entry', () => {
  assert.deepEqual(root.workspaces, ['packages/*']);
  assert.equal(pkg.name, 'silinx-pic24');
  assert.equal(pkg.private, undefined, 'published on npm (#5509)');
  assert.deepEqual(pkg.files, ['src', 'LICENSE', 'README.md']);
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.author, 'Pedro Maló');
  assert.match(pkg.version, /^0\.\d+\.\d+$/, 'its own semver, 0.x');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.peerDependencies, undefined);
  assert.deepEqual(pkg.exports, { '.': './src/index.js', './dspic': './src/dspic/index.js', './pic16': './src/pic16/index.js', './pic16-cc': './src/pic16/cc/index.js', './pic18': './src/pic18/index.js', './pic32': './src/pic32/index.js' });
  assert.deepEqual(lock.packages['node_modules/silinx-pic24'], { resolved: 'packages/silinx-pic24', link: true });
  assert.deepEqual(lock.packages['packages/silinx-pic24'], { version: pkg.version, license: 'MIT' });
});

test('#5480 silinx-pic24: its LICENSE is MIT, Copyright 2026 Pedro Maló; its README, changelog and fragments; NOTICE names it', () => {
  const lic = read(path.join(DIR, 'LICENSE'));
  assert.ok(lic.startsWith('MIT License\n\nCopyright 2026 Pedro Maló\n\nPermission is hereby granted, free of charge,'));
  assert.match(lic, /THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND/);
  assert.match(read(path.join(DIR, 'README.md')), /^# silinx-pic24\n[\s\S]*Licence: MIT \(\[LICENSE\]\(LICENSE\)\)\.\n$/);
  assert.match(read(path.join(DIR, 'CHANGELOG.md')), /^# Changelog\n\nWhat changed in each version of silinx-pic24/);
  assert.match(read(path.join(DIR, 'changes', 'README.md')), /^# silinx-pic24's changelog fragments\n/);
  assert.match(read(path.join(ROOT, 'NOTICE')), /silinx-pic24 \(packages\/silinx-pic24[^)]*\), is Copyright 2026\s+Pedro Maló too, under the MIT License/);
  // the IDE stays AGPL-3.0-only
  assert.equal(root.license, 'AGPL-3.0-only');
});

const sources = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.m?js$/.test(e.name) ? [`${dir}/${e.name}`] : []));

test('#5480 silinx-pic24\'s modules import one another only: nothing of core/, web/, server/, no npm package, no node:', () => {
  const bad = [], files = sources('packages/silinx-pic24/src');
  assert.ok(files.includes('packages/silinx-pic24/src/index.js'));
  for (const f of files) {
    for (const [, a, b] of read(path.join(ROOT, f)).matchAll(/^\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/gm)) {
      const spec = a || b, target = path.posix.normalize(path.posix.join(path.posix.dirname(f), spec));
      if (!/^\.\.?\//.test(spec) || !target.startsWith('packages/silinx-pic24/src/') || !fs.existsSync(path.join(ROOT, target))) bad.push(`${f}: ${spec}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('#5480 silinx-pic24\'s entry exports the core', async () => {
  const api = await import('../packages/silinx-pic24/src/index.js');
  assert.equal(typeof api.CPU, 'function');
  assert.equal(api.device.DEVID, 0x601d);
  const cpu = new api.CPU([0x200050]);   // MOV #5, W0
  assert.equal(cpu.step(), 1);
  assert.equal(cpu.W(0), 5);
});

test('#5506 silinx-pic24/pic16, the mid-range PIC\'s core: an entry of its own, that loads nothing of the PIC24\'s (the Intel HEX records and the LCD, both\'s)', async () => {
  const api = await import('silinx-pic24/pic16');
  const cpu = new api.Pic16Cpu([0x3005]);   // MOVLW 5
  assert.deepEqual([cpu.step(), cpu.w, api.device.PIC16F877A.name], [1, 5, 'PIC16F877A']);
  for (const f of sources('packages/silinx-pic24/src/pic16')) {
    for (const [, spec] of read(path.join(ROOT, f)).matchAll(/\bfrom\s+'([^']+)'/g)) assert.ok(spec.startsWith('./') || (f.includes('/cc/') ? ['../config.js', '../device.js', '../hex.js'] : ['../ihex.js', '../lcd.js']).includes(spec), `${f}: ${spec}`);
  }
});

test('#5506 silinx-pic24/pic18, the PIC18: an entry of its own, that loads of the other families\' the Intel HEX records and the mid-range\'s shared peripherals alone', async () => {
  const api = await import('../packages/silinx-pic24/src/pic18/index.js');
  const cpu = new api.Pic18Cpu([0x0e05]);   // MOVLW 5
  assert.deepEqual([cpu.step(), cpu.w, cpu.pc, api.device.PIC18F452.name], [1, 5, 2, 'PIC18F452']);
  const mcu = new api.Pic18Mcu({ program: [0x0e05, 0xef00, 0xf000] });   // and GOTO 0
  mcu.runTo(1e6);
  assert.deepEqual([mcu.time, mcu.cpu.w, mcu.cpu.log], [1e6, 5, []]);
  const shared = ['../ihex.js', ...['adc', 'eeprom', 'mssp', 'timers', 'usart'].map((n) => `../pic16/${n}.js`)];
  for (const f of sources('packages/silinx-pic24/src/pic18')) {
    for (const [, spec] of read(path.join(ROOT, f)).matchAll(/\bfrom\s+'([^']+)'/g)) assert.ok(spec.startsWith('./') || shared.includes(spec), `${f}: ${spec}`);
  }
});

test('#5506 silinx-pic24/pic32, the PIC32MX\'s emulator: an entry of its own, that loads nothing of the others\' but the Intel HEX records and the Explorer 16/32', async () => {
  const api = await import('../packages/silinx-pic24/src/pic32/index.js');
  assert.deepEqual([typeof api.Pic32Cpu, api.device.PIC32MX360F512L.name], ['function', 'PIC32MX360F512L']);
  for (const f of sources('packages/silinx-pic24/src/pic32')) {
    for (const [, spec] of read(path.join(ROOT, f)).matchAll(/\bfrom\s+'([^']+)'/g)) assert.ok(spec.startsWith('./') || ['../ihex.js', '../explorer1632.js', '../explorer1632-pins.js'].includes(spec), `${f}: ${spec}`);
  }
});

test('#5506 silinx-pic24/dspic, the dsPIC33\'s core: an entry of its own, that the PIC24\'s modules do not load', async () => {
  const { DspCPU, dspAssemble } = await import('../packages/silinx-pic24/src/dspic/index.js');
  const cpu = new DspCPU(dspAssemble(['mpy w4*w5, A']).words);
  assert.deepEqual([cpu.step(), cpu.resetCause], [1, 'power-on']);
  for (const f of sources('packages/silinx-pic24/src').filter((x) => !x.includes('/dspic/'))) assert.ok(!/\/dspic\//.test(read(path.join(ROOT, f)).replace(/\/\/.*/g, '').replace(/^ \*.*$/gm, '')), f);
});

test('#10325 silinx-pic24/pic16-cc, the PIC16 C compiler: an entry of its own, that the emulator does not load', async () => {
  const { compile, CHIPS } = await import('../packages/silinx-pic24/src/pic16/cc/index.js');
  assert.deepEqual([compile({ files: { 'a.c': 'void main(void) {}' } }).ok, CHIPS.length], [true, 12]);
  for (const f of sources('packages/silinx-pic24/src').filter((x) => !x.includes('/cc/'))) assert.ok(!/\/cc\//.test(read(path.join(ROOT, f)).replace(/\/\/.*/g, '')), f);
});
