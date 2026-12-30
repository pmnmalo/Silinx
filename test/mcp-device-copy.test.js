// The MCP's edit_circuit copy of a device (#11299): the copy's files its own, in its folder; its pins planned, its top built
// from them, the original's files as they were; beside others, renamed in the same call, deleted in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

await scratchEnv('silinx-device-copy-');
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { copyDeviceFiles } = await import('../core/device-copy.js');
const mcp = mcpTools(handle), ok = async (name, args) => (await mcp.ok(name, args)).text;
const TOP = 'module top(input clk, output led);\n  assign led = clk;\nendmodule\n', UCF = 'NET "clk" LOC = "B8";\nNET "led" LOC = "M5";\n';
const bench = (project, operations) => ok('edit_circuit', { project, path: 'bench.circ.json', operations });
const partOf = async (p, x) => JSON.parse(await P.readFile(p, 'bench.circ.json')).parts.find((q) => q.id === x || q.label === x);
await ok('tool_sets', { enable: ['all'] });

async function lone(name) {
  await ok('new_project', { name, board: 'basys2' });
  await ok('write_file', { project: name, path: 'basys2/src/top.v', text: TOP });
  await ok('write_file', { project: name, path: 'basys2/constraints/top.ucf', text: UCF });
  await ok('new_source', { project: name, type: 'fsm', name: 'seq' });
  await ok('set_top', { project: name, top: 'top' });
}

test('#11299 a lone FPGA copied: its files its own; the copy\'s pins and source changed, the original\'s as they were', async () => {
  await lone('one');
  const said = await bench('one', [{ op: 'copy', id: 'F1', by: [0, 80] }]);
  assert.match(said, /^basys2_2: a copy of basys2, its files its own: basys2_2\/constraints\/top\.ucf, basys2_2\/src\/seq\.fsm\.json, basys2_2\/src\/seq\.vhd, basys2_2\/src\/top\.v$/m);
  assert.deepEqual(said.split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), ['WARNING: basys2 (Digilent Basys2) joins nothing', 'WARNING: basys2_2 (Digilent Basys2) joins nothing']);
  assert.doesNotMatch(JSON.stringify(await partOf('one', 'F2')), /"basys2\//);
  assert.equal(JSON.parse(await P.readFile('one', 'basys2_2/src/seq.fsm.json')).generatedFile, 'basys2_2/src/seq.vhd');
  const paths = (await P.readProject('one')).files.map((f) => f.path).sort();
  assert.deepEqual(paths, ['basys2/src/seq.vhd', 'basys2/src/top.v', 'basys2_2/src/seq.vhd', 'basys2_2/src/top.v']);
  await ok('pin_planning', { project: 'one', node: 'basys2_2', pins: { led: 'M11' } });
  await ok('write_file', { project: 'one', path: 'basys2_2/src/top.v', text: TOP.replace('= clk', '= ~clk') });
  assert.match(await P.readFile('one', 'basys2_2/constraints/top.ucf'), /"led"\s+LOC = "M11"/);
  assert.equal(await P.readFile('one', 'basys2/constraints/top.ucf'), UCF);
  assert.equal(await P.readFile('one', 'basys2/src/top.v'), TOP);
});

