#!/usr/bin/env node
// Third-party notices: every production dependency shipped with Silinx (the app zip includes
// node_modules; the single-file Silinx.html embeds CodeMirror and elkjs), with its licence text; and
// silinx-fpga's own (#1681), the dependencies its npm package installs.
//   node scripts/third-party.mjs          writes THIRD-PARTY-NOTICES.md, core/third-party.js and
//                                         packages/silinx-fpga/THIRD-PARTY-NOTICES.md
//   node scripts/third-party.mjs --check  fails when they are out of date (used by the tests)
import fs from 'node:fs';
import { AVR_GCC } from '../core/avr-gcc-pin.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { MIPS_GCC } from '../core/mips-gcc-pin.js';
import { XC16_OPEN } from '../core/xc16-pin.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importMapPackages } from '../server/import-map.js';
import { DOWNLOADED_PACKAGES } from './downloaded-packages.mjs';
import { NGSPICE } from '../server/ngspice.js';
import { npmTree as installedTree } from './npm-tree.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// embedded in the standalone Silinx.html (scripts/build-standalone.mjs): elkjs and the editor's
// modules (CodeMirror 6, the import map of web/index.html)
const STANDALONE = new Set(['elkjs', ...importMapPackages()]);
// where to get the source of copyleft components (EPL-2.0 asks for it, NOTICE's permission too): a sentence made for the
// version shipped, which NOTICE says too, the same (test/third-party.test.js)
const SOURCE = { elkjs: elkSource };
// the ELK release each elkjs is made from: its worker is generated from ELK's Java code, and the two versions' last
// numbers may differ (elkjs's README), so an elkjs update stops here until its release's notes are read (#10422).
// libraries: those GWT compiles into the worker with it, which elkjs's package does not name: at the versions its build.gradle
// has at its tag, the copyright and the licence as the source files compiled in state them
const ELK_OF = Object.freeze({ elkjs: '0.12.2', elk: '0.12.2', libraries: [
  { name: 'Eclipse EMF, its port to GWT', version: '2.12.4', license: 'EPL-1.0', packages: ['org.eclipse.emf'], copyright: ['Copyright (c) 2002-2014 IBM Corporation, itemis AG, CEA, and others.', 'Copyright (c) 2009-2010 Ed Merks and others.'],
    source: 'https://github.com/Axellience/emfgwt (no tag of that version; its source archives: https://repo1.maven.org/maven2/com/genmymodel/emf/gwt/)' },
  { name: 'Apache Xerces\'s regular expressions, in EMF\'s RegEx', version: '(version not stated in EMF\'s source)', license: 'Apache-1.1', packages: ['org.eclipse.emf.ecore.xml.type.internal'],
    copyright: ['Copyright (c) 1999-2004 The Apache Software Foundation. All rights reserved.', 'This product includes software developed by the Apache Software Foundation (http://www.apache.org/).'],
    source: 'EMF\'s, org/eclipse/emf/ecore/xml/type/internal/RegEx.java' },
  { name: 'Guava', version: '31.1', license: 'Apache-2.0', packages: ['com.google.common'], copyright: ['Copyright (C) 2007 The Guava Authors'], source: 'https://github.com/google/guava/tree/v31.1' },
  { name: 'GWT, its client library and its emulation of Java\'s', version: '2.13.0', license: 'Apache-2.0', packages: ['com.google.gwt', 'java', 'javaemul'],
    copyright: ['Copyright 2007-2016 Google Inc.', 'java.math and part of java.util: licensed to the Apache Software Foundation (ASF) under one or more contributor license agreements;',
      '  includes modifications by Richard Zschech as well as Google', 'Its date formats are generated from the Unicode CLDR and ICU data (their version is not stated in GWT\'s source)'],
    source: 'https://github.com/gwtproject/gwt/tree/2.13.0' },
  { name: 'Xbase\'s library, of Eclipse Xtext', version: '2.36.0', license: 'EPL-2.0', packages: ['org.eclipse.xtext.xbase'], copyright: ['Copyright (c) 2012 itemis AG (http://www.itemis.eu) and others.'],
    source: 'https://github.com/eclipse-xtext/xtext/tree/v2.36.0' },
] });
// the texts kept in scripts/licences/ of the libraries' licences that elkjs's own (the EPL-2.0) is not
const ELK_LICENCES = ['EPL-1.0', 'Apache-1.1-xerces', 'Apache-2.0'];

/** What is known of the installed elkjs (ELK_OF), for its version alone. */
export function elkOf(version, of = ELK_OF) {
  if (version !== of.elkjs) throw new Error(`elkjs ${version}: the ELK it is made from is not known. Read its release (https://github.com/kieler/elkjs/releases) and its build.gradle at its tag, check that both tags exist on GitHub, then write them and the libraries compiled into its worker, their versions, copyrights and licences, in ELK_OF (scripts/third-party.mjs) and in NOTICE`);
  return of;
}

