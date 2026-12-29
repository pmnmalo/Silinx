// A project of before whose silinx.json has its logic analyzer's settings (#11281, core/capture-migrate.js), as it opens: on its
// device's part; of several devices, whose every FPGA was built with them, on every FPGA, a placed circuit's too, never over one's
// own; its version kept first, once; of an older format in the same opening; put back when it cannot be written; not trusted, left
// as it is and still read. On the server: two Basys2 built after it with the core as before, the one it does not fit refused.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openMigration } from '../core/project-open.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { projectBenchModel } from '../core/project-bench-model.js';
import { projectFromBench } from '../core/device-settings.js';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

const CAP = { probes: ['count'], clock: 'clk', depth: 16, pre: 2 }, OTHER = { ...CAP, depth: 64 };
const part = (label, more = {}) => ({ id: `F_${label}`, type: 'fpga-basys2', x: 0, y: 0, label, module: 'top', ...more });
const doc = (name, ...parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name, parts, wires: [] });

function memory(project, texts, { version = 7, fail = null } = {}) {
  const files = { ...texts }, log = [];
  let pj = project, v = version;
  const read = async (f) => files[f];
  const seen = () => ({ project: projectFromBench(pj, files[BENCH_PATH]), files: Object.keys(files), read });
  const io = { name: 'p', ...seen(), version: async () => v, keepVersion: async () => { log.push('version'); }, refresh: async () => seen(),
    writeFile: async (f, x) => { log.push(`write ${f}`); files[f] = x; },
    writeProject: async (j) => { if (fail) throw new Error(fail); log.push('silinx.json'); pj = j; v = 7; },
    renameFile: async () => {}, deleteFile: async (f) => { delete files[f]; } };
  return { io, files, log, json: () => pj, parts: (f = BENCH_PATH) => JSON.parse(files[f]).parts };
}
const LINE = (which, names) => `Project "p": its logic analyzer's settings on its bench's ${which} (${names}), each its own now, its version before kept.`;

