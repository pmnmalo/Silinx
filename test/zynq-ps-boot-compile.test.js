// Compile PS Program's boot image with its bitstream (#4692), in the local server (server/zynq-ps-compile.js, a stand-in for
// the compiler) and the browser edition (web/js/api-local-ps.js, web/js/api-local-lone.js): the bitstream of the last build put in the
// image when it is up to date, on a bench of several devices (its build plan's record) and for a Zynq alone (its own,
// core/lone-build-record.js); none yet, out of date or with no record: left out, the line or the warning exact; a build that
// starts from the synthesis takes the record and the boot image away, one that fails leaves none, a later step's leaves the record.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig, ROOT } from './server-helpers.js';
import { loneSources, loneZynq } from '../core/lone-build-record.js';
import { readPlan } from '../core/bench-plan-read.js';
import { buildRecord } from '../core/bench-plan.js';
import { loneBuildRecord } from '../web/js/api-local-lone.js';
import { localPsProgram } from '../web/js/api-local-ps.js';
import { writeElf32 } from './fixtures/arm-gcc-stub/elf.mjs';
import { small } from './zynq-ps-boot-lib.mjs';

const STUB = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
const WIN = process.platform === 'win32' ? 'the stand-in for arm-none-eabi-gcc is a script run by its #! line, not on Windows' : false;
let tmp;
before(async () => { tmp = await scratchEnv('silinx-ps-boot-'); await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': STUB } }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startPsCompile } = await import('../server/zynq-ps-compile.js');
const { takeBuildRecord, writeBuildRecord, readBuildPlan, projectSystemOf } = await import('../server/bench-plan.js');
const { recorded, entry } = await import('../server/lone-zynq.js');

const MAIN = 'int main(void) { for (;;) { } }\n', AGAIN = 'run Generate Programming File, then Compile PS Program', Z20 = 0x03727093;
const LINE = (id, size, pl) => `${id}: its boot image build/nodes/${id}/ps/out/BOOT.bin, ${size} bytes: in the root of a microSD card (FAT), the board's boot jumper on SD, it ${pl ? `configures the PL (its bitstream, ${pl} bytes packed) and ` : ''}starts the program at power-on (not proved on a board yet)`;
const bootLines = (lines) => lines.filter((l) => /its boot image/.test(l));
const packed = (l) => /bitstream, (\d+) bytes packed/.exec(l)?.[1];
const at = (name, f) => path.join(P.projectDir(name), f);
const put = (name, f, data) => { fs.mkdirSync(path.dirname(at(name, f)), { recursive: true }); fs.writeFileSync(at(name, f), data); };
async function compile(name, node) {
  const j = await waitJob(jobs, (await startPsCompile(name, node ? { node } : {})).id);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  return { said: bootLines(j.lines), warnings: j.result.warnings, size: fs.statSync(at(name, j.result.boot)).size };
}

test('#4692 a System\'s Zynq: its bitstream in the boot image when its build plan says it is up to date; out of date, none, another device\'s: a warning, counted', { skip: WIN }, async () => {
  const name = 'zsys';
  await P.createProject({ name, template: 'regs-zynq' });
  const none = await compile(name, 'zybo');
  assert.deepEqual(none, { said: [`${LINE('zybo', none.size)}.`, `WARNING: zybo: its boot image does not configure the PL, which this program uses: it has no bitstream yet: ${AGAIN}.`], warnings: 1, size: none.size });
  // its bitstream, with the record of its sources as its build writes it
  const e = (await readBuildPlan(name)).nodes.find((x) => x.id === 'zybo');
  put(name, e.image, small(4000, Z20));
  assert.equal((await compile(name, 'zybo')).said[1], `WARNING: zybo: its boot image does not configure the PL, which this program uses: its bitstream is out of date (its last build left no record of its sources): ${AGAIN}.`);
  const node = (await projectSystemOf(name)).model.nodes.find((n) => n.id === 'zybo');
  await writeBuildRecord(name, node, await takeBuildRecord(name, node, e.sources));
  const ok = await compile(name, 'zybo');
  assert.deepEqual(ok, { said: [`${LINE('zybo', ok.size, packed(ok.said[0]))}.`], warnings: 0, size: ok.size });
  assert.ok(+packed(ok.said[0]) > 1000 && ok.size > none.size + 1000);
  // (its program is none of the bitstream's sources)
  await P.writeFile(name, 'zybo/ps/main.c', MAIN);
  assert.equal((await compile(name, 'zybo')).warnings, 0);
  put(name, e.image, small(4000));
  assert.equal((await compile(name, 'zybo')).said[1], 'WARNING: zybo: its boot image does not configure the PL, which this program uses: its bitstream is another device\'s: its ID code is 0x03722093, not 0x03727093.');
  put(name, e.image, small(4000, Z20));
  await P.writeFile(name, 'zybo/counter.vhd', `${await P.readFile(name, 'zybo/counter.vhd')}\n`);
  const old = await compile(name, 'zybo');
  assert.deepEqual(old, { said: [`${LINE('zybo', none.size)}.`, `WARNING: zybo: its boot image does not configure the PL, which this program uses: its bitstream is out of date (zybo/counter.vhd changed since its last build): ${AGAIN}.`], warnings: 1, size: none.size });
});

test('#4692 a Zynq alone: its build from the synthesis recorded once done, the record and the boot image of before gone as it starts; a failed one leaves none; a later step\'s leaves it', { skip: WIN }, async () => {
  const name = 'zalone';
  await P.createProject({ name, template: 'gpio-zynq' });
  const record = 'build/built-from.json', boot = 'build/nodes/zybo/ps/out/BOOT.bin';
  assert.equal((await entry(name)).state, 'not built');
  assert.match((await compile(name)).said[1], /^WARNING: zybo: .*: it has no bitstream yet: /);
  const image = (await entry(name)).image;
  const build = async () => { assert.deepEqual([fs.existsSync(at(name, record)), fs.existsSync(at(name, boot))], [false, false]); put(name, image, small(3000, Z20)); return 'built'; };
  assert.equal(await recorded(name, ['synth', 'bitgen'], build), 'built');
  assert.equal((await entry(name)).state, 'up to date');
  const ok = await compile(name);
  assert.deepEqual(ok, { said: [`${LINE('zybo', ok.size, packed(ok.said[0]))}.`], warnings: 0, size: ok.size });
  // a source changed; a run with no synthesis builds the netlist of before: still out of date
  const src = JSON.parse(fs.readFileSync(at(name, record), 'utf8')).sources, f = Object.keys(src).find((x) => /\.vhdl?$/.test(x));
  assert.ok(f && !Object.keys(src).some((x) => /\/(ps|sim)\//.test(x)), Object.keys(src).join(' '));
  await P.writeFile(name, f, `${await P.readFile(name, f)}\n`);
  assert.equal(await recorded(name, ['bitgen'], async () => 'later'), 'later');
  assert.deepEqual([(await entry(name)).state, (await entry(name)).reason], ['out of date', `${f} changed since its last build`]);
  assert.match((await compile(name)).said[1], /its bitstream is out of date \(/);
  await assert.rejects(recorded(name, ['synth'], async () => { throw new Error('no'); }), { message: 'no' });
  assert.deepEqual([fs.existsSync(at(name, record)), (await entry(name)).reason], [false, 'its last build left no record of its sources']);
  // (another project has none: its build as it was)
  await P.createProject({ name: 'gates', template: 'gates-fpga' });
  assert.equal(await entry('gates'), null);
  assert.equal(await recorded('gates', ['synth'], async () => 1), 1);
  assert.ok(!fs.existsSync(at('gates', record)));
});

test('#4692 the browser edition: a Zynq alone and one of several, the bitstream of the session\'s build in the boot image when it is up to date, the server\'s lines', async () => {
  const run = async ({ tool, args, tree }) => (tool === 'ld.lld' ? { ok: true, code: 0, text: '', files: { ...tree, out: { ...tree.out, [args.find((a) => /\.elf$/.test(a)).split('/').pop()]: writeElf32([{ addr: 0, bytes: new Uint8Array([0xfe, 0xff, 0xff, 0xea]), memsz: 0x4100 }]) } } }
    : { ok: true, code: 0, text: '', files: tree });
  for (const [example, node] of [['gpio-zynq', null], ['regs-zynq', 'zybo']]) {
    const name = `b-${example}`;
    await P.createProject({ name, template: example });
    const files = Object.fromEntries(await Promise.all((await P.fileTree(name)).map(async (f) => [f, await P.readFile(name, f)])));
    const json = { ...await P.readProject(name), trusted: true }, build = { files: {} }, all = new Map(), written = {}, removed = [];
    const load = async () => ({ json, files }), buildOf = () => build, buildFile = async (_n, f) => build.files[f];
    const folder = () => ({ writeBuild: async (_n, f, d) => { written[f] = d; }, removePath: async (_n, f) => { removed.push(f); } });
    const lone = () => loneBuildRecord(name, { load, buildOf, buildFile, folder });
    const system = async () => {
      const sys = (await projectSystemOf(name)).model, paths = Object.keys(files), read = (f) => build.files[f] ?? files[f];
      return { sys, plan: await readPlan(sys, { files: paths, read, built: async (f) => !!build.files[f] }) };
    };
    const bitEntry = async (_n, id) => await (await lone())?.entry() ?? (await system()).plan.nodes.find((e) => e.id === id);
    const ps = localPsProgram({ store: () => ({ kind: 'browser', load }), addJob: (j) => { all.set(j.id, j); return j; }, jobId: () => `j${all.size}`, buildOf, bitEntry, buildFile, run });
    const go = async () => {
      const j = all.get((await ps(name, node)).job);
      while (j.status === 'running') await new Promise((r) => setTimeout(r, 2));
      assert.equal(j.status, 'ok', j.error);
      return bootLines(j.lines);
    };
    assert.equal((await go())[1], `WARNING: zybo: its boot image does not configure the PL, which this program uses: it has no bitstream yet: ${AGAIN}.`, example);
    if (node) {
      const { sys, plan } = await system(), e = plan.nodes.find((x) => x.id === node);
      const { textHashes } = await import('../core/bench-plan-read.js');
      build.files[e.image] = small(3000, Z20);
      build.files['build/nodes/zybo/built-from.json'] = JSON.stringify(buildRecord(sys.nodes.find((n) => n.id === node), e.sources, await textHashes(e.sources, (f) => files[f])));
      assert.equal(await lone(), null, 'one of several: its build plan\'s');
    } else {
      const r = await lone();
      await r.start();
      assert.ok(!build.files['build/nodes/zybo/ps/out/BOOT.bin'] && removed.includes('build/nodes/zybo/ps/out/BOOT.bin'));
      build.files[(await r.entry()).image] = small(3000, Z20);
      await r.done();
      assert.equal(written['build/built-from.json'], build.files['build/built-from.json']);
      // (the local server's record, the same)
      put(name, (await entry(name)).image, small(3000, Z20));
      put(name, 'build/built-from.json', written['build/built-from.json']);
      assert.equal((await entry(name)).state, 'up to date');
    }
    const [line, ...more] = await go();
    assert.equal(line, `${LINE('zybo', build.files['build/nodes/zybo/ps/out/BOOT.bin'].length, packed(line))}.`);
    assert.deepEqual(more, []);
    const f = Object.keys(files).find((x) => /^zybo\/[^/]+\.vhdl?$/.test(x));
    files[f] += '\n';
    assert.equal((await go())[1], `WARNING: zybo: its boot image does not configure the PL, which this program uses: its bitstream is out of date (${f} changed since its last build): ${AGAIN}.`, example);
  }
});

test('#4692 a Zynq alone\'s sources: its folder\'s and the project\'s, not its test benches\' nor its program\'s; no Zynq, none', () => {
  const pj = { name: 'p', board: 'zybo-z7', boardVariant: '20', device: { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' }, top: 'top', constraints: 'z/top.xdc', ps: 'z/ps/main.c',
    files: [{ path: 'z/top.vhd', lang: 'vhdl', role: 'design' }, { path: 'z/tb.vhd', lang: 'vhdl', role: 'sim' }, { path: 'lib/x.vhd', lang: 'vhdl', role: 'design' }] };
  const files = ['z/top.vhd', 'z/tb.vhd', 'z/top.xdc', 'z/ps/main.c', 'z/sim/t.vhd', 'lib/x.vhd', 'lib/y.vhd'], node = loneZynq(pj, files, null);
  assert.equal(node.id, 'z');
  assert.deepEqual(loneSources(pj, node, files), ['lib/x.vhd', 'z/top.vhd', 'z/top.xdc']);
  assert.equal(loneZynq({ ...pj, board: 'basys3', boardVariant: undefined, device: { family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' } }, files, null), null);
});
