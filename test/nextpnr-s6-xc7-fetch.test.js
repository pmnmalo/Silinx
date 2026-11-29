// The Spartan-6's and the 7-series' nextpnr on the local server, downloaded on first use (#6244), as the iCE40's (#2444): on
// packages of the test's own, no network. The first use downloads, says so and keeps; the next one reads what was kept; offline,
// an error that says what to do; the 7-series' worker threads import the kept module; the local server's folder to serve.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadOwn, ownCacheDir, ownModuleUrl, ownFolder, OWN_TOOLS } from '../server/nextpnr-ice40-fetch.js';
import { nextpnrS6Node } from '../packages/silinx-fpga/src/nextpnr-s6-node.js';
import { nextpnrXc7Node } from '../packages/silinx-fpga/src/nextpnr-xc7-node.js';
import { fakeTgz } from './helpers-fake-tgz.mjs';

const S6 = '@silinx/nextpnr-himbaechel-spartan6', XC7 = '@silinx/nextpnr-himbaechel-xc7';
const NOT_INSTALLED = async () => { throw Object.assign(new Error('no'), { code: 'ERR_MODULE_NOT_FOUND' }); };
const NOT_RESOLVED = () => { throw Object.assign(new Error('no'), { code: 'ERR_MODULE_NOT_FOUND' }); };
// a package's module as nextpnr-io.js runs it: its runner writes a file of its arguments and says a line; its chip databases
// in ../chipdb, as the real packages' (read by the module itself, from where it is)
const bundle = runner => `export class Exit extends Error {}
export async function ${runner}(args, files, { stdout }) {
  stdout(new TextEncoder().encode('Info: the fake ${runner}\\n'));
  return { 'out.txt': new TextEncoder().encode(args.join(' ') + ' ' + Object.keys(files).join(',')) };
}
export async function chipdb(part) {
  const fs = await import('node:fs');
  return new Uint8Array(fs.readFileSync(new URL(\`../chipdb/chipdb-\${part}.bin\`, import.meta.url)));
}
`;
const S6_FILES = { 'package.json': '{"type":"module"}', 'gen/bundle.js': bundle('runNextpnrHimbaechelSpartan6'), 'chipdb/chipdb-xc6slx16.bin': 'S6DB' };
const XC7_FILES = { 'package.json': '{"type":"module"}', 'gen/bundle.js': bundle('runNextpnrHimbaechelXilinx'), 'chipdb/chipdb-xc7a35t.bin': 'XC7DB' };
let n = 0;
function setup(files) {
  const { bytes, integrity } = fakeTgz(files);
  const pkg = { version: `0.0.${++n}`, url: 'https://registry.test/p.tgz', integrity };
  const calls = [];
  const fetchFn = async url => { calls.push(url); return new Response(bytes); };
  return { pkg, calls, fetchFn };
}
const config = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-config-'));
process.env.SILINX_CONFIG_DIR = config;
test.after(() => fs.rmSync(config, { recursive: true, force: true }));
const text = b => new TextDecoder().decode(b);

test('#6244 the Spartan-6\'s: downloaded by its first use, the log says so, kept in its own folder; nextpnr runs from it, its chip database read', async () => {
  const { pkg, calls, fetchFn } = setup(S6_FILES), log = [];
  const np = nextpnrS6Node(() => loadOwn(S6, { pkg, fetchFn, installed: NOT_INSTALLED, log: l => log.push(l) }));
  const lines = [];
  const out = await np.run(['--device', 'xc6slx16'], { 'top.json': new Uint8Array() }, l => lines.push(l));
  assert.equal(text(out['out.txt']), '--device xc6slx16 top.json');
  assert.deepEqual(lines, ['Info: the fake runNextpnrHimbaechelSpartan6']);
  assert.equal(text(await np.chipdb('xc6slx16')), 'S6DB');
  const dir = ownCacheDir(S6, pkg.version);
  // (not chipdbCacheDir's folder of the chip databases, nextpnr-himbaechel-spartan6-<version>, #2329)
  assert.equal(dir, path.join(config, 'nextpnr', `nextpnr-spartan6-${pkg.version}`));
  assert.deepEqual(log, [`Place & Route: downloading nextpnr-himbaechel-spartan6 (about 6 MB, from registry.test: once, then kept in ${dir})…`]);
  assert.deepEqual(calls, [pkg.url]);
  assert.ok(fs.existsSync(path.join(dir, 'gen/bundle.js')));
});

