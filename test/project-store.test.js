// Unit tests of the browser edition's project storage (web/js/project-store.js): the browser's
// storage and a workspace folder on the disk (File System Access API, here an in-memory
// FileSystemDirectoryHandle: test/fixtures/fs-access-fake.js), behind the same project operations;
// a project in the folder is written exactly as the full application's server writes it
// (server/projects.js: silinx.json and the files).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scratchEnv, HERE } from './server-helpers.js';
import { projectFromBench, benchFromProject } from '../core/device-settings.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { fakeDirectory, dump } from './fixtures/fs-access-fake.js';
import { migrateOnce } from '../web/js/trust-records.js';
import { byLastUsed, browserStore, folderStore, projectOps as storeOps, copyProjects, projectJsonText, emptyProjectJson as emptyJson, saveBuildResults, readBuildResults, BUILD_REPORTS, BUILD_VIEW, RACY_MS } from '../web/js/project-store.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-store-test-'); });
after(async () => { await fsp.rm(tmp, { recursive: true, force: true }); });
const P = await import('../server/projects.js');
// (the browser edition's operations with device folders on, as web/js/api-local.js makes them, #7200)
const projectOps = (getStore, examples, options = {}) => storeOps(getStore, examples, options);

// the examples as the single-file build embeds them (scripts/build-standalone.mjs)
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
const EXDIR = path.join(HERE, '..', 'examples');
const EXAMPLES = Object.fromEntries(fs.readdirSync(EXDIR).filter((n) => fs.existsSync(path.join(EXDIR, n, 'silinx.json')))
  .map((n) => [n, { json: JSON.parse(fs.readFileSync(path.join(EXDIR, n, 'silinx.json'), 'utf8')), files: readTree(path.join(EXDIR, n)) }]));

// a project folder of the server's workspace as { 'path': text, 'dir/': null } (dump's shape)
function diskTree(dir, base = '', out = {}) {
  for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) { out[`${rel}/`] = null; diskTree(dir, rel, out); } else out[rel] = fs.readFileSync(path.join(dir, rel), 'utf8');
  }
  return out;
}
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
const under = (tree, name) => sorted(Object.fromEntries(Object.entries(tree).filter(([k]) => k.startsWith(`${name}/`) && k !== `${name}/`).map(([k, v]) => [k.slice(name.length + 1), v])));
import { memStorage } from './fixtures/mem-storage.js';   // (localStorage's interface, #4725)
const folder = () => { const root = fakeDirectory('Silinx-projects'); const store = folderStore(root); return { root, store, ops: projectOps(() => store, EXAMPLES) }; };

test('#3780 a design and simulation project: the server\'s (silinx.json text, src/ sim/, no constraints/); its kind kept by an import', async () => {
  const { root, ops } = folder();
  const pj = await ops.create({ name: 'Drawn', start: 'circuit' });
  await P.createProject({ name: 'Drawn', start: 'circuit' });
  const server = diskTree(P.projectDir('Drawn'));
  assert.deepEqual(under(await dump(root), 'Drawn'), sorted(server));
  assert.deepEqual(Object.keys(server).sort(), ['bench.circ.json', 'silinx.json', 'sim/', 'src/']);
  // (its description as its writer writes it: what it is its bench's, format 6, #7925)
  assert.equal(server['silinx.json'], projectJsonText('Drawn', benchFromProject(migrateProject(pj), server[BENCH_PATH]).json));
  assert.deepEqual([pj.kind, pj.profile, pj.onBench, pj.board, pj.constraints], [undefined, undefined, [], null, null]);
  // (the same refusals, the same messages)
  for (const [args, message] of [[{ name: 'D2', start: 'other' }, 'no start \'other\' (the starts: circuit, single, multi)'], [{ name: 'D3', start: 'circuit', template: 'blinky-fpga' }, 'a circuit starts empty or from a Circuit or simulation-only example (gates-circuit, breadboard-circuit, traffic-circuit, blinky-circuit, stopwatch-circuit, lock-circuit, rc-circuit, oscillator-circuit, debounce-circuit, pwm-circuit, ladder-circuit, nightlight-circuit, isqrt-sim, reaction-chip)'],
    [{ name: 'D4', kind: 'design' }, 'kind: no longer taken: give start (circuit, single, multi)']]) {
    await assert.rejects(ops.create(args), { message });
    if (!args.kind) await assert.rejects(P.createProject(args), { message });   // (kind: POST /api/projects's refusal, server-api's test)
  }
  const { normalizeProjectJson } = await import('../web/js/project-store.js');
  assert.deepEqual(['profile', 'board', 'kind'].map(k => normalizeProjectJson({ ...pj, board: 'basys2' }, 'Drawn').json[k]), [undefined, null, undefined]);   // (format 6: what it is its bench's, #7925 A3)
  assert.deepEqual(['profile', 'board'].map(k => normalizeProjectJson({ kind: 'design', board: 'basys2' }, 'Old').json[k]), ['logic', null], 'a description of before: its kind as its profile');
  assert.equal(normalizeProjectJson({ ...pj, profile: undefined, kind: 'other' }, 'Drawn').json.profile, undefined);
});

// #8645, #7892: a project asked by its start (circuit) in the browser edition's store, as the server's; kind, its older name,
// no longer taken, or a start that is none, refused with the server's message (server-api's test)
test('#7892 a project made by its start: circuit, as the server\'s; kind, or no such start, refused', async () => {
  const { root, ops } = folder();
  const pj = await ops.create({ name: 'ByStart', start: 'circuit' });
  await P.createProject({ name: 'ByStart', start: 'circuit' });   // (the server's: start read by its route, server-api's test)
  const server = diskTree(P.projectDir('ByStart'));
  assert.deepEqual(under(await dump(root), 'ByStart'), sorted(server));
  assert.deepEqual(Object.keys(server).sort(), ['bench.circ.json', 'silinx.json', 'sim/', 'src/']);
  assert.deepEqual([pj.onBench, pj.board, pj.constraints], [[], null, null]);
  for (const [args, message] of [[{ name: 'S1', kind: 'design' }, 'kind: no longer taken: give start (circuit, single, multi)'], [{ name: 'S2', start: 'circuit', kind: 'design' }, 'kind: no longer taken: give start (circuit, single, multi)'], [{ name: 'S3', start: 'board' }, "no start 'board' (the starts: circuit, single, multi)"],
    [{ name: 'S4', start: 'circuit', template: 'blinky-fpga' }, 'a circuit starts empty or from a Circuit or simulation-only example (gates-circuit, breadboard-circuit, traffic-circuit, blinky-circuit, stopwatch-circuit, lock-circuit, rc-circuit, oscillator-circuit, debounce-circuit, pwm-circuit, ladder-circuit, nightlight-circuit, isqrt-sim, reaction-chip)']]) {
    await assert.rejects(ops.create(args), { message });
  }
});

test('#5757 a Circuit project from a Circuit example: the server\'s (no board, no constraints, its constraints file not copied)', async () => {
  const { root, ops } = folder();
  const pj = await ops.create({ name: 'GatesC', template: 'traffic-circuit', start: 'circuit' });
  await P.createProject({ name: 'GatesC', template: 'traffic-circuit', start: 'circuit' });
  const server = diskTree(P.projectDir('GatesC'));
  assert.deepEqual(under(await dump(root), 'GatesC'), sorted(server));
  // (its description as its writer writes it: what it is its bench's, format 6, #7925)
  assert.equal(server['silinx.json'], projectJsonText('GatesC', benchFromProject(migrateProject(pj), server[BENCH_PATH]).json));
  assert.deepEqual([pj.kind, pj.profile, pj.onBench, pj.board, pj.constraints, pj.top], [undefined, undefined, [], null, null, 'crossing']);
  assert.ok(!Object.keys(server).some(k => /\.ucf$/.test(k)), Object.keys(server).join(' '));
});

test('folder: a new empty project is the server\'s (silinx.json text, src/ sim/ constraints/)', async () => {
  const { root, ops } = folder();
  const pj = await ops.create({ name: 'Empty', board: 'basys2' });
  await P.createProject({ name: 'Empty', board: 'basys2' });
  const server = diskTree(P.projectDir('Empty'));
  assert.deepEqual(under(await dump(root), 'Empty'), sorted(server));
  assert.deepEqual(Object.keys(server).sort(), ['basys2/', 'basys2/constraints/', 'basys2/sim/', 'basys2/src/', 'bench.circ.json', 'silinx.json']);
  assert.equal(server['silinx.json'], projectJsonText('Empty', benchFromProject(pj, server[BENCH_PATH]).json));   // (its device's settings on its bench's part, #7191)
  // (modified: its project file's date, #1156)
  const [listed] = await ops.list();
  assert.ok(listed.modified > Date.now() - 60e3 && listed.modified <= Date.now());
  assert.deepEqual([listed], [{ name: 'Empty', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, top: '', board: 'basys2', constraints: 'basys2/constraints/top.ucf',
    onBench: [{ id: 'F1', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }], modified: listed.modified }]);   // (what its bench holds, as the server's list, #9761)
});

test('#6111 a new multi-device project (a processor board\'s single device project\'s first step too): the server\'s, no src/ sim/ constraints/', async () => {
  const { newProjectDirs } = await import('../core/project-defaults.js');
  assert.deepEqual([newProjectDirs('multi'), newProjectDirs('circuit'), newProjectDirs(), newProjectDirs('single')], [[], ['src', 'sim'], ['src', 'sim', 'constraints'], ['src', 'sim', 'constraints']]);
  {
    const { root, ops } = folder();
    const name = 'Sys6111';
    await ops.create({ name, start: 'multi' });
    await P.createProject({ name, start: 'multi' });
    const server = diskTree(P.projectDir(name));
    assert.deepEqual(under(await dump(root), name), sorted(server));
    assert.deepEqual(Object.keys(server).sort(), ['bench.circ.json', 'silinx.json']);   // (its bench, #6328; its bench alone, its System, #6477)
  }
  // (a processor board's single device project's first step: its bench too, no System document, #7735: the `bench: false`
  // of before, its System document alone, #6328, no longer an option, ignored)
  const { root, ops } = folder();
  await ops.create({ name: 'NoBench', start: 'multi', bench: false });
  await P.createProject({ name: 'NoBench', start: 'multi', bench: false });
  const server = diskTree(P.projectDir('NoBench'));
  assert.deepEqual(under(await dump(root), 'NoBench'), sorted(server));
  assert.deepEqual(Object.keys(server).sort(), ['bench.circ.json', 'silinx.json']);
});