/** What follows elkjs's own licence in its section, so that Silinx.html has it too: the libraries in its layout worker, and
 *  the texts of their licences that are not elkjs's. */
export function elkLibraries(version, of = ELK_OF) {
  const texts = ELK_LICENCES.map(l => fs.readFileSync(path.join(root, 'scripts', 'licences', `${l}.txt`), 'utf8').replace(/\r\n/g, '\n').trim());
  return [`elkjs's layout worker (elk-worker.min.js, and elk.bundled.js, which holds it) is compiled by GWT from ELK's Java code and from\nthese libraries, each under its own licence:`,
    ...elkOf(version, of).libraries.map(l => [`${l.name} ${l.version} - ${l.license}`, ...l.copyright.map(c => `  ${c}`), `  Source code: ${l.source}`].join('\n')),
    ...texts].join('\n\n');
}

/** The sentence that says where the source code of the elkjs shipped is: its own tag and that of the ELK it is made from. */
export function elkSource(version, of = ELK_OF) {
  elkOf(version, of);
  return `The source code of elkjs ${version} is available under the Eclipse Public License 2.0 at https://github.com/kieler/elkjs/tree/${version}, `
    + `and that of the Eclipse Layout Kernel ${of.elk}, from whose Java code its layout worker is generated, at https://github.com/eclipse-elk/elk/tree/v${of.elk}.`;
}

// this repository's own packages (its npm workspaces, packages/*: silinx-fpga, #1677): not third-party, their
// dependencies are
const WORKSPACES = new Set(fs.readdirSync(path.join(root, 'packages'), { withFileTypes: true }).filter(e => e.isDirectory())
  .map(e => { try { return JSON.parse(fs.readFileSync(path.join(root, 'packages', e.name, 'package.json'), 'utf8')).name; } catch { return null; } }).filter(Boolean));

let npmTree;
// the production dependencies: the IDE's, or one workspace's (only: its name)
function productionDeps(only) {
  // (npm ls: in this checkout, or in the one its node_modules links to, #7039)
  const tree = npmTree ??= installedTree(root);
  const seen = new Map();
  const walk = (deps, dir) => {
    for (const [name, info] of Object.entries(deps || {})) {
      if (!info.version) continue;   // (an optional peer not installed: ws's bufferutil, utf-8-validate)
      const key = `${name}@${info.version}`;
      if (WORKSPACES.has(name)) { walk(info.dependencies, root); continue; }
      if (!seen.has(key)) {
        // the package folder: npm puts most at the top level, conflicting versions nested
        const cands = [path.join(dir, 'node_modules', name), path.join(root, 'node_modules', name)];
        const pkgDir = cands.find(d => { try { return JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).version === info.version; } catch { return false; } }) || cands[1];
        seen.set(key, { name, version: info.version, dir: pkgDir });
      }
      walk(info.dependencies, path.join(dir, 'node_modules', name));
    }
  };
  walk(only ? tree.dependencies[only].dependencies : tree.dependencies, root);
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version, undefined, { numeric: true }));
}

function describe(d) {
  const pkg = JSON.parse(fs.readFileSync(path.join(d.dir, 'package.json'), 'utf8'));
  const license = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type || (pkg.licenses || []).map(l => l.type || l).join(' OR ') || 'UNKNOWN';
  const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url || '';
  const url = (pkg.homepage || repo).replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git$/, '').replace(/^github:/, 'https://github.com/') || `https://www.npmjs.com/package/${d.name}`;
  const file = fs.readdirSync(d.dir).find(f => /^(licen[cs]e|copying)(\.(md|txt|markdown))?$/i.test(f)) || fs.readdirSync(d.dir).find(f => /^licen[cs]e/i.test(f));
  let text = file ? fs.readFileSync(path.join(d.dir, file), 'utf8').replace(/\r\n/g, '\n').trim() : '';
  // the licences of what the package bundles, each in a file of its own (LICENSE-mistral: @silinx/nextpnr-mistral's Mistral, #5377)
  for (const f of fs.readdirSync(d.dir).filter(f => /^licen[cs]e-.+/i.test(f) && f !== file).sort()) text += `\n\n${fs.readFileSync(path.join(d.dir, f), 'utf8').replace(/\r\n/g, '\n').trim()}`;
  if (d.name === 'elkjs') text += `\n\n${elkLibraries(d.version)}`;
  // no licence file in the package: the text kept in scripts/licences/ (e.g. @yowasp/yosys: YoWASP,
  // Yosys and ABC, which its WebAssembly build contains)
  const kept = path.join(root, 'scripts', 'licences', `${d.name.replace('/', '__')}.txt`);
  if (!text && fs.existsSync(kept)) text = fs.readFileSync(kept, 'utf8').replace(/\r\n/g, '\n').trim();
  if (!text) {   // no licence file: the License section of the README (e.g. cookie-signature)
    const readme = fs.readdirSync(d.dir).find(f => /^readme(\.(md|markdown|txt))?$/i.test(f));
    const m = readme && /^#+\s*licen[cs]e\b.*\n([\s\S]*?)(?=\n#+\s|(?![\s\S]))/im.exec(fs.readFileSync(path.join(d.dir, readme), 'utf8').replace(/\r\n/g, '\n'));
    if (m) text = m[1].trim();
  }
  // (not in the zip: downloaded on its first use, #2444, #2570)
  const downloaded = DOWNLOADED_PACKAGES.includes(d.name);
  return { name: d.name, version: d.version, license, url, text, standalone: STANDALONE.has(d.name), source: SOURCE[d.name]?.(d.version) || null,
    ...(downloaded ? { downloaded, note: 'Not in silinx-<version>.zip: Silinx downloads it from npm\'s registry on its first use.' } : {}) };
}