test('#6244 the cached use: what the first use kept, no download and nothing said', async () => {
  const { pkg, calls, fetchFn } = setup(S6_FILES);
  await loadOwn(S6, { pkg, fetchFn, installed: NOT_INSTALLED });
  const log = [];
  const np = nextpnrS6Node(() => loadOwn(S6, { pkg, fetchFn, installed: NOT_INSTALLED, log: l => log.push(l) }));
  assert.equal(text((await np.run(['-q'], {}))['out.txt']), '-q ');
  assert.deepEqual([calls.length, log], [1, []]);
  // (the 7-series' the same, its module's URL the kept file's)
  const x = setup(XC7_FILES);
  const url = await ownModuleUrl(XC7, { pkg: x.pkg, fetchFn: x.fetchFn, resolve: NOT_RESOLVED });
  assert.equal(url, pathToFileURL(path.join(config, 'nextpnr', `nextpnr-xc7-${x.pkg.version}`, 'gen/bundle.js')).href);
  assert.equal(await ownModuleUrl(XC7, { pkg: x.pkg, fetchFn: x.fetchFn, resolve: NOT_RESOLVED }), url);
  assert.equal(x.calls.length, 1);
});

test('#6244 offline: nextpnr and its chip database say what to do; nothing kept, the next use downloads', async () => {
  const { pkg, calls, fetchFn } = setup(XC7_FILES);
  const offline = async () => { throw new Error('getaddrinfo ENOTFOUND registry.test'); };
  const np = nextpnrXc7Node({ load: () => loadOwn(XC7, { pkg, fetchFn: offline, installed: NOT_INSTALLED }) });
  const why = 'nextpnr-himbaechel-xc7 is not in this installation and could not be downloaded from https://registry.test/p.tgz (getaddrinfo ENOTFOUND registry.test): connect to the Internet once';
  await assert.rejects(np.run([], {}), { message: why });
  await assert.rejects(np.chipdb('xc7a35t'), { message: why });
  assert.equal(fs.existsSync(ownCacheDir(XC7, pkg.version)), false);
  // (the Spartan-6's the same, its own name)
  const s6 = setup(S6_FILES);
  await assert.rejects(loadOwn(S6, { pkg: s6.pkg, fetchFn: async () => new Response('', { status: 503 }), installed: NOT_INSTALLED }),
    { message: 'nextpnr-himbaechel-spartan6 is not in this installation and could not be downloaded from https://registry.test/p.tgz (HTTP 503): connect to the Internet once' });
  // online again: downloaded
  assert.equal(text(await nextpnrXc7Node({ load: () => loadOwn(XC7, { pkg, fetchFn, installed: NOT_INSTALLED }) }).chipdb('xc7a35t')), 'XC7DB');
  assert.deepEqual(calls, [pkg.url]);
});

test('#6244 the 7-series\' runs apart: each worker thread imports the module kept; asked at once, one download', async () => {
  const { pkg, calls, fetchFn } = setup(XC7_FILES), log = [];
  const o = { pkg, fetchFn, log: l => log.push(l) };
  const np = nextpnrXc7Node({ load: () => loadOwn(XC7, { ...o, installed: NOT_INSTALLED }), moduleUrl: () => ownModuleUrl(XC7, { ...o, resolve: NOT_RESOLVED }) });
  assert.equal(typeof np.runApart, 'function');
  const lines = [];
  const outs = await Promise.all([1, 2, 3].map(seed => np.runApart(['--seed', String(seed)], { 'top.json': new Uint8Array([1]) }, l => lines.push(l))));
  assert.deepEqual(outs.map(f => text(f['out.txt'])), ['--seed 1 top.json', '--seed 2 top.json', '--seed 3 top.json']);
  assert.deepEqual(lines, Array(3).fill('Info: the fake runNextpnrHimbaechelXilinx'));
  assert.deepEqual([calls.length, log.length], [1, 1]);
  assert.equal(text(await np.chipdb('xc7a35t')), 'XC7DB');
  assert.equal(calls.length, 1);
});

test('#6244 installed: the package itself, no download (its module\'s URL and folder node_modules\'s); the tools\' sizes', async () => {
  const fetchFn = async () => { throw new Error('no download expected'); };
  for (const name of [S6, XC7]) {
    const url = await ownModuleUrl(name, { fetchFn });
    assert.equal(url, import.meta.resolve(name));
    const folder = await ownFolder(name, { fetchFn });
    assert.equal(folder, path.dirname(path.dirname(fileURLToPath(url))));
    assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')).name, name);
  }
  // not installed: the folder kept (downloaded first), the one the local server serves
  const { pkg, fetchFn: f } = setup(S6_FILES);
  assert.equal(await ownFolder(S6, { pkg, fetchFn: f, resolve: NOT_RESOLVED }), ownCacheDir(S6, pkg.version));
  assert.deepEqual([OWN_TOOLS[S6], OWN_TOOLS[XC7]], [{ tools: 'nextpnr-himbaechel-spartan6', mb: 6, dir: 'nextpnr-spartan6' }, { tools: 'nextpnr-himbaechel-xc7', mb: 10, dir: 'nextpnr-xc7' }]);
});