test('#11299 copied and renamed in one call: its folder its new name; copied and deleted in one: no files; a source out of the project out of it', async () => {
  await lone('two');
  await ok('remove_from_project', { project: 'two', path: 'basys2/src/seq.fsm.json' });
  await bench('two', [{ op: 'add', type: 'arduino-uno', at: [0, 300] }]);
  await bench('two', [{ op: 'copy', id: 'F1', by: [0, 80] }, { op: 'set', id: 'F2', label: 'second' }]);
  assert.equal((await partOf('two', 'second')).constraints, 'second/constraints/top.ucf');
  const tree = await P.fileTree('two'), pj = await P.readProject('two');
  assert.ok(tree.includes('second/src/top.v') && !tree.some((f) => f.startsWith('basys2_2/')), tree.join(' '));
  assert.ok(!pj.files.some((f) => f.path === 'second/src/seq.vhd'), JSON.stringify(pj.files));
  await bench('two', [{ op: 'copy', id: 'F1', by: [0, 160] }, { op: 'delete', id: 'F3' }]);
  assert.deepEqual((await P.fileTree('two')).filter((f) => !/^build\//.test(f)), tree.filter((f) => !/^build\//.test(f)));
});

const text = (p, f) => P.readFile(p, f);
const built = (tree) => tree.filter((f) => !/^build\//.test(f)).sort();

test('#11299 a Pico copied: its main.py and its libraries, its firmware the copy\'s', async () => {
  await ok('new_project', { name: 'pico', board: 'pico' });
  await ok('write_file', { project: 'pico', path: 'pico/main.py', text: 'import helper\n' });
  await ok('write_file', { project: 'pico', path: 'pico/lib/helper.py', text: 'x = 1\n' });
  await bench('pico', [{ op: 'copy', id: 'RP1', by: [0, 120] }]);
  assert.equal((await partOf('pico', 'pico_2')).firmware, 'pico_2/main.py');
  await ok('write_file', { project: 'pico', path: 'pico_2/lib/helper.py', text: 'x = 2\n' });
  assert.deepEqual([await text('pico', 'pico_2/main.py'), await text('pico', 'pico/lib/helper.py')], ['import helper\n', 'x = 1\n']);
});

test('#11299 a Zynq board copied: its PS program and its register map the copy\'s', async () => {
  await ok('new_project', { name: 'zynq', board: 'zybo-z7' });
  const files = { 'zybo_z7/ps/main.c': '#include "led.h"\nint main(void) { return 0; }\n', 'zybo_z7/ps/led.h': '#define LED 1\n', 'zybo_z7/ps/regs.json': '{}\n' };
  for (const [f, t] of Object.entries(files)) await P.writeFile('zynq', f, t);
  const b = JSON.parse(await text('zynq', 'bench.circ.json'));
  Object.assign(b.parts[0], { ps: 'zybo_z7/ps/main.c', psMap: 'zybo_z7/ps/regs.json' });
  await P.writeFile('zynq', 'bench.circ.json', JSON.stringify(b, null, 2));
  await bench('zynq', [{ op: 'copy', id: 'F1', by: [0, 120] }]);
  const c = await partOf('zynq', 'zybo_z7_2');
  assert.deepEqual([c.ps, c.psMap, c.constraints], ['zybo_z7_2/ps/main.c', 'zybo_z7_2/ps/regs.json', 'zybo_z7_2/constraints/top.xdc']);
  for (const [f, t] of Object.entries(files)) assert.equal(await text('zynq', f.replace('zybo_z7/', 'zybo_z7_2/')), t);
  assert.equal((await partOf('zynq', 'zybo_z7')).ps, 'zybo_z7/ps/main.c');
});

test('#11299 a project of before, its FPGA\'s sources at its root: the copy has them; a top module that is the bench\'s is said not copied', async () => {
  const d = P.projectDir('old');
  for (const [f, t] of [['src/top.v', TOP], ['constraints/top.ucf', UCF], ['silinx.json', JSON.stringify({ name: 'old', board: 'basys2', top: 'top', constraints: 'constraints/top.ucf',
    device: { family: 'Spartan3E', part: 'xc3s250e', package: 'cp132', speed: '-4' }, files: [{ path: 'src/top.v', lang: 'verilog', role: 'design' }] })]]) {
    fs.mkdirSync(`${d}/${f}`.replace(/\/[^/]*$/, ''), { recursive: true });
    fs.writeFileSync(`${d}/${f}`, t);
  }
  await ok('project_info', { project: 'old' });
  await bench('old', [{ op: 'copy', id: 'F1', by: [0, 80] }]);
  assert.deepEqual([await text('old', 'basys2_2/src/top.v'), await text('old', 'basys2_2/constraints/top.ucf')], [TOP, UCF]);
  await ok('new_project', { name: 'root', board: 'basys2' });
  await ok('write_file', { project: 'root', path: 'src/top.v', text: TOP });
  const b = JSON.parse(await text('root', 'bench.circ.json'));
  b.parts[0].module = 'top';
  await P.writeFile('root', 'bench.circ.json', JSON.stringify(b, null, 2));
  assert.match(await bench('root', [{ op: 'copy', id: 'F1', by: [0, 80] }]), /^WARNING: basys2_2: its top module top is not copied: src\/top\.v is out of basys2's folder$/m);
});

test('#11299 the bench not written: no file left of the copy, silinx.json as it was', async () => {
  await lone('fail');
  const tree = built(await P.fileTree('fail')), pj = await text('fail', 'silinx.json'), was = await text('fail', 'bench.circ.json');
  const S = { ...P, writeFile: (n, f, ...a) => { if (f === 'bench.circ.json' && a[0] !== was) throw new Error('disk full'); return P.writeFile(n, f, ...a); } };
  await assert.rejects(copyDeviceFiles(S, 'fail', [{ id: 'F2', from: 'basys2', to: 'basys2_2', extra: [], module: 'top' }], { path: 'bench.circ.json', text: '{}' }), /disk full/);
  assert.deepEqual([built(await P.fileTree('fail')), await text('fail', 'silinx.json'), await text('fail', 'bench.circ.json')], [tree, pj, was]);
});

test('#11299 #11289 an empty bench: a board placed with a name, copied, its copy named, in one call: each its own name; then a file of the first\'s copied', async () => {
  await ok('new_project', { name: 'named', start: 'multi' });
  const said = await bench('named', [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'aa' }, { op: 'copy', id: 'F1', by: [0, 80] }, { op: 'set', id: 'F2', label: 'bb' }]);
  assert.match(said, /^bb: a copy of aa, which has no files$/m);
  assert.match(said, /^named: on its bench now: Digilent Basys2 \(aa\), Digilent Basys2 \(bb\)\.$/m);
  assert.deepEqual(said.split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), ['WARNING: aa (Digilent Basys2) joins nothing', 'WARNING: bb (Digilent Basys2) joins nothing']);
  assert.deepEqual([(await partOf('named', 'F1')).label, (await partOf('named', 'F2')).label], ['aa', 'bb']);
  // (beside others: the first one's files the copy's, under the name given to it)
  await ok('write_file', { project: 'named', path: 'aa/src/top.v', text: TOP });
  assert.match(await bench('named', [{ op: 'copy', id: 'F1', by: [0, 160] }, { op: 'set', id: 'F3', label: 'cc' }]), /^cc: a copy of aa, its files its own: cc\/src\/top\.v$/m);
  assert.equal(await P.readFile('named', 'cc/src/top.v'), TOP);
});

test('#11299 a copy named after a folder already in the project: refused, nothing written, the folder\'s files as they were; one with no name takes a free one', async () => {
  await ok('new_project', { name: 'kept', start: 'multi' });
  await bench('kept', [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'aa' }, { op: 'add', type: 'arduino-uno', at: [0, 200], label: 'uno' }]);
  const old = TOP.replace('= clk', '= ~clk');
  await ok('write_file', { project: 'kept', path: 'aa/src/top.v', text: TOP });
  for (const f of ['Old/src/top.v', 'aa_2/src/top.v']) await ok('write_file', { project: 'kept', path: f, text: old });
  const was = [await P.fileTree('kept'), await P.readFile('kept', 'bench.circ.json'), await P.readFile('kept', 'silinx.json')];
  const r = await mcp.call('edit_circuit', { project: 'kept', path: 'bench.circ.json', operations: [{ op: 'copy', id: 'F1', by: [0, 80] }, { op: 'set', id: 'F2', label: 'old' }] });
  assert.equal(r.isError, true);
  assert.match(r.text, /old\/ exists already in the project: name the device otherwise/);
  assert.deepEqual([await P.fileTree('kept'), await P.readFile('kept', 'bench.circ.json'), await P.readFile('kept', 'silinx.json')], was);
  assert.match(await bench('kept', [{ op: 'copy', id: 'F1', by: [0, 80] }]), /^aa_3: a copy of aa, its files its own: aa_3\/src\/top\.v$/m);
  assert.deepEqual([await P.readFile('kept', 'Old/src/top.v'), await P.readFile('kept', 'aa_2/src/top.v')], [old, old]);
});

test('#11586 a copy given its name: a single board\'s, its folder so named, by the copy\'s label and by a set in the same call; an ordinary part\'s label', async () => {
  for (const [name, ops] of [['label', [{ op: 'copy', id: 'F1', by: [0, 80], label: 'cc' }]], ['set', [{ op: 'copy', id: 'F1', by: [0, 80] }, { op: 'set', id: 'F2', label: 'cc' }]]]) {
    await lone(name);
    const said = await bench(name, ops);
    assert.match(said, /^cc: a copy of basys2, its files its own: cc\/constraints\/top\.ucf, cc\/src\/seq\.fsm\.json, cc\/src\/seq\.vhd, cc\/src\/top\.v$/m);
    assert.deepEqual(said.split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), ['WARNING: basys2 (Digilent Basys2) joins nothing', 'WARNING: cc (Digilent Basys2) joins nothing']);
    const p = await partOf(name, 'F2');
    assert.deepEqual([p.label, p.constraints, p.module], ['cc', 'cc/constraints/top.ucf', 'top']);
    assert.ok(!(await P.fileTree(name)).some((f) => f.startsWith('basys2_2/')));
  }
  await bench('label', [{ op: 'add', type: 'led', at: [80, 200], label: 'power' }, { op: 'copy', id: 'D1', by: [4, 0], label: 'ready' }]);
  assert.deepEqual([(await partOf('label', 'D1')).label, (await partOf('label', 'D2')).label], ['power', 'ready']);
});

