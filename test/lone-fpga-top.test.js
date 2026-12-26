// A lone FPGA's top module is a module of its folder or of the Library, as with several devices (#10770): one the bench
// alone has refused by set_top, naming the move into the FPGA, which then makes it one; one of a name both have, the
// FPGA's; a project saved with its top on the bench opened as it was, still built, with a warning that says what to do; a
// project of before, its files at its root, and an imported ISE project not concerned. In VHDL, in Verilog, a drawing.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { scratchEnv } from './server-helpers.js';
import { msiBench } from './circuit-helpers.mjs';
import { benchTops, benchTopWarnings, loneTopRefusal, topFiles } from '../core/bench-top.js';

const tmp = await scratchEnv('silinx-lone-fpga-top-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
const ok = async (name, args) => { const r = await call(name, args); assert.equal(!!r.isError, false, `${name}: ${r.content[0].text}`); return { text: r.content[0].text, data: r.structuredContent }; };
const fails = async (name, args, text) => { const r = await call(name, args); assert.deepEqual([!!r.isError, r.content[0].text], [true, `${name}: ${text}`]); };

const REFUSED = (mod, to = 'basys2') => `'${mod}' is in no board's folder of the bench: an FPGA board's top module is a module of its folder; move it into ${to} first (its row's Move to ▸ ${to}; the MCP's move_module)`;
const WARNING = (file, mod) => `${file}: '${mod}', the top module of basys2, is a module of the bench: an FPGA board's top module is a module of its folder (left as it is, and still built: move it into basys2, its row's Move to ▸ basys2)`;
const HDL = { vhd: (n) => `entity ${n} is port (a : in bit; y : out bit); end ${n};\narchitecture rtl of ${n} is begin y <= not a; end rtl;\n`, v: (n) => `module ${n}(input a, output y);\n  assign y = ~a;\nendmodule\n` };

// the project implemented, no warnings: its bitstreams (the board's, the PROM's), each from its sync word on (its header has
// the time), by name
async function bitstreams(project) {
  let said = '';
  for (const process of ['implement', 'bitstream']) { said = (await ok('run_process', { project, process })).text; assert.doesNotMatch(said, /^(WARNING|ERROR)/m); }
  const dir = P.projectDir(project), out = {};
  for (const f of fs.readdirSync(dir, { recursive: true }).map((x) => String(x).replaceAll('\\', '/')).filter((x) => x.endsWith('.bit')).sort()) {
    const b = fs.readFileSync(path.join(dir, f)), at = b.indexOf(Buffer.from([0xaa, 0x99, 0x55, 0x66]));
    assert.ok(at > 0, f);
    out[f] = b.subarray(at).toString('base64');
    fs.rmSync(path.join(dir, f));
  }
  assert.ok(out['build/inv.bit'], `its bitstream: ${Object.keys(out).join(', ') || 'none'}; the run said:\n${said}`);
  return out;
}

for (const lang of ['vhd', 'v']) {
  test(`#10770 set_top on a module of the bench, one FPGA: refused; moved into the FPGA, set (${lang})`, async () => {
    const project = `lone_${lang}`;
    await ok('new_project', { name: project, board: 'basys2', language: lang === 'v' ? 'verilog' : 'vhdl' });
    await ok('write_file', { project, path: `src/inv.${lang}`, text: HDL[lang]('inv') });
    await fails('set_top', { project, top: 'inv' }, REFUSED('inv'));
    await fails('set_top', { project, top: 'INV' }, REFUSED('INV'));
    assert.equal((await P.readProject(project)).top, '');
    await ok('move_module', { project, module: 'inv', to: 'basys2' });
    await ok('set_top', { project, top: 'inv' });
    assert.equal((await P.readProject(project)).top, 'inv');
    assert.equal((await ok('project_info', { project })).data.misplaced, undefined);
    // (a Library module: its top)
    await ok('write_file', { project, path: `lib/common.${lang}`, text: HDL[lang]('common') });
    await ok('set_top', { project, top: 'common' });
  });
}

test('#10770 a name both the FPGA and the bench have: the FPGA\'s is the top, whichever is read last; a test bench of the bench still set', async () => {
  for (const [project, order] of [['both_a', ['basys2/src', 'src']], ['both_b', ['src', 'basys2/src']]]) {
    await ok('new_project', { name: project, board: 'basys2', language: 'vhdl' });
    for (const d of order) await ok('write_file', { project, path: `${d}/inv.vhd`, text: HDL.vhd('inv') });
    await ok('write_file', { project, path: 'sim/tb.vhd', text: 'entity tb is end;\narchitecture s of tb is begin end;\n' });
    await ok('set_top', { project, top: 'inv', sim_top: 'tb' });
    const pj = await P.readProject(project);
    assert.deepEqual([pj.top, pj.simTop], ['inv', 'tb']);
    assert.equal((await ok('project_info', { project })).data.misplaced, undefined);
  }
});

test('#10770 a project saved with its lone FPGA\'s top on the bench: opened as it was, its warning said, still built; none once moved', async () => {
  const project = 'saved';
  await ok('new_project', { name: project, board: 'basys2', language: 'vhdl' });
  await ok('write_file', { project, path: 'src/inv.vhd', text: HDL.vhd('inv') });
  await ok('write_file', { project, path: 'basys2/constraints/inv.ucf', text: 'NET "a" LOC = "P11";\nNET "y" LOC = "M5";\n' });
  await P.updateProject(project, (pj) => ({ ...pj, top: 'inv', constraints: 'basys2/constraints/inv.ucf' }));   // (as set_top wrote it before)
  const info = await ok('project_info', { project });
  assert.deepEqual([info.data.top, info.data.misplaced], ['inv', [`WARNING: ${WARNING('src/inv.vhd', 'inv')}`]]);
  assert.ok(info.text.includes(`WARNING: ${WARNING('src/inv.vhd', 'inv')}`));
  const before = await bitstreams(project);
  // (another module of the bench: refused as in a new one, the top left)
  await ok('write_file', { project, path: 'src/other.vhd', text: HDL.vhd('other') });
  await fails('set_top', { project, top: 'other' }, REFUSED('other'));
  assert.equal((await P.readProject(project)).top, 'inv');
  // (moved: no warning, its constraints file and its test bench find it, its build the same)
  await ok('write_file', { project, path: 'sim/tb_inv.vhd', text: "entity tb_inv is end;\narchitecture s of tb_inv is\n  signal a, y : bit;\nbegin\n  u : entity work.inv port map (a, y);\n  process begin a <= '0'; wait for 10 ns; assert y = '1' report \"y\" severity error; wait; end process;\nend;\n" });
  await ok('set_top', { project, sim_top: 'tb_inv' });
  // (a file of that name there already: refused, both left)
  await P.writeFile(project, 'basys2/src/inv.vhd', '-- mine\n');
  await fails('move_module', { project, module: 'inv', to: 'basys2' }, 'basys2/src/inv.vhd already exists: basys2 has a file of that name');
  assert.deepEqual([await P.readFile(project, 'basys2/src/inv.vhd'), await P.readFile(project, 'src/inv.vhd')], ['-- mine\n', HDL.vhd('inv')]);
  await P.deleteFile(project, 'basys2/src/inv.vhd');
  await ok('move_module', { project, module: 'inv', to: 'basys2' });
  const s = await ok('simulate', { project, time_ns: 50 });
  assert.deepEqual(s.data.warnings, []);
  assert.doesNotMatch(s.text, /^(WARNING|ERROR)|error:|failure:/mi);
  const plan = await ok('pin_planning', { project });
  assert.deepEqual([plan.data.nets, plan.data.unassigned], [2, []]);
  assert.equal((await P.readProject(project)).constraints, 'basys2/constraints/inv.ucf');
  assert.ok(isDeepStrictEqual(await bitstreams(project), before), 'the same bitstreams once moved');
  const after1 = await ok('project_info', { project });
  assert.deepEqual([after1.data.top, after1.data.misplaced], ['inv', undefined]);
});

test('#10770 the rule: a drawing of the bench has no HDL file; a project of before, one with no device, a microcontroller, several devices not concerned', () => {
  const fpga = { id: 'U1', kind: 'fpga', board: 'basys2' }, pj = { top: 'fsm1', constraints: 'basys2/constraints/top.ucf', files: [], onBench: [fpga] };
  const at = topFiles('fsm1', [], ['src/FSM1.fsm.json', 'src/other.sch.json', 'basys2/constraints/top.ucf']);
  assert.deepEqual(at, ['src/FSM1.fsm.json']);
  assert.deepEqual(loneTopRefusal(pj, 'fsm1', at), { into: ['basys2'], error: REFUSED('fsm1') });
  assert.deepEqual(benchTopWarnings(pj, [], at), [WARNING('src/FSM1.fsm.json', 'fsm1')]);
  assert.deepEqual(topFiles('blink', [], [], ['src/blink.c', undefined]), ['src/blink.c']);   // (a C source's module)
  for (const other of [{ ...pj, constraints: 'constraints/top.ucf' }, { ...pj, onBench: undefined }, { ...pj, onBench: [] }, { ...pj, onBench: [{ ...fpga, kind: 'mcu' }] }, { ...pj, onBench: [fpga, { ...fpga, id: 'U2' }] }]) {
    assert.equal(loneTopRefusal(other, 'fsm1', at), null);
    assert.deepEqual(benchTopWarnings(other, [], at), []);
  }
  for (const files of [[], ['lib/fsm1.fsm.json'], [...at, 'basys2/src/fsm1.fsm.json']]) assert.equal(loneTopRefusal(pj, 'fsm1', files), null);
  assert.deepEqual(benchTopWarnings({ ...pj, top: '' }, [], at), []);
});

test('#10770 an ISE project imported, trusted or not: its top set again, no warning', async () => {
  const { importXiseProject } = await import('../server/impl-routes.js');
  const { exportXise } = await import('../server/xise.js');
  const xise = exportXise({ name: 'ise', top: 'inv', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, files: [{ path: 'src/inv.vhd', lang: 'vhdl', role: 'design' }] });
  await importXiseProject(P, 'ise', typeof xise === 'string' ? xise : xise.text, { 'src/inv.vhd': HDL.vhd('inv') });
  assert.equal((await P.readProject('ise')).top, 'inv');
  assert.equal((await ok('project_info', { project: 'ise' })).data.misplaced, undefined);
  await ok('set_top', { project: 'ise', top: 'inv' });
});

const SEVERAL = (mod, to) => `'${mod}' is in no board's folder of the bench: with several devices on the bench the project's top is its bench, and an FPGA board's top module is a module of its folder; move it into ${to} first (its row's Move to ▸ ${to}; the MCP's move_module)`;
test('#10770 a second device added to a project saved so: the error of several devices with the move offered, its warning, its build\'s reason; right once moved', async () => {
  const project = 'second';
  await ok('new_project', { name: project, board: 'basys2', language: 'vhdl' });
  for (const n of ['inv', 'other']) await ok('write_file', { project, path: `src/${n}.vhd`, text: HDL.vhd(n) });
  await ok('write_file', { project, path: 'basys2/constraints/inv.ucf', text: 'NET "a" LOC = "P11";\nNET "y" LOC = "M5";\n' });
  await P.updateProject(project, (pj) => ({ ...pj, top: 'inv', constraints: 'basys2/constraints/inv.ucf' }));
  await ok('edit_circuit', { project, path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [60, 0], label: 'fpga' }] });
  for (const top of ['inv', 'other']) await fails('set_top', { project, top }, SEVERAL(top, 'basys2 or fpga'));
  await fails('set_top', { project, top: 'other', node: 'fpga' }, "'other' is neither in fpga's folder nor in the Library; move it into fpga first (its row's Move to ▸ fpga; the MCP's move_module)");
  assert.deepEqual((await ok('project_info', { project })).data.misplaced, [`WARNING: ${WARNING('src/inv.vhd', 'inv').replace('and still built', 'but not built with several devices on the bench')}`]);
  const r = await call('run_process', { project, process: 'synthesize', node: 'basys2' });
  assert.equal(!!r.isError, true);
  assert.ok(r.content[0].text.includes(`ERROR: basys2: ${SEVERAL('inv', 'basys2')}`), r.content[0].text);
  await ok('move_module', { project, module: 'inv', to: 'basys2' });
  assert.equal((await ok('project_info', { project })).data.misplaced, undefined);
  assert.doesNotMatch((await ok('run_process', { project, process: 'synthesize', node: 'basys2' })).text, /^(WARNING|ERROR)/m);
});

