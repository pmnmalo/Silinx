// MCP: New Source's PS Program (Zynq) for a Zynq board alone and beside other devices of the bench (#11686): an FPGA, a
// microcontroller, a terminal, a second Zynq. The same each time: its starter in its folder's ps/, the first one made its
// device's PS program (the setting of its part), a later one its file only, one set by hand kept; refused for another
// device and for the bench, nothing written; the program and the bench written both or neither.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-new-source-ps-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const mcp = mcpTools(handle), ok = mcp.ok;
const call = async (name, args) => { const { text, isError } = await mcp.call(name, args); return { text, isError }; };
const BENCH = 'bench.circ.json';
const at = (name, rel) => path.join(tmp, 'ws', name, rel);
const benchText = (name) => fs.readFileSync(at(name, BENCH), 'utf8');
// each part's PS program: { label: path or null }
const programs = (name) => Object.fromEntries(JSON.parse(benchText(name)).parts.map((p) => [p.label, p.ps ?? null]));
const has = (name, rel) => fs.existsSync(at(name, rel));
// a multi-device project, its bench holding `parts` ([type, label])
async function bench(name, parts) {
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: BENCH, operations: parts.map(([type, label], i) => ({ op: 'add', type, at: [0, 80 * i], label })) });
}
const ps = (project, name, node) => call('new_source', { project, type: 'ps', name, ...(node ? { node } : {}) });
const made = (rel) => `Created PS Program (Zynq) '${rel}'.`;
const BOARDS = 'the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7';

