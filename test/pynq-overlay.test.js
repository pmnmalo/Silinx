// Write PYNQ Overlay (#9247, core/pynq-files.js, core/pynq-overlay.js): the .hwh, the Python driver and the notebook run in Python
// on a stand-in of PYNQ (test/fixtures/pynq-mock) that reads the .hwh and the .bit as PYNQ's own sources do; the refusals and
// the lines, exact; the local server, the MCP and the browser edition, the same files. No real board has run it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { makeBit, scratchEnv, waitJob, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { mcpTools } from './mcp-tools.js';
import { pynqDriver, pynqHwh, pynqNotebook, safeDivisors } from '../core/pynq-files.js';
import { pynqNode, pynqOverlay } from '../core/pynq-overlay.js';
import { normalizeRegmap } from '../core/regmap.js';
import { browserCodec, readZip } from '../core/zip.js';
import { localPynqOverlay } from '../web/js/api-local-pynq.js';
import { small as words } from './zynq-ps-boot-lib.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-pynq-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startPynqOverlay } = await import('../server/pynq-overlay.js');
const { takeBuildRecord, writeBuildRecord, readBuildPlan, projectSystemOf } = await import('../server/bench-plan.js');
const { handle } = await import('../server/mcp.js');
const { call, ok } = mcpTools(handle, { data: unlabelled });

const PY = (() => { for (const p of ['python3', 'python']) { try { if (/^Python 3\./.test(execFileSync(p, ['--version'], { encoding: 'utf8' }))) return p; } catch { /* next */ } } return null; })();
const NOPY = PY ? false : 'no Python 3 here';
const tryIt = (dir, name) => JSON.parse(execFileSync(PY, ['-B', path.join(ROOT, 'test/fixtures/pynq-mock/run.py'), dir, name], { encoding: 'utf8' }));
// (a .bit with the header the Silinx toolchain's and Vivado's have, which PYNQ reads field by field, and small's words)
const small = (n, code) => new Uint8Array(makeBit({ design: 'top.frames;Generator=silinx-fpga', part: 'xc7z020clg400-1', data: Buffer.from(words(n, code).slice(25)) }));
const Z20 = 0x03727093, AGAIN = 'run Generate Programming File, then Write PYNQ Overlay';
const at = (name, f) => path.join(P.projectDir(name), f);
const put = (name, f, data) => { fs.mkdirSync(path.dirname(at(name, f)), { recursive: true }); fs.writeFileSync(at(name, f), data); };
const NAMES = ['cnt_regs.bit', 'cnt_regs.hwh', 'cnt_regs_pynq.py', 'cnt_regs.ipynb'];
const LINES = ['zybo: its PYNQ overlay in build/nodes/zybo/pynq/: cnt_regs.bit, cnt_regs.hwh, cnt_regs_pynq.py, cnt_regs.ipynb; the registers of zybo/cnt_regs.regs.json are overlay.cnt_regs_0.',
  'zybo: copy the four files into one folder of the board\'s Jupyter and open cnt_regs.ipynb (not proved on a board yet).'];

// a map of every access and of the widths' ends, its names PYNQ's own (read, mmio, address, width), at a base of its own
const MAP = normalizeRegmap({ name: 'reset_all', bus: 'axi', base: 0x40001000, registers: [
  { name: 'mmio', addr: 0x10, width: 32, access: 'rw' }, { name: 'read', addr: 0, width: 1, access: 'rw' },
  { name: 'address', addr: 0xffc, width: 12, access: 'ro' }, { name: 'go', addr: 4, width: 5, access: 'wo', strobe: true }] });

const written = (map, opts) => {
  const dir = fs.mkdtempSync(path.join(tmp, 'overlay-')), n = map.name;
  for (const [f, d] of [[`${n}.bit`, small(400, Z20)], [`${n}.hwh`, pynqHwh(map, opts)], [`${n}_pynq.py`, pynqDriver(map, opts)], [`${n}.ipynb`, pynqNotebook(map, { board: 'PYNQ-Z1' })]]) fs.writeFileSync(path.join(dir, f), d);
  return dir;
};

