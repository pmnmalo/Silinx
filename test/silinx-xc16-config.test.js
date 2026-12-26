// @silinx/xc16's #pragma config (#5938, packages/silinx-xc16): Silinx's table of the PIC24FJ1024GB610's configuration
// words (build/config.mjs) against silinx-pic24's own (its words' addresses, the settings its assembler and emulator
// know), and as the file XC16's cc1 reads (configuration.data, read back). XC16's oracle (build/oracle-config/, built by
// XC16 v2.10 with its own configuration data: build/oracle-config.json): every value of every setting, the same .hex at
// every level and the same messages (the linker's warning of a boot segment's limit out of the memory); the new source's
// two settings in the PIC24 emulator (the JTAG port off: the LEDs on RA0..RA7); cc1's errors. The builds on the built
// package only (dist/: skipped, said why, elsewhere).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { CONFIG_WORDS } from '../packages/silinx-pic24/src/device.js';
import { CONFIG_SETTINGS } from '../packages/silinx-pic24/src/gb610-names.js';
import { CONFIG, configurationData } from '../packages/silinx-xc16/build/config.mjs';
import { oracleXc16 } from '../packages/silinx-xc16/build/oracle-crt0.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = path.join(ROOT, 'packages/silinx-xc16');
const DIST = path.join(PKG, 'dist');
const BUILT = fs.existsSync(path.join(DIST, 'manifest.json')) ? false : 'its dist/ is not built here (packages/silinx-xc16/build/build.sh, the workflow\'s)';
const LEVELS = ['-O0', '-O1', '-O2', '-Os', '-O3'];
const NOTICE = 'Options have been disabled due to restricted license\nVisit https://www.microchip.com/compilers to purchase a new key.';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const programFiles = (p) => Object.fromEntries(fs.readdirSync(path.join(PKG, 'build/oracle-config', p)).sort()
  .map((f) => [f, fs.readFileSync(path.join(PKG, 'build/oracle-config', p, f), 'utf8')]));
const xc16 = async () => (await import('../packages/silinx-xc16/src/index.js')).createXc16({ read: (p) => fs.readFileSync(path.join(DIST, p)) });

test('#5938 the table: the words at silinx-pic24\'s addresses, the settings in their 16 bits, none over another; silinx-pic24\'s settings among them', () => {
  assert.deepEqual(Object.keys(CONFIG), ['FSEC', 'FBSLIM', 'FOSCSEL', 'FOSC', 'FWDT', 'FPOR', 'FICD', 'FDEVOPT1', 'FBOOT']);
  for (const [word, [address, def, settings]] of Object.entries(CONFIG)) {
    assert.equal(address, CONFIG_WORDS[word], word);
    assert.ok(def <= 0xffffff, word);
    let used = 0;
    for (const [name, at, w, values] of settings) {
      const mask = ((1 << w) - 1) << at;
      assert.ok(at + w <= 16 && !(used & mask), `${word}.${name}`);
      used |= mask;
      for (const [v, n] of Object.entries(values)) assert.ok(n >= 0 && n < 1 << w, `${name} = ${v}`);
    }
  }
  // every setting's name once, every value's name once in its setting (the aliases: other names of a value)
  const names = Object.values(CONFIG).flatMap(([, , s]) => s.map(([n]) => n));
  assert.equal(new Set(names).size, names.length);
  assert.equal(names.length, 36);
  // silinx-pic24's (its config directive's: <SETTING>_<VALUE>, the word's other bits ones) the same fields
  const field = (word, name) => CONFIG[word][2].find(([n]) => n === name);
  for (const [word, settings] of Object.entries(CONFIG_SETTINGS)) {
    for (const [both, v] of Object.entries(settings)) {
      const [, name] = /^([A-Z]+)_/.exec(both);
      const [, at, w, values] = field(word, name);
      assert.ok(Object.values(values).includes((v >> at) & ((1 << w) - 1)), `${word} ${both}`);
      assert.equal(v | (((1 << w) - 1) << at), 0xffff, `${word} ${both}: its other bits ones`);
    }
  }
  assert.deepEqual(field('FWDT', 'FWDTEN')[3], { OFF: 0, ON_DIS_SLEEP: 1, NOSLP: 1, ON_SWDTEN: 2, SWON: 2, ON: 3 });
  assert.deepEqual(field('FICD', 'JTAGEN').slice(1, 4), [5, 1, { OFF: 0, ON: 1 }]);
});

