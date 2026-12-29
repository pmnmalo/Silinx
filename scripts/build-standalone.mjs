// Builds dist/Silinx.html: the whole Project Navigator in one self-contained HTML file
// (no server). Projects live in the browser's localStorage; the examples are embedded.
//   node scripts/build-standalone.mjs [--site <dir>] [--assets-url <site URL>]
//   node scripts/build-standalone.mjs --assets-only <assets dir>
// --site also writes the GitHub Pages site (.github/workflows/pages.yml): the page as index.html and
// Silinx.html, index.html's web app manifest and service worker (scripts/pwa.mjs, #1051), and assets/ with what the Silinx toolchain fetches in the browser
// (web/js/open-flow-browser.js): the device descriptions (packages/silinx-fpga/devices), the bit database
// (packages/silinx-fpga/bitdb) and Yosys in WebAssembly (node_modules/@yowasp/yosys/gen).
// The assets are versioned (#487): assets/<version>/ (a development build: assets/dev-<commit>/) holds
// the device descriptions and the bit database, assets/vendor/yowasp-yosys/<its version>/ Yosys (the
// versions with the same Yosys share it); the page knows its folder, and the single file the site it
// fetches them from (--assets-url, default the published site; dev/ for a development build), so a
// downloaded Silinx.html keeps the assets it was built with. --assets-only writes this version's
// assets alone into an assets folder (the Pages build keeps the last releases' assets with it).
// The page carries a Content-Security-Policy (server/csp.js) with the hashes of its inline scripts.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInfo, devChanges } from './build-info.mjs';
import { VERSION, versionLabel } from '../core/version.js';
import { THIRD_PARTY } from '../core/third-party.js';
import { contentSecurityPolicy, inlineScriptHashes, inlineStyleHashes, withMetaCsp, relaySources, siteSource, WORKERS_SOURCES } from '../server/csp.js';
import { withManifestLink, writePwa } from './pwa.mjs';
import { relayList } from '../core/collab-link.js';
import { MICROPYTHON_JSPI_FILES, MICROPYTHON_JSPI_RELEASE } from '../core/micropython-jspi.js';
import { RP2040_FILES, RP2350_FILES, RP2040_FIRMWARE_RELEASE, rp2040Notice, RP2040_NOTICE_SECTIONS } from '../core/rp2040-firmware.js';
import { UVM_RELEASE, UVM_TARBALL } from '../core/uvm-lib.js';
import { inlineScripts, safeJs, safeText } from './inline-scripts.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist', 'Silinx.html');
const rd = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };

