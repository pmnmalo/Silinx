// The release zip, as users get it: built by scripts/package-release.mjs (the script the Release
// workflow runs), unzipped into a clean folder, checked (production dependencies only, Yosys's
// WebAssembly, the notices, executable launchers, a size budget), then started with its own launcher
// and used: the page and the API answer, an example project is created, and Generate Programming File runs with the
// Silinx toolchain (a bitstream with no Xilinx tool) in headless Chrome from the unzipped app, with no request to any other
// host (offline use; the only one allowed is the update check against GitHub at start-up, which fails quietly offline).
//   npm run test:release          (Linux / macOS: needs zip, unzip and npm; Chrome for the browser part)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchersOf, startLauncher } from '../launch.js';
import { setupUi } from '../ui/harness.js';
import { DOWNLOADED_PACKAGES } from '../../scripts/downloaded-packages.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
// the zip and the unzipped app (2026-10: about 20 MB and 100 MB, 3/4 of it Yosys's WebAssembly)
// zipMB 30 → 32 by Yosys 0.70 (#368, #380): its WebAssembly is 69 MB, its resources 11 MB, all of it
// needed; the zip 30.4 MB. zipMB 32 → 40 by the Spartan-6 device descriptions (#723, #884: 4.2 MB zipped);
// the zip 36.6 MB. The measured XC3S250E description in research/ is not packaged (#1541, #1573): the zip 38.0 MB,
// unzipped 128.0 MB. The shared projects' packages took it to 40.4 MB (#3214); their tests and demos, every package's maps
// and types, and the legacy modes the editor does not load left out (#3232, scripts/zip-trim.mjs): 38.8 MB, unzipped 129.8 MB.
// zipMB 40 → 42 by the 7-series' back end (#3146: nextpnr-himbaechel-xc7 0.7 MB zipped, its bit database 0.5 MB) and
// the HDL front end's package (#1710, 0.2 MB): the zip 40.6 MB, unzipped 134.6 MB (#3615). The README's and the guide's
// pictures (docs/images, 1.3 MB of WebP, which zip does not compress) took it to 42.9 MB, unzipped 139.4 MB: kept, for
// the guide read offline, zipMB 42 → 44 and appMB 140 → 142 (#4556)
// zipMB 44 → 46 and appMB 142 → 148 (#5303): the Zynq-7000's bit databases (#4680, 0.7 MB of gzip, which zip does
// not compress), the Systems' AVR simulator (avr8js) and its editors, the new circuit parts and the CHANGELOG took it from
// 43.2 MB (2026-11-20) to 44.3 MB, unzipped 142.3 MB; nothing in it the app does not use (the chipdbs still downloaded)
// zipMB 46 → 48 and appMB 148 → 156 (#5816, Pedro's decision): Yosys 0.71's WebAssembly (#5634: 15.6 → 17.2 MB zipped,
// 68.9 → 74.9 MB), the ESP32 node's MicroPython (#5495; its three builds the app never loads left out, scripts/zip-trim.mjs,
// 0.7 MB zipped) and the Pico's emulator (rp2040js) took it to 47.5 MB, unzipped 152.5 MB (2026-11-28)
// zipMB 48 → 50 (#6232, Pedro's decision, with research/ left out and the Spartan-6's and 7-series' nextpnr to be
// downloaded on first use): the guide's pictures, the AVR compiler's package, the Arduino and System examples took it to
// 48.07 MB (2026-11-29)
// zipMB 50 → 52 and appMB 156 → 160 (#7244, Pedro's decision): the XC6SLX9's device description (#7066, 1.17 MB of gzip,
// which zip does not compress) took it from 49.0 MB to 50.4 MB, unzipped 156.7 MB (2026-12-05)
// zipMB 52 → 54 (#7688, Pedro's decision): nextpnr-himbaechel-spartan6 0.7.1's XC6SLX9 chip database (#7066, the Mimas V2's
// and the EDGE Spartan 6's, already compressed: +2.4 MB unpacked) took it to 52.3 MB (2026-12-07)
// appMB 160 → 166 (#7788, Pedro's decision): the same chip database and the examples since took the unzipped app to
// 160.3 MB, the zip 52.4 MB (2026-12-08)
// zipMB 54 → 56 (#7860, Pedro's decision): the zip at 52.4 MB of its 54 MB, room for about two more MB-sized additions
// (2026-12-08)
// appMB 166 → 172 (#10177, Pedro's decision): the repository's own files grew by 6.4 MB since 2026-12-08 (core/ 2.1, the
// CHANGELOG 1.3, packages/ 1.3, docs/ 0.8, web/ 0.7…; no dependency changed version) and took the unzipped app to 166.7 MB,
// the zip 54.5 MB, within its 56 MB (2026-12-24)
// docs/research/, docs/audits/ and scripts/licences/ left out (#10422): the zip 56.4 → 55.6 MB, unzipped 169.5 MB (2026-12-26);
// then elkjs's worker not minified (scripts/zip-trim.mjs): 55.7 → 55.0 MB, unzipped 164.9 MB (2026-12-26)
// zipMB 56 → 60 (#10099, Pedro's decision): the XC3S1600E's device description (2.65 MB of gzip, which zip does not compress)
// and its bit database (0.15 MB) took it from 55.3 MB to 58.1 MB, unzipped 170.1 MB (2026-12-26)
// zipMB 60 → 56 (#11182, Pedro's decision): the device descriptions in Brotli (scripts/zip-devices.mjs): 58.1 → 48.5 MB, unzipped 170.1 → 159.9 MB (2026-12-26)
const BUDGET = { zipMB: 56, appMB: 172 };