test('folder: a project from each example is the server\'s, file for file', async () => {
  const { root, ops } = folder();
  for (const t of Object.keys(EXAMPLES)) {
    const name = `Ex_${t}`;
    await ops.create({ name, template: t });
    await P.createProject({ name, template: t });
    assert.deepEqual(under(await dump(root), name), sorted(diskTree(P.projectDir(name))), t);
  }
  assert.deepEqual(Object.keys(EXAMPLES).sort(), ['blinky-unor4', 'traffic-unor4', 'stopwatch-unor4', 'clock-unor4', 'lock-unor4', 'uart-unor4', 'blinky-unor4wifi', 'traffic-unor4wifi', 'stopwatch-unor4wifi', 'clock-unor4wifi', 'lock-unor4wifi', 'uart-unor4wifi', 'blinky-fpga', 'clock-fpga', 'gates-fpga', 'i2c-avr', 'isqrt-fpga', 'lock-fpga', 'micro80-fpga', 'pong-fpga', 'regs-avr', 'selftest-fpga', 'spi-avr', 'stopwatch-fpga', 'traffic-fpga', 'uart-fpga', 'uart-avr', 'uart-fpga-pic24', 'vga-fpga', 'adc-pmod', 'adc-xadc', 'uart-fpga-pico', 'uart-fpga-esp32', 'uart-fpga-microbit', 'uart-zynq', 'gpio-zynq', 'regs-zynq', 'irq-zynq', 'crc-zynq', 'uart-two-fpga', 'gates-circuit', 'breadboard-circuit', 'traffic-circuit', 'blinky-circuit', 'stopwatch-circuit', 'lock-circuit', 'rc-circuit', 'oscillator-circuit', 'debounce-circuit', 'pwm-circuit', 'ladder-circuit', 'nightlight-circuit', 'isqrt-sim', 'reaction-chip', ...['devkitv1', 'xiaoc3', 'xiaos3', 'supermini', 'nanoesp32', 'd1mini', 'nodemcu', 'nano33ble'].flatMap((c) => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-${c}`)), 'blinky-arduino', 'traffic-arduino', 'stopwatch-arduino', 'clock-arduino', 'lock-arduino', 'uart-arduino', 'blinky-pic24', 'traffic-pic24', 'stopwatch-pic24', 'clock-pic24', 'lock-pic24', 'blinky-dspic33', 'traffic-dspic33', 'stopwatch-dspic33', 'clock-dspic33', 'lock-dspic33', 'blinky-pic32', 'traffic-pic32', 'stopwatch-pic32', 'clock-pic32', 'lock-pic32', 'blinky-picdem2plus', 'traffic-picdem2plus', 'stopwatch-picdem2plus', 'clock-picdem2plus', 'lock-picdem2plus', 'blinky-picdem4', 'traffic-picdem4', 'lock-picdem4', 'blinky-pico', 'traffic-pico', 'stopwatch-pico', 'clock-pico', 'lock-pico', 'uart-pico', 'blinky-esp32', 'traffic-esp32', 'stopwatch-esp32', 'clock-esp32', 'lock-esp32', 'uart-esp32', ...['s3', 'c3'].flatMap((c) => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-esp32${c}`)), 'blinky-microbit', 'traffic-microbit', 'stopwatch-microbit', 'clock-microbit', 'lock-microbit', 'uart-microbit', ...['nucleo', 'nucleof446', 'bluepill', 'blackpill', 'g2et', 'fr2433'].flatMap((b) => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-${b}`))].sort());   // (the Circuit versions, #5779)
  // (a simulation-only example as New Project makes it, #9116: start circuit, no device on its bench; its test benches and C)
  await ops.create({ name: 'Ex_sim', template: 'isqrt-sim', start: 'circuit' });
  await P.createProject({ name: 'Ex_sim', template: 'isqrt-sim', start: 'circuit' });
  const sim = diskTree(P.projectDir('Ex_sim'));
  assert.deepEqual(under(await dump(root), 'Ex_sim'), sorted(sim));
  assert.deepEqual(Object.keys(sim).sort(), ['bench.circ.json', 'silinx.json', 'sim/', 'sim/tb_isqrt_cov.sv', 'sim/tb_isqrt_uvm.sv', 'src/', 'src/isqrt.c', 'verification.json']);
  // (an example's old name, #5894: the browser edition's store makes the renamed one)
  await ops.create({ name: 'Ex_old', template: 'uart-pic24' });
  // (its System on its bench, #6477: the renamed example's name)
  const old = under(await dump(root), 'Ex_old');
  assert.ok(Object.keys(old).includes('pic/lcd_uart.c'));
  assert.equal(JSON.parse(old['bench.circ.json']).system, 'uart_fpga_pic24');
});

// (#3710) an example made for another board (the Mimas V2: 100 MHz, its buttons and switches active low): its top's
// generics CLK_HZ, BTN_LOW and SW_LOW the board's, as the server writes them; its other files the example's
test('folder: a project from each example for the Mimas V2: its top\'s generics the board\'s, as the server writes them', async () => {
  const { root, ops } = folder();
  // (a System example has no board: refused with one, test/system-example.test.js, #4702)
  // (nor a Circuit version: no board, #5757; nor a processor board's, on its own board, #5874)
  for (const t of Object.keys(EXAMPLES).filter(t => !['system', 'design'].includes(EXAMPLES[t].json.kind) && EXAMPLES[t].json.profile !== 'embedded')) {
    const name = `Mimas_${t}`;
    await ops.create({ name, template: t, board: 'mimas-v2', device: { family: 'spartan6', part: 'xc6slx9', package: 'csg324', speed: '-2' } });
    await P.createProject({ name, template: t, board: 'mimas-v2', device: { family: 'spartan6', part: 'xc6slx9', package: 'csg324', speed: '-2' } });
    const mine = under(await dump(root), name), server = diskTree(P.projectDir(name));
    // (an example's file in the board's folder, #7013: mimas_v2/src/…; its bench at the root)
    // (a drawing moved with its generated file's path, written again: the same drawing)
    // (its constraints file named after its top, #8302)
    // (its verification plan at the root too: the project's, not a device's, docs/PROJECT.md, #8704)
    const at = (f) => (f === 'bench/bench.circ.json' ? 'bench.circ.json' : f === 'verification.json' ? f : f === EXAMPLES[t].json.constraints ? `mimas_v2/constraints/${EXAMPLES[t].json.top}.ucf` : `mimas_v2/${f}`);   // (an example's bench, format 3's, at the copy's root, #7426)
    const same = (f) => !f.endsWith('.json') ? mine[at(f)] === EXAMPLES[t].files[f]
      : JSON.stringify(JSON.parse(mine[at(f)])) === JSON.stringify(JSON.parse(EXAMPLES[t].files[f].replace(/"generatedFile": "/g, '"generatedFile": "mimas_v2/')));
    const pj = EXAMPLES[t].json, changed = Object.keys(EXAMPLES[t].files).filter(f => !same(f));
    // (the browser edition writes the board's constraints when the project opens: the UCF aside)
    for (const f of Object.keys(EXAMPLES[t].files).filter(f => f !== pj.constraints)) assert.equal(mine[at(f)], server[at(f)], `${t}: ${f}`);
    // (no generics, a schematic: an inverter after its switches, which read '0' when on, its test bench's inverted with it, #9753)
    if (t === 'gates-fpga') { assert.deepEqual(changed.sort(), ['sim/tb_gates.vhd', 'src/gates.sch.json', 'src/gates.vhd'], t); continue; }
    assert.equal(changed.length, 1, `${t}: ${changed}`);
    assert.match(mine[at(changed[0])], /CLK_HZ\s*(?::\s*integer\s*:=\s*100_000_000|=\s*100000000)/, t);
  }
});

test('folder: writing, renaming (files and folders), deleting and saving keep silinx.json as the server does', async () => {
  const { root, ops, store } = folder();
  await ops.create({ name: 'Edit' });
  await P.createProject({ name: 'Edit' });
  const both = async (fn, sfn) => { await fn(); await sfn(); };
  await both(() => ops.writeFile('Edit', 'xc3s250e/src/a.vhd', 'entity a is end;\n'), () => P.writeFile('Edit', 'xc3s250e/src/a.vhd', 'entity a is end;\n'));
  await both(() => ops.writeFile('Edit', 'xc3s250e/sim/tb_a.vhd', '-- tb\n'), () => P.writeFile('Edit', 'xc3s250e/sim/tb_a.vhd', '-- tb\n'));
  await both(() => ops.writeFile('Edit', 'notes.txt', 'n'), () => P.writeFile('Edit', 'notes.txt', 'n'));
  await both(() => ops.writeFile('Edit', 'xc3s250e/ip/deep/er/x.v', 'module x; endmodule\n'), () => P.writeFile('Edit', 'xc3s250e/ip/deep/er/x.v', 'module x; endmodule\n'));
  await both(() => ops.writeFile('Edit', 'xc3s250e/constraints/top.ucf', 'NET "a" LOC = "P1";\n'), () => P.writeFile('Edit', 'xc3s250e/constraints/top.ucf', 'NET "a" LOC = "P1";\n'));
  await both(() => ops.renameFile('Edit', 'xc3s250e/src/a.vhd', 'xc3s250e/src/b.vhd'), () => P.renameFile('Edit', 'xc3s250e/src/a.vhd', 'xc3s250e/src/b.vhd'));
  await both(() => ops.renameFile('Edit', 'xc3s250e/ip', 'xc3s250e/lib'), () => P.renameFile('Edit', 'xc3s250e/ip', 'xc3s250e/lib'));
  await both(() => ops.renameFile('Edit', 'xc3s250e/constraints', 'xc3s250e/ucf'), () => P.renameFile('Edit', 'xc3s250e/constraints', 'xc3s250e/ucf'));
  await both(() => ops.deleteFile('Edit', 'xc3s250e/sim/tb_a.vhd'), () => P.deleteFile('Edit', 'xc3s250e/sim/tb_a.vhd'));
  const pj = await ops.project('Edit');
  assert.deepEqual(pj.fileTree, ['bench.circ.json', 'notes.txt', 'xc3s250e/lib/deep/er/x.v', 'xc3s250e/src/b.vhd', 'xc3s250e/ucf/top.ucf']);
  await both(() => ops.saveProject('Edit', { ...pj, top: 'b' }), async () => P.writeProject('Edit', { ...await P.readProject('Edit'), top: 'b' }));
  const tree = under(await dump(root), 'Edit');
  assert.deepEqual(tree, sorted(diskTree(P.projectDir('Edit'))));
  assert.deepEqual(JSON.parse(tree['silinx.json']).files, [{ path: 'xc3s250e/src/b.vhd', lang: 'vhdl', role: 'design' }, { path: 'xc3s250e/lib/deep/er/x.v', lang: 'verilog', role: 'design' }]);
  assert.equal(projectFromBench(JSON.parse(tree['silinx.json']), tree[BENCH_PATH]).constraints, 'xc3s250e/ucf/top.ucf');   // (on its bench's part, #7191)
  assert.equal(await ops.readFile('Edit', 'xc3s250e/lib/deep/er/x.v'), 'module x; endmodule\n');
  assert.deepEqual((await ops.sources('Edit')).map((s) => [s.path, s.text, !!s.missing]), [['xc3s250e/src/b.vhd', 'entity a is end;\n', false], ['xc3s250e/lib/deep/er/x.v', 'module x; endmodule\n', false]]);
  // a file written again leaves the excluded list; a folder deleted with everything in it
  await ops.saveProject('Edit', { ...await ops.project('Edit'), excluded: ['notes.txt'] });
  await ops.writeFile('Edit', 'notes.txt', 'again');
  assert.equal((await ops.project('Edit')).excluded.length, 0);
  await ops.deleteFile('Edit', 'xc3s250e/lib');
  assert.deepEqual((await ops.project('Edit')).fileTree, ['bench.circ.json', 'notes.txt', 'xc3s250e/src/b.vhd', 'xc3s250e/ucf/top.ucf']);
  assert.deepEqual((await ops.project('Edit')).files, [{ path: 'xc3s250e/src/b.vhd', lang: 'vhdl', role: 'design' }]);
  assert.equal(Object.keys(await dump(root)).some((k) => k.startsWith('Edit/xc3s250e/lib')), false);
  // the build's files: in build/, not in the project's files; read back as bytes
  await store.writeBuild('Edit', 'build/top.bit', new Uint8Array([0, 9, 255]));
  assert.deepEqual([...await store.readBinary('Edit', 'build/top.bit')], [0, 9, 255]);
  assert.equal(await store.readBinary('Edit', 'build/none.bit'), null);
  assert.deepEqual((await ops.project('Edit')).fileTree, ['bench.circ.json', 'notes.txt', 'xc3s250e/src/b.vhd', 'xc3s250e/ucf/top.ucf']);
});

test('#5198 a file\'s bytes (a firmware\'s .elf): a workspace folder\'s, every byte; the browser storage\'s refused, it keeps text only', async () => {
  const { store, ops } = folder();
  await ops.create({ name: 'Fw', board: 'basys2' });
  const elf = new Uint8Array(256).map((_, i) => i);
  await store.writeBuild('Fw', 'firmware/a.elf', elf);   // (a file put in the folder: its bytes)
  await store.load('Fw', { fresh: true });   // (read again, as the project opened)
  assert.deepEqual([...await ops.readFileBytes('Fw', 'firmware/a.elf')], [...elf]);
  await assert.rejects(ops.readFileBytes('Fw', 'firmware/none.elf'), { message: 'file \'firmware/none.elf\' not found' });
  const s = browserStore(memStorage()), b = projectOps(() => s, EXAMPLES);
  await b.create({ name: 'Fw', board: 'basys2' });
  await b.writeFile('Fw', 'firmware/a.elf', 'ELF');
  await assert.rejects(b.readFileBytes('Fw', 'firmware/a.elf'), { message: 'firmware/a.elf: the browser\'s storage keeps text files only: an .elf needs a workspace folder (File ▸ Open Workspace Folder…), or give the firmware\'s .hex' });
  await assert.rejects(b.readFileBytes('Fw', 'firmware/none.elf'), { message: 'file \'firmware/none.elf\' not found' });
});

test('folder: the exact errors (as the browser storage\'s)', async () => {
  for (const make of [() => folder(), () => { const s = browserStore(memStorage()); return { ops: projectOps(() => s, EXAMPLES) }; }]) {
    const { ops } = make();
    await ops.create({ name: 'Err' });
    await ops.writeFile('Err', 'src/a.vhd', 'a');
    await ops.writeFile('Err', 'src/b.vhd', 'b');
    await ops.writeFile('Err', 'lib/x.v', 'x');
    const errs = [
      [() => ops.create({ name: 'Err' }), "project 'Err' already exists"],
      [() => ops.create({ name: '1bad' }), "invalid project name '1bad': a letter, then up to 63 letters, digits, - and _"],
      [() => ops.create({ name: 'T', template: 'nope' }), "unknown template 'nope'"],
      [() => ops.project('Nope'), "project 'Nope' not found"],
      [() => ops.readFile('Err', 'src/zz.vhd'), "file 'src/zz.vhd' not found"],
      [() => ops.renameFile('Err', 'src/zz.vhd', 'src/y.vhd'), "file 'src/zz.vhd' not found"],
      [() => ops.renameFile('Err', 'src/a.vhd', 'src/b.vhd'), "'src/b.vhd' already exists"],
      [() => ops.renameFile('Err', 'lib', 'lib/inner'), "cannot move 'lib' into itself"],
      [() => ops.renameFile('Err', 'lib', 'src'), "'src' already exists"],
      // the new name by the import gate's rules, as the local server's Rename (#2973)
      [() => ops.renameFile('Err', 'src/a.vhd', 'src/CON.vhd'), "'src/CON.vhd': not renamed: reserved name ('CON.vhd')"],
      [() => ops.renameFile('Err', 'src/a.vhd', 'src/a.vhd.'), "'src/a.vhd.': not renamed: name ending with a space or a dot ('a.vhd.')"],
      [() => ops.renameFile('Err', 'src/a.vhd', 'src/a|b.vhd'), "'src/a|b.vhd': not renamed: character not allowed in a name (< > : \" | ? *): 'a|b.vhd'"],
      [() => ops.renameFile('Err', 'lib', 'build'), "'build': not renamed: the project's build folder (build/) is Silinx's own"],
      // a file written: its name by the same rules, as the local server's PUT file (#3414)
      [() => ops.writeFile('Err', 'src/a.vhd.', 'x'), "'src/a.vhd.': not written: name ending with a space or a dot ('a.vhd.')"],
      [() => ops.writeFile('Err', 'src/a\u202eb.vhd', 'x'), "'src/a\u202eb.vhd': not written: control, invisible or direction character in the name (U+202E)"],
      [() => ops.writeFile('Err', '__proto__', 'x'), "'__proto__': not written: reserved name ('__proto__')"],
      [() => ops.writeFile('Err', 'build/a|b.json', 'x'), "'build/a|b.json': not written: character not allowed in a name (< > : \" | ? *): 'a|b.json'"],
      [() => ops.writeFile('Err', '../out.v', 'x'), "'../out.v': invalid path: path leaves the project ('..')"],
    ];
    for (const [fn, msg] of errs) await assert.rejects(fn, { message: msg });
  }
});

test('folder: listing (no hidden folders, no folders without silinx.json), reading again what changed on the disk, delete to .trash', async () => {
  const { root, ops } = folder();
  await ops.create({ name: 'Bbb' });
  await ops.create({ name: 'Aaa', template: 'blinky-fpga' });
  await root.getDirectoryHandle('not-a-project', { create: true });
  await (await root.getDirectoryHandle('.hidden', { create: true })).getDirectoryHandle('Ccc', { create: true });
  assert.deepEqual((await ops.list()).map((p) => p.name), ['Aaa', 'Bbb']);
  // another program changed a file: opening the project reads it again
  await ops.readFile('Aaa', 'basys2/src/top.vhd');
  const w = await (await (await (await (await root.getDirectoryHandle('Aaa')).getDirectoryHandle('basys2')).getDirectoryHandle('src')).getFileHandle('top.vhd')).createWritable();
  await w.write('-- changed outside\n'); await w.close();
  await ops.project('Aaa');
  assert.equal(await ops.readFile('Aaa', 'basys2/src/top.vhd'), '-- changed outside\n');
  // deleted: into .trash/<name>-<time>, as the server does
  await ops.deleteProject('Aaa');
  assert.deepEqual((await ops.list()).map((p) => p.name), ['Bbb']);
  const tree = await dump(root);
  const trashed = Object.keys(tree).find((k) => /^\.trash\/Aaa-\d+\/$/.test(k));
  assert.ok(trashed, Object.keys(tree).join(' '));
  assert.equal(tree[`${trashed}basys2/src/top.vhd`], '-- changed outside\n');
  assert.ok(tree[`${trashed}silinx.json`].includes('"name": "Aaa"'));
  await assert.rejects(() => ops.project('Aaa'), { message: "project 'Aaa' not found" });
  // a file and a folder deleted by the user (#3364): into .trash/<name>-<time>/<path>, as the server does
  await ops.create({ name: 'Ddd', template: 'blinky-fpga' });
  const text = await ops.readFile('Ddd', 'basys2/src/top.vhd');
  const f = await ops.deleteFile('Ddd', 'basys2/src/top.vhd', { trash: true });
  assert.match(f.trashed, /^\.trash\/Ddd-\d+\/basys2\/src\/top\.vhd$/);
  const d = await ops.deleteFile('Ddd', 'basys2/src', { trash: true });
  assert.match(d.trashed, /^\.trash\/Ddd-\d+(-\d+)?\/basys2\/src$/);
  const after = await dump(root);
  assert.equal(after[f.trashed], text);
  assert.ok(Object.keys(after).some((k) => k.startsWith(`${d.trashed}/`) && k.endsWith('.v')), Object.keys(after).join(' '));
  assert.equal(Object.keys(after).some((k) => k.startsWith('Ddd/basys2/src/')), false);
  // Silinx's own deletion (no trash): deleted
  assert.deepEqual(await ops.deleteFile('Ddd', 'basys2/constraints'), { ok: true });
  assert.equal(Object.keys(await dump(root)).filter((k) => k.startsWith('.trash/')).length, Object.keys(after).filter((k) => k.startsWith('.trash/')).length);
});

test('#9757 the last instrument taken off a bench: its FPGA keeps its top, constraints and PS program, in the folder, in the browser\'s storage and on the server; one erased before has them again from an earlier bench', async () => {
  const store = browserStore(memStorage());
  const server = { create: (x) => P.createProject(x), readFile: P.readFile, writeFile: P.writeFile, project: P.readProject };
  for (const [name, ops] of [['folder', folder().ops], ['browser', projectOps(() => store, EXAMPLES)], ['server', server]]) {
    for (const [template, top] of [['regs-zynq', 'counter'], ['adc-pmod', 'adc_display']]) {
      const n = `One_${name}_${top}`, bench = async () => JSON.parse(await ops.readFile(n, BENCH_PATH));
      await ops.create({ name: n, template });
      const b = await bench(), { cables, ...rest } = b;
      const several = { ...b, parts: [...b.parts.filter((p) => p.type !== 'terminal'), { id: 'T9', type: 'terminal', x: 0, y: 0, label: 'term' }], ...(cables && { cables: [] }) };
      const one = { ...rest, parts: several.parts.filter((p) => p.type !== 'terminal') };
      await ops.writeFile(n, BENCH_PATH, JSON.stringify(several));
      await ops.writeFile(n, BENCH_PATH, JSON.stringify(one));
      assert.deepEqual((await bench()).parts, one.parts, n);
      assert.equal((await ops.project(n)).top, top, n);
      // (as the save erased them: the bench of a version kept before, written back by its restore)
      const erased = one.parts.map((p) => { const { constraints, ps, ...q } = p; return p.module ? { ...q, module: '' } : p; });
      await ops.writeFile(n, BENCH_PATH, JSON.stringify({ ...one, parts: erased }));
      assert.equal((await ops.project(n)).top, '', n);
      await ops.writeFile(n, BENCH_PATH, JSON.stringify(several));
      assert.deepEqual((await bench()).parts, several.parts, n);
      await ops.writeFile(n, BENCH_PATH, JSON.stringify(one));
      assert.deepEqual([(await bench()).parts, (await ops.project(n)).top], [one.parts, top], n);
    }
  }
});

test('browser storage: the same operations, each project in its own localStorage entry (#4725), the one entry of earlier versions moved out', async () => {
  const ls = memStorage();
  ls.setItem('silinx.standalone.fs', JSON.stringify({ Old: { json: { name: 'Old', version: 1, files: [], top: 'x' }, files: { 'src/x.vhd': '-- x' } } }));
  const s = browserStore(ls);
  const ops = projectOps(() => s, EXAMPLES);
  assert.deepEqual((await ops.list()).map((p) => p.name), ['Old']);
  await ops.create({ name: 'New', template: 'pong-fpga' });
  await ops.writeFile('New', 'basys2/src/extra.v', 'module extra; endmodule');
  await ops.renameFile('New', 'basys2/src', 'basys2/rtl');
  assert.deepEqual([...ls.m.keys()].sort(), ['silinx.standalone.project:New', 'silinx.standalone.project:Old']);
  const saved = JSON.parse(ls.getItem('silinx.standalone.project:New'));
  assert.ok(saved.json.files.every((f) => f.path.startsWith('basys2/rtl/') || f.path.startsWith('basys2/sim/')));
  assert.equal(saved.files['basys2/rtl/extra.v'], 'module extra; endmodule');
  assert.equal(JSON.parse(ls.getItem('silinx.standalone.project:Old')).files['src/x.vhd'], '-- x');
  await ops.deleteProject('Old');
  assert.deepEqual([...ls.m.keys()], ['silinx.standalone.project:New']);
  // a full localStorage: why, and what to do
  const full = browserStore({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } });
  await assert.rejects(() => projectOps(() => full).create({ name: 'Big' }),
    { message: 'browser storage is full or unavailable (QuotaExceededError); export your project (File > Export Project (.zip)…) to keep it' });
});

test('copying the browser\'s projects into the folder: the same projects; one of the same name already there is not copied', async () => {
  const ls = memStorage();
  const b = browserStore(ls);
  const bops = projectOps(() => b, EXAMPLES);
  await bops.create({ name: 'One', template: 'blinky-fpga' });
  await bops.writeFile('One', 'basys2/src/mine.vhd', '-- mine\n');
  await bops.create({ name: 'Two' });
  const { root, store, ops } = folder();
  await ops.create({ name: 'Two' });
  assert.deepEqual(await copyProjects(b, store), { copied: ['One'], skipped: ['Two'] });
  assert.deepEqual((await ops.list()).map((p) => p.name), ['One', 'Two']);
  const one = await bops.project('One');
  assert.deepEqual(await ops.project('One'), one);
  const tree = await dump(root);
  assert.equal(tree['One/silinx.json'], projectJsonText('One', (await b.load('One')).json));
  assert.equal(tree['One/basys2/src/mine.vhd'], '-- mine\n');
  // the browser's projects stay
  assert.deepEqual((await bops.list()).map((p) => p.name), ['One', 'Two']);
});

test('the fake folder: kept in a Storage and read back (a page reload), its permission asked again', async () => {
  const ls = memStorage();
  const a = fakeDirectory('Silinx-projects', { storage: ls, key: 'k' });
  await projectOps(() => folderStore(a), EXAMPLES).create({ name: 'Kept', template: 'clock-fpga' });
  const b = fakeDirectory('Silinx-projects', { storage: ls, key: 'k', permission: 'prompt' });
  assert.equal(await b.queryPermission({ mode: 'readwrite' }), 'prompt');
  assert.deepEqual((await projectOps(() => folderStore(b)).list()).map((p) => p.name), ['Kept']);
  await assert.rejects(() => projectOps(() => folderStore(b)).create({ name: 'No' }), { name: 'NotAllowedError' });
  assert.equal(await b.requestPermission({ mode: 'readwrite' }), 'granted');
  await projectOps(() => folderStore(b)).create({ name: 'Yes' });
  assert.deepEqual(Object.keys(await dump(fakeDirectory('x', { storage: ls, key: 'k' }))).filter((k) => k.endsWith('silinx.json')), ['Kept/silinx.json', 'Yes/silinx.json']);
});

// a hidden file in an example's folder (a Mac's .DS_Store, left by the Finder) is not copied into a
// project, neither by the server nor by the single-file edition's build (scripts/build-standalone.mjs)
test('hidden files of an example (.DS_Store) are not part of the projects made from it', async () => {
  // (in a copy of the server, whose examples are those beside it: a file in the repository's own examples/ is seen by the
  // tests that run meanwhile, #11121)
  const root = path.join(HERE, '..'), app = path.join(tmp, 'app'), example = path.join(app, 'examples', 'pong-fpga');
  fs.cpSync(path.join(root, 'server'), path.join(app, 'server'), { recursive: true });
  fs.copyFileSync(path.join(root, 'package.json'), path.join(app, 'package.json'));
  for (const d of ['core', 'packages', 'web', 'node_modules']) fs.symlinkSync(fs.realpathSync(path.join(root, d)), path.join(app, d), 'junction');
  fs.cpSync(path.join(EXDIR, 'pong-fpga'), example, { recursive: true });
  fs.writeFileSync(path.join(example, '.silinx-hidden-test'), 'not a project file\n');
  fs.writeFileSync(path.join(example, 'src', '.DS_Store'), 'not a project file\n');
  const { createProject, projectDir, EXAMPLES_DIR } = await import(pathToFileURL(path.join(app, 'server', 'projects.js')).href);
  assert.equal(fs.realpathSync(EXAMPLES_DIR), fs.realpathSync(path.join(app, 'examples')));
  await createProject({ name: 'HiddenPong', template: 'pong-fpga' });
  const made = Object.keys(diskTree(projectDir('HiddenPong')));
  assert.ok(made.includes('silinx.json') && made.some((k) => k.endsWith('/pong.v')), made.join(' '));
  assert.deepEqual(made.filter((k) => k.split('/').some((s) => s.startsWith('.'))), []);
  const build = fs.readFileSync(path.join(root, 'scripts', 'build-standalone.mjs'), 'utf8');
  assert.match(build, /if \(e\.name\.startsWith\('\.'\)\) continue;/, 'the single-file edition skips hidden files too');
});

// #126: a build's results in the project's build/ folder (as the full application keeps them), read
// back after a reload: build/reports.json (the Design Summary) and build/open/fpga-view.json (the
// FPGA view's model of the Silinx toolchain's routed design)
const REPORT = { generatedAt: '2026-10-12T10:00:00.000Z', top: 'top', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, source: 'open',
  synthesis: { warnings: 0 }, map: { summary: { slices: { used: 12, available: 2448 } } }, par: { routed: true }, timing: { met: true, maxFreqMHz: 123.4 },
  simModels: {}, files: { routed: 'build/open/routed.xdl' },
  summary: { synthesized: true, mapped: true, routed: true, timingMet: true, maxFreqMHz: 123.4, utilization: { slices: { used: 12, available: 2448 } }, bitstream: false } };
const VIEW = { available: true, source: 'open', modelVersion: 2, device: { part: 'xc3s250ecp132-4' }, sites: [{ name: 'SLICE_X0Y0' }] };

test('folder: a build\'s reports and FPGA view written into build/ and read back after a reload (#126)', async () => {
  const ls = memStorage();
  const a = fakeDirectory('Silinx-projects', { storage: ls, key: 'k' });
  const sa = folderStore(a);
  await projectOps(() => sa, EXAMPLES).create({ name: 'Built', template: 'blinky-fpga' });
  await saveBuildResults(sa, 'Built', { report: REPORT, view: VIEW, modelVersion: 2 });
  const tree = await dump(a);
  assert.equal(tree[`Built/${BUILD_REPORTS}`], JSON.stringify(REPORT, null, 2) + '\n', 'build/reports.json as the server writes it');
  assert.deepEqual(JSON.parse(tree[`Built/${BUILD_VIEW}`]), { key: 'browser:2', model: VIEW });
  // the page reloaded: the same folder, a new store
  const b = fakeDirectory('Silinx-projects', { storage: ls, key: 'k' });
  const sb = folderStore(b);
  assert.deepEqual(await readBuildResults(sb, 'Built', { modelVersion: 2 }), { report: REPORT, view: VIEW });
  // build/ is not among the project's files, but its files can be read (build/silinx-status.json)
  const ob = projectOps(() => sb, EXAMPLES);
  assert.deepEqual((await ob.project('Built')).fileTree.filter((f) => f.startsWith('build/')), []);
  assert.equal(await sb.readText('Built', BUILD_REPORTS), tree[`Built/${BUILD_REPORTS}`]);
  assert.equal(await sb.readText('Built', 'build/none.txt'), null);
  await assert.rejects(() => sb.readText('Nope', BUILD_REPORTS), { message: "project 'Nope' not found" });
  // another model format (an older Silinx's cache): no view (the reports still)
  assert.deepEqual(await readBuildResults(sb, 'Built', { modelVersion: 3 }), { report: REPORT, view: null });
  // a run without a view (it failed before Place & Route): the view of the earlier run removed
  await saveBuildResults(sb, 'Built', { report: { ...REPORT, summary: { ...REPORT.summary, routed: null } }, view: null, modelVersion: 2 });
  assert.equal((await dump(b))[`Built/${BUILD_VIEW}`], undefined);
  assert.equal((await readBuildResults(sb, 'Built', { modelVersion: 2 })).view, null);
});

test('folder: the FPGA view read back only of the Silinx toolchain\'s routed design, also as the full application caches it (#126)', async () => {
  const { store, ops } = folder();
  await ops.create({ name: 'Mixed', template: 'blinky-fpga' });
  const write = (p, v) => store.writeBuild('Mixed', p, typeof v === 'string' ? v : JSON.stringify(v));
  // the full application's cache (server/impl-routes.js: open:<model version>:<routed.xdl>:<graph>:…)
  await write(BUILD_REPORTS, REPORT);
  await write(BUILD_VIEW, { key: 'open:2:1760000000000:/x/xc3s250ecp132-4.json.gz:1750000000000', model: VIEW });
  assert.deepEqual(await readBuildResults(store, 'Mixed', { modelVersion: 2 }), { report: REPORT, view: VIEW });
  assert.equal((await readBuildResults(store, 'Mixed', { modelVersion: 3 })).view, null);
  // an ISE run's reports (the FPGA view of ISE's design is not in open/): no view
  await write(BUILD_REPORTS, { ...REPORT, source: 'ise' });
  assert.deepEqual(await readBuildResults(store, 'Mixed', { modelVersion: 2 }), { report: { ...REPORT, source: 'ise' }, view: null });
  // not routed: no view
  await write(BUILD_REPORTS, { ...REPORT, summary: { ...REPORT.summary, routed: false } });
  assert.equal((await readBuildResults(store, 'Mixed', { modelVersion: 2 })).view, null);
  // an unreadable cache, unreadable reports, none: nothing
  await write(BUILD_REPORTS, REPORT);
  await write(BUILD_VIEW, '{"key":');
  assert.deepEqual(await readBuildResults(store, 'Mixed', { modelVersion: 2 }), { report: REPORT, view: null });
  await write(BUILD_REPORTS, 'not json');
  assert.deepEqual(await readBuildResults(store, 'Mixed', { modelVersion: 2 }), { report: null, view: null });
  await ops.create({ name: 'Fresh', template: 'blinky-fpga' });
  assert.deepEqual(await readBuildResults(store, 'Fresh', { modelVersion: 2 }), { report: null, view: null });
});

test('browser storage: a build\'s results are not kept (this session only), nothing read back (#126)', async () => {
  const ls = memStorage();
  const store = browserStore(ls);
  await projectOps(() => store, EXAMPLES).create({ name: 'InMemory', template: 'blinky-fpga' });
  const kept = ls.getItem('silinx.standalone.fs');
  await saveBuildResults(store, 'InMemory', { report: REPORT, view: VIEW, modelVersion: 2 });
  assert.equal(ls.getItem('silinx.standalone.fs'), kept);
  assert.equal(await store.readText('InMemory', BUILD_REPORTS), null);
  assert.deepEqual(await readBuildResults(store, 'InMemory', { modelVersion: 2 }), { report: null, view: null });
});

// ---- #483: every path inside the project, the imported silinx.json normalised
import { safePath, cleanPath, normalizeProjectJson, projectFromZip, emptyProjectJson, bundleEntries } from '../web/js/project-store.js';
import { gateEntries } from '../core/import-gate.js';
import { textOf } from '../core/zip.js';
import { migrateProject } from '../core/project-json.js';

test('#483 safePath / cleanPath: hostile paths refused, odd but harmless ones normalised', () => {
  const bad = ['', '/etc/passwd', '//host/share/x', '\\\\host\\share\\x', 'C:\\Windows\\x.v', 'c:/x.v', '../out.v', 'src/../../out.v', 'src/..', '..', 'src/a\u0000.v', 'src/a\n.v', null, undefined, 42, ['src/a.v'], { path: 'src/a.v' }, '.', './', 'src/./..'];
  for (const p of bad) {
    assert.equal(safePath(p), null, `safePath(${JSON.stringify(p)})`);
    assert.throws(() => cleanPath(p), { message: /^(missing path|'.*': invalid path: .+)$/s }, `cleanPath(${JSON.stringify(p)})`);
  }
  const ok = { 'src/top.vhd': 'src/top.vhd', './src/a.v': 'src/a.v', 'src//a.v': 'src/a.v', 'src/./a.v': 'src/a.v', 'a/b/': 'a/b', 'src/..a.v': 'src/..a.v', 'src/a..v': 'src/a..v', 'é/ü.vhd': 'é/ü.vhd', 'build/top.bit': 'build/top.bit' };
  for (const [p, n] of Object.entries(ok)) { assert.equal(safePath(p), n); assert.equal(cleanPath(p), n); }
  // (a backslash and a drive letter: folded by safePath, for a store's saved list; refused by an operation, #3598)
  for (const [p, n] of Object.entries({ 'src\\sub\\x.v': 'src/sub/x.v', 'C:x.v': 'C:x.v' })) { assert.equal(safePath(p), n); assert.throws(() => cleanPath(p), /invalid path/); }
});

test('#483 normalizeProjectJson: the examples\' descriptions unchanged (but migrated, #5907); a broken one in shape, what was dropped said', () => {
  for (const [n, ex] of Object.entries(EXAMPLES)) {
    const r = normalizeProjectJson(ex.json, n);
    assert.deepEqual(r, { json: migrateProject(ex.json), warnings: [] }, n);   // (in this Silinx's version, #5907)
  }
  // not a description at all
  for (const bad of [null, 'x', 42, ['files'], undefined]) {
    assert.deepEqual(normalizeProjectJson(bad, 'P'), { json: emptyProjectJson('P'), warnings: ['silinx.json is not a project description: an empty project'] });
  }
  // every field of the wrong type, the paths leaving the project
  const r = normalizeProjectJson({
    name: 'Other', version: 'x', device: 'xc3s250e', board: 7, top: ['top'], simTop: null,
    files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: '../../etc/passwd', lang: 'vhdl', role: 'design' }, 'junk', { path: 'C:\\win\\x.v' }, { path: 'sim\\tb.v', lang: 'nope', role: 'sim' },
      { path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: 'silinx.json' }, { path: 'docs/notes.txt' }, 7, null],
    constraints: ['not', 'a', 'string'], excluded: ['src/old.vhd', '../x.vhd', 3], stimuli: 5, impl: 'fast', preferredLanguage: 'c', synthTool: 1,
  }, 'P');
  assert.deepEqual(r.warnings, [
    'silinx.json: file path outside the project dropped (../../etc/passwd)',
    'silinx.json: file path outside the project dropped ("junk")',
    'silinx.json: file path outside the project dropped (C:\\win\\x.v)',
    'silinx.json: file path outside the project dropped (silinx.json)',
    'silinx.json: file path outside the project dropped (7)',
    'silinx.json: file path outside the project dropped (null)',
    'silinx.json: constraints path outside the project dropped (["not","a","string"])',
  ]);
  assert.deepEqual(r.json, {
    name: 'P', version: 7, profile: 'fpga', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, board: null, top: '', simTop: '',
    files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: 'sim/tb.v', lang: 'verilog', role: 'sim' }, { path: 'docs/notes.txt', lang: 'text', role: 'design' }],
    constraints: null, excluded: ['src/old.vhd'], stimuli: {}, impl: { optMode: 'Speed', optLevel: 1, startupClk: 'JtagClk' },
  });
  // the device's known fields only, the constraints outside the project
  const d = normalizeProjectJson({ device: { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-5', secret: 1 }, constraints: '../../x.ucf', impl: { optLevel: 2 } }, 'Q');
  assert.deepEqual(d.warnings, ['silinx.json: constraints path outside the project dropped (../../x.ucf)']);
  assert.deepEqual(d.json.device, { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-5' });
  assert.equal(d.json.constraints, null);
  assert.deepEqual(d.json.impl, { optMode: 'Speed', optLevel: 2, startupClk: 'JtagClk' });
});

test('#483 projectFromZip: entries leaving the project skipped with a warning, silinx.json normalised, the files it lists but the zip has not', () => {
  const enc = new TextEncoder();
  const E = (path, data) => ({ path, data: enc.encode(data) });
  const pj = { name: 'Evil', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: '../../etc/passwd', lang: 'vhdl', role: 'design' }, { path: 'src/gone.vhd', lang: 'vhdl', role: 'design' }], constraints: 'constraints/top.ucf', device: 'nope', stimuli: 5 };
  const entries = [E('silinx.json', JSON.stringify(pj)), E('src/top.vhd', 'entity top is end;'), E('../escape.txt', 'x'), E('/abs.txt', 'x'), E('sub\\win.v', 'module m; endmodule'),
    E('a/./b.txt', 'b'), E('build/top.bit', 'bits'), E('C:\\x.v', 'x')];
  const r = projectFromZip('Hostile', gateEntries(entries), { textOf, xiseProject: () => { throw new Error('no .xise here'); } });
  // (the import gate's refusals first, #2830)
  assert.deepEqual(r.warnings, ["../escape.txt: not imported: path leaves the project ('..')", '/abs.txt: not imported: absolute path', 'sub\\win.v: not imported: backslash in the name',
    "build/top.bit: not imported: the project's build folder (build/) is Silinx's own", 'C:\\x.v: not imported: absolute path (a drive letter)',
    'silinx.json: file path outside the project dropped (../../etc/passwd)']);
  assert.deepEqual(Object.keys(r.files).sort(), ['a/b.txt', 'src/top.vhd']);
  assert.deepEqual(r.missing, ['src/gone.vhd']);   // (the constraints path not a listed file: not missing, #4288)
  // (a project read with no Optimization: Fast, #2470)
  assert.deepEqual(r.json, { ...emptyProjectJson('Hostile'), profile: 'fpga', impl: { optMode: 'Speed', optLevel: 1, startupClk: 'JtagClk' }, top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: 'src/gone.vhd', lang: 'vhdl', role: 'design' }], constraints: 'constraints/top.ucf', trusted: false });   // (from outside, #2830)
  // the project in a folder of the zip, silinx.json not JSON: an empty project with the files
  const r2 = projectFromZip('Sub', gateEntries([E('MyProj/silinx.json', '{ not json'), E('MyProj/src/a.v', 'a'), E('MyProj/../outside.v', 'o'), E('other/x.v', 'x')]), { textOf, xiseProject: null });
  assert.deepEqual(r2.warnings, ["MyProj/../outside.v: not imported: path leaves the project ('..')", 'silinx.json is not valid JSON: ignored']);
  assert.deepEqual(Object.keys(r2.files), ['src/a.v']);
  assert.deepEqual(r2.json, { ...emptyProjectJson('Sub'), trusted: false });
  assert.deepEqual(r2.missing, []);
  assert.throws(() => projectFromZip('X', gateEntries([E('readme.txt', 'x')]), { textOf }), { message: 'the zip contains no .xise (ISE project) and no silinx.json' });
  assert.throws(() => projectFromZip('X', [E('silinx.json', '{}')], { textOf }), { message: 'projectFromZip: the entries must pass the import gate (core/import-gate.js)' });
});

test('#2830 trust for outside projects in the browser\'s stores: saving the description keeps it untrusted, trustProject clears it', async () => {
  for (const { ops } of [folder(), (() => { const s = browserStore(memStorage()); return { ops: projectOps(() => s, EXAMPLES) }; })()]) {
    const p = projectFromZip('Out', gateEntries([{ path: 'silinx.json', data: new TextEncoder().encode(JSON.stringify({ name: 'Out', trusted: true })) }]), { textOf });
    assert.equal(p.json.trusted, false, 'a silinx.json saying trusted: still from outside');
    await ops.put('Out', p.json, p.files);
    const { trusted, ...rest } = await ops.project('Out');
    assert.equal(trusted, false);
    assert.equal((await ops.saveProject('Out', { ...rest, board: 'basys2' })).trusted, false);
    assert.equal((await ops.project('Out')).trusted, false);
    assert.equal('trusted' in await ops.trustProject('Out'), false);
    assert.equal('trusted' in await ops.project('Out'), false);
    assert.equal('trusted' in await ops.saveProject('Out', { ...rest, board: 'nexys2' }), false);
  }
});

test('#1228 #1230 a folder renamed or deleted: the files removed from the project stay removed, the deleted UCF is not the constraints, in both stores', async () => {
  const { ops } = folder();
  const both = async (fn, sfn) => { await fn(); await sfn(); };
  await ops.create({ name: 'Excl' });
  await P.createProject({ name: 'Excl' });
  for (const [f, t] of [['xc3s250e/src/a.vhd', 'entity a is end;\n'], ['xc3s250e/src/x.sch.json', '{}'], ['xc3s250e/src/old.vhd', 'entity old is end;\n'], ['notes.txt', 'n'], ['xc3s250e/constraints/top.ucf', '']])
    await both(() => ops.writeFile('Excl', f, t), () => P.writeFile('Excl', f, t));
  await both(async () => ops.saveProject('Excl', { ...await ops.project('Excl'), excluded: ['xc3s250e/src/x.sch.json', 'xc3s250e/src/old.vhd', 'notes.txt'] }),
    async () => P.writeProject('Excl', { ...await P.readProject('Excl'), excluded: ['xc3s250e/src/x.sch.json', 'xc3s250e/src/old.vhd', 'notes.txt'] }));
  const json = async () => { const b = await ops.project('Excl'), sv = await P.readProject('Excl'); delete b.fileTree; delete sv.fileTree; assert.deepEqual(b, sv, 'the two stores agree'); return b; };
  // a folder renamed: its removed files are removed at their new paths
  await both(() => ops.renameFile('Excl', 'xc3s250e/src', 'xc3s250e/hdl'), () => P.renameFile('Excl', 'xc3s250e/src', 'xc3s250e/hdl'));
  let pj = await json();
  assert.deepEqual(pj.excluded, ['xc3s250e/hdl/x.sch.json', 'xc3s250e/hdl/old.vhd', 'notes.txt']);
  assert.deepEqual(pj.files.map(f => f.path), ['xc3s250e/hdl/a.vhd', 'xc3s250e/hdl/old.vhd']);
  // a removed file renamed: still removed
  await both(() => ops.renameFile('Excl', 'notes.txt', 'doc/notes.txt'), () => P.renameFile('Excl', 'notes.txt', 'doc/notes.txt'));
  assert.deepEqual((await json()).excluded, ['xc3s250e/hdl/x.sch.json', 'xc3s250e/hdl/old.vhd', 'doc/notes.txt']);
  // the constraints' folder deleted: no constraints file (a UCF added later is adopted); a deleted folder's removed files forgotten
  await both(() => ops.deleteFile('Excl', 'xc3s250e/constraints'), () => P.deleteFile('Excl', 'xc3s250e/constraints'));
  assert.equal((await json()).constraints, null);
  await both(() => ops.deleteFile('Excl', 'doc'), () => P.deleteFile('Excl', 'doc'));
  pj = await json();
  assert.deepEqual(pj.excluded, ['xc3s250e/hdl/x.sch.json', 'xc3s250e/hdl/old.vhd']);
  // a file that is not the constraints deleted: the constraints stay
  await both(() => ops.writeFile('Excl', 'xc3s250e/ucf/top.ucf', ''), () => P.writeFile('Excl', 'xc3s250e/ucf/top.ucf', ''));
  await both(async () => ops.saveProject('Excl', { ...await ops.project('Excl'), constraints: 'xc3s250e/ucf/top.ucf' }), async () => P.writeProject('Excl', { ...await P.readProject('Excl'), constraints: 'xc3s250e/ucf/top.ucf' }));
  await both(() => ops.deleteFile('Excl', 'xc3s250e/hdl/a.vhd'), () => P.deleteFile('Excl', 'xc3s250e/hdl/a.vhd'));
  pj = await json();
  assert.equal(pj.constraints, 'xc3s250e/ucf/top.ucf');
  assert.deepEqual(pj.files.map(f => f.path), ['xc3s250e/hdl/old.vhd']);
});

test('#483 the project operations refuse a path that leaves the project, in both stores, and silinx.json as a file', async () => {
  for (const make of [() => folder(), () => { const s = browserStore(memStorage()); return { ops: projectOps(() => s, EXAMPLES) }; }]) {
    const { ops } = make();
    await ops.create({ name: 'Trav', template: 'blinky-fpga' });
    const before = await ops.project('Trav');
    for (const [bad, message] of [['../out.v', "'../out.v': invalid path: path leaves the project ('..')"], ['/etc/passwd', "'/etc/passwd': invalid path: absolute path"],
      ['C:\\x.v', "'C:\\x.v': invalid path: absolute path (a drive letter)"], ['src/../../x.v', "'src/../../x.v': invalid path: path leaves the project ('..')"], ['', 'missing path']]) {
      await assert.rejects(ops.readFile('Trav', bad), { message }, `readFile ${bad}`);
      await assert.rejects(ops.writeFile('Trav', bad, 'x'), { message }, `writeFile ${bad}`);
      await assert.rejects(ops.renameFile('Trav', 'basys2/src/top.vhd', bad), { message }, `renameFile to ${bad}`);
      await assert.rejects(ops.renameFile('Trav', bad, 'basys2/src/x.vhd'), { message }, `renameFile from ${bad}`);
      await assert.rejects(ops.deleteFile('Trav', bad), { message }, `deleteFile ${bad}`);
      await assert.rejects(ops.put('Put', emptyProjectJson('Put'), { [bad]: 'x' }), { message }, `put ${bad}`);
    }
    for (const [op, why] of [[() => ops.writeFile('Trav', 'silinx.json', '{}'), 'is the project\'s description'], [() => ops.renameFile('Trav', 'basys2/src/top.vhd', 'silinx.json'), 'cannot be renamed'], [() => ops.deleteFile('Trav', 'silinx.json'), 'cannot be deleted']]) {
      await assert.rejects(op, { status: 400, message: `silinx.json ${why}` });
    }
    // a backslash path is refused, as the server refuses it (#3598); './' and '//' are the same file
    await assert.rejects(ops.writeFile('Trav', 'src\\sub\\new.v', 'x'), { message: "'src\\sub\\new.v': invalid path: backslash in the name" });
    await ops.writeFile('Trav', 'basys2/src//sub/new.v', 'module n; endmodule');
    assert.equal(await ops.readFile('Trav', 'basys2/src/sub/new.v'), 'module n; endmodule');
    await ops.deleteFile('Trav', './basys2/src/sub/new.v');
    assert.deepEqual(await ops.project('Trav'), before, 'nothing else changed');
    // put: the description normalised, silinx.json among the files ignored
    const put = await ops.put('Put', { ...emptyProjectJson('Put'), top: 'a', files: 'none', constraints: 7, extra: true }, { 'silinx.json': '{}', 'src//a.v': 'module a; endmodule' });
    assert.deepEqual(put, { ...emptyProjectJson('Put'), top: 'a', constraints: null, extra: true });   // (a field it does not know kept, #9331)
    // (a project of format 4: its root src/ the bench's, left there when it opens, #7426)
    assert.deepEqual((await ops.project('Put')).fileTree.filter(f => f !== 'bench.circ.json'), ['src/a.v']);
  }
});

// the spellings a case-insensitive file system (APFS, NTFS) takes for silinx.json (#3034)
const DESCRIPTOR_TWINS = ['SILINX.JSON', 'Silinx.json', '\u017filinx.json', '\uff53ilinx.json'];

test('#3034 the project operations refuse every spelling of silinx.json as a file, in both stores; src/silinx.json is a file', async () => {
  for (const make of [() => folder(), () => { const s = browserStore(memStorage()); return { ops: projectOps(() => s, EXAMPLES) }; }]) {
    const { ops } = make();
    await ops.create({ name: 'Twin', template: 'blinky-fpga' });
    const before = await ops.project('Twin');
    for (const t of DESCRIPTOR_TWINS) {
      for (const [op, why] of [[() => ops.writeFile('Twin', t, '{"trusted":true}'), 'is the project\'s description'], [() => ops.renameFile('Twin', 'basys2/src/top.vhd', t), 'cannot be renamed'], [() => ops.deleteFile('Twin', t), 'cannot be deleted']]) {
        await assert.rejects(op, { status: 400, message: `silinx.json ${why}` }, t);
      }
    }
    assert.deepEqual(await ops.project('Twin'), before, 'nothing changed');
    // put: a twin among the files ignored, as silinx.json is
    await ops.put('Put', emptyProjectJson('Put'), { ...Object.fromEntries(DESCRIPTOR_TWINS.map(t => [t, '{"trusted":true}'])), 'src/silinx.json': '{}', 'src/a.v': 'module a; endmodule' });
    // (a project of format 4: its root src/ the bench's, left there when it opens, #7426)
    assert.deepEqual((await ops.project('Put')).fileTree.filter(f => f !== 'bench.circ.json'), ['src/a.v', 'src/silinx.json']);
  }
});

test('#3034 folder: a twin of silinx.json already in a project folder is not one of its files (never listed, never saved over the description)', async () => {
  const { root, store, ops } = folder();
  await ops.create({ name: 'Old', template: 'blinky-fpga' });
  const dir = await root.getDirectoryHandle('Old');
  for (const t of DESCRIPTOR_TWINS) {
    const w = await (await dir.getFileHandle(t, { create: true })).createWritable();
    await w.write('{"name":"Old","trusted":true}'); await w.close();
  }
  const p = await store.load('Old', { fresh: true });
  assert.deepEqual(Object.keys(p.files).filter(k => !k.includes('/')), [BENCH_PATH], 'no file at the top of the project but its bench');
  for (const t of DESCRIPTOR_TWINS) await assert.rejects(ops.readFile('Old', t), { message: `file '${t}' not found` });
});

test('#3034 projectFromZip: a twin of silinx.json the gate refused is not among the files, said in the warnings', () => {
  const enc = s => new TextEncoder().encode(s);
  const g = gateEntries([{ path: 'silinx.json', data: enc('{"name":"Z"}') }, ...DESCRIPTOR_TWINS.map(path => ({ path, data: enc('{"name":"Z","trusted":true}') })),
    { path: 'src/a.vhd', data: enc('entity a is end;\n') }]);
  const p = projectFromZip('Z', g, { textOf });
  assert.deepEqual(Object.keys(p.files), ['src/a.vhd']);
  assert.equal(p.json.trusted, false);
  assert.deepEqual(p.warnings, DESCRIPTOR_TWINS.map(t => `${t}: not imported: another spelling of silinx.json, the project's description ('${t}')`));
});

// #1156: Open Project's order: by when each project was last used (its last change, or its last opening in this
// browser when later), the newest first, then by name; the browser's storage says when each project last changed
test('#1156 byLastUsed: the newest change or opening first, then by name; the browser storage\'s projects dated by their changes', async () => {
  const list = [{ name: 'b', modified: 100 }, { name: 'a', modified: 300 }, { name: 'c', modified: 0 }, { name: 'd' }, { name: 'e', modified: 200 }];
  assert.deepEqual(byLastUsed(list).map((p) => [p.name, p.used]), [['a', 300], ['e', 200], ['b', 100], ['c', 0], ['d', 0]]);
  // opened later than changed: its opening counts; earlier: its change
  assert.deepEqual(byLastUsed(list, { b: 500, e: 50, x: 900 }).map((p) => [p.name, p.used]), [['b', 500], ['a', 300], ['e', 200], ['c', 0], ['d', 0]]);
  assert.deepEqual(byLastUsed([]), []);
  // the browser's storage: each write dates its project; one saved before has none (0)
  const storage = memStorage(), mem = storage.m;
  const s = browserStore(storage);
  const t0 = Date.now();
  await s.create('p1', { name: 'p1', files: [] }, { 'src/a.vhd': 'x' });
  const [m1] = (await s.list()).map((p) => p.modified);
  assert.ok(m1 >= t0 && m1 <= Date.now());
  for (const change of [() => s.writeFile('p1', 'src/a.vhd', 'y'), () => s.saveJson('p1', { name: 'p1', files: [] }), () => s.renamePath('p1', 'src/a.vhd', 'src/b.vhd'), () => s.removePath('p1', 'src/b.vhd')]) {
    const before = (await s.list())[0].modified;
    await new Promise((r) => setTimeout(r, 3));
    await change();
    assert.ok((await s.list())[0].modified > before);
  }
  mem.set('silinx.standalone.fs', JSON.stringify({ old: { json: { name: 'old', files: [] }, files: {} } }));
  assert.deepEqual((await browserStore(storage).list()).map((p) => [p.name, p.modified === 0]), [['old', true], ['p1', false]]);
  // the listing of the operations passes it on
  assert.deepEqual((await projectOps(() => browserStore(storage)).list()).map((p) => p.modified === 0), [true, false]);
});

// ---- #2894: a design's link (and a Silinx export's zip) imported in the browser keeps its constraints
import { encodeDesign, decodeDesign } from '../core/design-link.js';

test('#2894 regression: a Silinx export imported in the browser keeps constraints/top.ucf (the default path of an empty project, the I/O Pin Planning\'s), its association, board, device and top', () => {
  const enc = new TextEncoder();
  const pj = { ...emptyProjectJson('Pins'), board: 'basys2', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }] };
  const ucf = 'NET "led<0>" LOC = "M5";\n';
  const r = projectFromZip('Pins', gateEntries([{ path: 'silinx.json', data: enc.encode(JSON.stringify(pj)) }, { path: 'src/top.vhd', data: enc.encode('entity top is end;') }, { path: 'constraints/top.ucf', data: enc.encode(ucf) }]), { textOf });
  assert.equal(r.files['constraints/top.ucf'], ucf, 'the old code dropped it');
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.json.constraints, 'constraints/top.ucf');
});