// the version label: the release's commit, or the development commit built (core/version.js BUILD)
const BUILD = buildInfo(ROOT, VERSION);
// ---- the assets' layout (web/js/open-flow-browser.js LAYOUT)
const YOSYS_VERSION = JSON.parse(rd('node_modules/@yowasp/yosys/package.json')).version;
// nextpnr in WebAssembly (the nextpnr engine, #2136): its bundle and, beside it in ../chipdb, each device's chip database
const NEXTPNR_VERSION = JSON.parse(rd('node_modules/@silinx/nextpnr-himbaechel-spartan3e/package.json')).version;
// (the Spartan-6's, nextpnr-himbaechel-spartan6, in a folder of its own: #2288)
const NEXTPNR_S6_VERSION = JSON.parse(rd('node_modules/@silinx/nextpnr-himbaechel-spartan6/package.json')).version;
// (MicroPython's WebAssembly port, an ESP32's Worker + Atomics back end's engine: #8559)
const MICROPYTHON_WASM_VERSION = JSON.parse(rd('node_modules/@micropython/micropython-webassembly-pyscript/package.json')).version;
// (the 7-series', nextpnr-himbaechel-xc7, the same way: #3143)
const NEXTPNR_XC7_VERSION = JSON.parse(rd('node_modules/@silinx/nextpnr-himbaechel-xc7/package.json')).version;
// the 7-series' parts with a bit database (Project X-Ray's, bitdb/xc7/<part>.json.gz): those the browser edition implements
const XC7_PARTS = fs.readdirSync(path.join(ROOT, 'packages/silinx-fpga/bitdb/xc7')).filter(f => f.endsWith('.json.gz')).map(f => f.slice(0, -8)).sort();
// ELK, which the site's page loads at its first use (web/js/elk.js, #9577)
const ELK_VERSION = JSON.parse(rd('node_modules/elkjs/package.json')).version;
const PUBLISHED = 'https://pmnmalo.github.io/Silinx/';
const LAYOUT = {
  dir: BUILD ? `dev-${BUILD.commit}/` : `${VERSION}/`,
  yosys: `../vendor/yowasp-yosys/${YOSYS_VERSION}/gen/bundle.js`,
  nextpnr: `../vendor/nextpnr-spartan/${NEXTPNR_VERSION}/gen/bundle.js`,
  nextpnrS6: `../vendor/nextpnr-spartan6/${NEXTPNR_S6_VERSION}/gen/bundle.js`,
  nextpnrXc7: `../vendor/nextpnr-xc7/${NEXTPNR_XC7_VERSION}/gen/bundle.js`,
  xc7Parts: XC7_PARTS,
  // (the iCE40's: not published, from npm's registry on its first run, at package-lock.json's version and SHA-512, #2444)
  nextpnrIce40Package: (({ resolved: url, integrity }) => ({ url, integrity }))(JSON.parse(rd('package-lock.json')).packages['node_modules/@yowasp/nextpnr-ice40']),
  // (the ECP5's the same way, #2302)
  nextpnrEcp5Package: (({ resolved: url, integrity }) => ({ url, integrity }))(JSON.parse(rd('package-lock.json')).packages['node_modules/@yowasp/nextpnr-ecp5']),
  // (the Gowin's, #2303)
  nextpnrGowinPackage: (({ resolved: url, integrity }) => ({ url, integrity }))(JSON.parse(rd('package-lock.json')).packages['node_modules/@yowasp/nextpnr-himbaechel-gowin']),
  // (the GateMate's, #2431)
  nextpnrGatematePackage: (({ resolved: url, integrity }) => ({ url, integrity }))(JSON.parse(rd('package-lock.json')).packages['node_modules/@yowasp/nextpnr-himbaechel-gatemate']),
  // (the MachXO2's and MachXO3's, #6184)
  nextpnrMachxo2Package: (({ resolved: url, integrity }) => ({ url, integrity }))(JSON.parse(rd('package-lock.json')).packages['node_modules/@yowasp/nextpnr-machxo2']),
  // (the CrossLink-NX's and Certus-NX's, #9212)
  nextpnrNexusPackage: (({ resolved: url, integrity }) => ({ url, integrity }))(JSON.parse(rd('package-lock.json')).packages['node_modules/@yowasp/nextpnr-nexus']),
  nextpnrMistralPackage: (({ resolved: url, integrity }) => ({ url, integrity }))(JSON.parse(rd('package-lock.json')).packages['node_modules/@silinx/nextpnr-mistral']),
  // (clang and lld for a Zynq's PS program, #5904: the same way)
  clangArmPackage: (({ resolved: url, integrity }) => ({ url, integrity }))(JSON.parse(rd('package-lock.json')).packages['node_modules/@silinx/clang-arm']),
  // (and for an ESP32-C3's C, #9232)
  clangRiscvPackage: (({ resolved: url, integrity }) => ({ url, integrity }))(JSON.parse(rd('package-lock.json')).packages['node_modules/@silinx/clang-riscv']),
  // (Silinx's MicroPython build for an ESP32 node's JSPI back end, #7784: core/micropython-jspi.js micropythonJspiBase)
  micropythonJspi: `vendor/micropython-jspi/${MICROPYTHON_JSPI_RELEASE}/`,
  // (MicroPython's WebAssembly port, its settrace build, for an ESP32 node's Worker + Atomics back end, #8559:
  // core/bench-sim-esp32.js, core/worker-assets.js assetBase)
  micropythonWasm: `vendor/micropython-wasm/${MICROPYTHON_WASM_VERSION}/`,
  // (a Raspberry Pi Pico's and a Pico 2's firmware and the RP2040's bootrom, #8581: core/rp2040-firmware.js,
  // core/bench-sim-rp2040.js, core/worker-assets.js assetBase)
  rp2040: `vendor/rp2040/${RP2040_FIRMWARE_RELEASE}/`,
  // (Accellera's UVM library, #8665: core/uvm-lib.js)
  uvm: `vendor/uvm/${UVM_RELEASE}/`,
  // (ELK, #9577: web/js/elk.js, core/worker-assets.js assetBase)
  elk: `vendor/elk/${ELK_VERSION}/`,
  site: new URL(arg('--assets-url') || (BUILD ? `${PUBLISHED}dev/` : PUBLISHED)).href,
};
// the assets this version publishes (writeAssets): their folder under assets/, where they come from, which files
const ASSET_DIRS = [
  [`${LAYOUT.dir}devices`, 'packages/silinx-fpga/devices', f => f.endsWith('.json.gz')],
  [`${LAYOUT.dir}bitdb`, 'packages/silinx-fpga/bitdb', f => f.endsWith('.json')],
  // (the Spartan-6's, a folder of their own: fpga/s6/bitdb.js fetchBitDbS6, #2103)
  [`${LAYOUT.dir}bitdb/s6`, 'packages/silinx-fpga/bitdb/s6', f => f.endsWith('.json')],
  // (the 7-series', gzipped: the worker's fetch gunzips them, #3143)
  [`${LAYOUT.dir}bitdb/xc7`, 'packages/silinx-fpga/bitdb/xc7', f => f.endsWith('.json.gz')],
  [`vendor/yowasp-yosys/${YOSYS_VERSION}/gen`, 'node_modules/@yowasp/yosys/gen', () => true],
  [`vendor/nextpnr-spartan/${NEXTPNR_VERSION}/gen`, 'node_modules/@silinx/nextpnr-himbaechel-spartan3e/gen', () => true],
  [`vendor/nextpnr-spartan/${NEXTPNR_VERSION}/chipdb`, 'node_modules/@silinx/nextpnr-himbaechel-spartan3e/chipdb', f => f.endsWith('.bin.gz')],
  [`vendor/nextpnr-spartan6/${NEXTPNR_S6_VERSION}/gen`, 'node_modules/@silinx/nextpnr-himbaechel-spartan6/gen', () => true],
  [`vendor/nextpnr-spartan6/${NEXTPNR_S6_VERSION}/chipdb`, 'node_modules/@silinx/nextpnr-himbaechel-spartan6/chipdb', f => f.endsWith('.bin.gz')],
  [`vendor/nextpnr-xc7/${NEXTPNR_XC7_VERSION}/gen`, 'node_modules/@silinx/nextpnr-himbaechel-xc7/gen', () => true],
  [`vendor/nextpnr-xc7/${NEXTPNR_XC7_VERSION}/chipdb`, 'node_modules/@silinx/nextpnr-himbaechel-xc7/chipdb', f => f.endsWith('.bin.gz')],
  [`vendor/elk/${ELK_VERSION}`, 'node_modules/elkjs/lib', f => f === 'elk.bundled.js'],
  [`vendor/micropython-wasm/${MICROPYTHON_WASM_VERSION}`, 'node_modules/@micropython/micropython-webassembly-pyscript', f => ['micropython.mjs', 'micropython-settrace.wasm', 'package.json'].includes(f)],
];
// each one's SHA-256 by its path under assets/, checked by the browser's cache before it keeps or uses a copy (#1237), and its
// size (the first Implement says what it downloads and how far it is, #4628)
LAYOUT.integrity = {};
LAYOUT.sizes = {};
for (const [dir, from, filter] of ASSET_DIRS) {
  for (const f of fs.readdirSync(path.join(ROOT, from)).sort()) {
    const src = path.join(ROOT, from, f);
    if (!fs.statSync(src).isFile() || !filter(f)) continue;
    LAYOUT.integrity[`${dir}/${f}`] = `sha256-${crypto.createHash('sha256').update(fs.readFileSync(src)).digest('base64')}`;
    LAYOUT.sizes[`${dir}/${f}`] = fs.statSync(src).size;
  }
}
const copyDir = (from, to, filter = () => true) => {
  fs.mkdirSync(to, { recursive: true });
  let n = 0, bytes = 0;
  for (const f of fs.readdirSync(from)) {
    const src = path.join(from, f);
    if (!fs.statSync(src).isFile() || !filter(f)) continue;
    fs.copyFileSync(src, path.join(to, f));
    n++; bytes += fs.statSync(src).size;
  }
  return { n, bytes };
};
/** This version's assets in the folder `assets` (a site's assets/), as LAYOUT names them. */
function writeAssets(assets) {
  const yosys = path.join(assets, 'vendor/yowasp-yosys', YOSYS_VERSION);
  const parts = ASSET_DIRS.map(([dir, from, filter]) => [dir, copyDir(path.join(ROOT, from), path.join(assets, dir), filter)]);
  // the licence of the WebAssembly Yosys published with the site (ISC; THIRD-PARTY-NOTICES.md)
  for (const f of ['LICENSE.txt', 'LICENSE', 'package.json']) {
    const src = path.join(ROOT, 'node_modules/@yowasp/yosys', f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(yosys, f));
  }
  // (nextpnr's: its package.json, with its licence's terms)
  fs.copyFileSync(path.join(ROOT, 'node_modules/@silinx/nextpnr-himbaechel-spartan3e/package.json'), path.join(assets, 'vendor/nextpnr-spartan', NEXTPNR_VERSION, 'package.json'));
  fs.copyFileSync(path.join(ROOT, 'node_modules/@silinx/nextpnr-himbaechel-spartan6/package.json'), path.join(assets, 'vendor/nextpnr-spartan6', NEXTPNR_S6_VERSION, 'package.json'));
  fs.copyFileSync(path.join(ROOT, 'node_modules/@silinx/nextpnr-himbaechel-xc7/package.json'), path.join(assets, 'vendor/nextpnr-xc7', NEXTPNR_XC7_VERSION, 'package.json'));
  // (ELK's licence)
  fs.copyFileSync(path.join(ROOT, 'node_modules/elkjs/LICENSE.md'), path.join(assets, LAYOUT.elk, 'LICENSE.md'));
  for (const [k, { n, bytes }] of parts) console.log(`  assets/${k}: ${n} file(s), ${(bytes / 1024 / 1024).toFixed(1)} MB`);
}
/** Silinx's MicroPython build for an ESP32 node's JSPI back end in `assets` (#7784): not in node_modules, the files the
 *  local server keeps (server/micropython-jspi.js: downloaded from its release once, checked by their SHA-256). */