const has = (cmd) => { try { execFileSync(cmd, ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } };
const SKIP = process.platform === 'win32' ? 'the release is packaged on Linux (zip): not on Windows'
  : !has('zip') || !has('unzip') ? 'zip / unzip not installed' : false;

let tmp, zip, APP;
before(async () => {
  if (SKIP) return;
  tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'silinx-release-'));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts/package-release.mjs'), '--app-only', '--out', path.join(tmp, 'out')], { cwd: ROOT, stdio: 'pipe', encoding: 'utf8' });
  } catch (e) { throw new Error(`scripts/package-release.mjs failed:\n${e.stdout}\n${e.stderr}`); }
  zip = path.join(tmp, 'out', `silinx-${VERSION}.zip`);
  // a clean folder, as a user's Downloads
  execFileSync('unzip', ['-q', zip, '-d', path.join(tmp, 'unzipped')]);
  APP = path.join(tmp, 'unzipped', 'silinx');
});
after(async () => { if (tmp) await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); });

const exists = (rel) => fs.existsSync(path.join(APP, rel));
function sizeOf(p) {
  const st = fs.lstatSync(p);
  return st.isDirectory() ? fs.readdirSync(p).reduce((n, f) => n + sizeOf(path.join(p, f)), 0) : st.size;
}
/** name@version of every package in node_modules (scoped ones too). */
function packages(dir) {
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d)) {
      if (f.startsWith('.')) continue;
      const p = path.join(d, f);
      if (f.startsWith('@')) { walk(p); continue; }
      const pj = path.join(p, 'package.json');
      if (fs.existsSync(pj)) { const j = JSON.parse(fs.readFileSync(pj, 'utf8')); out.push(`${j.name}@${j.version}`); }
      if (fs.existsSync(path.join(p, 'node_modules'))) walk(path.join(p, 'node_modules'));
    }
  };
  walk(dir);
  return out.sort();
}