async function inPortuguese(check) {
  const { t, setLanguage, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const had = globalThis.document;
  globalThis.document ??= { documentElement: {}, querySelectorAll: () => [], dispatchEvent() {} };
  try { setLanguage('pt'); check(t); } finally { setLanguage('en'); if (had) globalThis.document = had; else delete globalThis.document; }
}

test('#11281 two FPGAs: on both as the project opens, its version kept first; then nothing', async () => {
  const m = memory({ version: 7, files: [], capture: CAP }, { [BENCH_PATH]: doc('bench', part('aa'), part('bb'), { id: 'U', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }) });
  assert.deepEqual(await openMigration(m.io), { migrated: [], removed: [], refused: null, moved: LINE('FPGAs', 'aa, bb') });
  assert.deepEqual([m.log, m.parts().map((p) => p.capture), 'capture' in m.json()], [['version', `write ${BENCH_PATH}`, 'silinx.json'], [CAP, CAP, undefined], false]);
  assert.equal(await openMigration({ ...m.io, ...await m.io.refresh() }), null);
  await inPortuguese((t) => assert.equal(t(LINE('FPGAs', 'aa, bb')), 'Projeto "p": as definições do seu analisador lógico nas FPGAs da sua bancada (aa, bb), agora próprias de cada uma, guardada antes a sua versão.'));
});

test('#11281 a device\'s own settings stay; a single device\'s on its part; a placed circuit\'s FPGA too; no FPGA: nothing', async () => {
  const own = memory({ version: 7, files: [], capture: CAP }, { [BENCH_PATH]: doc('bench', part('aa', { capture: OTHER }), part('bb')) });
  assert.equal((await openMigration(own.io)).moved, LINE('FPGA', 'bb'));
  assert.deepEqual(own.parts().map((p) => p.capture), [OTHER, CAP]);
  const one = memory({ version: 7, files: [], capture: CAP }, { [BENCH_PATH]: doc('bench', part('basys2')) });
  assert.equal((await openMigration(one.io)).moved, LINE('FPGA', 'basys2'));
  assert.deepEqual([one.parts()[0].capture, 'capture' in one.json()], [CAP, false]);
  assert.equal(await openMigration({ ...one.io, ...await one.io.refresh() }), null);
  const sub = memory({ version: 7, files: [], capture: CAP }, { [BENCH_PATH]: doc('bench', part('aa'), { id: 'S1', type: 'module:node', x: 0, y: 0, label: 'S1' }), 'node.circ.json': doc('node', part('bb')), 'other.circ.json': doc('other', part('cc')) });
  assert.equal((await openMigration(sub.io)).moved, LINE('FPGAs', 'aa, bb'));
  assert.deepEqual([sub.parts('node.circ.json')[0].capture, sub.parts('other.circ.json')[0].capture], [CAP, undefined]);
  const none = memory({ version: 7, files: [], capture: CAP }, { [BENCH_PATH]: doc('bench') });
  assert.deepEqual([await openMigration(none.io), none.log], [null, []]);
});

test('#11281 of format 5: in the same opening as its description\'s; not written: put back, said', async () => {
  const old = memory({ version: 5, files: [], board: null, top: '', capture: CAP }, { [BENCH_PATH]: doc('bench', part('aa'), part('bb')) }, { version: 5 });
  const r = await openMigration(old.io);
  assert.equal(r.moved.split('\n').at(-1), LINE('FPGAs', 'aa, bb'));
  assert.deepEqual([old.parts().map((p) => p.capture), old.log.filter((l) => l === 'version').length], [[CAP, CAP], 1]);
  const text = doc('bench', part('aa'), part('bb')), bad = memory({ version: 7, files: [], capture: CAP }, { [BENCH_PATH]: text }, { fail: 'disk full' });
  assert.equal((await openMigration(bad.io)).moved, 'ERROR: Project "p": its logic analyzer\'s settings not put on its devices (disk full): left as it was, its version before kept.');
  assert.equal(bad.files[BENCH_PATH], text);
});

test('#11281 its version before not kept: put on its devices all the same, or not, each line saying so, in Portuguese too (#10853)', async () => {
  const two = doc('bench', part('aa'), part('bb')), NOT = 'WARNING: Project "p": its version before this opening\'s changes could not be kept (disk full).';
  const open = async (opts) => {
    const m = memory({ version: 7, files: [], capture: CAP }, { [BENCH_PATH]: two }, opts);
    return [(await openMigration({ ...m.io, keepVersion: async () => ({ error: 'disk full' }) })).moved.split('\n'), m];
  };
  const [done, m] = await open({}), [failed, bad] = await open({ fail: 'read-only' });
  assert.deepEqual(done, [NOT, LINE('FPGAs', 'aa, bb').replace('before kept', 'before not kept')]);
  assert.deepEqual([m.parts().map((p) => p.capture), 'capture' in m.json()], [[CAP, CAP], false]);
  assert.deepEqual(failed, [NOT, 'ERROR: Project "p": its logic analyzer\'s settings not put on its devices (read-only): left as it was, its version before not kept.']);
  assert.equal(bad.files[BENCH_PATH], two);
  await inPortuguese((t) => assert.deepEqual([done[1], failed[1]].map((l) => t(l)), [
    'Projeto "p": as definições do seu analisador lógico nas FPGAs da sua bancada (aa, bb), agora próprias de cada uma, sem ficar guardada antes a sua versão.',
    'ERROR: Projeto "p": as definições do seu analisador lógico não foram postas nos seus dispositivos (read-only): deixado como estava, sem ficar guardada antes a sua versão.']));
});

test('#11281 not trusted: left as it is, its settings still each FPGA\'s', async () => {
  const m = memory({ version: 7, files: [], capture: CAP, trusted: false }, { [BENCH_PATH]: doc('bench', part('aa', { capture: OTHER }), part('bb')) });
  assert.deepEqual([await openMigration(m.io), m.log], [null, []]);
  const { model } = projectBenchModel(m.io.project, { files: [BENCH_PATH], texts: m.files });
  assert.deepEqual(model.nodes.filter((n) => n.kind === 'fpga').map((n) => n.capture), [OTHER, CAP]);
});

test('#11281 on the server: two Basys2 of before, the core in the build of the one it fits, the other\'s refused as before', { timeout: 600000 }, async () => {
  const tmp = await scratchEnv('silinx-capture-migrate-');
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  const { call, ok } = mcpTools(handle);
  await ok('new_project', { name: 'old', start: 'multi' });
  await ok('edit_circuit', { project: 'old', path: BENCH_PATH, operations: ['aa', 'bb'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  for (const [node, reg] of [['aa', 'count'], ['bb', 'other']]) {
    await ok('write_file', { project: 'old', path: `${node}/constraints/top.ucf`, text: 'NET "clk" LOC = "B8";\nNET "led" LOC = "M5";\n' });
    await ok('write_file', { project: 'old', path: `${node}/top.v`, text: `module top(input clk, output led);\n  reg [3:0] ${reg} = 0;\n  always @(posedge clk) ${reg} <= ${reg} + 1'b1;\n  assign led = ${reg}[3];\nendmodule\n` });
    await ok('set_top', { project: 'old', node, top: 'top' });
  }
  await P.trustProject('old');
  const at = path.join(P.projectDir('old'), 'silinx.json');
  fs.writeFileSync(at, JSON.stringify({ ...JSON.parse(fs.readFileSync(at, 'utf8')), capture: CAP }, null, 2));
  const said = (s) => s.split('\n').filter((l) => /WARNING|ERROR|Logic analyzer/.test(l));
  const aa = (await ok('run_process', { project: 'old', process: 'synthesize', node: 'aa' })).text;
  assert.deepEqual(JSON.parse(await P.readFile('old', BENCH_PATH)).parts.map((p) => p.capture), [CAP, CAP]);
  assert.equal('capture' in JSON.parse(fs.readFileSync(at, 'utf8')), false);
  assert.deepEqual(said(aa), ['Logic analyzer: count[4]; 4 bits x 16 samples on clk, 2 before the trigger (the first sample); no block RAM (distributed RAM), read over JTAG USER1 (BSCAN_SPARTAN3).']);
  const bb = await call('run_process', { project: 'old', process: 'synthesize', node: 'bb' });
  assert.equal(bb.isError, true);
  assert.ok(bb.text.split('\n').includes("  capture: The probe 'count' is not a signal of the design (a signal's path below the top: count, u_ctl.state)."), bb.text);
});