test('#2894 a link round trip of every example with constraints in the browser\'s store (Copy Link…, then the page opening it): the same .ucf text, board, device, top, every file', async () => {
  for (const ex of ['traffic-fpga', 'pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'vga-fpga', 'uart-fpga']) {
    const store = browserStore(memStorage()), ops = projectOps(() => store, EXAMPLES);
    await ops.create({ name: ex, template: ex });
    const src = await store.load(ex);
    // (as api-local.js exportZip kind 'silinx', then link-open.js: decodeDesign, the zip's import, projectFromZip)
    const entries = [{ path: 'silinx.json', data: JSON.stringify(src.json, null, 2) + '\n' }, ...Object.entries(src.files).map(([p, data]) => ({ path: p, data }))];
    const d = await decodeDesign((await encodeDesign(entries)).design);
    assert.deepEqual(d.warnings, [], ex);
    const r = projectFromZip(`${ex}_link`, d.gated, { textOf });
    assert.deepEqual(r.warnings, [], ex);
    assert.deepEqual(r.missing, [], ex);
    await ops.put(`${ex}_link`, r.json, r.files);
    const got = await store.load(`${ex}_link`);
    // (a single device's settings on its bench's part, #7191: read as the project is)
    for (const x of [src, got]) x.json = projectFromBench(x.json, x.files[BENCH_PATH]);
    const ucf = src.json.constraints;
    assert.match(ucf, /\.ucf$/, ex);
    assert.equal(got.json.constraints, ucf, ex);
    assert.equal(got.files[ucf], src.files[ucf], `${ex}: the same ${ucf}`);
    assert.match(got.files[ucf], /LOC\s*=/i, ex);
    for (const k of ['board', 'device', 'top', 'simTop', 'files']) assert.deepEqual(got.json[k], src.json[k], `${ex}: ${k}`);
    assert.deepEqual(Object.keys(got.files).sort(), Object.keys(src.files).sort(), ex);
    for (const [p, t] of Object.entries(src.files)) assert.equal(got.files[p], t, `${ex}: ${p}`);
  }
});

// #3548: an old project bundle (.silinx.json, the browser edition's File ▸ Download Project Bundle before) read as a
// Silinx zip's entries, through the import gate and projectFromZip, by Import Project… (api-local.js importZip)
const oldBundle = (p) => JSON.stringify({ format: 'silinx-bundle', version: 1, project: p.json, files: p.files }, null, 1);   // (as exportBundle wrote it)
test('#3548 an old bundle of every example: the same project as its own (description, every file), no warnings', async () => {
  const store = browserStore(memStorage()), ops = projectOps(() => store, EXAMPLES);
  for (const ex of Object.keys(EXAMPLES)) {
    await ops.create({ name: ex, template: ex });
    const src = await store.load(ex);
    const g = gateEntries(bundleEntries(oldBundle(src)));
    const r = projectFromZip(`${ex}_old`, g, { textOf });
    assert.deepEqual([r.warnings, r.missing], [[], []], ex);
    assert.deepEqual(r.files, src.files, ex);
    for (const k of ['board', 'device', 'top', 'simTop', 'files', 'constraints', 'impl', 'stimuli']) assert.deepEqual(r.json[k], src.json[k], `${ex}: ${k}`);
    assert.equal(r.json.name, `${ex}_old`, 'the name the import\'s, not the bundle\'s');
    assert.equal(r.json.trusted, false, 'a project from outside (#2830)');
  }
});

test('#3548 an old bundle\'s hostile paths and fields: refused by the gate, dropped from silinx.json, said in the warnings', () => {
  const text = JSON.stringify({ format: 'silinx-bundle', version: 1,
    project: { name: 'X', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: '../up.vhd', lang: 'vhdl', role: 'design' }, { path: 'src/gone.vhd', lang: 'vhdl', role: 'design' }] },
    files: { 'src/top.vhd': 'entity top is end;\n', '../escape.txt': 'x', '/abs.txt': 'x', 'build/top.bit': 'b', 'silinx.json': '{"name":"twin"}', 'src/n.bin': 7, 'sub\\win.v': 'module m; endmodule\n' } });
  const e = bundleEntries(text);
  assert.deepEqual(e.map((x) => x.path), ['silinx.json', 'src/top.vhd', '../escape.txt', '/abs.txt', 'build/top.bit', 'sub\\win.v'], 'its own silinx.json and the non-text files left out');
  const r = projectFromZip('Y', gateEntries(e), { textOf });
  assert.deepEqual(r.warnings, [
    "../escape.txt: not imported: path leaves the project ('..')",
    '/abs.txt: not imported: absolute path',
    "build/top.bit: not imported: the project's build folder (build/) is Silinx's own",
    'sub\\win.v: not imported: backslash in the name',
    'silinx.json: file path outside the project dropped (../up.vhd)',
  ]);
  assert.deepEqual(r.missing, ['src/gone.vhd']);
  assert.deepEqual(Object.keys(r.files), ['src/top.vhd']);
});