test('#11586 a copy\'s name refused with the reason, nothing written: another\'s, not a name, reserved, a folder\'s, empty, one for several parts', async () => {
  await lone('no');
  await ok('write_file', { project: 'no', path: 'old/src/top.v', text: TOP });
  const was = [await P.fileTree('no'), await P.readFile('no', 'bench.circ.json')];
  for (const [label, why] of [['BASYS2', /label: BASYS2 is the name of another part/], ['2x', /'2x' is not an id: a letter, then letters, digits and _/], ['lib', /lib is a reserved name of the project/],
    ['old', /old\/ exists already in the project: name the device otherwise/], ['', /label: the name of the copy/]]) {
    const r = await mcp.call('edit_circuit', { project: 'no', path: 'bench.circ.json', operations: [{ op: 'copy', id: 'F1', by: [0, 80], label }] });
    assert.equal(r.isError, true, label);
    assert.match(r.text, why);
  }
  const several = await mcp.call('edit_circuit', { project: 'no', path: 'bench.circ.json', operations: [{ op: 'copy', ids: ['F1'], by: [0, 80], label: 'x' }] });
  assert.match(several.text, /operation 0 \(copy\): label: the name of one part's copy \(id\), not of several \(ids\) \(nothing written\)/);
  assert.deepEqual([await P.fileTree('no'), await P.readFile('no', 'bench.circ.json')], was);
});

test('#11299 #11586 a copy never writes over a folder of the disk: in another case, of a device taken off whose files the project does not list, two copies of one name', async () => {
  const folders = (p) => Object.fromEntries(['aa', 'old', 'Old', 'gone'].flatMap((d) => (fs.existsSync(`${P.projectDir(p)}/${d}`) ? fs.readdirSync(`${P.projectDir(p)}/${d}`, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => [`${f.parentPath}/${f.name}`, fs.readFileSync(`${f.parentPath}/${f.name}`, 'utf8')]) : [])));
  const own = TOP.replace('= clk', '= ~clk');
  for (const [name, dir, to] of [['same', 'old', 'old'], ['cased', 'Old', 'old'], ['off', 'gone', 'gone']]) {
    await ok('new_project', { name, start: 'multi' });
    await bench(name, [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'aa' }, { op: 'add', type: 'arduino-uno', at: [0, 200], label: 'uno' }, ...(name === 'off' ? [{ op: 'add', type: 'fpga-basys2', at: [0, 400], label: 'gone' }] : [])]);
    await ok('write_file', { project: name, path: 'aa/src/top.v', text: TOP });
    await ok('write_file', { project: name, path: `${dir}/src/top.v`, text: own });
    if (name === 'off') {
      await bench(name, [{ op: 'delete', id: (await partOf(name, 'gone')).id }]);
      assert.deepEqual((await P.readProject(name)).files.map((f) => f.path), ['aa/src/top.v'], 'its files kept, out of the project');
    }
    const was = [folders(name), await P.readFile(name, 'bench.circ.json'), await P.readFile(name, 'silinx.json')];
    assert.ok(Object.values(was[0]).includes(own));
    const copy = { op: 'copy', id: 'F1', by: [0, 600] }, id = 'F2';
    const r = await mcp.call('edit_circuit', { project: name, path: 'bench.circ.json', operations: [copy, { op: 'set', id, label: to }] });
    assert.equal(r.isError, true, r.text);
    assert.match(r.text, new RegExp(`${to}/ exists already in the project: name the device otherwise`));
    assert.deepEqual([folders(name), await P.readFile(name, 'bench.circ.json'), await P.readFile(name, 'silinx.json')], was);
    // (two copies of one name: the first one free, none written)
    const two = await mcp.call('edit_circuit', { project: name, path: 'bench.circ.json', operations: [copy, { op: 'set', id: 'F2', label: 'two' }, { ...copy, by: [0, 900] }, { op: 'set', id: 'F3', label: 'TWO' }] });
    assert.equal(two.isError, true, two.text);
    // (the function itself, whoever calls it)
    for (const names of [[to], ['free', to], ['two', 'Two']]) await assert.rejects(copyDeviceFiles(P, name, names.map((n, k) => ({ id: `F${k + 2}`, from: 'aa', to: n, extra: [] })), { path: 'bench.circ.json', text: '{}' }), /exists already in the project/, `${names}`);
    assert.deepEqual([folders(name), await P.readFile(name, 'bench.circ.json'), await P.readFile(name, 'silinx.json'), fs.existsSync(`${P.projectDir(name)}/two`), fs.existsSync(`${P.projectDir(name)}/free`)], [...was, false, false]);
  }
});