const ZYBO = ['fpga-zybo-z7', 'zybo'];
for (const [what, project, other] of [['an FPGA', 'fpga', ['fpga-basys2', 'b2']], ['a microcontroller', 'mcu', ['arduino-uno', 'uno']], ['a terminal', 'term', ['terminal', 'pc']]]) {
  test(`#11686 new_source ps: a Zynq beside ${what}: its starter in its ps/, the first its program, a later one its file only`, async () => {
    await bench(project, [other, ZYBO]);
    assert.deepEqual(await ps(project, 'main', 'zybo'), { text: made('zybo/ps/main.c'), isError: false });
    assert.match(fs.readFileSync(at(project, 'zybo/ps/main.c'), 'utf8'), /Hello from the Cortex-A9 of Digilent Zybo Z7/);
    assert.deepEqual(programs(project), { [other[1]]: null, zybo: 'zybo/ps/main.c' });
    const once = benchText(project);
    assert.deepEqual(await ps(project, 'blink', 'zybo'), { text: made('zybo/ps/blink.c'), isError: false });
    assert.equal(benchText(project), once, 'the bench as it was: a later program is a file only');
    // (nothing of its PS to say by Check Bench)
    const c = await ok('check_drawing', { project, file: BENCH });
    assert.deepEqual(c.text.split('\n').filter((l) => /PS/.test(l) && /WARNING|ERROR|no PS's program/.test(l)), []);
  });
}

test('#11686 new_source ps: a Zynq alone, as before: the same file and the same setting of its part', async () => {
  await ok('new_project', { name: 'alone', board: 'zybo-z7' });
  assert.deepEqual(await ps('alone', 'main'), { text: made('zybo_z7/ps/main.c'), isError: false });
  assert.deepEqual(await ps('alone', 'blink'), { text: made('zybo_z7/ps/blink.c'), isError: false });
  assert.deepEqual(Object.values(programs('alone')), ['zybo_z7/ps/main.c']);
});

test('#11686 new_source ps: two Zynq devices, each its own program and its own board\'s starter', async () => {
  await bench('two', [ZYBO, ['fpga-pynq-z1', 'pynq']]);
  assert.deepEqual(await ps('two', 'main', 'pynq'), { text: made('pynq/ps/main.c'), isError: false });
  assert.deepEqual(programs('two'), { zybo: null, pynq: 'pynq/ps/main.c' });
  assert.match(fs.readFileSync(at('two', 'pynq/ps/main.c'), 'utf8'), /Hello from the Cortex-A9 of .*PYNQ-Z1/);
  assert.deepEqual(await ps('two', 'main', 'zybo'), { text: made('zybo/ps/main.c'), isError: false });
  const both = { zybo: 'zybo/ps/main.c', pynq: 'pynq/ps/main.c' };
  assert.deepEqual(programs('two'), both);
  // (a later one of each: its file only, neither device's program changed)
  for (const d of ['zybo', 'pynq']) assert.deepEqual(await ps('two', 'blink', d), { text: made(`${d}/ps/blink.c`), isError: false });
  assert.deepEqual(programs('two'), both);
});

test('#11686 new_source ps: a program set by hand is kept, the next one its file only; its own file there or deleted', async () => {
  await bench('hand', [ZYBO, ['fpga-basys2', 'b2']]);
  await ok('edit_circuit', { project: 'hand', path: BENCH, operations: [{ op: 'set', id: 'F1', ps: 'zybo/ps/mine.c' }] });
  assert.ok(has('hand', 'zybo/ps/mine.c'));
  const before = benchText('hand'), mine = fs.readFileSync(at('hand', 'zybo/ps/mine.c'), 'utf8');
  assert.equal(programs('hand').zybo, 'zybo/ps/mine.c');
  assert.deepEqual(await ps('hand', 'main', 'zybo'), { text: made('zybo/ps/main.c'), isError: false });
  assert.ok(has('hand', 'zybo/ps/main.c'));
  assert.equal(benchText('hand'), before);
  assert.equal(fs.readFileSync(at('hand', 'zybo/ps/mine.c'), 'utf8'), mine);
  await ok('delete_file', { project: 'hand', path: 'zybo/ps/mine.c' });
  assert.deepEqual(await ps('hand', 'other', 'zybo'), { text: made('zybo/ps/other.c'), isError: false });
  assert.equal(programs('hand').zybo, 'zybo/ps/mine.c');
});

test('#11686 new_source ps: refused for a device with no PS, the bench and a place out of ps/, nothing written', async () => {
  await bench('no', [['fpga-basys2', 'b2'], ZYBO, ['arduino-uno', 'uno']]);
  const before = benchText('no');
  assert.deepEqual(await ps('no', 'main', 'b2'), { text: `new_source: b2 has no PS: a Zynq board's (${BOARDS})`, isError: true });
  const b = await ps('no', 'main', 'bench');
  assert.ok(b.isError && b.text.startsWith('new_source: PS Program (Zynq): not a source of the bench: '), b.text);
  assert.equal((await ps('no', 'main', 'uno')).isError, true);
  assert.deepEqual(await call('new_source', { project: 'no', type: 'ps', name: 'main', node: 'zybo', location: 'zybo/src' }),
    { text: 'new_source: its PS\'s program zybo/src/main.c is not in zybo/ps/', isError: true });
  assert.equal(benchText('no'), before);
  for (const f of ['b2/ps/main.c', 'ps/main.c', 'src/main.c', 'zybo/src/main.c', 'uno/ps/main.c']) assert.equal(has('no', f), false, f);
});

test('#11686 import_source with ps: the first .c imported its device\'s program beside others too, never over one set; none for a header', async () => {
  const ex = path.join(tmp, 'exchange');
  fs.mkdirSync(ex, { recursive: true });
  process.env.SILINX_MCP_FOLDER = ex;
  for (const f of ['led.h', 'app.c', 'led.c', 'next.c']) fs.writeFileSync(path.join(ex, f), `/* ${f} */\n`);
  const add = (project, files, node) => ok('import_source', { project, files, ps: true, ...(node ? { node } : {}) });
  await bench('imp', [['fpga-basys2', 'b2'], ZYBO, ['fpga-pynq-z1', 'pynq']]);
  const none = benchText('imp');
  await add('imp', ['led.h'], 'zybo');
  assert.equal(benchText('imp'), none, 'a header is no program');
  // (several at once: the first .c, as for a Zynq alone)
  assert.match((await add('imp', ['led.h', 'app.c', 'led.c'], 'pynq')).text, /Added 3 source file\(s\)\.$/m);
  assert.deepEqual(programs('imp'), { b2: null, zybo: null, pynq: 'pynq/ps/app.c' });
  await add('imp', ['led.c'], 'zybo');
  assert.deepEqual(programs('imp'), { b2: null, zybo: 'zybo/ps/led.c', pynq: 'pynq/ps/app.c' });
  const set = benchText('imp');
  await add('imp', ['next.c'], 'zybo');
  assert.ok(has('imp', 'zybo/ps/next.c'));
  assert.equal(benchText('imp'), set, 'one set already is kept');
  // (one set by hand)
  await bench('imph', [ZYBO, ['arduino-uno', 'uno']]);
  await ok('edit_circuit', { project: 'imph', path: BENCH, operations: [{ op: 'set', id: 'F1', ps: 'zybo/ps/mine.c' }] });
  await add('imph', ['app.c'], 'zybo');
  assert.equal(programs('imph').zybo, 'zybo/ps/mine.c');
  // (a project of before its devices' folders, its ps/ at the root: the project's setting)
  const old = { board: 'zybo-z7', files: [] }, kept = [];
  const { importedPs } = await import('../core/zynq-ps-new.js');
  await importedPs({ readProject: async () => old, readFile: async () => JSON.stringify({ parts: [{ id: 'F1', type: 'fpga-zybo-z7', x: 0, y: 0, label: 'zybo_z7' }], wires: [] }), writeFile: async () => assert.fail('the bench is not written'), updateProject: async (n, fn) => { kept.push(fn(old).ps); } }, 'old', ['ps/main.c'], old, {});
  assert.deepEqual(kept, ['ps/main.c']);
  // (alone: the same)
  await ok('new_project', { name: 'impa', board: 'zybo-z7' });
  await add('impa', ['led.h', 'app.c', 'led.c']);
  assert.deepEqual(programs('impa'), { zybo_z7: 'zybo_z7/ps/app.c' });
});

test('#11686 a lone Zynq with no constraints file: its first program set, made or imported', async () => {
  for (const [name, make] of [['bare1', () => ps('bare1', 'app')], ['bare2', () => call('import_source', { project: 'bare2', files: ['app.c'], ps: true })]]) {
    await bench(name, [ZYBO]);
    assert.equal((await make()).isError, false);
    assert.deepEqual(programs(name), { zybo: 'zybo/ps/app.c' });
  }
});

test('#11686 a lone Zynq\'s program set in its silinx.json only, not on its part: kept, made or imported, in both places', async () => {
  const P = await import('../server/projects.js');
  const MINE = 'zybo_z7/ps/mine.c', text = 'int main(void) { for (;;) ; }\n';
  const { newPsProgram } = await import('../core/zynq-ps-new.js');
  for (const format of ['its format', 'no format']) {
    for (const [how, make] of [['new_source', (n) => ps(n, 'app')], ['import_source', (n) => call('import_source', { project: n, files: ['app.c'], ps: true })],
      ['newPsProgram', async (n) => { assert.deepEqual(await newPsProgram(P, n, null, 'zybo_z7/ps/app.c', 'int x;\n'), { set: false }); return { isError: false }; }]]) {
      const name = `json_${how}_${format.replace(' ', '_')}`, what = `${how}, ${format}`;
      await ok('new_project', { name, board: 'zybo-z7' });
      const json = JSON.parse(fs.readFileSync(at(name, 'silinx.json'), 'utf8'));
      if (format === 'no format') delete json.format;
      fs.writeFileSync(at(name, 'silinx.json'), JSON.stringify({ ...json, ps: MINE }));
      fs.mkdirSync(at(name, 'zybo_z7/ps'), { recursive: true });
      fs.writeFileSync(at(name, MINE), text);
      assert.deepEqual([(await P.readProject(name)).ps, programs(name)], [MINE, { zybo_z7: null }], what);
      const r = await make(name);
      assert.equal(r.isError, false, r.text);
      assert.ok(has(name, 'zybo_z7/ps/app.c'), what);
      // (on its part only when a write of the project moved it there, as an import's does: the same one)
      assert.equal((await P.readProject(name)).ps, MINE, what);
      assert.ok([null, MINE].includes(programs(name).zybo_z7), `${what}: ${programs(name).zybo_z7}`);
      assert.equal(fs.readFileSync(at(name, MINE), 'utf8'), text);
    }
  }
});

test('#11686 the program and its device\'s setting: both written or neither', async () => {
  await bench('half', [ZYBO, ['fpga-basys2', 'b2']]);
  const before = benchText('half'), P = await import('../server/projects.js');
  const { newPsProgram } = await import('../core/zynq-ps-new.js');
  const full = { ...P, writeFile: async (n, p, ...r) => { if (p === BENCH) throw new Error('no space left on the disk'); return P.writeFile(n, p, ...r); } };
  await assert.rejects(newPsProgram(full, 'half', 'zybo', 'zybo/ps/main.c', 'int main(void) { }\n'),
    { message: 'no space left on the disk\nNothing was changed: what was done before the error was taken back.' });
  assert.equal(has('half', 'zybo/ps/main.c'), false);
  assert.equal(benchText('half'), before);
});

test('#11686 the same in the browser edition\'s store; the device beside others, whether its bench is written', async () => {
  const [{ browserStore, projectOps }, { memStorage }, Z] = await Promise.all([import('../web/js/project-store.js'), import('./fixtures/mem-storage.js'), import('../core/zynq-ps-new.js')]);
  const store = browserStore(memStorage()), ops = projectOps(() => store, {});
  await ops.create({ name: 'Nw', template: 'empty', start: 'multi' });
  await bench('copy', [['fpga-basys2', 'b2'], ZYBO]);
  await ops.writeFile('Nw', BENCH, benchText('copy'));
  const P = { readProject: (n) => ops.project(n), fileTree: async (n) => (await ops.project(n)).fileTree, readFile: (n, p) => ops.readFile(n, p), writeFile: (n, p, t) => ops.writeFile(n, p, t), deleteFile: (n, p, o) => ops.deleteFile(n, p, o) };
  const now = async () => { const pj = await P.readProject('Nw'); return [pj, { files: pj.fileTree, texts: { [BENCH]: await P.readFile('Nw', BENCH) } }]; };
  const [pj, at] = await now();
  assert.deepEqual(['zybo/x', 'b2/x', 'src/x'].map((p) => [Z.hasPs(pj, p, at), Z.psDevice(pj, p, at)]), [[true, 'zybo'], [false, 'b2'], [false, null]]);
  assert.equal(Z.psOnBench(pj, 'zybo/ps/main.c', at), true);
  assert.deepEqual(await Z.newPsProgram(P, 'Nw', 'zybo', 'zybo/ps/main.c', 'int main(void) { }\n'), { set: true });
  assert.equal(await P.readFile('Nw', 'zybo/ps/main.c'), 'int main(void) { }\n');
  assert.equal(JSON.parse(await P.readFile('Nw', BENCH)).parts.find((p) => p.label === 'zybo').ps, 'zybo/ps/main.c');
  assert.equal(Z.psOnBench(...[...await now()].toSpliced(1, 0, 'zybo/ps/blink.c')), false);
  assert.deepEqual(await Z.newPsProgram(P, 'Nw', 'zybo', 'zybo/ps/blink.c', 'int x;\n'), { set: false });
  await assert.rejects(Z.newPsProgram(P, 'Nw', 'gone', 'gone/ps/main.c', ''), /^Error: no device 'gone' on the bench\nNothing was changed/);
  assert.equal((await P.fileTree('Nw')).includes('gone/ps/main.c'), false);
});