async function writeMicropythonJspi(assets) {
  const { micropythonJspiPath } = await import('../server/micropython-jspi.js');
  const to = path.join(assets, LAYOUT.micropythonJspi);
  fs.mkdirSync(to, { recursive: true });
  let bytes = 0;
  for (const { file } of MICROPYTHON_JSPI_FILES) {
    const from = await micropythonJspiPath(file);
    fs.copyFileSync(from, path.join(to, file));
    bytes += fs.statSync(from).size;
  }
  console.log(`  assets/${LAYOUT.micropythonJspi}: ${MICROPYTHON_JSPI_FILES.length} file(s), ${(bytes / 1024 / 1024).toFixed(1)} MB`);
}
/** A Raspberry Pi Pico's and a Pico 2's firmware and the RP2040's bootrom in `assets` (#8581): not in node_modules, the
 *  files the local server keeps (server/rp2040-firmware.js: downloaded from their pinned addresses once, checked by their
 *  SHA-256; the bootrom's bytes made of its words), with a NOTICE.txt of their licences (THIRD-PARTY-NOTICES.md's). */
async function writeRp2040(assets) {
  const { rp2040Path } = await import('../server/rp2040-firmware.js');
  const to = path.join(assets, LAYOUT.rp2040), files = [...RP2040_FILES, ...RP2350_FILES];
  fs.mkdirSync(to, { recursive: true });
  let bytes = 0;
  for (const { file } of files) {
    const from = await rp2040Path(file);
    fs.copyFileSync(from, path.join(to, file));
    bytes += fs.statSync(from).size;
  }
  const notices = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  const sections = new Map([...notices.matchAll(/^## (\S+) (\S+) [^\n]*\n[\s\S]*?\n```\n/gm)].map(m => [`${m[1]} ${m[2]}`, m[0]]));
  const licences = RP2040_NOTICE_SECTIONS.map(k => sections.get(k));
  if (licences.some(t => !t)) throw new Error(`THIRD-PARTY-NOTICES.md: no section ${RP2040_NOTICE_SECTIONS.filter((k, i) => !licences[i]).join(', ')} (run node scripts/third-party.mjs)`);
  fs.writeFileSync(path.join(to, 'NOTICE.txt'), rp2040Notice(files, licences.join('\n')));
  console.log(`  assets/${LAYOUT.rp2040}: ${files.length} file(s), ${(bytes / 1024 / 1024).toFixed(1)} MB`);
}
/** Accellera's UVM library's tarball in `assets` (#8665): the one the local server keeps (server/uvm-lib.js: downloaded from
 *  its pinned address once, checked by its SHA-256), as downloaded; its licence and NOTICE are THIRD-PARTY-NOTICES.md's. */
async function writeUvm(assets) {
  const { uvmTarballPath } = await import('../server/uvm-lib.js');
  const to = path.join(assets, LAYOUT.uvm), from = await uvmTarballPath();
  fs.mkdirSync(to, { recursive: true });
  fs.copyFileSync(from, path.join(to, UVM_TARBALL.file));
  console.log(`  assets/${LAYOUT.uvm}: 1 file, ${(fs.statSync(from).size / 1024 / 1024).toFixed(1)} MB`);
}
if (arg('--assets-only')) {
  writeAssets(path.resolve(arg('--assets-only')));
  await writeMicropythonJspi(path.resolve(arg('--assets-only')));
  await writeRp2040(path.resolve(arg('--assets-only')));
  await writeUvm(path.resolve(arg('--assets-only')));
  process.exit(0);
}
const esbuild = await import('esbuild');

// ---- embedded examples
function readTree(dir, base = '') {
  const out = {};
  for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    // hidden files (a Mac's .DS_Store) are not part of a project: the server skips them too
  if (e.name.startsWith('.')) continue;
  const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) Object.assign(out, readTree(dir, rel));
    else if (rel !== 'silinx.json') out[rel] = fs.readFileSync(path.join(dir, rel), 'utf8');
  }
  return out;
}
// the projects of a folder of templates: the examples, the test designs (#1746)
function templates(folder) {
  const out = {};
  for (const e of fs.readdirSync(path.join(ROOT, folder), { withFileTypes: true })) {
    const dir = path.join(ROOT, folder, e.name);
    if (!e.isDirectory() || !fs.existsSync(path.join(dir, 'silinx.json'))) continue;
    out[e.name] = { json: JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), files: readTree(dir) };
  }
  return out;
}
const examples = templates('examples');