test('#11716 a copy is one noted change, no note left; one whose files are no text is made all the same, not noted; what its note may say', async () => {
  const { readChange, settleWhole } = await import('../core/whole-change.js'), path = await import('node:path');
  const make = async (name) => { await P.createProject({ name, template: 'traffic-fpga' }); return path.join(P.projectDir(name), '.silinx', 'command.json'); };
  const noted = async (note, fn) => { const { rename } = fs.promises; let seen = 0; fs.promises.rename = (a, b) => { if (String(b).endsWith(path.join('.silinx', path.basename(note)))) seen++; return rename(a, b); }; try { await fn(); } finally { fs.promises.rename = rename; } return seen > 0; };
  const copy = (project) => ok('edit_circuit', { project, path: 'bench.circ.json', operations: [{ op: 'copy', id: 'F1' }] });
  const a = await make('CopyNoted');
  assert.equal(await noted(a, () => copy('CopyNoted')), true);
  assert.ok(!fs.existsSync(a) && (await P.fileTree('CopyNoted')).includes('basys2_2/src/top.vhd'));
  const b = await make('CopyBytes'), bytes = Buffer.from([0, 255, 254, 10, 13]);
  fs.writeFileSync(path.join(P.projectDir('CopyBytes'), 'basys2/src/logo.bin'), bytes);
  assert.equal(await noted(b, () => copy('CopyBytes')), false);
  assert.deepEqual(fs.readFileSync(path.join(P.projectDir('CopyBytes'), 'basys2_2/src/logo.bin')), bytes);
  // (stopped after its files, the bench then changed by another program: taken back, its files away, that change kept)
  const c = { op: 'copy', from: 'basys2', to: 'basys2_9', moves: [], writes: [{ path: 'basys2_9/a.txt', was: null, text: 'a' }, { path: 'bench.circ.json', was: '{"parts":[]}', text: '{"parts":[{"id":"F9","label":"basys2_9"}]}' }], removes: [], left: [], aside: [], roles: {}, settings: {} };
  assert.ok(readChange(c));
  await P.writeFile('CopyNoted', 'basys2_9/a.txt', 'a');
  const bench = await P.readFile('CopyNoted', 'bench.circ.json'), r = await settleWhole(P, 'CopyNoted', readChange(c));
  assert.equal(r.line, 'WARNING: Project "CopyNoted": the copy of the device basys2 to basys2_9, stopped halfway, could not be finished (bench.circ.json changed since by another program): taken back.');
  assert.deepEqual([(await P.fileTree('CopyNoted')).some((f) => f.startsWith('basys2_9/')), await P.readFile('CopyNoted', 'bench.circ.json')], [false, bench]);
  for (const bad of [{ to: 'x, y' }, { from: '../b' }, { moves: [['a', 'b']] }, { removes: [{ path: 'a', was: '' }] }, { folders: [['basys2', 'basys2_9']] }, { writes: [{ path: 'other/a.txt', was: null, text: '' }] }, { aside: ['other/a.vhd'] }]) assert.equal(readChange({ ...c, ...bad }), null, JSON.stringify(bad));
});