const CIRCUIT_REFUSED = "'two' is in no board's folder of the bench: an FPGA board's top module is a module of its folder; a circuit is no source of an FPGA: its Convert to Schematic (the MCP's convert_drawing) makes a schematic, which can move into basys2";
const CIRCUIT_WARNING = "src/two.circ.json: 'two', the top module of basys2, is a module of the bench: an FPGA board's top module is a module of its folder (left as it is, and still built: a circuit is no source of an FPGA, its Convert to Schematic makes a schematic, which can move into basys2)";
test('#10770 a circuit of the bench, no source of an FPGA: no move offered, its schematic named instead, which moves in and is the top', async () => {
  const project = 'circuit', path = 'src/two.circ.json';
  await ok('new_project', { name: project, board: 'basys2', language: 'vhdl' });
  await ok('write_file', { project, path, text: JSON.stringify({ ...msiBench('7442'), name: 'two', lang: 'vhdl' }) });
  await fails('set_top', { project, top: 'two' }, CIRCUIT_REFUSED);
  await P.updateProject(project, (pj) => ({ ...pj, top: 'two' }));
  assert.deepEqual((await ok('project_info', { project })).data.misplaced, [`WARNING: ${CIRCUIT_WARNING}`]);
  const pj = await P.readProject(project), at = topFiles('two', [], await P.fileTree(project));
  assert.equal(loneTopRefusal(pj, 'two', at).into, undefined);
  assert.deepEqual(benchTops(pj, [], at).map((x) => [x.top, x.to]), [['two', null]]);
  // (the advice followed)
  await ok('convert_drawing', { project, path, to: 'schematic' });
  const sch = (await P.fileTree(project)).find((f) => f.endsWith('.sch.json')), mod = sch.split('/').pop().replace('.sch.json', '');
  await ok('move_module', { project, module: mod, to: 'basys2' });
  await ok('set_top', { project, top: mod });
  assert.equal((await ok('project_info', { project })).data.misplaced, undefined);
});