test('release zip: the app with its production dependencies only, Yosys\'s WebAssembly, the licence and notices', { skip: SKIP }, async () => {
  for (const f of ['LICENSE', 'NOTICE', 'THIRD-PARTY-NOTICES.md', 'README.md', 'CHANGELOG.md', 'package.json', 'package-lock.json',
    'bin/silinx.js', 'server/server.js', 'web/index.html', 'core/version.js', 'examples/blinky-fpga',
    'node_modules/express', 'node_modules/@codemirror/view', 'node_modules/@codemirror/legacy-modes', 'node_modules/elkjs', 'node_modules/@yowasp/yosys/gen/bundle.js']) assert.ok(exists(f), `${f} in the zip`);
  const wasm = fs.readdirSync(path.join(APP, 'node_modules/@yowasp/yosys/gen')).filter((f) => f.endsWith('.wasm'));
  const wasmMB = wasm.reduce((n, f) => n + fs.statSync(path.join(APP, 'node_modules/@yowasp/yosys/gen', f)).size, 0) / 1048576;
  assert.ok(wasm.includes('yosys.core.wasm') && wasmMB > 10, `Yosys's WebAssembly: ${wasm} (${wasmMB.toFixed(1)} MB)`);
  // no development dependencies, CI files or build output (an empty folder left by npm is no file)
  const files = (rel) => { const p = path.join(APP, rel); return !fs.existsSync(p) ? [] : fs.statSync(p).isDirectory() ? fs.readdirSync(p, { recursive: true }).filter((f) => fs.statSync(path.join(p, f)).isFile()) : [rel]; };
  for (const f of ['node_modules/playwright', 'node_modules/playwright-core', 'node_modules/esbuild', 'node_modules/@esbuild', 'node_modules/fsevents', '.github', 'dist', 'out'])
    assert.deepEqual(files(f).slice(0, 5), [], `${f} must not be in the release`);
  assert.equal(JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')).version, VERSION);
  // every package shipped has its notice (and nothing listed is missing)
  // this repository's own packages are in it as files, not as npm's links in node_modules (#1874)
  assert.ok(exists('packages/silinx-fpga/package.json') && exists('packages/silinx-fpga/LICENSE'), 'packages/silinx-fpga in the zip');
  assert.ok(!fs.existsSync(path.join(APP, 'node_modules/silinx-fpga')), 'no link to packages/silinx-fpga in node_modules');
  // (the HDL front end's, #1710: its code, which core/'s old paths re-export)
  assert.ok(exists('packages/silinx-hdl/package.json') && exists('packages/silinx-hdl/LICENSE') && exists('packages/silinx-hdl/src/vhdl/parser.js'), 'packages/silinx-hdl in the zip');
  assert.ok(!fs.existsSync(path.join(APP, 'node_modules/silinx-hdl')), 'no link to packages/silinx-hdl in node_modules');
  const { THIRD_PARTY } = await import(pathToFileURL(path.join(APP, 'core/third-party.js')).href);
  // (code ported into Silinx, e.g. adepttool, is listed but is not a package)
  // (and a package downloaded on its first use, a family's nextpnr, is not in it: scripts/downloaded-packages.mjs's list,
  // which test/downloaded-packages.test.js checks name by name before a merge; no copy of it here, #9478)
  const listed = THIRD_PARTY.filter((c) => !c.ported && !c.downloaded).map((c) => `${c.name}@${c.version}`).sort();
  assert.deepEqual(packages(path.join(APP, 'node_modules')), listed, 'node_modules of the zip = THIRD-PARTY-NOTICES.md (node scripts/third-party.mjs)');
  const downloaded = THIRD_PARTY.filter((c) => c.downloaded).map((c) => c.name);
  assert.deepEqual(downloaded.sort(), [...DOWNLOADED_PACKAGES].sort());
  for (const name of downloaded) assert.ok(!fs.existsSync(path.join(APP, 'node_modules', name)), `${name} left out of the zip`);
  const notices = fs.readFileSync(path.join(APP, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  for (const c of listed) assert.ok(notices.includes(`## ${c.replace(/@(?=[^@]+$)/, ' ')} `), `${c} in THIRD-PARTY-NOTICES.md`);
});

test('release zip: the launchers are executable (Linux, macOS) and the Windows one has CRLF line endings', { skip: SKIP }, () => {
  for (const f of ['start-silinx.sh', 'Start Silinx.command']) {
    assert.ok(fs.statSync(path.join(APP, f)).mode & 0o100, `${f} is executable`);
    assert.ok(!fs.readFileSync(path.join(APP, f), 'latin1').includes('\r'), `${f}: LF`);
  }
  const bat = fs.readFileSync(path.join(APP, 'Start Silinx.bat'), 'latin1');
  assert.equal(bat.split('\n').length - 1, bat.split('\r\n').length - 1, 'Start Silinx.bat: CRLF');
});

test('release zip: the device measurements left out, the bit database the app reads kept (#1541)', { skip: SKIP }, () => {
  // (records and what THIRD-PARTY-NOTICES.md is made from, #10422: test/zip-trim.test.js checks that nothing needs them)
  for (const f of ['docs/research', 'docs/audits', 'scripts/licences']) assert.equal(exists(f), false, `${f} not packaged`);
  assert.equal(exists('packages/silinx-fpga/research/s3e-device/data'), false, 'packages/silinx-fpga/research/s3e-device/data (#3) not packaged');
  // (the guide in it, its pages and their pictures: #4556)
  for (const f of ['docs/user/en/README.md', 'docs/images/hero.webp']) assert.ok(exists(f), f);
  for (const f of ['packages/silinx-fpga/bitdb/s3e-tiles.json', 'packages/silinx-fpga/research/s3e-device/build-measured.mjs']) assert.ok(exists(f), f);
});

// #6235: the open flow's command-line tool, documented in the guide (docs/user/en/toolchains.md), loads from the unzipped
// app (it imported test/designs-corpus/lib.mjs, which the zip leaves out: "Cannot find module"); with no arguments, its usage
test('release zip: the documented open-flow.mjs loads from the unzipped app, its usage without arguments (#6235)', { skip: SKIP }, () => {
  const r = spawnSync(process.execPath, ['packages/silinx-fpga/research/s3e-route/open-flow.mjs'], { cwd: APP, encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /^usage: open-flow\.mjs <project folder> <out folder> /);
  assert.doesNotMatch(r.stderr, /Cannot find module|ERR_MODULE_NOT_FOUND/);
});

test('release zip: nextpnr\'s chip databases and the tests left out, a manifest in their place (#2329)', { skip: SKIP }, () => {
  for (const f of ['test', 'packages/silinx-fpga/test']) assert.equal(exists(f), false, `${f} not packaged`);
  // (the Spartan-6's and the 7-series' packages left out whole, downloaded on their first use: #6244)
  for (const [pkg, device] of [['spartan3e', 'xc3s250e']]) {
    const dir = `node_modules/@silinx/nextpnr-himbaechel-${pkg}`;
    assert.equal(exists(`${dir}/chipdb/chipdb-${device}.bin.gz`), false, `${device}'s database not packaged`);
    assert.ok(exists(`${dir}/gen/bundle.js`), `${dir}/gen/bundle.js in the zip`);
    const { url, version, files } = JSON.parse(fs.readFileSync(path.join(APP, dir, 'chipdb/fetch.json'), 'utf8'));
    assert.ok(url.startsWith('https://github.com/pmnmalo/nextpnr-spartan/releases/download/') && url.includes(`v${version}/`), url);
    assert.match(files[`chipdb-${device}.bin.gz`].sha256, /^[0-9a-f]{64}$/);
  }
});

test('release zip: the device descriptions in Brotli, each loaded by the unzipped app (#11182)', { skip: SKIP }, () => {
  const files = fs.readdirSync(path.join(APP, 'packages/silinx-fpga/devices')).filter((f) => f !== 'README.md').sort();
  const parts = fs.readdirSync(path.join(ROOT, 'packages/silinx-fpga/devices')).filter((f) => f.endsWith('.json.gz')).map((f) => f.replace(/\.json\.gz$/, '')).sort();
  assert.deepEqual(files, ['brotli.json', ...parts.map((p) => `${p}.json.br`)].sort());
  const code = `const { loadDeviceCache } = await import('./packages/silinx-fpga/src/node.js');
    console.log(JSON.stringify(${JSON.stringify(parts)}.map((p) => loadDeviceCache(p).part)));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: APP, encoding: 'utf8', env: { ...process.env, SILINX_CONFIG_DIR: path.join(APP, 'no-config') } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  // (whatever the speed grade: the XC6SLX9's were built from the -2's report)
  const noGrade = (p) => p.replace(/-\d+$/, '');
  assert.deepEqual(JSON.parse(r.stdout).map(noGrade), parts.map(noGrade));
});

test('release zip: within its size budget', { skip: SKIP }, () => {
  const zipMB = fs.statSync(zip).size / 1048576, appMB = sizeOf(APP) / 1048576;
  const biggest = fs.readdirSync(path.join(APP, 'node_modules')).flatMap((f) => (f.startsWith('@') ? fs.readdirSync(path.join(APP, 'node_modules', f)).map((g) => `${f}/${g}`) : [f]))
    .map((f) => [f, sizeOf(path.join(APP, 'node_modules', f)) / 1048576]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f, mb]) => `${f} ${mb.toFixed(1)} MB`).join(', ');
  console.log(`# release zip ${zipMB.toFixed(1)} MB, unzipped ${appMB.toFixed(1)} MB (largest dependencies: ${biggest})`);
  const why = `a new dependency or large files in the repository? Largest dependencies: ${biggest}. If the growth is wanted, raise BUDGET in test/release/release.test.js`;
  assert.ok(zipMB <= BUDGET.zipMB, `the release zip is ${zipMB.toFixed(1)} MB, over its budget of ${BUDGET.zipMB} MB: ${why}`);
  assert.ok(appMB <= BUDGET.appMB, `the unzipped release is ${appMB.toFixed(1)} MB, over its budget of ${BUDGET.appMB} MB: ${why}`);
});

test('release zip: its SHA-256 checksum in SHA256SUMS, as sha256sum / shasum checks it (#485)', { skip: SKIP }, () => {
  const out = path.dirname(zip);
  assert.deepEqual(fs.readdirSync(out).sort(), ['SHA256SUMS', path.basename(zip)]);
  const sums = fs.readFileSync(path.join(out, 'SHA256SUMS'), 'utf8');
  const [line] = sums.split('\n');
  assert.match(line, /^[0-9a-f]{64} {2}\S+$/);
  assert.equal(line.slice(66), `silinx-${VERSION}.zip`);
  assert.equal(sums, `${line}\n`);
  const gnu = (() => { try { execFileSync('sha256sum', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
  const [cmd, args] = gnu ? ['sha256sum', ['-c']] : ['shasum', ['-a', '256', '-c']];
  assert.equal(execFileSync(cmd, [...args, 'SHA256SUMS'], { cwd: out, encoding: 'utf8' }), `silinx-${VERSION}.zip: OK\n`);
});

test('release zip: a device description missing or damaged, its message from the unzipped app\'s server and toolchain (#11182)', { skip: SKIP, timeout: 90000 }, async () => {
  const part = 'xc3s250ecp132-4', file = path.join(APP, `packages/silinx-fpga/devices/${part}.json.br`), good = fs.readFileSync(file);
  const srv = await startLauncher(APP, launchersOf()[0], await fsp.mkdtemp(path.join(tmp, 'damaged-')));
  try {
    await fetch(`${srv.url}/api/projects`, { method: 'POST', headers: srv.headers({ 'content-type': 'application/json' }), body: JSON.stringify({ name: 'Gates', template: 'gates-fpga' }) });
    const status = async () => (await fetch(`${srv.url}/api/projects/Gates/open-status`, { headers: srv.headers() })).json();
    const ok = await status();
    assert.deepEqual([ok.available, ok.shipped, ok.part], [true, true, part]);
    fs.rmSync(file);
    const missing = await status();
    assert.equal(missing.available, false);
    assert.match(missing.reason, /^no device description of xc3s250ecp132-4 ships with Silinx \(the Silinx toolchain supports the /);
    fs.writeFileSync(file, good.subarray(0, 1000));
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `(await import('./packages/silinx-fpga/src/node.js')).loadDeviceCache('${part}');`],
      { cwd: APP, encoding: 'utf8', env: { ...process.env, SILINX_CONFIG_DIR: srv.configDir } });
    assert.match(r.stderr, /the device description \S.*xc3s250ecp132-4\.json\.br is damaged \(its SHA-256 is not the one it was released with\): install Silinx again/);
  } finally { fs.writeFileSync(file, good); srv.stop(); }
});

for (const launcher of launchersOf()) {
  test(`release zip: ${launcher} starts the unzipped app; the page and the API answer; an example project is created`, { skip: SKIP, timeout: 90000 }, async () => {
    const t = await fsp.mkdtemp(path.join(tmp, 'run-'));
    const srv = await startLauncher(APP, launcher, t);
    try {
      const html = await (await fetch(srv.url)).text();
      assert.match(html, /<title>Silinx<\/title>/);
      for (const asset of ['/js/app.js', '/core/version.js', '/vendor/yowasp-yosys/gen/bundle.js']) assert.equal((await fetch(srv.url + asset)).status, 200, asset);
      assert.ok((await (await fetch(`${srv.url}/api/templates`, { headers: srv.headers() })).json()).includes('blinky-fpga'));
      const r = await fetch(`${srv.url}/api/projects`, { method: 'POST', headers: srv.headers({ 'content-type': 'application/json' }), body: JSON.stringify({ name: 'Blinky', template: 'blinky-fpga' }) });
      assert.ok(r.ok, `create a project: ${r.status} ${await r.text()}`);
      const pj = await (await fetch(`${srv.url}/api/projects/Blinky`, { headers: srv.headers() })).json();
      assert.ok(pj.files.some((f) => /\.vhd$/.test(f.path)), JSON.stringify(pj.files));
      assert.ok(fs.existsSync(path.join(srv.workspace, 'Blinky', 'silinx.json')), 'in the workspace given (SILINX_WORKSPACE)');
    } finally { srv.stop(); }
  });
}

test('release zip: a bitstream with the Silinx toolchain, from the unzipped app, without the Internet', { skip: SKIP, timeout: 360000 }, async (t) => {
  const env = await setupUi({ server: false, offline: true });
  if (env.skip) { t.skip(env.skip); return; }
  const srv = await startLauncher(APP, launchersOf()[0], await fsp.mkdtemp(path.join(tmp, 'browser-')));
  let page;
  try {
    // the check of the check: a request to another host is seen (and refused)
    const probe = await env.newPage('about:blank');
    // (from the page and from a worker, as Yosys runs in one)
    await probe.eval(() => fetch('https://example.com/silinx-offline-probe').then(() => 'answered', () => 'refused'));
    await probe.eval(() => new Promise((res) => {
      const w = new Worker(URL.createObjectURL(new Blob(["fetch('https://example.org/silinx-worker-probe').then(() => postMessage(1), () => postMessage(0));"], { type: 'text/javascript' })));
      w.onmessage = () => { w.terminate(); res(); };
    }));
    assert.ok(env.external.some((r) => /example\.com\/silinx-offline-probe/.test(r)), `requests of the page to other hosts are seen: ${env.external}`);
    assert.ok(env.external.some((r) => /example\.org\/silinx-worker-probe/.test(r)), `requests of a worker to other hosts are seen: ${env.external}`);
    await probe.close();
    env.external.length = 0;

    await fetch(`${srv.url}/api/projects`, { method: 'POST', headers: srv.headers({ 'content-type': 'application/json' }), body: JSON.stringify({ name: 'OpenSynth', template: 'blinky-fpga' }) });
    page = await env.newPage(srv.open, { updateCheck: true });
    await page.booted({ timeout: 30000 });
    await page.openProject('OpenSynth');
    // a new installation: the Silinx toolchain, a bitstream with no Xilinx tool (#27); the projects' with none of their own,
    // config.json's mode how ISE runs (#6800)
    const { config } = await (await fetch(`${srv.url}/api/toolchain`, { headers: srv.headers() })).json();
    assert.deepEqual([config.mode, config.legacy.toolchain], ['docker', 'silinx']);
    await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
    await page.waitConsole(/Process "Generate Programming File" (completed successfully|failed|stopped)/, { timeout: 180000 });
    assert.match(await page.consoleText(), /Process "Generate Programming File" completed successfully(?! with)/, (await page.consoleText()).slice(-2000));
    assert.ok(fs.existsSync(path.join(srv.workspace, 'OpenSynth', 'build', 'top.bit')), 'the bitstream');
    // (Synthesize - Yosys (open), the open synthesis in the browser beside XST in ISE's tree, is gone with XST, #6940)
    const errs = page.errors.filter((e) => !/api\.github\.com|Failed to fetch|NetworkError|Load failed/.test(e));
    assert.deepEqual(errs, [], 'no page errors');
    // nothing but the start-up update check (refused here: offline) went to another host
    const other = env.external.filter((r) => !/^CONNECT api\.github\.com:443$|^GET https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/releases\/latest$/.test(r));
    assert.deepEqual(other, [], `requests to other hosts: ${env.external.join(', ')}`);
  } catch (e) {
    if (page) { try { env.keep = true; console.error(`# screenshot: ${await page.screenshot(path.join(env.shotDir, 'release-bitstream.png'))}`); } catch { /* gone */ } }
    throw e;
  } finally {
    await page?.close();
    srv.stop();
    await env.teardown();
  }
});

// #10422: elkjs's worker not minified is left out; the two ways the app lays a drawing out load what is left
test('release zip: a schematic laid out by ELK in the unzipped app, on the page and in its worker: no request refused', { skip: SKIP, timeout: 120000 }, async (t) => {
  assert.deepEqual(fs.readdirSync(path.join(APP, 'node_modules/elkjs/lib')).sort(), ['elk-api.js', 'elk-worker.min.js', 'elk.bundled.js', 'main.js']);
  const env = await setupUi({ server: false, offline: true });
  if (env.skip) { t.skip(env.skip); return; }
  const srv = await startLauncher(APP, launchersOf()[0], await fsp.mkdtemp(path.join(tmp, 'elk-')));
  const pages = [];
  // (each request the page made since `performance.clearResourceTimings()`, its answer's status; ELK's apart)
  const requests = (page) => page.eval(() => performance.getEntriesByType('resource').map((r) => [new URL(r.name).pathname, r.responseStatus]));
  const check = (all, elk) => {
    assert.deepEqual(all.filter(([, status]) => status >= 400), [], 'no request refused');
    assert.deepEqual([...new Set(all.map(([u]) => u).filter((u) => u.startsWith('/vendor/elk/')))].sort(), elk);
  };
  // (each way falls back when ELK does not load, and says so on the browser's console: '[schematic] …')
  const noFallback = (page) => {
    assert.deepEqual(page.console.filter((m) => /\[schematic\]/.test(m.text)), [], 'laid out by ELK');
    assert.deepEqual(page.errors.filter((e) => !/api\.github\.com|Failed to fetch|NetworkError|Load failed/.test(e)), []);
  };
  try {
    // on the page (web/js/elk.js): a module converted to a schematic
    await fetch(`${srv.url}/api/projects`, { method: 'POST', headers: srv.headers({ 'content-type': 'application/json' }), body: JSON.stringify({ name: 'Drawn', template: 'blinky-fpga' }) });
    const app = await env.newPage(srv.open);
    pages.push(app);
    await app.booted({ timeout: 30000 });
    await app.openProject('Drawn');
    await app.eval(() => { performance.setResourceTimingBufferSize(5000); performance.clearResourceTimings(); });
    await app.eval(async () => { await (await import('/js/drawings.js')).convertToSchematic('top'); });
    await app.waitFor(() => window.Silinx.active?.schEditor?.getDoc().symbols.length > 1, [], { what: 'converted', timeout: 30000 });
    check(await requests(app), ['/vendor/elk/elk.bundled.js']);
    noFallback(app);
    // in its worker (web/js/schematic-view.js)
    const view = await env.newPage(`${srv.url}/schematic-demo.html`);
    pages.push(view);
    await view.waitFor(() => document.querySelectorAll('#sch svg [data-node]').length > 2, [], { what: 'the schematic drawn', timeout: 30000 });
    // (Chrome's own request for an icon apart: the page names none)
    check((await requests(view)).filter(([u]) => u !== '/favicon.ico'), ['/vendor/elk/elk-api.js', '/vendor/elk/elk-worker.min.js']);
    noFallback(view);
  } finally {
    for (const p of pages) await p.close();
    srv.stop();
    await env.teardown();
  }
});
