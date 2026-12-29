// Licence notices: THIRD-PARTY-NOTICES.md and core/third-party.js list every production dependency
// with its licence text (and are up to date), NOTICE carries the copyright, and the standalone
// Silinx.html embeds the notices of the components it contains.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { THIRD_PARTY } from '../core/third-party.js';
import { importMapPackages } from '../server/import-map.js';
import { elkLibraries, elkOf, elkSource } from '../scripts/third-party.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('third-party notices are up to date with the installed production dependencies', () => {
  const out = execFileSync(process.execPath, ['scripts/third-party.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /up to date \(\d+ components\)/);
});

test('every component has a known licence and its full text; the editor\'s modules (CodeMirror 6), elkjs, the adepttool port and SparkFun\'s drawings (#4346) are marked standalone', () => {
  const md = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  assert.ok(THIRD_PARTY.length > 10);
  for (const c of THIRD_PARTY) {
    assert.match(c.license, /^(MIT|ISC|BSD-[23]-Clause|Apache-2\.0|EPL-2\.0 OR GPL-3\.0-or-later|LGPL-2\.1|CC0-1\.0|CC-BY-4\.0|BSD-3-Clause AND GPL-2\.0-only|MIT AND BSD-3-Clause AND LGPL-2\.0-only AND LGPL-2\.0-or-later AND MPL-2\.0 AND Apache-2\.0|GPL-2\.0-or-later|ISC AND BSD-3-Clause|GPL-3\.0-or-later AND LGPL-2\.1-or-later AND BSD-3-Clause AND AGPL-3\.0-only|Apache-2\.0 WITH LLVM-exception AND Apache-2\.0 AND ISC AND BSD-3-Clause( AND BSD-2-Clause AND MIT)?|MIT AND LicenseRef-Nordic-5-Clause|GPL-3\.0-or-later AND LGPL-3\.0-or-later AND BSD-3-Clause AND MIT AND AGPL-3\.0-only|GPL-3\.0-or-later AND BSD-3-Clause AND LicenseRef-newlib AND AGPL-3\.0-only|GPL-3\.0-or-later AND GPL-2\.0-or-later AND MIT AND BSD-3-Clause AND BSD-2-Clause AND AGPL-3\.0-only)$/, `${c.name}: licence ${c.license}`);   // (the micro:bit's firmware, its SoftDevice and MBR Nordic's: downloaded, not shipped, #6646)   // (the RP2040's bootrom, its mufplib under GPL-2.0: downloaded, not shipped, #5494; ngspice's eecircuit-engine, its KLU and numparam LGPL: downloaded, not shipped, #5386; nextpnr-mistral's, nextpnr's and Mistral's: downloaded, not shipped, #5377; the Zynq's two ps7_init of Vivado, GPL-2.0-or-later: register facts in a test only, #4686; @silinx/avr-gcc, Arduino's GCC and binutils GPL-3.0: downloaded, not shipped, #5934; @silinx/msp430-gcc, TI's GCC and binutils GPL-3.0, newlib's licences: the same, #6648; @silinx/xc16, XC16's GCC GPL-3.0 and binutils GPL-2.0, picolibc's licences: the same, #7813; @silinx/mips-gcc, the GNU Project's GCC and binutils GPL-3.0, GMP, MPFR and MPC LGPL-3.0, picolibc's licences: the same, #11103)
    const sec = new RegExp(`## ${c.name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')} ${c.version} — [^\\n]*\\n\\n[^\\n]*\\n\\n\`\`\`text\\n([\\s\\S]*?)\\n\`\`\``).exec(md);
    assert.ok(sec, `${c.name} has a section`);
    assert.ok(sec[1].length > 200 && !/no licence file/.test(sec[1]), `${c.name}: the licence text`);
  }
  // (CodeMirror 6: the packages of the import map of web/index.html, all MIT, the editor's own among them)
  const cm = importMapPackages();
  assert.ok(['@codemirror/state', '@codemirror/view', '@codemirror/lint', '@codemirror/legacy-modes', 'style-mod'].every(p => cm.includes(p)), cm.join(', '));
  assert.deepEqual(THIRD_PARTY.filter(c => c.standalone).map(c => `${c.name}:${c.license}`).sort(),
    ['adepttool:MIT', 'avr-libc:BSD-3-Clause', 'codal-microbit-v2:MIT', 'elkjs:EPL-2.0 OR GPL-3.0-or-later', 'nextpnr-mistral-pll-solver:ISC', 'SparkFun-KiCad-Libraries:CC-BY-4.0', 'ttsky-verilog-template:Apache-2.0', ...cm.map(p => `${p}:MIT`)].sort());
  // (the Clocking Wizard's Cyclone V PLL settings, #9219: DeanoC's solver ported, its ISC notice, the commit named)
  assert.match(md, /## nextpnr-mistral-pll-solver 1656e47 — ISC[\s\S]*Permission to use, copy, modify, and\/or distribute[\s\S]*core\/pll-solver-intel\.js \(the Cyclone V's PLL settings/);
  // (the micro:bit's built-in sounds, #7098: CODAL's, its notice kept, the commit named)
  assert.match(md, /## codal-microbit-v2 c849b86 — MIT[\s\S]*Copyright \(c\) 2016 British Broadcasting Corporation[\s\S]*core\/microbit-sounds\.js holds the ten built-in sounds[\s\S]*c849b8688144b44afe82406a21bbf5a374626249/);
  // (its synthesizer's algorithms ported, #7187: Lancaster University's notices kept, the files named)
  assert.match(md, /## codal-microbit-v2 c849b86 — MIT[\s\S]*Copyright \(c\) 2017 Lancaster University\.[\s\S]*Copyright \(c\) 2020 Lancaster University\.[\s\S]*SoundSynthesizerEffects\.cpp[\s\S]*SoundEmojiSynthesizer\.cpp/);
  // (the AVR assembler's ATmega328P names, #5933: avr-libc's iom328p.h's, its notice kept)
  assert.match(md, /## avr-libc 2\.0\.0 — BSD-3-Clause[\s\S]*Copyright \(c\) 2007 Atmel Corporation[\s\S]*core\/avr-m328p\.js holds the ATmega328P/);
  // (the KiCad catalogue's previews, #4346: drawings derived from SparkFun's footprints, CC-BY-4.0)
  assert.match(md, /## SparkFun-KiCad-Libraries v10\.0\.0 — CC-BY-4\.0[\s\S]*Attribution 4\.0 International[\s\S]*By SparkFun Electronics\. core\/kicad-catalogue-data\.js/);
  // (Tiny Tapeout's project template, #11129: nine files copied, the commit named)
  assert.match(md, /## ttsky-verilog-template 9b7c4c5 — Apache-2\.0[\s\S]*core\/tiny-tapeout-template\.js holds nine of its files as they are at commit 9b7c4c5441c83268b3e53596b471a4e92a3e2ab5/);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  for (const d of Object.keys(pkg.dependencies)) assert.ok(THIRD_PARTY.some(c => c.name === d), `direct dependency ${d} listed`);
});

test('#10422 where elkjs\'s source code is, and ELK\'s, its worker\'s: the same sentence in both notices, for package-lock.json\'s version', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\s+/g, ' ');
  const { version } = JSON.parse(read('package-lock.json')).packages['node_modules/elkjs'];
  const said = f => [...read(f).matchAll(/The source code of elkjs (\S+) is available .*?github\.com\/kieler\/elkjs\/tree\/(\S+), and that of the Eclipse Layout Kernel (\S+), .*?github\.com\/eclipse-elk\/elk\/tree\/v(\d+\.\d+\.\d+)\./g)];
  for (const f of ['THIRD-PARTY-NOTICES.md', 'NOTICE']) {
    const all = said(f);
    assert.equal(all.length, 1, `${f}: the sentence, once`);
    const [text, elkjs, tag, elk, elkTag] = all[0];
    assert.deepEqual([elkjs, tag], [version, version], `${f}: elkjs's version is package-lock.json's`);
    assert.equal(elk, elkTag, `${f}: ELK's version and its tag`);
    // (elkjs's README: "the minor version number is always the same but the revision number may diverge")
    assert.equal(elk.split('.').slice(0, 2).join('.'), version.split('.').slice(0, 2).join('.'), `${f}: ELK's minor version is elkjs's`);
    assert.equal(text, elkSource(version), f);
  }
});

test('#10422 an elkjs whose ELK is not written down stops the notices, saying what to do', () => {
  assert.throws(() => elkSource('0.12.3'), /elkjs 0\.12\.3: the ELK it is made from is not known.*ELK_OF.*NOTICE/);
  assert.match(elkSource('0.12.3', { elkjs: '0.12.3', elk: '0.12.2' }), /elkjs\/tree\/0\.12\.3, .*Kernel 0\.12\.2, .*elk\/tree\/v0\.12\.2\.$/);
});

test('#10422 the libraries compiled into elkjs\'s layout worker: every package in it is ELK\'s or of a library named, each with its version, licence, copyright and source, in both notices', () => {
  const worker = fs.readFileSync(path.join(ROOT, 'node_modules', 'elkjs', 'lib', 'elk-worker.js'), 'utf8');
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/elkjs'];
  const { libraries } = elkOf(version), of = p => libraries.filter(l => l.packages.some(q => p === q || p.startsWith(`${q}.`)));
  // GWT's names of the classes it compiles: createForClass('java.util', 'ArrayList', …)
  const packages = new Set([...worker.matchAll(/\bcreateFor(?:Class|Interface|Enum|AnonymousClass)\('([a-z][\w.]*)', '/g)].map(m => m[1]));
  assert.ok(packages.size > 40, `${packages.size} packages`);
  assert.deepEqual([...packages].filter(p => !p.startsWith('org.eclipse.elk.') && !of(p).length), [], 'packages of no library named');
  for (const l of libraries) assert.ok([...packages].some(p => of(p).includes(l)), `${l.name}: in the worker`);
  assert.deepEqual(libraries.map(l => l.license), ['EPL-1.0', 'Apache-1.1', 'Apache-2.0', 'Apache-2.0', 'EPL-2.0']);
  const md = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8'), section = md.slice(md.indexOf('\n## elkjs ')).split('\n```\n\n## ')[0];   // (its licence has headings of its own)
  assert.ok(section.includes(elkLibraries(version)), 'elkjs\'s section has them, as the script writes them');
  for (const l of libraries) for (const t of [`${l.name} ${l.version} - ${l.license}`, ...l.copyright, l.source]) assert.ok(section.includes(t), t);
  // the licences whole, and the acknowledgment the Apache Software License 1.1 asks for
  for (const t of ['Eclipse Public License - v 1.0', 'Eclipse Public License - v 2.0', 'The Apache Software License, Version 1.1', 'Version 2.0, January 2004',
    'This product includes software developed by the Apache Software Foundation (http://www.apache.org/).']) assert.ok(section.includes(t), t);
  const notice = fs.readFileSync(path.join(ROOT, 'NOTICE'), 'utf8').replace(/\s+/g, ' ');
  assert.match(notice, /That worker includes Eclipse EMF \(EPL-1\.0\) with Apache Xerces's regular expressions \(Apache-1\.1\), Guava \(Apache-2\.0\), GWT \(Apache-2\.0\) and Xbase's library \(EPL-2\.0\)/);
});

test('#10422 an elkjs update stops until its worker\'s libraries are checked again', () => {
  assert.throws(() => elkLibraries('0.12.3'), /elkjs 0\.12\.3: .*build\.gradle.*the libraries compiled into its worker.*ELK_OF/);
});

test('licence: GNU AGPL-3.0 (LICENSE, package.json), NOTICE with the copyright and the elkjs permission; README has a Licence section', () => {
  const notice = fs.readFileSync(path.join(ROOT, 'NOTICE'), 'utf8');
  assert.match(notice, /Copyright 2026 Pedro Maló/);
  assert.match(notice, /GNU Affero General Public License, version 3/);
  assert.match(notice, /Additional permission under GNU AGPL version 3 section 7[\s\S]*elkjs[\s\S]*Eclipse Public License 2\.0/);
  // (#10422) the libraries in its layout worker too, whose licences are not all elkjs's
  assert.match(notice.replace(/\s+/g, ' '), /licensed under the Eclipse Public License 2\.0, including the libraries compiled into its layout worker, under their own licences, among them the Eclipse Public License 1\.0 and the Apache Software License 1\.1, the licensors of this program grant you additional permission to convey the resulting work\./);
  assert.match(fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'), /^\s*GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3, 19 November 2007/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).license, 'AGPL-3.0-only');
  assert.match(fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8'), /## Licence[\s\S]*THIRD-PARTY-NOTICES\.md/);
});

test('the standalone Silinx.html embeds the copyright, the Apache licence and the licences of the editor\'s modules and elkjs', () => {
  const dist = path.join(ROOT, 'dist', 'Silinx.html');
  const before = fs.existsSync(dist) ? fs.readFileSync(dist) : null;
  try {
    execFileSync(process.execPath, ['scripts/build-standalone.mjs'], { cwd: ROOT, stdio: 'pipe' });
    const html = fs.readFileSync(dist, 'utf8');
    // #2624: its title marked (standalone), the product's name as web/index.html writes it
    assert.match(html, /<title>Silinx \(standalone\)<\/title>/);
    const m = /<script type="text\/plain" id="silinx-notices">([\s\S]*?)<\/script>/.exec(html);
    assert.ok(m, 'notices block');
    assert.match(m[1], /Copyright 2026 Pedro Maló/);
    assert.match(m[1], /GNU AFFERO GENERAL PUBLIC LICENSE/);
    assert.match(m[1], /Additional permission under GNU AGPL version 3 section 7/);
    for (const p of importMapPackages()) assert.ok(m[1].includes(`## ${p} `), `the licence of ${p}`);
    assert.match(m[1], /## @codemirror\/view [^\n]* — MIT[\s\S]*Permission is hereby granted/);
    assert.match(m[1], /## elkjs [\s\S]*Eclipse Public License - v 2\.0/);
    assert.match(m[1], /compiled by GWT from ELK's Java code[\s\S]*Eclipse EMF[\s\S]*Eclipse Public License - v 1\.0/);
  } finally {
    if (before) fs.writeFileSync(dist, before);
  }
  assert.ok(os.tmpdir());
});

// silinx-fpga (#1681): Apache-2.0, its own NOTICE and THIRD-PARTY-NOTICES.md, the IDE's NOTICE naming it
test('silinx-fpga: Apache-2.0 (LICENSE, package.json), its NOTICE, its dependencies\' notices; the IDE\'s NOTICE names it', () => {
  const pkg = path.join(ROOT, 'packages', 'silinx-fpga');
  const json = JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8'));
  assert.equal(json.license, 'Apache-2.0');
  assert.match(fs.readFileSync(path.join(pkg, 'LICENSE'), 'utf8'), /^\s*Apache License\s+Version 2\.0, January 2004/);
  const notice = fs.readFileSync(path.join(pkg, 'NOTICE'), 'utf8');
  assert.match(notice, /^silinx-fpga\nCopyright 2026 Pedro Maló\n/);
  assert.match(notice, /Apache License, Version 2\.0[\s\S]*bitdb\/[\s\S]*devices\//);
  assert.match(notice, /Yosys \(YoWASP, ISC\)[\s\S]*nextpnr-spartan, ISC[\s\S]*nextpnr-ice40[\s\S]*THIRD-PARTY-NOTICES\.md/);
  assert.match(notice, /not affiliated with or endorsed by AMD\/Xilinx/);
  // the components are its dependencies', each with its licence text
  const md = fs.readFileSync(path.join(pkg, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  assert.match(md, /^# Third-party notices\n\nsilinx-fpga \(Copyright 2026 Pedro Maló, Apache-2\.0\)/);
  const listed = [...md.matchAll(/^## (\S+) (\S+) — (.+)$/gm)].map(m => m[1]);
  // (an optional peer's: the iCE40's, #2295; and the components ported into it: Project X-Ray's, #3144; Apicula's, #2303)
  assert.deepEqual(listed, [...Object.keys({ ...json.dependencies, ...json.peerDependencies }), 'apicula', 'prjxray', 'prjxray-db'].sort());
  for (const name of listed) {
    const sec = new RegExp(`## ${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')} [^\\n]*\\n\\n[^\\n]*\\n\\n\`\`\`text\\n([\\s\\S]*?)\\n\`\`\``).exec(md);
    assert.ok(sec && sec[1].length > 200 && !/no licence file/.test(sec[1]), `${name}: the licence text`);
    assert.ok(THIRD_PARTY.some(c => c.name === name), `${name} in the IDE's notices too`);
  }
  assert.match(md, /Boost Software License[\s\S]*Mozilla Public License/);
  assert.match(fs.readFileSync(path.join(ROOT, 'NOTICE'), 'utf8'), /silinx-fpga \(packages\/silinx-fpga[^)]*\), is Copyright 2026 Pedro Maló too, under the Apache License 2\.0/);
});

// silinx-fpga's npm package (#1681): its code, data and notices, never its research nor its tests; every module its
// code imports is in it
test('silinx-fpga: npm pack holds src/, bin/, bitdb/, devices/ and the notices, every relative import of its code, no research or tests', () => {
  const pkg = path.join(ROOT, 'packages', 'silinx-fpga');
  const [packed] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: pkg, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' }));
  const files = new Set(packed.files.map(f => f.path));
  assert.deepEqual([...new Set([...files].map(f => f.split('/')[0]))].sort(),
    ['LICENSE', 'NOTICE', 'README.md', 'THIRD-PARTY-NOTICES.md', 'bin', 'bitdb', 'devices', 'package.json', 'src']);
  // (each Spartan-3E die's, the XC3S1600E's too, #10099)
  for (const d of ['xc3s1200e', 'xc3s1600e']) assert.ok(files.has(`bitdb/${d}-lut.json`) && files.has(`devices/${d}fg320-4.json.gz`), d);
  const code = [...files].filter(f => /\.(m?js)$/.test(f));
  assert.ok(code.length > 50 && files.has('src/index.js') && files.has('src/node.js') && files.has('src/parts.js'));
  const missing = [];
  for (const f of code) {
    for (const [, spec] of fs.readFileSync(path.join(pkg, f), 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*)['"](\.\.?\/[^'"]+)['"]/g)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(f), spec));
      if (!files.has(target)) missing.push(`${f}: ${spec}`);
    }
  }
  assert.deepEqual(missing, []);
  // the exports and the command line in it
  const json = JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8'));
  for (const t of [...Object.values(json.exports), ...Object.values(json.bin)]) assert.ok(files.has(t.replace(/^\.\//, '')), t);
});
