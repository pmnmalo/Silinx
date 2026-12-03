// @silinx/msp430-gcc (#6648, packages/silinx-msp430-gcc): its modules import one another only (no Silinx module, no npm
// package); its package.json's files, exports and licence. On the built package (dist/, built by build/build.sh: the
// release workflow's; skipped, said why, elsewhere): every oracle program built for both devices, no warning, its .hex the
// ELF's and its sizes within the device's; a program's error and warning at its own file and line, the build failed; the
// RAM overflowed, said by the linker; -g keeps what --gc-sections drops; its files' list and sums.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = path.join(ROOT, 'packages/silinx-msp430-gcc');
const DIST = path.join(PKG, 'dist');
const BUILT = fs.existsSync(path.join(DIST, 'manifest.json')) ? false : 'its dist/ is not built here (packages/silinx-msp430-gcc/build/build.sh, the release workflow\'s)';

test('#6648 @silinx/msp430-gcc\'s modules import one another only; its package.json', () => {
  const pj = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8'));
  assert.equal(pj.name, '@silinx/msp430-gcc');
  assert.deepEqual(pj.files, ['src', 'dist', 'LICENSE', 'README.md']);
  assert.deepEqual(pj.exports, { '.': './src/index.js' });
  assert.equal(pj.publishConfig.provenance, true);
  // its JavaScript's licence, AGPL-3.0 (Silinx's LICENSE), the tools' GPL-3.0, TI's support files' BSD-3-Clause, newlib's
  assert.equal(pj.license, 'AGPL-3.0-only AND GPL-3.0-or-later AND BSD-3-Clause AND LicenseRef-newlib');
  assert.equal(fs.readFileSync(path.join(PKG, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'));
  assert.equal(fs.readFileSync(path.join(PKG, '.gitignore'), 'utf8'), 'dist/\n');
  for (const f of fs.readdirSync(path.join(PKG, 'src'))) {
    for (const [, spec] of fs.readFileSync(path.join(PKG, 'src', f), 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      assert.ok(spec.startsWith('./') || spec === 'node:module', `${f}: ${spec}`);
    }
  }
  // the oracle's programs: C, a header, an assembly routine
  assert.deepEqual(fs.readdirSync(path.join(PKG, 'build/oracle')).sort(), ['blink', 'button', 'math', 'multi', 'text', 'timer', 'uart']);
  assert.deepEqual(fs.readdirSync(path.join(PKG, 'build/oracle/multi')).sort(), ['counter.c', 'counter.h', 'main.c', 'swap.S']);
});

const mod = BUILT ? null : await import('../packages/silinx-msp430-gcc/src/index.js');
const gcc = BUILT ? null : await mod.createMsp430Gcc({ read: (p) => fs.readFileSync(path.join(DIST, p)) });
const oracle = (name) => Object.fromEntries(fs.readdirSync(path.join(PKG, 'build/oracle', name)).map((f) => [f, fs.readFileSync(path.join(PKG, 'build/oracle', name, f), 'utf8')]));
// an Intel HEX's data bytes by address
const hexBytes = (hex) => {
  const m = new Map();
  for (const l of hex.split(/\r?\n/)) {
    if (!/^:[0-9A-F]{10}/i.test(l) || l.slice(7, 9) !== '00') continue;
    const n = parseInt(l.slice(1, 3), 16), at = parseInt(l.slice(3, 7), 16);
    for (let i = 0; i < n; i++) m.set(at + i, parseInt(l.slice(9 + 2 * i, 11 + 2 * i), 16));
  }
  return m;
};
const sizes = (device, r) => {
  const d = mod.DEVICES[device];
  return `Program: ${r.size} bytes of ${device}'s ${d.flash} (${Math.round((100 * r.size) / d.flash)}%), static data ${r.data} bytes of its ${d.ram} of RAM (${Math.round((100 * r.data) / d.ram)}%)`;
};

test('#6648 every oracle program built for both devices, no warning; the reset vector in its .hex; its files and their sums', { skip: BUILT }, async () => {
  for (const name of fs.readdirSync(path.join(PKG, 'build/oracle')).sort()) {
    for (const device of ['msp430g2553', 'msp430fr2433']) {
      const r = await gcc.build({ files: oracle(name), device });
      assert.equal(r.ok, true, `${name} ${device}: ${r.log}`);
      assert.deepEqual(r.log.trim().split('\n'), [sizes(device, r)], `${name} ${device}`);
      assert.ok(r.size >= 44 && r.size < mod.DEVICES[device].flash, `${name} ${device}: ${r.size} bytes`);
      // the reset vector (0xFFFE) in its data, pointing into the main memory; the end of file record last
      const bytes = hexBytes(r.hex), reset = bytes.get(0xfffe) | (bytes.get(0xffff) << 8);
      assert.ok(reset >= 0x10000 - mod.DEVICES[device].flash && reset < 0xff80, `${name} ${device}: its reset vector 0x${reset.toString(16)}`);
      assert.match(r.hex, /:00000001FF\r?\n$/);
      assert.deepEqual([...r.elf.subarray(0, 4)], [0x7f, 0x45, 0x4c, 0x46]);
    }
  }
  const sums = Object.fromEntries(fs.readFileSync(path.join(DIST, 'SHA256SUMS'), 'utf8').trim().split('\n').map((l) => l.split(/\s+/).reverse()));
  const { files } = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
  assert.deepEqual(Object.keys(sums).sort(), [...files].sort());
  for (const f of ['tools/cc1.wasm', 'tools/as.wasm', 'tools/ld.js', 'tools/objcopy.wasm', 'sysroot/msp430-elf/lib/430/crt0.o', 'sysroot/msp430-elf/lib/libc.a',
    'sysroot/gcc/lib/430/libmul_none.a', 'sysroot/gcc/lib/libmul_f5.a', 'sysroot/ti/msp430.h', 'sysroot/ti/devices.csv', 'sysroot/ti/msp430g2553.ld', 'sysroot/ti/msp430fr2433_symbols.ld',
    'LICENSES/SOURCES.md', 'LICENSES/GPL-3.0-gcc-binutils.txt', 'LICENSES/newlib.txt', 'LICENSES/TI-support-files-BSD-3-Clause.txt']) {
    assert.ok(files.includes(f), f);
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(DIST, f))).digest('hex'), sums[f], f);
  }
  // only the two devices' headers and linker scripts of TI's support files
  assert.deepEqual(files.filter((f) => /^sysroot\/ti\/msp430\w*\.(h|ld)$/.test(f)).sort(), ['sysroot/ti/msp430.h', 'sysroot/ti/msp430fr2433.h', 'sysroot/ti/msp430fr2433.ld',
    'sysroot/ti/msp430fr2433_symbols.ld', 'sysroot/ti/msp430g2553.h', 'sysroot/ti/msp430g2553.ld', 'sysroot/ti/msp430g2553_symbols.ld']);
});

test('#6648 a program\'s error and warning at its own file and line; the RAM overflowed; -g and --gc-sections; an unknown device', { skip: BUILT }, async () => {
  const bad = await gcc.build({ files: { 'main.c': '#include <msp430.h>\nint main(void)\n{\n#warning check the clock\n    P1OUT = nothing;\n    return 0;\n}\n' } });
  assert.equal(bad.ok, false);
  assert.match(bad.log, /^main\.c:4:2: warning: #warning check the clock \[-Wcpp\]$/m);
  assert.match(bad.log, /^main\.c:5:13: error: 'nothing' undeclared \(first use in this function\)$/m);
  // (a header's line)
  const two = await gcc.build({ files: { 'main.c': '#include "util.h"\nint main(void) { return twice(2); }\n', 'util.h': '\n\nstatic int twice(int x) { return x * ; }\n' } });
  assert.equal(two.ok, false);
  assert.match(two.log, /^util\.h:3:38: error: expected expression before ';' token$/m);
  // the G2553's 512 bytes of RAM overflowed: the linker says so, by TI's name
  const ram = await gcc.build({ files: { 'main.c': '#include <msp430.h>\nvolatile char buf[600];\nint main(void) { WDTCTL = WDTPW | WDTHOLD; buf[P1IN] = 1; for (;;); }\n' } });
  assert.equal(ram.ok, false);
  assert.match(ram.log, /^msp430-elf-ld: program\.elf section `\.bss' will not fit in region `RAM'$/m);
  // the FR2433's 4 KB take it
  assert.equal((await gcc.build({ files: { 'main.c': '#include <msp430.h>\nvolatile char buf[600];\nint main(void) { WDTCTL = WDTPW | WDTHOLD; buf[P1IN] = 1; for (;;); }\n' }, device: 'msp430fr2433' })).ok, true);
  // an unused function in a file of its own (its own .text section): kept with -g (no --gc-sections), dropped without
  const unused = { 'main.c': '#include <msp430.h>\nint main(void) { WDTCTL = WDTPW | WDTHOLD; for (;;); }\n', 'unused.c': 'int unused(int x) { return x * 3 + 1; }\n' };
  const [g, nog] = [await gcc.build({ files: unused }), await gcc.build({ files: unused, debug: false })];
  assert.ok(g.ok && nog.ok && g.size > nog.size, `${g.size} > ${nog.size}`);
  assert.deepEqual(await gcc.build({ files: { 'notes.txt': 'x' } }), { ok: false, hex: null, size: 0, data: 0, log: 'no C or assembly file to build' });
  await assert.rejects(gcc.build({ files: unused, device: 'msp430f5529' }), /no device 'msp430f5529' \(msp430g2553, msp430fr2433\)/);
});