test('#5938 configuration.data: cc1\'s format (version 0001, fixed records), the table read back from it', () => {
  const text = configurationData();
  const lines = text.trimEnd().split('\n');
  assert.equal(lines[0], 'Configuration Word Definitions: 0001');
  assert.ok(text.endsWith('\n'));
  // read back as cc1 reads it (gcc/config/mchp-cci/cci.c): a word, its settings, their values
  const back = {};
  let word, setting;
  for (const l of lines.slice(1)) {
    let m;
    if ((m = /^CWORD:([0-9A-F]{8}):([0-9A-F]{8}):([0-9A-F]{8})$/.exec(l))) back[word = m[1]] = { mask: parseInt(m[2], 16), def: parseInt(m[3], 16), settings: {} };
    else if ((m = /^CSETTING:([0-9A-F]{8}):(\w+):([^:]+)$/.exec(l))) back[word].settings[setting = m[2]] = { mask: parseInt(m[1], 16), values: {} };
    else if ((m = /^CVALUE:([0-9A-F]{8}):(\w+):([^:]+)$/.exec(l))) back[word].settings[setting].values[m[2]] = parseInt(m[1], 16);
    else assert.fail(`a record cc1 does not read: ${l}`);
  }
  assert.equal(lines.length, 1 + 9 + 36 + Object.values(CONFIG).flatMap(([, , s]) => s.flatMap(([, , , v]) => Object.keys(v))).length);
  for (const [, [address, def, settings]] of Object.entries(CONFIG)) {
    const w = back[address.toString(16).toUpperCase().padStart(8, '0')];
    assert.equal(w.def, def);
    assert.equal(w.mask, settings.reduce((m, [, at, n]) => m | ((1 << n) - 1) << at, 0));
    for (const [name, at, n, values] of settings) {
      assert.equal(w.settings[name].mask, ((1 << n) - 1) << at, name);
      assert.deepEqual(w.settings[name].values, Object.fromEntries(Object.entries(values).map(([v, x]) => [v, x << at])), name);
    }
  }
  assert.deepEqual(back['000ABF20'].settings.FWDTEN.values, { OFF: 0, ON_DIS_SLEEP: 0x20, NOSLP: 0x20, ON_SWDTEN: 0x40, SWON: 0x40, ON: 0x60 });
});