// code ported into Silinx (not an npm package): its licence, kept in scripts/licences/
const PORTED = [
  { name: 'light8080', version: '57163bc', ported: true, license: 'LGPL-2.1', url: 'https://github.com/jaruiz/light8080',
    note: 'examples/micro80-fpga/src/light8080.vhdl and light8080_ucode_pkg.vhdl, the processor of the micro80 example, are its files as they are.' },
  // the Clocking Wizard's Cyclone V PLL (#9219): DeanoC's solver of Quartus Prime's settings, in nextpnr-mistral too
  { name: 'nextpnr-mistral-pll-solver', version: '1656e47', pin: 'commit', ported: true, license: 'ISC', url: 'https://github.com/DeanoC/nextpnr', standalone: true,
    note: 'core/pll-solver-intel.js (the Cyclone V\'s PLL settings, as Quartus Prime 17.0.2 chooses them) is a JavaScript port of its mistral/pll_solver.h; test/fixtures/pll-intel-cases.txt is its test cases (mistral/tests/pll/cases.txt).' },
  { name: 'adepttool', version: 'ported', ported: true, license: 'MIT', url: 'https://github.com/mwkmwkmwk/adepttool', standalone: true,
    note: 'core/adept.js (the Digilent Adept USB programmer over WebUSB) is a JavaScript port of its USB and JTAG code.' },
  // the ATmega328P's names for the AVR assembler (#5933), made from avr-libc's device header
  { name: 'avr-libc', version: '2.0.0', ported: true, license: 'BSD-3-Clause', url: 'https://github.com/avrdudes/avr-libc', standalone: true,
    note: 'core/avr-m328p.js holds the ATmega328P\'s register, bit and vector names and addresses of its avr/include/avr/iom328p.h (Atmel\'s, as Arduino\'s avr-gcc 7.3.0-atmel3.6.1 ships it), made by scripts/avr-symbols.mjs; the header\'s notice is kept in that file.' },
  // the 7-series' bitstream (#3144), in silinx-fpga too
  { name: 'prjxray', version: 'c9f02d8', pin: 'commit', ported: true, license: 'ISC', url: 'https://github.com/f4pga/prjxray', fpga: true,
    note: 'packages/silinx-fpga/src/fpga/xc7/ (the 7-series\' frames and .bit of nextpnr\'s FASM) is a JavaScript port of its fasm2frames and xc7frames2bit.' },
  { name: 'prjxray-db', version: '0a0adde', pin: 'commit', ported: true, license: 'CC0-1.0', url: 'https://github.com/f4pga/prjxray-db', fpga: true,
    note: 'packages/silinx-fpga/bitdb/xc7/ is the subset of its database (artix7) the xc7a35t\'s and the xc7a100t\'s bitstreams need.' },
  // the KiCad catalogue's previews (#4346): drawings derived from its footprints, in core/kicad-catalogue-data.js
  { name: 'SparkFun-KiCad-Libraries', version: 'v10.0.0', ported: true, license: 'CC-BY-4.0', url: 'https://github.com/sparkfun/SparkFun-KiCad-Libraries', standalone: true,
    note: 'By SparkFun Electronics. core/kicad-catalogue-data.js (CATALOGUE_LOOKS) holds drawings derived from the footprints of its v10.0.0 (footprints/*.pretty/*.kicad_mod) that the KiCad catalogue names: their F.Fab shapes (F.SilkS\'s when there are none), turned, scaled to the 0.1 inch grid and rounded, and their pads\' places. Changed: the texts, the other layers and the pads\' shapes left out. The footprints themselves are not shipped: a part imported fetches its own files from the library. core/kicad-catalogue-functions.js holds what each of its parts that the catalogue names is, its symbol\'s Description shortened to its function (#4495). Changed: the packages, ratings and notes left out, a sentence\'s case.' },
  // the Gowin's bitstream (#2303), in silinx-fpga too; its chip databases are read from YoWASP's package, not shipped
  { name: 'apicula', version: '0.32', pin: 'tag', ported: true, license: 'MIT', url: 'https://github.com/YosysHQ/apicula', fpga: true,
    note: 'packages/silinx-fpga/src/fpga/gowin/ (the Gowin\'s .fs of nextpnr-himbaechel-gowin\'s routed netlist) is a JavaScript port of its gowin_pack and of the parts of its chipdb, bslib and attrids that gowin_pack uses; the chip databases it reads are Apicula\'s, in @yowasp/nextpnr-himbaechel-gowin, not shipped by Silinx.' },
  // the Zynq's ps7_init (#4686): not in Silinx, the references its PS's writes are checked against (register facts only)
  { name: 'u-boot-zybo-z7-ps7_init', version: '1a4bf17', ported: true, license: 'GPL-2.0-or-later', url: 'https://github.com/u-boot/u-boot/blob/1a4bf17b0298257b35611453e44f53c72a55f8a7/board/xilinx/zynq/zynq-zybo-z7/ps7_init_gpl.c',
    note: 'Not in Silinx: test/zynq-ps7.test.js holds register values of this ps7_init (the Zybo Z7\'s, of Vivado), their addresses, masks and values, as the reference core/zynq-ps7.js\'s writes are checked against; no text, name or code of it.' },
  { name: 'pynq-z1-ps7_init', version: 'fd3c16e', ported: true, license: 'GPL-2.0-or-later', url: 'https://github.com/xupgit/Zynq-Design-using-Vivado/blob/fd3c16e/labsolutions/embedded/2018_1_pynq_labsolution/lab_4/lab_4.sdk/system_wrapper_hw_platform_2/ps7_init_gpl.c',
    note: 'Not in Silinx: test/zynq-ps7.test.js holds register values of this ps7_init (the PYNQ-Z1\'s, the Arty Z7\'s twin, of Vivado), their addresses, masks and values, as the reference core/zynq-ps7.js\'s writes are checked against; no text, name or code of it.' },
  // the DDR's drive strengths and three of its PHY's settings (#4692): the only values taken from a file
  { name: 'embeddedsw-ps7_init', version: '2652c6e', ported: true, license: 'MIT', url: 'https://github.com/Xilinx/embeddedsw/blob/2652c6eb12f01b1c131ae1ad12fc340fabbbcc1c/lib/sw_apps/zynq_fsbl/misc/zc702/ps7_init.c',
    note: 'core/zynq-ps-ddr.js holds values of this file and of the one beside it for the ZedBoard, misc/zed/ps7_init.c, the same copyright and licence (Xilinx/embeddedsw, commit 2652c6eb12f01b1c131ae1ad12fc340fabbbcc1c): the DDR I/Os\' drive strength and slew rate for DDR3, DDRIOB_DRIVE_SLEW_ADDR, _DATA, _DIFF and _CLOCK, for which the Zynq-7000\'s manual gives no fields; and, from the ZedBoard\'s, three settings of the PHY it gives no rule for, reg_phy_rdc_we_to_re_delay, the local ODT and reg_phy_dll_lock_diff. Nothing else of them is in Silinx: the DDR\'s other values are worked out from the manual and the memory\'s datasheet.' },
  // ngspice (#5386): not shipped, downloaded once by the local server (server/ngspice.js)
  { name: 'eecircuit-engine', version: NGSPICE.version, ported: true, license: 'MIT AND BSD-3-Clause AND LGPL-2.0-only AND LGPL-2.0-or-later AND MPL-2.0 AND Apache-2.0', url: 'https://github.com/eelab-dev/EEcircuit-engine',
    note: 'Not in silinx-<version>.zip: the local server downloads it (ngspice compiled to WebAssembly, its JavaScript wrapper) from npm\'s registry on its first use, checks its SHA-256 and keeps it in ~/.silinx/ngspice/; it runs a circuit\'s analog side when ngspice is chosen (#5386). ngspice is under the Modified BSD licence, but for its parts its COPYING lists: the KLU solver (LGPL-2.0) and numparam (LGPL-2.0 or later), compiled into the package, OSDI (MPL-2.0), XSPICE (public domain). The model cards the package bundles (Apache-2.0, PTM\'s with no licence given) are not used by Silinx.' },
  // an Arduino sketch's compiler (#5934): not shipped, downloaded once by the local server (server/avr-gcc.js) or the page
  { name: '@silinx/avr-gcc', version: AVR_GCC.version, ported: true, license: 'GPL-3.0-or-later AND LGPL-2.1-or-later AND BSD-3-Clause AND AGPL-3.0-only', url: 'https://github.com/pmnmalo/Silinx/tree/main/packages/silinx-avr-gcc',
    note: 'Not in silinx-<version>.zip: the local server, or the browser edition\'s page, downloads it from npm\'s registry on the first build of an Arduino sketch, checks its SHA-512 and keeps it (~/.silinx/avr-gcc/, or the browser\'s Cache Storage). It is Arduino\'s AVR toolchain (arduino/toolchain-avr 7.3.0-atmel3.6.1-arduino7) compiled to WebAssembly by Silinx\'s packages/silinx-avr-gcc/build/build.sh: GCC 7.3.0 with Atmel\'s patches and GNU binutils 2.26 (GPL-3.0-or-later; their sources at the URLs that script pins, and on request: its dist/LICENSES/SOURCES.md), libgcc (GPL-3.0 with the GCC Runtime Library Exception 3.1), avr-libc 2.0.0 (BSD-3-Clause), the Arduino AVR core 1.8.8 with its Wire and SPI libraries (LGPL-2.1-or-later, their sources in the package beside their archives); its driver, the package\'s JavaScript, is Silinx\'s (AGPL-3.0-only).' },
  // a LaunchPad's C compiler (#6648): not shipped, downloaded once by the local server (server/msp430-gcc.js)
  { name: '@silinx/msp430-gcc', version: MSP430_GCC.version, ported: true, license: 'GPL-3.0-or-later AND BSD-3-Clause AND LicenseRef-newlib AND AGPL-3.0-only', url: 'https://github.com/pmnmalo/Silinx/tree/main/packages/silinx-msp430-gcc',
    note: 'Not in silinx-<version>.zip: the local server downloads it from npm\'s registry on the first build of a LaunchPad\'s C program, checks its SHA-512 and keeps it (~/.silinx/msp430-gcc/). It is Texas Instruments\' MSP430 toolchain (MSP430-GCC-OPENSOURCE, msp430-gcc 9.3.1) compiled to WebAssembly by Silinx\'s packages/silinx-msp430-gcc/build/build.sh: GCC and GNU binutils 2.34 with TI\'s changes (GPL-3.0-or-later; their sources at the URLs that script pins, and on request: its dist/LICENSES/SOURCES.md), libgcc and the multiplier\'s libraries (GPL-3.0 with the GCC Runtime Library Exception 3.1), newlib and libgloss with TI\'s changes (their BSD-style licences), TI\'s support files 1.212 for the MSP430G2553 and the MSP430FR2433 (BSD-3-Clause); its driver, the package\'s JavaScript, is Silinx\'s (AGPL-3.0-only).' },
  // a PIC32's C compiler (#11103): not shipped, downloaded once by the local server (server/mips-gcc.js) or the page
  { name: '@silinx/mips-gcc', version: MIPS_GCC.version, ported: true, license: 'GPL-3.0-or-later AND LGPL-3.0-or-later AND BSD-3-Clause AND MIT AND AGPL-3.0-only', url: 'https://github.com/pmnmalo/Silinx/tree/main/packages/silinx-mips-gcc',
    note: 'Not in silinx-<version>.zip: the local server, or the browser edition\'s page, downloads it from npm\'s registry on the first build of a PIC32\'s C program, checks its SHA-512 and keeps it (~/.silinx/mips-gcc/, or the browser\'s Cache Storage). It is the GNU Project\'s GCC 16.2.0 and binutils 2.45, unchanged, compiled to WebAssembly for the PIC32MX by Silinx\'s packages/silinx-mips-gcc/build (GPL-3.0-or-later; their sources at the URLs its sources.sh pins, and on request: its dist/LICENSES/SOURCES.md), with GMP 6.3.0, MPFR 4.2.2 and MPC 1.4.1, unchanged too, in its compiler (LGPL-3.0-or-later); libgcc (GPL-3.0 with the GCC Runtime Library Exception 3.1); picolibc 1.8.12 (BSD-style); Silinx\'s own runtime for the PIC32MX360F512L: its header, linker script and start-up code (MIT); its driver, the package\'s JavaScript, is Silinx\'s (AGPL-3.0-only).' },
  // a PIC24's C compiler (#7813): not shipped, downloaded once by the local server (server/xc16-open.js) or the page
  { name: '@silinx/xc16', version: XC16_OPEN.version, ported: true, license: 'GPL-3.0-or-later AND GPL-2.0-or-later AND MIT AND BSD-3-Clause AND BSD-2-Clause AND AGPL-3.0-only', url: 'https://github.com/pmnmalo/Silinx/tree/main/packages/silinx-xc16',
    note: 'Not in silinx-<version>.zip: the local server, or the browser edition\'s page, downloads it from npm\'s registry on the first build of a PIC24\'s C program, checks its SHA-512 and keeps it (~/.silinx/xc16/, or the browser\'s Cache Storage). It is Microchip\'s MPLAB XC16 v2.10 compiled to WebAssembly from its GPL source by Silinx\'s packages/silinx-xc16/build/build.sh: GCC 4.5.1\'s pic30 back end (GPL-3.0-or-later) and the pic30 binutils (GPL-2.0-or-later), their sources at the URL that script pins and on request (its dist/LICENSES/SOURCES.md), its devices\' database trimmed to the boards\' device (the source archive\'s, with no licence of its own: under its terms); GCC\'s freestanding headers and runtime helpers (the GCC Runtime Library Exception 3.1); picolibc 1.8.12 (BSD-style); Silinx\'s runtime (crt0, linker script, device header, libpic30\'s delays, #pragma config\'s table: MIT); its driver, the package\'s JavaScript, is Silinx\'s (AGPL-3.0-only). No Microchip library.' },
  // a Pico's firmware (#5494): not in the zip, downloaded once by the local server (server/rp2040-firmware.js); published
  // with the browser edition's site's assets (#8581)
  { name: 'micropython', version: 'v1.29.0', ported: true, license: 'MIT', url: 'https://github.com/micropython/micropython',
    note: 'Not in silinx-<version>.zip: the local server downloads its firmware for the Raspberry Pi Pico (RPI_PICO-20260824-v1.29.0.uf2, as micropython.org publishes it) from the release micropython-pico-v1.29.0 of Silinx\'s repository on its first use, checks its SHA-256 and keeps it in ~/.silinx/rp2040/; a System\'s Pico node runs it on rp2040js (core/bench-sim-rp2040.js). The same for its firmware for the Raspberry Pi Pico 2 (RPI_PICO2-20260824-v1.29.0.uf2, #7038), run on silinx-cortexm\'s RP2350 (packages/silinx-cortexm/src/rp2350.js), and for Adafruit\'s CircuitPython for the Pico 2 (adafruit-circuitpython-raspberry_pi_pico2-en_US-11.0.1.uf2, MIT, from downloads.circuitpython.org). The firmware also holds the Pico SDK (BSD-3-Clause) and TinyUSB (MIT), as its LICENSE says. Also not in the zip: Silinx\'s own build of its v1.29.0 webassembly port for an ESP32 node\'s JSPI back end (#5658: scripts/micropython-wasm/, with Silinx\'s module silinx_jspi, AGPL-3.0-only), built by .github/workflows/micropython-wasm.yml and published as the release micropython-wasm-v1.29.0-1 of Silinx\'s repository, which the local server downloads on its first use, checks by its SHA-256 and keeps in ~/.silinx/micropython-jspi/ (server/micropython-jspi.js), and which the browser edition\'s site publishes with its assets (assets/vendor/micropython-jspi/<release>/, #7784). The browser edition\'s site publishes these .uf2s with its assets (assets/vendor/rp2040/<release>/, #8581), as downloaded, with a NOTICE.txt of the licences.' },
  // (or CircuitPython's, #5697: the same way)
  { name: 'circuitpython', version: '11.0.1', ported: true, license: 'MIT', url: 'https://github.com/adafruit/circuitpython',
    note: 'Not in silinx-<version>.zip: the local server downloads its firmware for the Raspberry Pi Pico (adafruit-circuitpython-raspberry_pi_pico-en_US-11.0.1.uf2) from downloads.circuitpython.org on its first use, checks its SHA-256 and keeps it in ~/.silinx/rp2040/; a System\'s Pico node whose firmware is CircuitPython runs it on rp2040js (core/bench-sim-rp2040.js), its program on a CIRCUITPY drive Silinx makes (core/circuitpython-drive.js). The firmware also holds the Pico SDK (BSD-3-Clause) and TinyUSB (MIT). The browser edition\'s site publishes it, and the Pico 2\'s, with its assets (assets/vendor/rp2040/<release>/, #8581).' },
  // a micro:bit's firmware (#6646): not shipped, downloaded once by the local server (server/microbit-firmware.js)
  { name: 'micropython-microbit-v2', version: 'v2.1.2', ported: true, license: 'MIT AND LicenseRef-Nordic-5-Clause', url: 'https://github.com/microbit-foundation/micropython-microbit-v2',
    note: 'Not in silinx-<version>.zip: the local server downloads its firmware for the BBC micro:bit v2 (micropython-microbit-v2.1.2.hex: MicroPython and CODAL, MIT, with Nordic Semiconductor\'s SoftDevice and Master Boot Record, under Nordic\'s 5-Clause licence, for its nRF52833 alone) from GitHub on its first use, checks its SHA-256 and keeps it in ~/.silinx/microbit/; a micro:bit node\'s Build writes its program into its file system, the .hex the micro:bit\'s USB drive takes.' },
  // a micro:bit's built-in sounds (#7098): CODAL's sound expressions, their data copied into core/microbit-sounds.js; its
  // synthesizer's algorithms ported into core/microbit-audio.js (#7187)
  { name: 'codal-microbit-v2', version: 'c849b86', ported: true, license: 'MIT', url: 'https://github.com/lancaster-university/codal-microbit-v2', standalone: true,
    note: 'core/microbit-sounds.js holds the ten built-in sounds (giggle, happy, hello, mysterious, sad, slide, soaring, spring, twinkle, yawn) of its source/SoundExpressions.cpp at commit c849b8688144b44afe82406a21bbf5a374626249, their sound expressions\' strings as they are; core/microbit-audio.js reads them as its SoundExpressions::parseSoundExpression does, and ports, at the same commit, the algorithms of its synthesizer (#7187: source/SoundSynthesizerEffects.cpp\'s interpolations and progressions, Copyright (c) 2020 Lancaster University; source/SoundEmojiSynthesizer.cpp\'s steps\' timing, Copyright (c) 2017 Lancaster University).' },
  // Tiny Tapeout's project template (#11129): nine files copied into core/tiny-tapeout-template.js, for the projects exported
  { name: 'ttsky-verilog-template', version: '9b7c4c5', ported: true, license: 'Apache-2.0', url: 'https://github.com/TinyTapeout/ttsky-verilog-template', standalone: true,
    note: 'core/tiny-tapeout-template.js holds nine of its files as they are at commit 9b7c4c5441c83268b3e53596b471a4e92a3e2ab5 (src/config.json, info.yaml, test/tb.v, test/Makefile, test/requirements.txt, three workflows and its LICENSE; it has no NOTICE file). Export Project (.zip)…\'s Tiny Tapeout (chip) writes them into the project it makes, with this licence\'s text: info.yaml and test/tb.v filled in and marked as changed, src/config.json with the clock\'s period, said in the project\'s README.' },
  // Accellera's UVM library (#8665): not in the zip, downloaded once by the local server (server/uvm-lib.js); published
  // with the browser edition's site's assets
  { name: 'uvm-core', version: '2020.3.1', ported: true, license: 'Apache-2.0', url: 'https://github.com/accellera-official/uvm-core',
    note: 'Not in silinx-<version>.zip: the local server downloads the Accellera Systems Initiative\'s UVM library (IEEE 1800.2-2020, uvm-core 2020.3.1, its tarball from GitHub) on the first use of a test bench that includes uvm_macros.svh or imports uvm_pkg, checks its SHA-256 and keeps it in ~/.silinx/uvm/ (server/uvm-lib.js); its sources are compiled with that test bench, unchanged (uvm_pkg.sv through a file of Silinx\'s that defines UVM_NO_DPI first). The browser edition\'s site publishes the tarball with its assets (assets/vendor/uvm/<release>/), as downloaded. Its LICENSE.txt and NOTICE.txt below, as the Apache License\'s section 4 asks.' },
  { name: 'pico-bootrom-rp2040', version: 'b1', ported: true, license: 'BSD-3-Clause AND GPL-2.0-only', url: 'https://github.com/raspberrypi/pico-bootrom-rp2040',
    note: 'Not in silinx-<version>.zip: the local server downloads the RP2040\'s bootrom (revision B1, as rp2040js\'s demo/bootrom.ts has it at commit f9becba) on its first use, checks its SHA-256 and keeps it in ~/.silinx/rp2040/, to run MicroPython on rp2040js. Its float library, mufplib, is Mark Owen\'s: used under the GPL-2.0 he also gives it, as a separate program the emulator runs, not combined with Silinx\'s code. The browser edition\'s site publishes its bytes with its assets (assets/vendor/rp2040/<release>/, #8581), with a NOTICE.txt of its licences and of where mufplib\'s source is (the repository\'s tag b1), as the GPL-2.0 asks.' },
  // clang and lld in WebAssembly (#5904): not in the zip, downloaded once by the browser editions (web/js/clang-browser.js)
  { name: 'clang-arm', version: '22.1.0-6', ported: true, license: 'Apache-2.0 WITH LLVM-exception AND Apache-2.0 AND ISC AND BSD-3-Clause', url: 'https://github.com/pmnmalo/clang-arm',
    note: 'Not in silinx-<version>.zip: the browser editions (Silinx.html, the Pages site) download the npm package @silinx/clang-arm (LLVM\'s clang, lld and compiler-rt in WebAssembly, the ARM back end only; YoWASP\'s runtime; picolibc) from npm\'s registry on their first Compile PS Program or STM32 build, check its SHA-512 and keep it in the browser; it compiles a Zynq\'s PS program and an STM32\'s (its Thumb multilibs, #7037). Its licences: LLVM\'s, YoWASP\'s and those of its THIRD-PARTY-NOTICES (the runtime\'s, picolibc\'s).' },
  // (the RISC-V's, an ESP32-C3's C programs, #9232)
  { name: 'clang-riscv', version: '22.1.0-1', ported: true, license: 'Apache-2.0 WITH LLVM-exception AND Apache-2.0 AND ISC AND BSD-3-Clause AND BSD-2-Clause AND MIT', url: 'https://github.com/pmnmalo/clang-riscv',
    note: 'Not in silinx-<version>.zip: the local server and the browser editions (Silinx.html, the Pages site) download the npm package @silinx/clang-riscv (LLVM\'s clang, lld and compiler-rt in WebAssembly, the RISC-V back end only; YoWASP\'s runtime; picolibc) from npm\'s registry on the first build of an ESP32-C3\'s C program, check its SHA-512 and keep it. Its licences: LLVM\'s, YoWASP\'s and those of its THIRD-PARTY-NOTICES (the runtime\'s, picolibc\'s).' },
];
// The ported versions followed by the monthly Pins workflow (scripts/check-pins.mjs, #5649): `pin`, a commit or a tag of
// its repository (light8080's commit is the design corpus's, the SparkFun libraries' tag the KiCad catalogue's)
export const PINNED = PORTED.filter(c => c.pin).map(c => ({ kind: c.pin, name: `ported: ${c.name}`, repo: c.url.replace('https://github.com/', ''), [c.pin]: c.version,
  update: `its port (${c.fpga ? 'packages/silinx-fpga, ' : ''}the files its note names) compared with the new upstream and brought up to date, its version here, \`node scripts/third-party.mjs\``
    + (c.name === 'apicula' ? '; the chip databases are YoWASP\'s apycula package\'s (test/fixtures/gowin-pack/apicula-*.json made again)' : '') }));