test('#3548 bundleEntries: a text that is not a bundle is none (the import reads it as a zip, and says so)', () => {
  for (const t of ['', 'PK\u0003\u0004', '{', 'null', '[]', '"silinx-bundle"', '{"format":"other","project":{},"files":{}}', '{"project":{},"files":{}}']) assert.equal(bundleEntries(t), null, t);
  // a bundle without its project or files: an empty project, said
  const r = projectFromZip('E', gateEntries(bundleEntries('{"format":"silinx-bundle"}')), { textOf });
  assert.deepEqual(r.warnings, ['silinx.json is not a project description: an empty project']);
  assert.deepEqual(r.files, {});
});

// Windows's file ids are 64 bits (NTFS: the record number, the sequence number high), past a Number's precision: two
// files of a folder may have the same Number ino, never the same bigint one (#3878)
test('#3878 a file is not the project\'s silinx.json for a file id alike only as a Number', async (t) => {
  const dir = fs.mkdtempSync(path.join(HERE, '..', '.tmp-3878-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'silinx.json'), '{}');
  fs.writeFileSync(path.join(dir, 'top.v'), '');
  const ids = { 'silinx.json': 0x1234_0000_0000_0001n, 'top.v': 0x1234_0000_0000_0002n };
  const stat = fsp.stat;
  t.mock.method(fsp, 'stat', async (p, opts) => {
    const s = await stat(p, opts), id = ids[path.basename(p)];
    if (opts?.bigint) return Object.assign(s, { dev: 7n, ino: id });
    return Object.assign(s, { dev: 7, ino: Number(id) });
  });
  assert.equal(Number(ids['top.v']), Number(ids['silinx.json']), 'the two ids are alike as Numbers');
  assert.equal(await P.isProjectFileAt(dir, path.join(dir, 'top.v')), false);
  assert.equal(await P.isProjectFileAt(dir, path.join(dir, 'silinx.json')), true);
  assert.equal(await P.isProjectFileAt(dir, path.join(dir, 'missing.v')), false);
});

// #4205: a copy's record in the browser edition: its id and origin kept by the description's normalization and by a
// description written whole (as the server's writeProject), a copy's ancestor kept apart by the import, never a file
test('#4205: a project\'s id and a copy\'s origin kept; a copy\'s ancestor not a project file', async () => {
  const { giveCopy, snapshotText, ANCESTOR_FILE } = await import('../core/project-rev.js');
  const files = { 'src/a.v': 'module a; endmodule\n' };
  const c = await giveCopy({ ...emptyProjectJson('A'), files: [{ path: 'src/a.v', lang: 'verilog', role: 'design' }] }, files);
  const n = normalizeProjectJson(c.copy, 'A').json;
  assert.deepEqual([n.id, n.origin], [c.base.id, c.copy.origin]);
  assert.deepEqual(['id' in normalizeProjectJson({ ...c.copy, id: 'me', origin: { id: 'x' } }, 'A').json, 'origin' in normalizeProjectJson({ ...c.copy, origin: { id: 'x' } }, 'A').json], [false, false]);
  const E = (p, t) => ({ path: p, data: new TextEncoder().encode(t) });
  const r = projectFromZip('A', gateEntries([E('silinx.json', JSON.stringify(c.copy)), E('src/a.v', files['src/a.v']), E(ANCESTOR_FILE, snapshotText(c.snapshot))]), { textOf, xiseProject: null });
  assert.deepEqual([Object.keys(r.files), r.ancestor, r.json.origin], [['src/a.v'], snapshotText(c.snapshot), c.copy.origin]);
  // a description written whole keeps the id and origin it had, whatever it says
  for (const make of [() => folder(), () => { const s = browserStore(memStorage()); return { ops: projectOps(() => s, EXAMPLES) }; }]) {
    const { ops } = make();
    await ops.put('Copy', c.copy, files);
    const pj = await ops.project('Copy');
    assert.deepEqual([pj.id, pj.origin], [c.base.id, c.copy.origin]);
    const { id, origin, ...stale } = pj;   // eslint-disable-line no-unused-vars
    await ops.saveProject('Copy', { ...stale, top: 'a' });
    await ops.saveProject('Copy', { ...await ops.project('Copy'), id: 'other', origin: null });
    const after = await ops.project('Copy');
    assert.deepEqual([after.id, after.origin, after.top], [c.base.id, c.copy.origin, 'a']);
  }
});

test('#4205: the browser\'s snapshots (web/js/snapshots-local.js): kept per project and storage, capped, read back checked, a full storage no error', async () => {
  const { localSnapshots, LOCAL_SNAPSHOT_LIMITS } = await import('../web/js/snapshots-local.js');
  const { giveCopy } = await import('../core/project-rev.js');
  const ls = memStorage();
  const snaps = localSnapshots(() => ls, 'browser:', 'A');
  const made = [];
  for (let i = 0; i < LOCAL_SNAPSHOT_LIMITS.max + 2; i++) {
    const c = await giveCopy({ ...emptyProjectJson('A'), top: `t${i}` }, { 'src/a.v': `// ${i}\n` }, { at: `2026-01-01T00:00:0${i}Z` });
    assert.equal(snaps.save(c.snapshot), true);
    made.push(c.snapshot);
  }
  assert.equal(snaps.list().length, LOCAL_SNAPSHOT_LIMITS.max);
  assert.deepEqual(await snaps.read(made.at(-1).rev), made.at(-1));
  assert.equal(await snaps.read(made[0].rev), null);
  assert.deepEqual(localSnapshots(() => ls, 'folder:work', 'A').list(), []);
  // (tampered in the storage: not read as a snapshot)
  const key = [...ls.m.keys()][0];
  const v = JSON.parse(ls.getItem(key)); v[made.at(-1).rev].files['src/a.v'] = 'x'; ls.setItem(key, JSON.stringify(v));
  assert.equal(await snaps.read(made.at(-1).rev), null);
  const full = localSnapshots(() => ({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem() {} }), 'browser:', 'A');
  assert.equal(full.save(made[0]), false);
});

// #4356 regression: a constraints file not in the zip is missing, but the device's default (a new project's, not
// written yet, #4288): constraints/top.ucf on a Spartan-3E, constraints/top.pcf on an iCE40
test('#4356 projectFromZip: a constraints file of its own not in the zip is missing; the device\'s default path is not', () => {
  const E = (p, d) => ({ path: p, data: new TextEncoder().encode(d) });
  const S3E = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };
  const ICE = { family: 'ice40', part: 'up5k', package: 'sg48', speed: '' };
  const imp = (pj, more = []) => projectFromZip('C', gateEntries([E('silinx.json', JSON.stringify({ name: 'C', top: '', files: [], ...pj })), ...more]), { textOf });
  for (const [pj, missing] of [
    [{ device: S3E, constraints: 'constraints/board.ucf' }, ['constraints/board.ucf']],
    [{ device: S3E, constraints: 'constraints/top.ucf' }, []],
    [{ device: S3E, constraints: 'constraints/top.pcf' }, ['constraints/top.pcf']],
    [{ device: ICE, constraints: 'constraints/top.pcf' }, []],
    [{ device: ICE, constraints: 'constraints/top.ucf' }, ['constraints/top.ucf']],
    // (its top's, not written until its I/O Pin Planning is saved, #8302, #8347; another module's is missing)
    [{ device: S3E, top: 'counter', constraints: 'basys2/constraints/counter.ucf' }, []],
    [{ device: S3E, top: 'counter', constraints: 'basys2/constraints/other.ucf' }, ['basys2/constraints/other.ucf']],
    [{ device: ICE, top: 'counter', constraints: 'up5k/constraints/counter.ucf' }, ['up5k/constraints/counter.ucf']],
  ]) {
    const r = imp(pj);
    assert.deepEqual([r.json.constraints, r.missing, r.warnings], [pj.constraints, missing, []], JSON.stringify(pj));
  }
  // (in the zip: not missing; listed among the files too: named once)
  assert.deepEqual(imp({ device: S3E, constraints: 'constraints/board.ucf' }, [E('constraints/board.ucf', 'NET "a" LOC = "P11";\n')]).missing, []);
  assert.deepEqual(imp({ device: S3E, constraints: 'constraints/board.ucf', files: [{ path: 'constraints/board.ucf', lang: 'ucf', role: 'constraints' }] }).missing, ['constraints/board.ucf']);
});

// ---- #4725: the browser edition's storage, one entry per project, nothing cached: two tabs keep each other's work
test('#4725 two tabs (two stores on one storage) keep each other\'s projects and changes', async () => {
  const ls = memStorage();
  const a = browserStore(ls), b = browserStore(ls);
  const A = projectOps(() => a, EXAMPLES), B = projectOps(() => b, EXAMPLES);
  await A.create({ name: 'One' });
  assert.deepEqual((await B.list()).map(p => p.name), ['One']);   // (tab B listed before: it reads again)
  await B.create({ name: 'Two' });
  await A.writeFile('One', 'src/a.vhd', '-- a\n');
  await B.writeFile('Two', 'src/b.vhd', '-- b\n');
  // tab B, which loaded One before tab A's change, changes another of its files: tab A's change kept
  await B.load('One');
  await A.writeFile('One', 'src/c.vhd', '-- c\n');
  await B.writeFile('One', 'src/d.vhd', '-- d\n');
  for (const s of [a, b, browserStore(ls)]) {
    assert.deepEqual((await s.list()).map(p => p.name), ['One', 'Two']);
    assert.deepEqual(Object.keys((await s.load('One')).files).sort(), ['bench.circ.json', 'src/a.vhd', 'src/c.vhd', 'src/d.vhd']);
    assert.equal((await s.load('Two')).files['src/b.vhd'], '-- b\n');
  }
  await A.deleteProject('Two');
  assert.deepEqual((await B.list()).map(p => p.name), ['One']);
  await assert.rejects(B.writeFile('Two', 'src/b.vhd', 'x'), { message: 'project \'Two\' not found' });
});

test('#4725 a damaged or unreadable entry is said, never written over; a write that fails changes nothing', async () => {
  let full = false;
  const ls = memStorage(() => full);
  const s = browserStore(ls), ops = projectOps(() => s, EXAMPLES);
  await ops.create({ name: 'Good' });
  await ops.writeFile('Good', 'src/a.vhd', '-- a\n');
  ls.setItem('silinx.standalone.project:Bad', '{"json": {"name": "Bad"}, "files": {"src/x.vhd": "-- x');
  const bad = ls.getItem('silinx.standalone.project:Bad');
  // (listed as damaged, #9800, its name taken, not opened, not written: kept as it is for the user to export or repair)
  assert.deepEqual((await ops.list()).map(p => p.name), ['Bad', 'Good']);
  await assert.rejects(ops.create({ name: 'Bad' }), { message: 'project \'Bad\' already exists' });
  await assert.rejects(ops.project('Bad'), { message: 'project \'Bad\' is damaged in the browser storage: not read (nor written over)' });
  await assert.rejects(ops.writeFile('Bad', 'src/x.vhd', 'y'), { message: 'project \'Bad\' is damaged in the browser storage: not read (nor written over)' });
  await ops.writeFile('Good', 'src/b.vhd', '-- b\n');
  assert.equal(ls.getItem('silinx.standalone.project:Bad'), bad);
  // a storage that cannot be read: an error, not "no projects"
  const broken = browserStore({ ...ls, getItem: () => { throw new Error('SecurityError'); }, key: ls.key, get length() { return ls.length; } });
  await assert.rejects(broken.list(), { message: 'the browser storage could not be read (SecurityError)' });
  await assert.rejects(projectOps(() => broken).create({ name: 'New' }), { message: 'the browser storage could not be read (SecurityError)' });
  assert.equal(ls.m.size, 2);
  // a write that fails (a full storage): the project as it was, read again
  full = true;
  await assert.rejects(ops.writeFile('Good', 'src/c.vhd', '-- c\n'), /^Error: browser storage is full or unavailable \(QuotaExceededError\)/);
  await assert.rejects(ops.renameProject('Good', 'Better'), /QuotaExceededError/);
  full = false;
  assert.deepEqual(Object.keys((await s.load('Good')).files).sort(), ['bench.circ.json', 'src/a.vhd', 'src/b.vhd']);
  assert.deepEqual((await ops.list()).map(p => p.name), ['Bad', 'Good']);
});

test('#4725 the one entry of earlier versions: moved out project by project; one that does not fit stays, read as before; a damaged one left', async () => {
  const old = { A: { json: { name: 'A', files: [] }, files: { 'src/a.vhd': '-- a' }, modified: 5 }, B: { json: { name: 'B', files: [] }, files: { 'src/b.vhd': '-- b'.repeat(100) } } };
  // (B does not fit in its own entry: only the old entry's room)
  let room = true;
  const ls = memStorage((k, v) => !room || (k === 'silinx.standalone.project:B' && v.length > 300));
  ls.m.set('silinx.standalone.fs', JSON.stringify(old));
  const s = browserStore(ls), ops = projectOps(() => s, EXAMPLES);
  assert.deepEqual((await ops.list()).map(p => [p.name, p.modified]), [['A', 5], ['B', 0]]);
  assert.deepEqual(JSON.parse(ls.getItem('silinx.standalone.project:A')), old.A);
  assert.deepEqual(Object.keys(JSON.parse(ls.getItem('silinx.standalone.fs'))), ['B']);
  assert.equal(await ops.readFile('B', 'src/b.vhd'), old.B.files['src/b.vhd']);
  // B changed while it does not fit: an error, B as it was in the old entry
  await assert.rejects(ops.writeFile('B', 'src/c.vhd', 'x'), /browser storage is full or unavailable/);
  assert.deepEqual(JSON.parse(ls.getItem('silinx.standalone.fs')).B, old.B);
  // room again: B moved out at its next change, the old entry gone
  const roomy = memStorage();
  for (const [k, v] of ls.m) roomy.m.set(k, v);
  const s2 = browserStore(roomy);
  await projectOps(() => s2).writeFile('B', 'src/c.vhd', 'x');
  assert.equal(roomy.getItem('silinx.standalone.fs'), null);
  assert.equal(JSON.parse(roomy.getItem('silinx.standalone.project:B')).files['src/c.vhd'], 'x');
  // a damaged old entry: left as it is, its projects not shown, nothing written over it
  const dam = memStorage();
  dam.m.set('silinx.standalone.fs', '{"A": {"json"');
  const s3 = browserStore(dam);
  assert.deepEqual(await s3.list(), []);
  await projectOps(() => s3).create({ name: 'C' });
  assert.equal(dam.getItem('silinx.standalone.fs'), '{"A": {"json"');
});

test('#4725 the browser\'s snapshots: one budget for every project (UTF-16 units), moved with a renamed project, forgotten', async () => {
  const { localSnapshots, LOCAL_SNAPSHOT_LIMITS } = await import('../web/js/snapshots-local.js');
  const { giveCopy } = await import('../core/project-rev.js');
  const ls = memStorage();
  const snap = async (name, text, i = 0) => (await giveCopy({ ...emptyProjectJson(name), top: `t${i}` }, { 'src/a.v': text }, { at: `2026-01-01T00:00:0${i}Z` })).snapshot;
  // (just over 40% of the budget each, in UTF-16 units: 'é' is one unit, two UTF-8 bytes)
  const big = 'é'.repeat(Math.ceil(LOCAL_SNAPSHOT_LIMITS.total * 0.42));
  const A = localSnapshots(() => ls, 'browser:', 'A'), B = localSnapshots(() => ls, 'browser:', 'B'), C = localSnapshots(() => ls, 'folder:work', 'C');
  assert.equal(A.save(await snap('A', big)), true);
  assert.equal(B.save(await snap('B', big)), true);
  assert.equal(C.save(await snap('C', big)), false);   // (over the budget left: not kept)
  assert.equal(C.list().length, 0);
  // a project's newer snapshot takes the place of its older one within the budget
  assert.equal(B.save(await snap('B', big + 'x', 1)), true);
  assert.equal(B.list().length, 1);
  // moved with its project
  const rev = A.list()[0].rev;
  assert.equal(A.moveTo('A2'), true);
  assert.deepEqual(A.list(), []);
  assert.equal((await localSnapshots(() => ls, 'browser:', 'A2').read(rev))?.rev, rev);
  // forgotten: its room free again
  localSnapshots(() => ls, 'browser:', 'A2').forget();
  assert.equal(C.save(await snap('C', big)), true);
  assert.deepEqual([...ls.m.keys()].sort(), ['silinx.snapshots:browser::B', 'silinx.snapshots:folder:work:C']);
});

test('#5883 normalizeProjectJson: a processor board\'s single device project keeps its board (an import, a copy, a clone); a multi-device project\'s none', async () => {
  const { normalizeProjectJson } = await import('../web/js/project-store.js');
  for (const board of ['arduino-uno', 'explorer-1632', 'pico', 'esp32-devkitc']) assert.equal(normalizeProjectJson({ name: 'p', profile: 'embedded', top: '', board }, 'p').json.board, board);
  assert.equal(normalizeProjectJson({ name: 's', profile: 'system', top: '', board: 'basys2' }, 's').json.board, null);
});

test('#6077 normalizeProjectJson: a System\'s Simulation and Emulation Properties (silinx.json\'s system) kept', async () => {
  const { normalizeProjectJson } = await import('../web/js/project-store.js');
  const system = { simulate: { stimulus: 's.stim.json', ms: 600, nodes: ['pico'] }, emulate: { nodes: ['pico'] } };
  assert.deepEqual(normalizeProjectJson({ name: 'p', profile: 'embedded', top: '', board: 'pico', system }, 'p').json.system, system);
  assert.equal(normalizeProjectJson({ name: 'p', profile: 'embedded', top: '', board: 'pico', system: 'x' }, 'p').json.system, undefined);
});

// a clock of the test's own (Date.now, which dates the fake folder's writes too): ahead past folderStore's RACY_MS, the files
// written before are old enough for their kept texts to be used (#7585)
const testClock = () => { const real = Date.now; let now = real(); Date.now = () => now; return { ahead: () => { now += RACY_MS + 1000; }, restore: () => { Date.now = real; } }; };

// #7578: a project read again (the browser edition's api.project, four as it opens) read every file of a workspace
// folder's project again; now only those whose date or size changed since, a change by another program still seen
test('a workspace folder\'s project read again reads only its files changed since; another program\'s edit, a file added or removed seen', async () => {
  const { root, ops } = folder();
  const clock = testClock();
  await ops.create({ name: 'Walk', template: 'gates-fpga' });
  clock.ahead();
  const dir = await root.getDirectoryHandle('Walk');
  const proto = Object.getPrototypeOf(await dir.getFileHandle('silinx.json'));
  const getFile = proto.getFile;
  let read = [];
  proto.getFile = async function () { const f = await getFile.call(this); const name = this.name; return { ...f, arrayBuffer: async () => { read.push(name); return f.arrayBuffer(); }, text: async () => { read.push(name); return f.text(); } }; };
  const at = async (rel) => { const parts = rel.split('/'); let d = dir; for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p); return { d, name: parts.at(-1) }; };
  const write = async (rel, text) => { const { d, name } = await at(rel); const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close(); };
  try {
    const first = await ops.project('Walk');
    const vhd = first.fileTree.find((f) => /\/gates\.vhd$/.test(f));
    assert.ok(vhd && first.fileTree.length > 3);
    read = [];
    assert.deepEqual((await ops.project('Walk')).fileTree, first.fileTree);
    assert.deepEqual(read.filter((n) => n !== 'silinx.json'), []);
    // (another program's edit, the same size: its date says it; a file added; one removed)
    const old = await ops.readFile('Walk', vhd);
    clock.ahead();
    await write(vhd, old.replace('library', 'LIBRARY'));
    await write('notes.txt', 'mine');
    const gone = first.fileTree.find((f) => /\.ucf$|\.xdc$|\.pcf$/.test(f));
    const g = await at(gone);
    await g.d.removeEntry(g.name);
    clock.ahead();
    read = [];
    const again = await ops.project('Walk');
    assert.deepEqual(read.filter((n) => n !== 'silinx.json').sort(), ['gates.vhd', 'notes.txt']);
    assert.ok(again.fileTree.includes('notes.txt') && !again.fileTree.includes(gone));
    assert.match(await ops.readFile('Walk', vhd), /^LIBRARY/m);
  } finally { proto.getFile = getFile; clock.restore(); }
});