// ---- bundle the app with the local (server-less) API
const plugin = {
  name: 'silinx-standalone',
  setup(b) {
    // (its real path, as esbuild resolves a relative import's: a module imported both ways is one module, never two
    // copies, whose state would split, the Trusted Types policy made twice, #7168, when the checkout's folders are links)
    b.onResolve({ filter: /^\/(core|packages)\// }, a => ({ path: fs.realpathSync(path.join(ROOT, a.path)) }));
    // (an npm package's file by the path the server serves it at: the System's worker's avr8js, #4701)
    b.onResolve({ filter: /^\/vendor\/npm\// }, a => ({ path: path.join(ROOT, 'node_modules', a.path.slice('/vendor/npm/'.length)) }));
    // (CodeMirror's style sheets constructed, not <style> elements, #6926: web/index.html's import map's scope)
    b.onResolve({ filter: /^style-mod$/ }, a => (a.importer.includes(`${path.sep}@codemirror${path.sep}view${path.sep}`) ? { path: path.join(ROOT, 'web/js/style-mod-adopted.js') } : undefined));
    b.onResolve({ filter: /^\.\/api\.js$/ }, a => (a.importer.includes(`${path.sep}web${path.sep}js${path.sep}`) ? { path: path.join(ROOT, 'web/js/api-local.js') } : undefined));
    b.onResolve({ filter: /^silinx-examples$/ }, a => ({ path: a.path, namespace: 'virtual' }));
    b.onLoad({ filter: /.*/, namespace: 'virtual' }, a => ({ contents: `export default ${JSON.stringify(examples)};`, loader: 'js' }));
  },
};
// a development build's changes since the last release, its Development menu (#707): a release has none
if (BUILD) Object.assign(BUILD, await devChanges(ROOT));
console.log(`Version: ${VERSION}${BUILD ? ` (development build dev:${BUILD.commit}, ${BUILD.changes.length} change(s) since ${BUILD.since})` : ''}`);
// the relays the edition's shared projects may go through (#3227): set when it is built, none by default; in its
// Content-Security-Policy and its page's list (web/js/api-local.js collabRelays)
const SITE_RELAYS = relayList(process.env.SILINX_SITE_RELAYS, 'SILINX_SITE_RELAYS');
const define = { __SILINX_BUILD__: JSON.stringify(BUILD), __SILINX_SITE_RELAYS__: JSON.stringify(SITE_RELAYS) };
const res = await esbuild.build({
  entryPoints: [path.join(ROOT, 'web/js/app.js')],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', plugins: [plugin], logLevel: 'warning', define,
});
const appJs = res.outputFiles[0].text;
// the workers' bundles run as classic scripts (below), where `import.meta` is a syntax error that stops the whole worker
// (#7963): a compiler package's driver names it on Node only (createRequire(import.meta.url), never run in a page), so
// it is given the worker's own address
const workerDefine = { ...define, 'import.meta.url': 'self.location.href' };
// the Silinx toolchain's Web Worker (web/js/open-flow-worker.js), embedded as text: the page starts
// it from a Blob (a single file has no other file to load it from) as a classic worker, which a page
// opened from file:// can start and a module worker is not (#512): the bundle has no imports
const workerRes = await esbuild.build({
  entryPoints: [path.join(ROOT, 'web/js/open-flow-worker.js')],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', plugins: [plugin], logLevel: 'warning', platform: 'browser', define: workerDefine,
});
const workerJs = workerRes.outputFiles[0].text;
// the check of an HDL file as one types (web/js/hdl-check-worker.js, #4773), embedded the same way
const hdlWorkerRes = await esbuild.build({
  entryPoints: [path.join(ROOT, 'web/js/hdl-check-worker.js')],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', plugins: [plugin], logLevel: 'warning', platform: 'browser', define: workerDefine,
});
const hdlWorkerJs = hdlWorkerRes.outputFiles[0].text;
// the Workers a System's run starts, embedded in its own (its Blob's address resolves no path, #8559): an ESP32's
// MicroPython (web/js/esp32-worker.js) and a Zynq PS's program (web/js/zynq-ps-worker.js)
const workerText = async (file) => (await esbuild.build({
  entryPoints: [path.join(ROOT, file)],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', plugins: [plugin], logLevel: 'warning', platform: 'browser', define: workerDefine,
})).outputFiles[0].text;
const benchWorkers = `self.SILINX_ESP32_WORKER_SRC = ${JSON.stringify(await workerText('web/js/esp32-worker.js'))};\n`
  + `self.SILINX_ZYNQ_PS_WORKER_SRC = ${JSON.stringify(await workerText('web/js/zynq-ps-worker.js'))};\n`;
// a System's run (web/js/bench-worker.js, #4701), embedded the same way, with its Workers'
const sysWorkerJs = benchWorkers + await workerText('web/js/bench-worker.js');
// an Arduino sketch's build (web/js/avr-gcc-worker.js, #5934: Arduino's avr-gcc in WebAssembly), embedded the same way
const avrGccWorkerRes = await esbuild.build({
  entryPoints: [path.join(ROOT, 'web/js/avr-gcc-worker.js')],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', plugins: [plugin], logLevel: 'warning', platform: 'browser', define: workerDefine,
});
const avrGccWorkerJs = avrGccWorkerRes.outputFiles[0].text;
// an MSP430 LaunchPad's build (web/js/msp430-gcc-worker.js, #6648: TI's msp430-elf-gcc in WebAssembly), embedded the same way
const msp430GccWorkerRes = await esbuild.build({
  entryPoints: [path.join(ROOT, 'web/js/msp430-gcc-worker.js')],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', plugins: [plugin], logLevel: 'warning', platform: 'browser', define: workerDefine,
});
const msp430GccWorkerJs = msp430GccWorkerRes.outputFiles[0].text;
// a PIC32's C build (web/js/mips-gcc-worker.js, #11103: GNU GCC in WebAssembly), embedded the same way
const mipsGccWorkerRes = await esbuild.build({
  entryPoints: [path.join(ROOT, 'web/js/mips-gcc-worker.js')],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', plugins: [plugin], logLevel: 'warning', platform: 'browser', define: workerDefine,
});
const mipsGccWorkerJs = mipsGccWorkerRes.outputFiles[0].text;
// a PIC24's C build (web/js/xc16-worker.js, #7813: Silinx's XC16, Microchip's XC16 in WebAssembly), embedded the same way
const xc16WorkerRes = await esbuild.build({
  entryPoints: [path.join(ROOT, 'web/js/xc16-worker.js')],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', plugins: [plugin], logLevel: 'warning', platform: 'browser', define: workerDefine,
});
const xc16WorkerJs = xc16WorkerRes.outputFiles[0].text;

// ---- inline everything into index.html
let html = rd('web/index.html');
const safeCss = css => css.replace(/<\/style/gi, '<\\/style');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {
  const file = `web${href}`;
  return fs.existsSync(path.join(ROOT, file)) ? `<style>${safeCss(rd(file))}</style>` : '';
});
// (the app's module, replaced by its bundle below)
const APP_TAG = '<script type="module" src="/js/app.js"></script>';
html = inlineScripts(html, src => `<script>${safeJs(rd(`web${src}`))}</script>`, { keep: [APP_TAG] });
// (ELK, which the page loads at its first use, web/js/elk.js, inlined in the single file, which has no server to ask; the
// site's page is the same without it, and loads it from its assets, #9577)
if (!html.includes(APP_TAG)) throw new Error(`web/index.html: no ${APP_TAG}`);
const ELK_TAG = `<script>${safeJs(rd('node_modules/elkjs/lib/elk.bundled.js'))}</script>\n`;
html = html.replace(APP_TAG, () => `${ELK_TAG}${APP_TAG}`);
// the editor's modules are in the bundle (esbuild resolves them in node_modules): no import map
html = html.replace(/<!-- the editor \(CodeMirror 6[\s\S]*?<script type="importmap">[\s\S]*?<\/script>\n/, '');
if (html.includes('importmap')) throw new Error('web/index.html: the import map was not removed');
// replacer functions: the inserted code may contain `$'`, `$&`… which a replacement string would expand
html = html.replace(APP_TAG,
  () => `<script>window.SILINX_STANDALONE = true;\nwindow.SILINX_ASSET_LAYOUT = ${safeJs(JSON.stringify(LAYOUT))};\nwindow.SILINX_FLOW_WORKER_SRC = ${safeJs(JSON.stringify(workerJs))};\nwindow.SILINX_HDL_WORKER_SRC = ${safeJs(JSON.stringify(hdlWorkerJs))};\nwindow.SILINX_SYSTEM_WORKER_SRC = ${safeJs(JSON.stringify(sysWorkerJs))};\nwindow.SILINX_AVRGCC_WORKER_SRC = ${safeJs(JSON.stringify(avrGccWorkerJs))};\nwindow.SILINX_MSP430GCC_WORKER_SRC = ${safeJs(JSON.stringify(msp430GccWorkerJs))};\nwindow.SILINX_MIPSGCC_WORKER_SRC = ${safeJs(JSON.stringify(mipsGccWorkerJs))};\nwindow.SILINX_XC16_WORKER_SRC = ${safeJs(JSON.stringify(xc16WorkerJs))};</script>\n<script type="module">${safeJs(appJs)}</script>`);
const TITLE = '<title>Silinx</title>';
if (!html.includes(TITLE)) throw new Error(`web/index.html: no ${TITLE} to mark (standalone)`);
html = html.replace(TITLE, () => '<title>Silinx (standalone)</title>');
if (!html.includes(safeJs(appJs))) throw new Error('the app bundle was not inserted verbatim into the page');
// copyright and the licences of the components embedded in this single file (NOTICE + their texts
// from THIRD-PARTY-NOTICES.md), kept in the page as plain text
{
  const notices = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  // (the npm components marked standalone: the editor's modules and elkjs)
  const embedded = THIRD_PARTY.filter(c => c.standalone && !c.ported);
  const sections = new Map([...notices.matchAll(/^## (\S+) (\S+) [^\n]*\n[\s\S]*?\n```\n/gm)].map(m => [`${m[1]} ${m[2]}`, m[0]]));
  const parts = embedded.map(c => sections.get(`${c.name} ${c.version}`));
  if (!embedded.length || parts.some(p => !p)) throw new Error('THIRD-PARTY-NOTICES.md: the sections of the embedded components were not found (run node scripts/third-party.mjs)');
  const text = `${fs.readFileSync(path.join(ROOT, 'NOTICE'), 'utf8')}\n${fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8')}\n# Embedded components\n\n${parts.join('\n')}`;
  html = html.replace('</head>', () => `<script type="text/plain" id="silinx-notices">\n${safeText(text)}\n</script>\n</head>`);
}
// the Content-Security-Policy (#487), last: the hashes of the page's inline scripts as they are; the
// single file also loads Yosys from the assets' site and fetches the assets from it; the site's page, without ELK, has its own
let siteHtml = html.replace(ELK_TAG, () => '');
if (siteHtml.length !== html.length - ELK_TAG.length) throw new Error('ELK was not left out of the site\'s page');
{
  // (the assets' site's folder, never its whole origin: other GitHub Pages sites of the account share it)
  const site = siteSource(LAYOUT.site, PUBLISHED);
  // (the workers started from Blobs run under the page's policy: 'unsafe-eval' for the compiled simulator's, #4741;
  // *.workers.dev: the Cloudflare relay the user sets at run time, which a policy written now cannot name)
  // (the GitHub sign-in's relay, when the edition has one: web/js/github-app.js, #3196; Cloudflare Workers' relays of a
  // shared project, #4543)
  const { GITHUB_DEVICE_RELAY, relayOrigin } = await import('../web/js/github-app.js');
  const relay = relayOrigin(GITHUB_DEVICE_RELAY);
  const withPolicy = page => withMetaCsp(page, contentSecurityPolicy({ hashes: inlineScriptHashes(page), styles: inlineStyleHashes(page), scripts: [site], connect: [site, ...(relay ? [relay] : []), ...relaySources(SITE_RELAYS), ...WORKERS_SOURCES], meta: true, evalInWorkers: true }));
  html = withPolicy(html);
  siteHtml = withPolicy(siteHtml);
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html);
console.log(`wrote ${path.relative(ROOT, OUT)} (${(html.length / 1024 / 1024).toFixed(2)} MB)`);

// ---- the site (GitHub Pages): the page and its assets
const siteArg = process.argv.indexOf('--site');
if (siteArg > 0) {
  const site = path.resolve(process.argv[siteArg + 1] || 'site');
  fs.rmSync(site, { recursive: true, force: true });
  fs.mkdirSync(site, { recursive: true });
  // the page opened on the site, installable as an app (#1051); Silinx.html, the file people download, is not
  fs.writeFileSync(path.join(site, 'index.html'), withManifestLink(siteHtml));
  fs.writeFileSync(path.join(site, 'Silinx.html'), html);
  await writePwa(site, { esbuild, label: versionLabel(BUILD, VERSION), dev: !!BUILD, elk: `assets/${LAYOUT.elk}elk.bundled.js` });
  // what this site serves (its page's version and build): on the site, Check for Updates compares the
  // page open with it, not with GitHub's latest release (published minutes before the site is rebuilt)
  fs.writeFileSync(path.join(site, 'version.json'), `${JSON.stringify({ version: VERSION, build: BUILD && { commit: BUILD.commit, date: BUILD.date } })}\n`);
  writeAssets(path.join(site, 'assets'));
  await writeMicropythonJspi(path.join(site, 'assets'));
  await writeRp2040(path.join(site, 'assets'));
  await writeUvm(path.join(site, 'assets'));
  console.log(`wrote the site in ${path.relative(ROOT, site) || site}`);
}