test('#5938 XC16\'s builds of every value of every setting (build/oracle-config.json): the package\'s the same .hex and messages at every level', { skip: BUILT, timeout: 600000 }, async () => {
  const oracle = JSON.parse(fs.readFileSync(path.join(PKG, 'build/oracle-config.json'), 'utf8'));
  const programs = fs.readdirSync(path.join(PKG, 'build/oracle-config')).sort();
  assert.deepEqual(Object.keys(oracle), programs);
  assert.deepEqual(programs, ['template', ...[...Array(16).keys()].map((k) => `value${k}`)].sort());
  // every value of every setting in one of the programs
  const pragmas = programs.map((p) => programFiles(p)['main.c']).join('\n');
  for (const [, [, , settings]] of Object.entries(CONFIG)) for (const [name, , , values] of settings) {
    for (const v of Object.keys(values)) assert.match(pragmas, new RegExp(`\\b${name} = ${v}\\b`), `${name} = ${v}`);
  }
  assert.match(pragmas, /\bBSLIM = \d+\b/);
  const x = await oracleXc16(DIST);
  // (the linker's warning where a program's boot segment ends out of the memory, BSLIM's value: XC16's, the package's)
  const bslim = (end) => `xc16-ld: Warning: Invalid FBSLIM setting.\n  calculated end address of 0x${end}   is not within bounds:\n  0x000200   to 0x0abefe   for 'program' region`;
  assert.equal(oracle.value1['-O1'].log, bslim('eff800'));
  for (const p of programs) for (const O of LEVELS) {
    const r = await x.build({ files: programFiles(p), optimize: O });
    assert.equal(r.ok, true, `${p} ${O}: ${r.log}`);
    const log = r.log.split('\n').filter((l) => l && !l.startsWith('Program: ')).join('\n');
    const notice = ['-Os', '-O3'].includes(O) ? NOTICE : '';
    assert.equal(log.slice(0, notice.length), notice, `${p} ${O}`);
    assert.match(log.slice(notice.length).replace(/^\n/, ''), p === 'template' ? /^$/ : /^xc16-ld: Warning: Invalid FBSLIM setting\.\n/, `${p} ${O}`);
    assert.deepEqual({ hex: sha(r.hex), log }, oracle[p][O], `${p} ${O}`);
  }
});

test('#5938 the new source\'s #pragma config in the emulator: the watchdog and the JTAG port off, the LEDs on RA0..RA7; the other words erased', { skip: BUILT }, async () => {
  const x = await xc16();
  const r = await x.build({ files: programFiles('template'), optimize: '-O1' });
  assert.ok(r.ok, r.log);
  // its two words only (the others not in the .hex: erased): FWDT 0xFFFF9F, FICD 0xFFFFDF
  const words = new Map();
  let base = 0;
  for (const l of r.hex.trim().split(/\r?\n/)) {
    const n = parseInt(l.slice(1, 3), 16), a = parseInt(l.slice(3, 7), 16), t = l.slice(7, 9);
    if (t === '04') base = parseInt(l.slice(9, 13), 16) << 16;
    if (t === '00') for (let i = 0; i < n; i += 4) words.set((base + a + i) / 2, parseInt(l.slice(9 + 2 * i, 15 + 2 * i).match(/../g).reverse().join(''), 16));
  }
  assert.deepEqual([...words].filter(([a]) => a >= CONFIG_WORDS.FSEC).map(([a, w]) => [a.toString(16), w.toString(16)]), [['abf20', 'ffff9f'], ['abf28', 'ffffdf']]);
  const node = new Pic24Node({ hex: r.hex });
  node.run(1e9);
  assert.deepEqual(['RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RA5', 'RA6', 'RA7'].map((p) => node.device.ports.driven(p)), [1, 0, 1, 0, 0, 1, 0, 1]);
  assert.deepEqual(node.messages().filter((m) => m.kind !== 'info'), []);
});

test('#5938 #pragma config\'s errors: an unknown setting, an unknown value, a setting twice, a value too wide', { skip: BUILT }, async () => {
  const x = await xc16();
  const build = (pragma) => x.build({ files: { 'main.c': `#include <xc.h>\n#pragma config ${pragma}\nint main(void) { return 0; }\n` }, optimize: '-O1' });
  for (const [pragma, message] of [
    ['FOO = ON', 'main.c:2:9: error: unknown configuration setting: \'FOO\''],
    ['JTAGEN = MAYBE', 'main.c:2:9: error: unknown value for configuration setting \'JTAGEN\': \'MAYBE\''],
    ['FWDTEN = OFF, FWDTEN = ON', 'main.c:2:9: error: multiple definitions for configuration setting \'FWDTEN\''],
    ['FNOSC = 9', 'main.c:2:9: error: Cannot squeeze value 0x9 into setting \'FNOSC\' which is only 3 bits wide'],
  ]) {
    const r = await build(pragma);
    assert.equal(r.ok, false, pragma);
    assert.equal(r.log.split('\n').filter((l) => l.trim())[0], message, pragma);
  }
});