// #7585: a workspace folder's silinx.json was read again at every project read (four as it opens) and at every list
// of the projects; now only when its date or size changed, Silinx's own save and another program's edit still seen
test('a workspace folder\'s silinx.json read again only when changed: a project read, a list; a save, another program\'s edit seen', async () => {
  const { root, ops } = folder();
  const clock = testClock();
  await ops.create({ name: 'Desc', template: 'gates-fpga' });
  clock.ahead();
  const dir = await root.getDirectoryHandle('Desc');
  const proto = Object.getPrototypeOf(await dir.getFileHandle('silinx.json'));
  const getFile = proto.getFile;
  let read = 0;
  proto.getFile = async function () { const f = await getFile.call(this); const name = this.name; return { ...f, text: async () => { if (name === 'silinx.json') read++; return f.text(); } }; };
  try {
    await ops.project('Desc');
    await ops.list();
    read = 0;
    for (let i = 0; i < 4; i++) await ops.project('Desc');
    await ops.list(); await ops.list();
    assert.equal(read, 0);
    // (Silinx's own save: read again once, then kept)
    await ops.saveProject('Desc', { ...await ops.project('Desc'), simTop: 'tb_other' });
    clock.ahead();
    read = 0;
    assert.equal((await ops.project('Desc')).simTop, 'tb_other');
    await ops.project('Desc');
    assert.equal(read, 1);
    // (another program's edit)
    clock.ahead();
    const text = await (await getFile.call(await dir.getFileHandle('silinx.json'))).text();
    const w = await (await dir.getFileHandle('silinx.json')).createWritable();
    await w.write(text.replace('tb_other', 'tb_third')); await w.close();
    clock.ahead();
    read = 0;
    await ops.list();   // (the list reads it, the project's read then uses that: one stamp for both)
    assert.equal((await ops.project('Desc')).simTop, 'tb_third');
    assert.equal(read, 1);
    // (#4735's case: rewritten at once, in the same millisecond as it was read, of the same size: seen, its date too recent
    // for the kept text)
    const write = async (from, to) => { const w = await (await dir.getFileHandle('silinx.json')).createWritable(); await w.write((await (await getFile.call(await dir.getFileHandle('silinx.json'))).text()).replace(from, to)); await w.close(); };
    await write('tb_third', 'tb_forth');
    assert.equal((await ops.project('Desc')).simTop, 'tb_forth');
    await write('tb_forth', 'tb_fifth');
    assert.equal((await ops.project('Desc')).simTop, 'tb_fifth');
  } finally { proto.getFile = getFile; clock.restore(); }
});