const portedText = c => ({ ...c, source: null, text: fs.readFileSync(path.join(root, 'scripts', 'licences', `${c.name.replace('/', '__')}.txt`), 'utf8').replace(/\r\n/g, '\n').trim() });

function build() {
  const ported = PORTED.map(portedText);
  const comps = [...productionDeps().map(describe), ...ported].sort((a, b) => a.name.localeCompare(b.name));
  const own = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const md = [
    '# Third-party notices',
    '',
    `Silinx (Copyright 2026 Pedro Maló, ${own.license}) includes the open-source components listed`,
    'below. The app (silinx-<version>.zip) ships all of them but the ones it downloads on their first use;',
    'the single-file Silinx.html embeds the ones marked *standalone*. Each one keeps its own licence,',
    'reproduced in full here.',
    'This file is generated by `node scripts/third-party.mjs` from the installed dependencies.',
    '',
    '| Component | Version | Licence | In Silinx.html | Project |',
    '|---|---|---|---|---|',
    ...comps.map(c => `| ${c.name} | ${c.version} | ${c.license} | ${c.standalone ? 'standalone' : ''} | ${c.url} |`),
    '',
    ...comps.filter(c => c.source).map(c => c.source),
    '',
    ...comps.flatMap(c => [`## ${c.name} ${c.version} — ${c.license}`, '', c.url, '', '```text', c.text || `(no licence file in the package; licence: ${c.license})`, '```', '', ...(c.note ? [c.note, ''] : [])]),
  ].join('\n');
  const js = [
    '// Silinx - open-source components shipped with Silinx (shown in Help ▸ About).',
    '// Generated by scripts/third-party.mjs from the production dependencies: do not edit.',
    `export const THIRD_PARTY = ${JSON.stringify(comps.map(({ name, version, license, url, standalone, ported, downloaded }) => ({ name, version, license, url, standalone, ...(ported ? { ported } : {}), ...(downloaded ? { downloaded } : {}) })), null, 2)};`,
    '',
  ].join('\n');
  return { md, js, comps, fpga: buildFpga() };
}

