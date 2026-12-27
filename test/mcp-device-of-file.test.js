// The device a tool works for on a bench of several devices (#11286, #11292, #11287), through the MCP server: the Clocking,
// Block Memory and XADC wizards and Silinx HLS take the device whose folder the file goes to, or is in, never the
// default one (a Spartan-3E at 50 MHz) that silinx.json has none of: an FPGA beside an Arduino, two FPGAs of different
// families in both orders, a Library module (asked, never guessed); one device alone, the same answer as beside another. And
// two FPGAs with a module of one name: the test bench takes its own device's values, or asks whose. New Source's too: the
// device in a file's header, the module its test bench is of.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dirname, join } from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-device-of-file-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { call, ok } = mcpTools(handle);
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const add = (project, type) => ok('edit_circuit', { project, path: 'bench.circ.json', operations: [{ op: 'add', type, at: [60, 60] }] });
const put = (project, path, text) => { const f = join(P.projectDir(project), path); fs.mkdirSync(dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const read = (project, path) => P.readFile(project, path);
const POLY = 'int poly(int x) {\n  return ((x * 3 + 5) * x + 7) * x + 11;\n}\n';
const NO_CLOCK = 'The Clocking Wizard makes a DCM for the Spartan-3E, a PLL for the Spartan-6, for the Gowin GW5A-25A and for the Cyclone V: choose one of them as the target device (set_design_properties).';
const NO_MEMORY = 'The Block Memory wizard makes block RAMs of the Spartan-3E and the Spartan-6: choose one of them as the target device (set_design_properties).';
const NO_XADC = 'The XADC Wizard makes a module for the XADC of the 7-series devices (Artix-7, Spartan-7, Kintex-7, Zynq-7000): choose one as the target device (set_design_properties).';

// what the four tools answer for the device whose folder is `at`: each its text, its file (its date left out) after it
async function answers(project, at, n) {
  const out = {}, dateless = (t) => t.replace(/Create Date:.*/g, '');
  for (const [tool, name] of [['clock_manager', 'ck'], ['block_memory', 'bm'], ['xadc_wizard', 'xa']]) {
    const r = await call(tool, { project, location: `${at}/src`, name: `${name}${n}` });
    out[tool] = (r.isError ? r.text : `${r.text}\n${dateless(await read(project, `${at}/src/${name}${n}.vhd`))}`).replaceAll(`${name}${n}`, name).replaceAll(`${at}/`, 'D/');
  }
  await ok('write_file', { project, path: `${at}/src/poly.c`, text: POLY });
  out.hls = (await ok('hls', { project, path: `${at}/src/poly.c`, action: 'synthesis_report' })).text.replaceAll(`${at}/`, 'D/');
  return out;
}

// each board's answers alone, what they must be beside any other device
const alone = {};
for (const board of ['basys3', 'nexys3']) {
  await ok('new_project', { name: `one_${board}`, board });
  alone[board] = await answers(`one_${board}`, board, 1);
}

test('one device alone: its own device (a PLL at 100 MHz, RAMB8BWERs, an XADC; the board\'s 10 ns)', () => {
  assert.equal(alone.basys3.clock_manager, `clock_manager: ${NO_CLOCK}`);
  assert.equal(alone.basys3.block_memory, `block_memory: ${NO_MEMORY}`);
  assert.match(alone.basys3.xadc_wizard, /^XADC Wizard: created D\/src\/xa\.vhd/);
  assert.match(alone.nexys3.clock_manager, /clk_out0 100 MHz[\s\S]*PLL_BASE/);
  assert.match(alone.nexys3.block_memory, /RAMB8BWER/);
  assert.equal(alone.nexys3.xadc_wizard, `xadc_wizard: ${NO_XADC}`);
  for (const a of Object.values(alone)) assert.match(a.hls, /Target clock: 10 ns \(the board's oscillator\)/);
});

for (const [first, second, folder] of [['basys3', 'arduino-uno', null], ['nexys3', 'arduino-uno', null], ['basys3', 'fpga-nexys3', 'nexys3'], ['nexys3', 'fpga-basys3', 'basys3']]) {
  test(`${first} beside ${second}: each FPGA's wizards and HLS as when it is alone`, async () => {
    const name = `two_${first}_${second.replace(/\W/g, '')}`;
    await ok('new_project', { name, board: first });
    await add(name, second);
    assert.deepEqual(await answers(name, first, 1), alone[first]);
    if (folder) assert.deepEqual(await answers(name, 'fpga', 2), alone[folder]);
  });
}

test('no folder said: the bench\'s one FPGA; several, asked; the bench, a microcontroller and the Library take none', async () => {
  await ok('new_project', { name: 'where', board: 'nexys3' });
  await add('where', 'arduino-uno');
  assert.equal((await ok('clock_manager', { project: 'where', name: 'ck' })).data.path ?? 'nexys3/src/ck.vhd', 'nexys3/src/ck.vhd');
  assert.match(await read('where', 'nexys3/src/ck.vhd'), /PLL_BASE/);
  for (const [location, place] of [['src', /not a source of the bench/], ['uno/src', /not a source of /], ['lib', /not a source of /]]) {
    const r = await call('clock_manager', { project: 'where', name: 'no', location });
    assert.equal(r.isError, true, location);
    assert.match(r.text, place);
  }
  await add('where', 'fpga-basys3');
  await fails('clock_manager', { project: 'where', name: 'ck2' }, 'location: the bench has several FPGAs (nexys3, fpga): say whose folder it goes to (nexys3/src)');
  // (written again: its own device's, from its path)
  assert.match((await ok('clock_manager', { project: 'where', edit: 'nexys3/src/ck.vhd', outputs: [{ port: 'clk_out0', mhz: 50 }] })).text, /wrote again nexys3\/src\/ck\.vhd.* 50 MHz/);
});

test('a Library C source: scheduled for its FPGAs while they are one device, else asked; its C simulation runs', async () => {
  await ok('new_project', { name: 'libc', board: 'nexys3' });
  await add('libc', 'arduino-uno');
  // (one there already, of a project pulled: the Library takes no new one)
  put('libc', 'lib/poly.c', `${POLY}int main() { return poly(1) == 26 ? 0 : 1; }\n`);
  assert.match((await ok('hls', { project: 'libc', path: 'lib/poly.c', action: 'synthesis_report' })).text, /Target clock: 10 ns \(the board's oscillator\)/);
  await add('libc', 'fpga-basys3');
  const why = 'lib/poly.c: a Library module of devices that differ (nexys3, fpga): the one it is for is not known; move it into that device\'s folder';
  await fails('hls', { project: 'libc', path: 'lib/poly.c', action: 'synthesis_report' }, why);
  await fails('hls', { project: 'libc', path: 'lib/poly.c', action: 'cosimulation' }, why);
  await ok('hls', { project: 'libc', path: 'lib/poly.c', action: 'simulation' });
});

// ---- two FPGAs with a module `gate` each, the other's its complement
const GATE = { vhd: (op) => `library ieee;\nuse ieee.std_logic_1164.all;\nentity gate is port (a, b : in std_logic; y : out std_logic); end gate;\narchitecture rtl of gate is\nbegin\n  y <= a ${op} b;\nend rtl;\n`,
  v: (op) => `module gate(input a, input b, output y);\n  assign y = a ${op === 'and' ? '&' : '|'} b;\nendmodule\n` };
for (const lang of ['vhd', 'v']) for (const order of ['and first', 'and last']) {
  test(`#11287 a module of two FPGAs' one name (${lang}, ${order}): each test bench its own device's`, async () => {
    const name = `twin_${lang}_${order.replace(' ', '_')}`, language = lang === 'v' ? 'verilog' : 'vhdl', ops = order === 'and first' ? ['and', 'or'] : ['or', 'and'];
    await ok('new_project', { name, board: 'nexys3', language });
    await add(name, 'fpga-basys3');
    for (const [k, at] of ['nexys3', 'fpga'].entries()) await ok('write_file', { project: name, path: `${at}/src/gate.${lang}`, text: GATE[lang](ops[k]) });
    for (const at of ['nexys3', 'fpga']) {
      await ok('test_bench_wizard', { project: name, module: 'gate', name: `tb_${at}`, location: `${at}/sim`, expected: 'design', language });
      const r = await ok('simulate', { project: name, top: `tb_${at}` });
      assert.match(r.text, /TEST PASSED: 4 vector\(s\)/, at);
      assert.doesNotMatch(r.text, /WARNING|ERROR|FAILED/);
    }
    const whose = "'gate' is a module of nexys3 and of fpga: say whose the test bench is by its location (nexys3/sim)";
    await fails('test_bench_wizard', { project: name, module: 'gate', name: 'tb_x', expected: 'design' }, whose);
  });
}

test('a module of one device alone: its test bench, no location given, goes to its device\'s sim/', async () => {
  await ok('new_project', { name: 'lone', board: 'nexys3' });
  await add('lone', 'arduino-uno');
  await ok('write_file', { project: 'lone', path: 'nexys3/src/gate.vhd', text: GATE.vhd('and') });
  assert.match((await ok('test_bench_wizard', { project: 'lone', module: 'gate', expected: 'design' })).text, /created nexys3\/sim\/tb_gate\.vhd/);
});

test('a wizard\'s module in the Library written again: for its FPGAs while they are one device, else refused', async () => {
  await ok('new_project', { name: 'libw', board: 'nexys3' });
  await add('libw', 'arduino-uno');
  await ok('clock_manager', { project: 'libw', name: 'ck' });
  await ok('move_to_library', { project: 'libw', module: 'ck' });
  const again = { project: 'libw', edit: 'lib/ck.vhd', outputs: [{ port: 'clk_out0', mhz: 50 }] };
  assert.match((await ok('clock_manager', again)).text, /wrote again lib\/ck\.vhd/);
  assert.match(await read('libw', 'lib/ck.vhd'), /PLL_BASE/);
  // (listed by the Nexys3 alone, a Basys 3 beside it: still the Nexys3's)
  await add('libw', 'fpga-basys3');
  assert.match((await ok('clock_manager', again)).text, /wrote again lib\/ck\.vhd/);
});

test('New Source: a file\'s header names the device whose folder it is in; the bench\'s own and a project with no device, none', async () => {
  const made = async (project, name, node, type = 'module') => /^(?:--|\/\/) Target Devices:(.*)$/m.exec(await read(project, (await ok('new_source', { project, type, name, node })).data.path))[1].trim();
  await ok('new_project', { name: 'heads', board: 'nexys3' });
  const lone = await made('heads', 'h0', 'nexys3');
  assert.match(lone, /^xc6slx16-/);
  await add('heads', 'fpga-basys3');
  await add('heads', 'arduino-uno');
  assert.equal(await made('heads', 'h1', 'nexys3'), lone);
  assert.match(await made('heads', 'h2', 'fpga'), /^xc7a35t-/);
  assert.match(await made('heads', 'p2', 'fpga', 'package'), /^xc7a35t-/);
  assert.equal(await made('heads', 'h3', 'bench'), '');
  assert.equal(await made('heads', 'h4', 'lib'), '', 'a Library module of FPGAs that differ');
  // (a Library module's, its FPGAs one device: that one)
  await ok('new_project', { name: 'same', board: 'nexys3' });
  await add('same', 'fpga-nexys3');
  assert.equal(await made('same', 'h5', 'lib'), lone);
  await ok('new_project', { name: 'bare', start: 'circuit' });
  assert.equal(await made('bare', 'h6'), '', 'no device on the bench');
  await add('bare', 'arduino-uno');
  assert.equal(await made('bare', 'h7', 'bench'), '', 'an Arduino alone');
});

for (const lang of ['vhdl', 'verilog']) {
  test(`#11287 New Source's test bench (${lang}): of the module of the device whose folder it goes to, else asked`, async () => {
    const project = `ns_twin_${lang}`, ext = lang === 'vhdl' ? 'vhd' : 'v';
    // (the second's has a port more, `c`)
    const gate = (c) => (!c ? GATE[ext]('and') : GATE[ext]('and').replace('a, b :', 'a, b, c :').replace('input b,', 'input b, input c,').replace('and b;', 'and b and c;').replace('& b;', '& b & c;'));
    await ok('new_project', { name: project, board: 'nexys3', language: lang });
    await add(project, 'fpga-basys3');
    await ok('write_file', { project, path: `nexys3/src/gate.${ext}`, text: gate(false) });
    await ok('write_file', { project, path: `fpga/src/gate.${ext}`, text: gate(true) });
    for (const [node, c] of [['nexys3', false], ['fpga', true]]) {
      const { path } = (await ok('new_source', { project, type: 'test_bench', name: `tb_${node}`, module: 'gate', node, language: lang })).data;
      assert.equal(path, `${node}/sim/tb_${node}.${ext}`);
      const text = await read(project, path);
      assert.match(text, lang === 'vhdl' ? /\bb\s*=>\s*b\b/i : /\.b\(b\)/);
      assert.equal((lang === 'vhdl' ? /\bc\s*=>\s*c\b/i : /\.c\(c\)/).test(text), c, `${node}: ${text}`);
      const r = await ok('simulate', { project, top: `tb_${node}` });
      assert.doesNotMatch(r.text, /WARNING|ERROR|FAILED/, node);
    }
    await fails('new_source', { project, type: 'test_bench', name: 'tb_x', module: 'gate', node: 'lib' }, "'gate' is a module of nexys3 and of fpga: say whose the test bench is by its location (nexys3/sim)");
  });
}