test('#8837 projectFromZip: a silinx.json and a .xise, the Silinx project taken (as the server\'s import)', () => {
  const enc = new TextEncoder();
  const E = (path, data) => ({ path, data: enc.encode(data) });
  const pj = { name: 'Both', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }] };
  const r = projectFromZip('Both', gateEntries([E('p.xise', '<project/>'), E('silinx.json', JSON.stringify(pj)), E('src/top.vhd', 'entity top is end;')]),
    { textOf, xiseProject: () => { throw new Error('read as an ISE project'); } });
  assert.equal(r.json.top, 'top');
  assert.deepEqual(Object.keys(r.files).sort(), ['src/top.vhd']);   // (the .xise not imported, as the server's)
});

test('#8849 projectFromZip: a .xise with a silinx.json of settings, the ISE project with them; a Silinx project\'s listed .xise kept; ISE\'s outputs left out', () => {
  const enc = new TextEncoder();
  const E = (path, data) => ({ path, data: enc.encode(data) });
  const xiseProject = (name, text, files) => ({ json: { ...emptyProjectJson(name), top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }] }, files: { 'src/top.vhd': files['src/top.vhd'] }, warnings: [] });
  const outputs = [E('top.ngc', 'netlist'), E('_xmsgs/xst.xmsgs', 'x')];
  // B: the ISE project, the settings merged, its outputs left out
  const b = projectFromZip('B', gateEntries([E('p.xise', '<project/>'), E('silinx.json', JSON.stringify({ board: 'basys2', preferredLanguage: 'vhdl' })), E('src/top.vhd', 'entity top is end;'), ...outputs]), { textOf, xiseProject });
  assert.deepEqual([b.json.top, b.json.board, b.json.preferredLanguage], ['top', 'basys2', 'vhdl']);
  assert.deepEqual(Object.keys(b.files).sort(), ['src/top.vhd']);
  // A: the Silinx project; its .xise kept when it lists it, its outputs left out
  const pj = { name: 'A', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: 'p.xise', lang: 'other', role: 'other' }] };
  const a = projectFromZip('A', gateEntries([E('p.xise', '<project/>'), E('silinx.json', JSON.stringify(pj)), E('src/top.vhd', 'entity top is end;'), ...outputs]),
    { textOf, xiseProject: () => { throw new Error('read as an ISE project'); } });
  assert.deepEqual(Object.keys(a.files).sort(), ['p.xise', 'src/top.vhd']);
});