test('#9247 FCLK0\'s divisors: never faster than the PL was built for, whatever the board\'s IO PLL (at most 1600 MHz)', () => {
  assert.deepEqual([100e6, 50e6, 200e6, 1000e6 / 7].map(safeDivisors), [[4, 4], [8, 4], [4, 2], [4, 3]]);
  for (let mhz = 1; mhz <= 250; mhz++) {
    const [a, b] = safeDivisors(mhz * 1e6);
    assert.ok(a >= 1 && a <= 63 && b >= 1 && b <= 63 && 1600 / (a * b) <= mhz + 1e-9, `${mhz} MHz: ${a} x ${b}`);
  }
});

test('#9247 the overlay in Python: its window and registers, the clock set by its frequency, each register read and written, a value too wide refused', { skip: NOPY }, () => {
  const r = tryIt(written(MAP, { fclkHz: 100e6 }), 'reset_all');
  const reg = (address_offset, access, description) => ({ address_offset, size: 32, access, description });
  assert.deepEqual(r.ips, { reset_all_0: { type: 'silinx:regmap:reset_all:1.0', phys_addr: 0x40001000, addr_range: 4096, registers: {
    read: reg(0, 'read-write', '1 bit, read and written'), go: reg(4, 'write-only', '5 bits, written only, a pulse in the PL when written'),
    mmio: reg(0x10, 'read-write', '32 bits, read and written'), address: reg(0xffc, 'read-only', '12 bits, read only') } } });
  assert.deepEqual(r.clocks[0], { enable: 1, divisors: [4, 4] });
  assert.deepEqual([1, 2, 3].map((i) => r.clocks[i].enable), [0, 0, 0]);
  // (a 1000 MHz PLL: slower first, 62.5 MHz, then the 100 MHz it was built for)
  assert.deepEqual(r.log, [['download', 'reset_all.bit'], ['divisors', 62.5], ['fclk0', 100]]);
  assert.deepEqual(r.left, [], 'download=False: the PL and its clock left as they are');
  assert.equal(r.class, 'Regs');
  assert.deepEqual(r.methods, ['read_address', 'read_mmio', 'read_read', 'write_go', 'write_mmio', 'write_read']);
  assert.deepEqual(r.calls, { read_read: 1, read_mmio: 0xffffffff, read_address: 0xfff });
  const bad = (n, w) => [null, `ValueError: ${n}: -1 does not fit its ${w} bit(s)`, `ValueError: ${n}: 4294967296 does not fit its ${w} bit(s)`, 'TypeError: \'float\' object cannot be interpreted as an integer'];
  assert.deepEqual(r.errors, { read: bad('read', 1), go: bad('go', 5), mmio: bad('mmio', 32) });
});

test('#9247 the .hwh says which module is the PS, as PYNQ 3.0 asks (IS_PL): without it the overlay has none', { skip: NOPY }, () => {
  const dir = written(MAP, { fclkHz: 100e6 }), f = path.join(dir, 'reset_all.hwh'), hwh = fs.readFileSync(f, 'utf8');
  assert.deepEqual([...hwh.matchAll(/<MODULE [^>]*INSTANCE="(\w+)" IS_PL="(\w+)"/g)].map((x) => x.slice(1)), [['processing_system7_0', 'FALSE'], ['reset_all_0', 'TRUE']]);
  fs.writeFileSync(f, hwh.replace(/ IS_PL="\w+"/g, ''));
  assert.throws(() => execFileSync(PY, ['-B', path.join(ROOT, 'test/fixtures/pynq-mock/run.py'), dir, 'reset_all'], { encoding: 'utf8', stdio: 'pipe' }), /AssertionError: IS_PL/);
});