test('#10770 the messages in Portuguese, word for word', async () => {
  const { t, setLanguage, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const had = globalThis.document;
  globalThis.document ??= { documentElement: {}, querySelectorAll: () => [], dispatchEvent() {} };
  try {
    setLanguage('pt');
    const out = '; mova-o primeiro para basys2 (Mover para ▸ basys2 da sua linha; move_module do MCP)', two = out.replaceAll('basys2', 'basys2 ou fpga');
    const saved = (built) => `src/inv.vhd: 'inv', o módulo de topo de basys2, é um módulo da bancada: o módulo de topo de uma placa FPGA é um módulo da sua pasta (deixado como está, ${built}: mova-o para basys2, Mover para ▸ basys2 da sua linha)`;
    for (const [en, pt] of [
      [REFUSED('inv'), `'inv' não está na pasta de nenhuma placa da bancada: o módulo de topo de uma placa FPGA é um módulo da sua pasta${out}`],
      [SEVERAL('inv', 'basys2 or fpga'), `'inv' não está na pasta de nenhuma placa da bancada: com vários dispositivos na bancada o topo do projeto é a sua bancada, e o módulo de topo de uma placa FPGA é um módulo da sua pasta${two}`],
      ["'inv' is neither in basys2's folder nor in the Library; move it into basys2 first (its row's Move to ▸ basys2; the MCP's move_module)", `'inv' não está na pasta de basys2 nem na Biblioteca${out}`],
      [WARNING('src/inv.vhd', 'inv'), saved('e ainda construído')],
      [WARNING('src/inv.vhd', 'inv').replace('and still built', 'but not built with several devices on the bench'), saved('mas não construído com vários dispositivos na bancada')],
      ['inv is a module of the bench. Move it into basys2 or fpga and make it its top module?', 'inv é um módulo da bancada. Movê-lo para basys2 ou fpga e fazer dele o seu módulo de topo?'],
      [CIRCUIT_REFUSED, "'two' não está na pasta de nenhuma placa da bancada: o módulo de topo de uma placa FPGA é um módulo da sua pasta; um circuito não é código de uma FPGA: o seu Converter em Esquema (convert_drawing do MCP) faz um esquema, que pode ir para basys2"],
      [CIRCUIT_WARNING, "src/two.circ.json: 'two', o módulo de topo de basys2, é um módulo da bancada: o módulo de topo de uma placa FPGA é um módulo da sua pasta (deixado como está, e ainda construído: um circuito não é código de uma FPGA, o seu Converter em Esquema faz um esquema, que pode ir para basys2)"],
    ]) assert.equal(t(en), pt);
  } finally { setLanguage('en'); if (had) globalThis.document = had; else delete globalThis.document; }
});