test('#9795 #9796 two tabs that write one project at once (its Web Lock): every entry kept, the second save over one revision refused', async (t) => {
  const waits = new Map(), asked = new Set();   // (the browser's locks, one for its tabs)
  const locks = { request: (key, fn) => { asked.add(key); const r = (waits.get(key) ?? Promise.resolve()).then(fn); waits.set(key, r.catch(() => {})); return r; } };
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true });
  t.after(() => (was ? Object.defineProperty(globalThis, 'navigator', was) : delete globalThis.navigator));
  const other = await import('../web/js/project-store.js?tab=2');   // (another page: a queue of its own)
  const st = memStorage(), one = projectOps(() => browserStore(st)), two = other.projectOps(() => other.browserStore(st));
  await one.create({ name: 'T' });
  await Promise.all([one.writeFile('T', 'src/a.vhd', 'a'), two.writeFile('T', 'src/b.vhd', 'b'), one.writeFile('T', 'src/c.vhd', 'c'), two.writeFile('T', 'src/d.vhd', 'd')]);
  assert.deepEqual((await one.project('T')).files.map((f) => f.path).sort(), ['src/a.vhd', 'src/b.vhd', 'src/c.vhd', 'src/d.vhd']);
  const p = await one.project('T'), q = await two.project('T');
  const r = await Promise.allSettled([one.saveProject('T', { ...p, junk: 1 }, { ifMatch: one.etagOf(p) }), two.saveProject('T', { ...q, junk: 2 }, { ifMatch: two.etagOf(q) })]);
  assert.deepEqual(r.map((x) => x.reason?.status ?? 'saved'), ['saved', 412]);
  assert.equal((await two.project('T')).junk, 1);
  assert.equal(asked.size, 1, 'one lock, the project\'s');
});