test('#9247 the notebook\'s cells run: every readable register printed, one written; a map of one wo register, one with none', { skip: NOPY }, () => {
  const one = (registers, name = 'one') => tryIt(written(normalizeRegmap({ name, bus: 'axi', registers }), { fclkHz: 50e6 }), name).notebook;
  const load = [['download', 'one.bit'], ['divisors', 31.25], ['fclk0', 50]];
  const full = tryIt(written(MAP, { fclkHz: 100e6 }), 'reset_all').notebook;
  assert.deepEqual(full.cells, ['markdown', 'markdown', 'code', 'markdown', 'markdown', 'code', 'markdown', 'code']);
  assert.equal(full.printed, 'read 1\nmmio 1\naddress 4095\n');
  assert.deepEqual(full.log.at(-1), ['write', 0, 1]);
  assert.deepEqual(one([{ name: 'go', addr: 8, width: 2, access: 'wo' }]), { cells: ['markdown', 'markdown', 'code', 'markdown', 'markdown', 'code'], printed: '', log: [...load, ['write', 8, 1]] });
  assert.deepEqual(one([]), { cells: ['markdown', 'markdown', 'code'], printed: '', log: load });
});

// a project of the example on several devices' bench, its bitstream up to date
async function built(name) {
  await P.createProject({ name, template: 'regs-zynq' });
  const e = (await readBuildPlan(name)).nodes.find((x) => x.id === 'zybo'), node = (await projectSystemOf(name)).model.nodes.find((n) => n.id === 'zybo');
  put(name, e.image, small(4000, Z20));
  await writeBuildRecord(name, node, await takeBuildRecord(name, node, e.sources));
  return { e, node };
}
const run = async (name, node) => { const j = await waitJob(jobs, (await startPynqOverlay(name, node ? { node } : {})).id); return { status: j.status, lines: j.lines, error: j.error, result: j.result }; };