// silinx-fpga's (#1681): the components its npm package installs, with their licence texts
function buildFpga() {
  const comps = [...productionDeps('silinx-fpga').map(describe), ...PORTED.filter(c => c.fpga).map(portedText)].sort((a, b) => a.name.localeCompare(b.name));
  const own = JSON.parse(fs.readFileSync(path.join(root, 'packages', 'silinx-fpga', 'package.json'), 'utf8'));
  return [
    '# Third-party notices',
    '',
    `silinx-fpga (Copyright 2026 Pedro Maló, ${own.license}) depends on the open-source components listed below,`,
    'which npm installs with it, and includes the ported ones (their code or data in its own files). Each one keeps its own licence, reproduced in full here. This file is generated by',
    '`node scripts/third-party.mjs` (in the Silinx repository) from the installed dependencies.',
    '',
    '| Component | Version | Licence | Project |',
    '|---|---|---|---|',
    ...comps.map(c => `| ${c.name} | ${c.version} | ${c.license} | ${c.url} |`),
    '',
    ...comps.flatMap(c => [`## ${c.name} ${c.version} — ${c.license}`, '', c.url, '', '```text', c.text || `(no licence file in the package; licence: ${c.license})`, '```', '', ...(c.note ? [c.note, ''] : [])]),
  ].join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { md, js, comps, fpga } = build();
  const files = [[path.join(root, 'THIRD-PARTY-NOTICES.md'), md], [path.join(root, 'core/third-party.js'), js],
    [path.join(root, 'packages/silinx-fpga/THIRD-PARTY-NOTICES.md'), fpga]];
  if (process.argv.includes('--check')) {
    const stale = files.filter(([f, t]) => { try { return fs.readFileSync(f, 'utf8') !== t; } catch { return true; } }).map(([f]) => path.relative(root, f));
    if (stale.length) { console.error(`out of date: ${stale.join(', ')} — run: node scripts/third-party.mjs`); process.exit(1); }
    console.log(`third-party notices up to date (${comps.length} components)`);
  } else {
    for (const [f, t] of files) fs.writeFileSync(f, t);
    console.log(`wrote THIRD-PARTY-NOTICES.md, core/third-party.js and packages/silinx-fpga/THIRD-PARTY-NOTICES.md (${comps.length} components)`);
  }
}