test('#9798 a file renamed in its case alone, the storage full from its second move on: where it is said, its text there', async () => {
  let full = false, moves = 0;
  const st = memStorage((k, v) => full && /renaming-/.test(v) === false && ++moves > 0), ops = projectOps(() => browserStore(st));
  await ops.create({ name: 'C' });
  await ops.writeFile('C', 'src/a.vhd', 'entity a is end;');
  full = true;
  const e = await ops.renameFile('C', 'src/a.vhd', 'src/A.vhd').then(() => null, (x) => x.message);
  full = false;
  const m = /^'src\/a\.vhd' was not renamed \(browser storage is full.*\), and it could not be given its name back: it is now '(src\/A\.vhd\.renaming-\d+)', complete: rename it$/.exec(e);
  assert.ok(m, e);
  assert.equal(moves, 2, 'to its new name, then back');
  assert.equal(await ops.readFile('C', m[1]), 'entity a is end;');
  await ops.renameFile('C', m[1], 'src/a.vhd');
  assert.deepEqual((await ops.project('C')).fileTree, ['bench.circ.json', 'src/a.vhd']);
});

test('#9799 the browser\'s storage: a project renamed whose old entry is not removed: as it was, the error said; the new entry not removed either, said', async () => {
  const st = memStorage(), ops = projectOps(() => browserStore(st)), { removeItem } = st;
  await ops.create({ name: 'Old' });
  const was = [...st.m];
  let fails = 1;
  st.removeItem = (k) => { if (fails-- > 0) throw new Error('refused'); removeItem(k); };
  await assert.rejects(ops.renameProject('Old', 'New'), /^Error: browser storage is full or unavailable \(refused\)/);
  assert.deepEqual([...st.m], was);
  fails = 2;
  await assert.rejects(ops.renameProject('Old', 'New'), /^Error: 'Old' was renamed 'New', but its old entry could not be removed \(browser storage is full or unavailable \(refused\).*\): 'New' is complete, delete 'Old'$/);
  assert.deepEqual((await ops.list()).map((p) => p.name), ['New', 'Old']);
  // (its own entry gone, one of an earlier version's left behind, #4725: the new one, the newer, never taken back)
  const legacy = 'silinx.standalone.fs', { setItem } = st;
  st.m.set(legacy, JSON.stringify({ Old: { json: { name: 'Old' }, files: { 'old.txt': 'old' } } }));
  fails = 0;
  st.setItem = (k, v) => { if (k === legacy) throw new Error('full'); setItem(k, v); };
  st.removeItem = (k) => { if (k !== legacy) removeItem(k); else throw new Error('full'); };
  await ops.writeFile('Old', 'new.txt', 'new');
  await ops.renameProject('Old', 'Newer').catch(() => {});
  assert.equal(await ops.readFile('Newer', 'new.txt'), 'new');
  Object.assign(st, { setItem, removeItem });
  st.m.delete(legacy);
  if (!st.m.has('silinx.standalone.project:Old')) await ops.create({ name: 'Old' });
  assert.deepEqual(await ops.renameProject('Old', 'Other'), { name: 'Other' });
  assert.deepEqual((await ops.list()).map((p) => p.name), ['New', 'Newer', 'Other']);
});

test('#9800 a damaged project beside sound ones: listed in both stores, not copied to the folder, not recorded as trusted, not renamed; deleted, its name free', async () => {
  const st = memStorage(), b = browserStore(st), bops = projectOps(() => b);
  await bops.create({ name: 'Good' });
  st.m.set('silinx.standalone.project:Bad', '{ <<<');
  assert.deepEqual((await bops.list()).map((p) => [p.name, p.damaged ?? null]), [['Bad', 'its entry in the browser storage cannot be read'], ['Good', null]]);
  const { root, store, ops } = folder();
  assert.deepEqual(await copyProjects(b, store), { copied: ['Good'], skipped: [] });
  assert.equal(st.m.get('silinx.standalone.project:Bad'), '{ <<<', 'left as it was');
  await bops.deleteProject('Bad');
  await bops.create({ name: 'Bad' });
  const put = async (text) => { const w = await (await (await root.getDirectoryHandle('Bad', { create: true })).getFileHandle('silinx.json', { create: true })).createWritable(); await w.write(text); await w.close(); };
  for (const text of ['<<<<<<< ours\n{}\n', '[1]', '7']) {
    await put(text);
    const why = (await ops.list()).find((p) => p.name === 'Bad').damaged;
    assert.match(why, /^its silinx\.json cannot be read: ./);
    const says = { message: `the project 'Bad' is damaged: ${why} (correct it in a text editor, or delete the project)` };
    for (const run of [() => ops.project('Bad'), () => ops.writeFile('Bad', 'a.txt', 'x'), () => ops.renameProject('Bad', 'Other')]) await assert.rejects(run, says);
    assert.deepEqual(Object.keys(await dump(root)).filter((f) => /^(Bad|Other)\/./.test(f)), ['Bad/silinx.json'], 'nothing written');
    assert.equal((await dump(root))['Bad/silinx.json'], text);
  }
  // (corrected outside, it opens)
  await put(projectJsonText('Bad', emptyJson('Bad')));
  assert.equal((await ops.project('Bad')).name, 'Bad');
});

test('#9800 the trust records\' migration: a damaged project not recorded as trusted', async () => {
  const seen = [], ls = memStorage(), was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true });
  try {
    await migrateOnce('W', async () => [{ name: 'Good' }, { name: 'Bad', damaged: 'why' }, { name: 'Out', trusted: false }]);
    for (const t of ls.m.values()) seen.push(...Object.values(JSON.parse(t).folders).flat().map((r) => r.name));
  } finally { if (was) Object.defineProperty(globalThis, 'localStorage', was); else delete globalThis.localStorage; }
  assert.deepEqual(seen, ['good']);
});