test('#9247 the local server: the four files in the build folder, the bitstream as it was built; none yet, out of date, another device\'s: refused, nothing written', async () => {
  const name = 'pyn', dir = 'build/nodes/zybo/pynq', no = (why) => ({ status: 'error', lines: ['Write PYNQ Overlay: zybo', `ERROR: zybo: no PYNQ overlay: ${why}`], error: `zybo: no PYNQ overlay: ${why}`, result: null });
  await P.createProject({ name: 'none', template: 'regs-zynq' });
  assert.deepEqual(await run('none'), no(`it has no bitstream yet: ${AGAIN}`));
  assert.equal(fs.existsSync(at('none', dir)), false);
  const { e } = await built(name);
  put(name, `${dir}/old.txt`, 'of before');
  assert.deepEqual(await run(name, 'zybo'), { status: 'ok', lines: ['Write PYNQ Overlay: zybo', ...LINES], error: null, result: { node: 'zybo', dir, files: NAMES } });
  assert.deepEqual(fs.readdirSync(at(name, dir)).sort(), [...NAMES].sort());
  assert.deepEqual(fs.readFileSync(at(name, `${dir}/cnt_regs.bit`)), fs.readFileSync(at(name, e.image)));
  if (PY) {
    const r = tryIt(at(name, dir), 'cnt_regs');
    assert.deepEqual(r.methods, ['read_count', 'read_enable', 'read_period', 'write_clear', 'write_enable', 'write_period']);
    assert.deepEqual(r.log, [['download', 'cnt_regs.bit'], ['divisors', 31.25], ['fclk0', 50]], 'the Zybo\'s FCLK0');
  }
  put(name, e.image, small(4000));
  assert.deepEqual(await run(name), no('its bitstream is another device\'s: its ID code is 0x03722093, not 0x03727093'));
  await P.writeFile(name, 'zybo/counter.vhd', `${await P.readFile(name, 'zybo/counter.vhd')}\n`);
  assert.deepEqual(await run(name), no(`its bitstream is out of date (zybo/counter.vhd changed since its last build): ${AGAIN}`));
  await assert.rejects(startPynqOverlay(name, { node: 'uno' }), { message: 'node: no Zynq device \'uno\' on the bench (its Zynq devices: zybo)', status: 400 });
  await P.createProject({ name: 'gates', template: 'gates-fpga' });
  await assert.rejects(startPynqOverlay('gates'), (x) => /^the project 'gates' has no Zynq board on its bench \(.*PYNQ-Z1.*\): PYNQ is a Zynq board's$/.test(x.message));
});

test('#9247 pynqOverlay: no map, one missing, on another bus or in error refused; a function in the PL, EMIO lines and an interrupt (#4692) said', async () => {
  const node = { id: 'z', kind: 'fpga', board: 'pynq-z1', module: 'm', psMap: 'z/r.regs.json' }, bytes = small(400, Z20);
  const map = (o) => JSON.stringify({ format: 'silinx-regmap', version: 1, name: 'r', bus: 'axi', registers: [{ name: 'a', addr: 0, width: 8, access: 'rw' }], ...o });
  const go = (n, text, files = ['z/r.regs.json', 'z/f.c']) => pynqOverlay(n, { files, text: async () => text, entry: { state: 'up to date', image: 'b' }, read: async () => bytes });
  const why = async (...a) => (await go(...a)).error;
  assert.equal(await why({ ...node, psMap: undefined }, ''), 'z: no PYNQ overlay: it has no PS register map (its properties\' PS register map, an AXI4-Lite one): the overlay\'s Python reads and writes its registers');
  assert.equal(await why(node, '', []), 'z: no PYNQ overlay: no register map z/r.regs.json in the project');
  assert.equal(await why(node, map({ bus: 'spi' })), 'z: no PYNQ overlay: z/r.regs.json: it is on SPI, not AXI4-Lite');
  assert.equal(await why(node, map({ base: 4 })), 'z: no PYNQ overlay: z/r.regs.json: the AXI base address \'0x00000004\' is not a 4 KB window\'s in M_AXI_GP0\'s 0x40000000 to 0x7FFFFFFF');
  assert.match(await why(node, '{'), /^z: no PYNQ overlay: z\/r\.regs\.json: not a register map: /);
  const r = await go(node, map());
  assert.deepEqual([r.dir, r.lines.length], ['build/nodes/z/pynq', 2]);
  assert.match(r.files[3].data, /in the PL of the Digilent PYNQ-Z1, driven from Python/);
  assert.match(r.files[2].data, /^FCLK0_MHZ = 100 {2}#/m);
  assert.equal((await go({ ...node, psFn: 'z/f.c', psEmio: { 0: 'led[0]' } }, map())).lines[2], 'z: its program\'s function in the PL (z/f.c) and its GPIO\'s EMIO lines: in the bitstream, not described to PYNQ.');
  const irq = await go(node, map({ irq: 'tick' }));
  assert.deepEqual(irq.lines.slice(2), ['z: its register map\'s interrupt (tick): in the bitstream, not described to PYNQ.']);
  assert.deepEqual(irq.files.slice(1).map((f) => f.data), r.files.slice(1).map((f) => f.data));   // (its description, driver and notebook as with none)
  assert.equal((await go({ ...node, psFn: 'z/f.c', psEmio: { 0: 'led[0]' } }, map({ irq: 'tick' }))).lines[2], 'z: its program\'s function in the PL (z/f.c), its GPIO\'s EMIO lines and its register map\'s interrupt (tick): in the bitstream, not described to PYNQ.');
  assert.match((await go({ ...node, psClocks: { fclk0: 50e6 } }, map())).files[2].data, /^FCLK0_MHZ = 50 {2}#/m);
});

test('#9247 the MCP: run_process pynq, the same files and lines, no warnings; a toolchain refused', async () => {
  const name = 'pmcp';
  await built(name);
  const args = { project: name, process: 'pynq' };
  const r = await ok('run_process', { ...args, node: 'zybo' }), d = r.data;
  assert.deepEqual([d.ok, d.errors, d.warnings, d.log], [true, [], [], ['Write PYNQ Overlay: zybo', ...LINES]]);
  assert.deepEqual(NAMES.filter((f) => !fs.existsSync(at(name, `build/nodes/zybo/pynq/${f}`))), []);
  assert.match((await call('run_process', { ...args, toolchain: 'vivado' })).text, /toolchain: a PYNQ overlay is made of the bitstream already built \(no toolchain to choose\)/);
});

test('#9247 the browser edition: the server\'s files and lines, in a zip to download and in a workspace folder; refused as the server', async () => {
  const name = 'pbro', { node } = await built(name);
  await run(name);
  const files = Object.fromEntries(await Promise.all((await P.fileTree(name)).map(async (f) => [f, await P.readFile(name, f)])));
  const all = [], build = { files: { 'build/nodes/zybo/pynq/old.txt': 'x' } }, inFolder = [], bit = small(4000, Z20);
  let state = 'up to date';
  const overlay = localPynqOverlay({ store: { kind: 'folder', writeBuild: async (_n, f) => { inFolder.push(f); } }, load: async () => ({ json: await P.readProject(name), files }), addJob: (j) => { all.push(j); return j; }, jobId: () => `b${all.length}`,
    buildOf: () => build, buildFile: async () => bit, bitEntry: async (_n, id) => { assert.equal(id, node.id); return { state, image: 'top.bit', reason: 'x' }; } });
  const ended = async () => { while (all.at(-1).status === 'running') await new Promise((r) => setTimeout(r, 5)); return all.at(-1); };
  await overlay(name);
  const j = await ended();
  assert.deepEqual([j.status, j.error, j.lines], ['ok', null, ['Write PYNQ Overlay: zybo', ...LINES]]);
  assert.deepEqual(Object.keys(build.files), NAMES.map((f) => `build/nodes/zybo/pynq/${f}`));
  assert.deepEqual(inFolder, Object.keys(build.files));
  assert.equal(j.download.filename, 'cnt_regs_pynq.zip');
  const zip = await readZip(new Uint8Array(await (await fetch(j.download.url)).arrayBuffer()), browserCodec());
  assert.deepEqual(zip.map((f) => f.path), NAMES.map((f) => `cnt_regs_pynq/${f}`));
  for (const f of zip) assert.deepEqual(Buffer.from(f.data), fs.readFileSync(at(name, `build/nodes/zybo/pynq/${path.basename(f.path)}`)), f.path);
  URL.revokeObjectURL(j.download.url);
  state = 'out of date';
  await overlay(name, 'zybo');
  const refused = `zybo: no PYNQ overlay: its bitstream is out of date (x): ${AGAIN}`;
  assert.deepEqual([(await ended()).lines, all.at(-1).error], [['Write PYNQ Overlay: zybo', `ERROR: ${refused}`], refused]);
  await assert.rejects(overlay(name, 'nope'), { message: 'node: no Zynq device \'nope\' on the bench (its Zynq devices: zybo)' });
});

test('#9247 pynqNode: which Zynq of a bench of several', async () => {
  const pj = await P.readProject('pyn'), files = await P.fileTree('pyn'), bench = JSON.parse(await P.readFile('pyn', 'bench.circ.json'));
  const part = bench.parts.find((p) => /^fpga-/.test(p.type));
  bench.parts.push({ ...part, id: 'F9', label: 'arty', type: 'fpga-arty-z7' });
  const two = JSON.stringify(bench);
  assert.equal(pynqNode('pyn', pj, files, two).error, 'node: the bench has 2 Zynq devices (zybo, arty): say which');
  assert.equal(pynqNode('pyn', pj, files, two, 'arty').node.id, 'arty');
});
