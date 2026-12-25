// The MCP server on the Intel (Altera) boards (#5376, #2674: what the interface does): list_devices marks the experimental
// families and their boards (Intel Quartus Prime's flow, #5378), new_project and set_design_properties make the constraints a QSF
// and the synthesis tool Quartus, new_source and pin_planning write QSF, check_constraints checks it, and the processes of
// a project made through the MCP server wait for its trust as the interface's; clock_manager makes the DE10-Nano's altera_pll
// (#9219); every result's text.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-intel-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true); assert.equal(r.text, `${name}: ${message}`); };
const UNTRUSTED = 'project \'c5\' was made through the MCP server (by an assistant): Intel Quartus Prime runs only once you trust it (Trust Project, in the console when the project opens)';

test('list_devices: the six DE boards and the MAX 10, Cyclone IV E and Cyclone V, marked experimental, Quartus\'s flow', async () => {
  const all = await ok('list_devices');
  const mark = ' [experimental: Intel Quartus Prime\'s flow]', both = ' [experimental: Intel Quartus Prime\'s flow; the Silinx toolchain\'s too]';
  // (the Cyclone V boards' parts nextpnr-mistral's too, #5377)
  for (const line of ['de10-lite: Terasic DE10-Lite (10m50daf484c7g)', 'de0-cv: Terasic DE0-CV (5ceba4f23c7)*', 'de1-soc: Terasic DE1-SoC (5csema5f31c6)*',
    'de10-nano: Terasic DE10-Nano (5cseba6u23i7)*', 'de0-nano: Terasic DE0-Nano (ep4ce22f17c6)', 'de2-115: Terasic DE2-115 (ep4ce115f29c7)']) {
    assert.ok(all.text.includes(`\n  ${line.endsWith('*') ? `${line.slice(0, -1)}${both}` : `${line}${mark}`}\n`), line);
  }
  assert.match(all.text, /\n {2}MAX 10 \(max10\) \[experimental: Intel Quartus Prime's flow\]:\n {4}10m50da: f484 c7g\n/);
  assert.match(all.text, /\n {2}Cyclone IV E \(cyclone4e\) \[experimental: Intel Quartus Prime's flow\]:\n {4}ep4ce22: f17 c6\n {4}ep4ce115: f29 c7\n/);
  assert.match(all.text, /\n {2}Cyclone V \(cyclone5\) \[experimental: Intel Quartus Prime's flow\]:\n {4}5ceba4: f23 c7\n {4}5csema5: f31 c6\n {4}5cseba6: u23 i7(\n|$)/);
  assert.deepEqual(all.data.boards.find(b => b.id === 'de0-cv'), { id: 'de0-cv', name: 'Terasic DE0-CV', class: 'fpga', device: '5ceba4f23c7', experimental: true, variants: [] });
  assert.deepEqual(all.data.families.filter(f => f.experimental).map(f => f.id).slice(-3), ['max10', 'cyclone4e', 'cyclone5']);
  const c5 = await ok('list_devices', { family: 'cyclone5' });
  assert.deepEqual(c5.data.families.map(f => [f.id, f.experimental, f.parts.map(p => p.part)]), [['cyclone5', true, ['5ceba4', '5csema5', '5cseba6']]]);
});

test('new_project on the DE0-CV: its constraints top.qsf with the board\'s pins; the processes waiting for its trust, as the interface\'s', async () => {
  const r = await ok('new_project', { name: 'c5', board: 'de0-cv' });
  assert.match(r.text, /^Empty project 'c5' made: de0-cv \(5ceba4f23c7\)\. /);
  const pj = await P.readProject('c5');
  assert.deepEqual([pj.constraints, pj.device], ['de0_cv/constraints/top.qsf', { family: 'cyclone5', part: '5ceba4', package: 'f23', speed: 'c7' }]);
  await ok('write_file', { project: 'c5', path: 'de0_cv/src/top.vhd', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is\n  port (clk : in std_logic; sw : in std_logic_vector(1 downto 0); led : out std_logic_vector(1 downto 0));\nend top;\narchitecture rtl of top is\nbegin\n  led <= sw;\nend rtl;\n' });
  await ok('add_to_project', { project: 'c5', path: 'de0_cv/src/top.vhd' });
  await ok('set_top', { project: 'c5', top: 'top' });
  for (const process of ['synthesize', 'implement', 'bitstream']) await fails('run_process', { project: 'c5', process }, UNTRUSTED);
});

test('set_design_properties: the DE10-Lite, its pins written as a QSF, the example\'s UCF not converted, Quartus its synthesis tool', async () => {
  await ok('new_project_from_example', { name: 'b1', example: 'blinky-fpga' });
  const r = await ok('set_design_properties', { project: 'b1', board: 'de10-lite', update_constraints: true });
  assert.equal(r.text.split('\n')[0], 'WARNING: this device\'s constraints are QSF: de10_lite/constraints/top.qsf is the project\'s now, de10_lite/constraints/top.ucf was not converted.');
  // (its device's folder renamed with its board, #7410)
  assert.equal(r.text.split('\n')[1], 'Its device\'s folder basys2/ renamed de10_lite/ with its board.');
  assert.match(r.text, /\nDevice set to 10M50DAF484C7G \(board de10-lite\); synthesis tool quartus; de10_lite\/constraints\/top\.qsf written from the de10-lite's pins\.$/);
  assert.deepEqual(r.data.warnings, ['WARNING: this device\'s constraints are QSF: de10_lite/constraints/top.qsf is the project\'s now, de10_lite/constraints/top.ucf was not converted.']);
  assert.equal(r.data.constraints, 'de10_lite/constraints/top.qsf');
  const qsf = fs.readFileSync(path.join(P.projectDir('b1'), 'de10_lite/constraints/top.qsf'), 'utf8');
  assert.match(qsf, /^# QSF for top 'top' on Terasic DE10-Lite \(10M50DAF484C7G\), generated by Silinx\n\nset_location_assignment PIN_P11 -to clk\nset_instance_assignment -name IO_STANDARD "3\.3-V LVTTL" -to clk\n/);
  assert.match(qsf, /\n# create_clock -name \{clk\} -period 20\.000 \[get_ports \{clk\}\]\n/);
  await fails('set_design_properties', { project: 'b1', synth_tool: 'vivado' }, 'the 10M50DA is implemented by Intel Quartus Prime: no Vivado');
  // a device with no board: the EP4CE22, its constraints a QSF; a speed grade it has not refused
  await ok('new_project', { name: 'n1' });
  // (#5377: on a Cyclone V part of nextpnr-mistral's, the Silinx toolchain may be its synthesis tool, kept until another is given;
  // not on the others)
  const c = await ok('set_design_properties', { project: 'n1', part: '5ceba4', package: 'f23', speed: 'c7', synth_tool: 'silinx' });
  assert.equal(c.text, 'Its device\'s folder xc3s250e/ renamed device_5ceba4/ with its device.\nits bench bench.circ.json: its XC3S250E CP132 the 5CEBA4 F23 now, where it was\nDevice set to 5CEBA4F23C7; synthesis tool silinx.');   // (an Intel package, F23, its chip by its size since #6901)
  assert.equal((await ok('set_design_properties', { project: 'n1', part: '5csema5', package: 'f31', speed: 'c6' })).text, 'Its device\'s folder device_5ceba4/ renamed device_5csema5/ with its device.\nits bench bench.circ.json: its 5CEBA4 F23 the 5CSEMA5 F31 now, where it was\nDevice set to 5CSEMA5F31C6; synthesis tool silinx.');
  assert.equal((await ok('set_design_properties', { project: 'n1', synth_tool: 'quartus' })).text, 'Device set to 5CSEMA5F31C6; synthesis tool quartus.');
  await fails('set_design_properties', { project: 'n1', part: 'ep4ce22', package: 'f17', speed: 'c6', synth_tool: 'silinx' },
    'the Silinx toolchain has no back end for the EP4CE22 (Cyclone IV E): Intel Quartus Prime implements it (Synthesis Tool: Quartus, on the local server): no Silinx synthesis tool');
  await fails('set_design_properties', { project: 'n1', synth_tool: 'vivado' }, 'the 5CSEMA5 is implemented by Intel Quartus Prime: no Vivado');
  const d = await ok('set_design_properties', { project: 'n1', part: 'ep4ce22', package: 'f17', speed: 'c6' });
  assert.equal(d.text, 'Its device\'s folder device_5csema5/ renamed ep4ce22/ with its device.\nits bench bench.circ.json: its 5CSEMA5 F31 the EP4CE22 F17 now, where it was\nDevice set to EP4CE22F17C6; synthesis tool quartus.');
  assert.equal((await P.readProject('n1')).constraints, 'ep4ce22/constraints/top.qsf');
  const bad = await call('set_design_properties', { project: 'n1', part: 'ep4ce22', package: 'f17', speed: 'c8' });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /speed grade 'c8' not available for ep4ce22-f17 \(valid: c6\)/);
});

test('new_source, pin_planning and check_constraints on the DE1-SoC: QSF files, I/O Pin Planning\'s, its checks', async () => {
  await ok('new_project', { name: 's1', board: 'de1-soc' });
  await ok('write_file', { project: 's1', path: 'de1_soc/src/top.vhd', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is\n  port (clk : in std_logic; sw : in std_logic_vector(1 downto 0); led : out std_logic_vector(1 downto 0));\nend top;\narchitecture rtl of top is\nbegin\n  led <= sw;\nend rtl;\n' });
  await ok('add_to_project', { project: 's1', path: 'de1_soc/src/top.vhd' });
  await ok('set_top', { project: 's1', top: 'top' });
  const dir = P.projectDir('s1');
  // (new_source makes no constraints file since #5873, I/O Pin Planning and the wizard below do: its template, as it was)
  const nc = await call('new_source', { project: 's1', type: 'constraints', name: 'extra' });
  assert.ok(nc.isError && /^new_source: type: one of /.test(nc.text), nc.text);
  assert.match(await (await import('../core/new-source-text.js')).sourceText('constraints', { pj: await P.readProject('s1') }), /^# Quartus Prime pin assignments \(QSF\) for s1\n# Target: 5CSEMA5F31C6\n/);
  const F = (await P.readProject('s1')).constraints;
  const w = await ok('pin_planning', { project: 's1', clear: true, auto: true, pins: { 'led<1>': 'PIN_W16' }, attributes: { 'led<0>': { pull: 'up' } } });
  assert.match(w.text, new RegExp(`^I/O Pin Planning: (saved|created) ${F} for top: 5 of 5 net\\(s\\) on a pin of the Terasic DE1-SoC\\.\\n`));
  const qsf = fs.readFileSync(path.join(dir, F), 'utf8');
  assert.match(qsf, /^# QSF generated by Silinx I\/O Pin Planning for top 'top' \(5CSEMA5F31C6, Terasic DE1-SoC\)\n/);
  assert.match(qsf, /\nset_location_assignment PIN_AF14 -to clk\nset_instance_assignment -name IO_STANDARD "3\.3-V LVTTL" -to clk\n/);
  assert.match(qsf, /\nset_location_assignment PIN_W16 -to led\[1\]\n/);
  assert.match(qsf, /\nset_instance_assignment -name WEAK_PULL_UP_RESISTOR ON -to led\[0\]\n/);
  await fails('pin_planning', { project: 's1', attributes: { 'led<0>': { pull: 'down' } } }, 'attributes: pull down of led<0>: up or none');
  // Check Constraints: clean, then the errors and warnings of a QSF (a pin twice, a pin of no ball, another bank's voltage, a name no port)
  const clean = await ok('check_constraints', { project: 's1' });
  assert.equal(clean.text, `Started : "Check Constraints" of ${F}.\nProcess "Check Constraints" completed successfully`);
  await ok('write_file', { project: 's1', path: 'de1_soc/constraints/bad.qsf', text: [
    'set_location_assignment PIN_AF14 -to clk', 'set_location_assignment PIN_AF14 -to sw[0]', 'set_instance_assignment -name IO_STANDARD "2.5 V" -to sw[0]',
    'set_location_assignment PIN_A1 -to sw[1]', 'set_instance_assignment -name IO_STANDARD "3.3-V FOO" -to led[0]', 'set_location_assignment PIN_V16 -to nope', ''].join('\n') });
  const bad = await call('check_constraints', { project: 's1', file: 'de1_soc/constraints/bad.qsf' });
  assert.deepEqual(bad.data.errors.map(e => [e.line, e.message]), [
    [2, 'set_location_assignment sw[0]: the pin PIN_AF14 is given to clk too (line 1)'],
    [3, 'IO_STANDARD "2.5 V" of sw[0]: the pin PIN_AF14 (clk) is in a bank at 3.3 V on the Terasic DE1-SoC (3.3-V LVTTL), not 2.5 V'],
  ]);
  assert.deepEqual(bad.data.warnings.map(e => [e.line, e.message]), [
    // (sw[0] on the clock's pin: a part of another kind, #8356)
    [2, 'sw<0> on PIN_AF14, the Terasic DE1-SoC\'s CLK, not a switch or a button: its pins are another board\'s (Update Constraints, or I/O Pin Planning)'],
    [4, 'set_location_assignment sw[1]: the pin PIN_A1 is on no resource of the Terasic DE1-SoC'],
    [5, 'IO_STANDARD "3.3-V FOO" of led[0]: not an I/O standard Silinx knows of the Cyclone V ("3.3-V LVTTL", "3.3-V LVCMOS", "3.0-V LVTTL", "3.0-V LVCMOS"…)'],
    [6, 'set_location_assignment nope: the top has no such port'],
    [6, '2 port bit(s) of \'top\' have no pin (set_location_assignment): led[0], led[1]'],
  ]);
  // the QSF's syntax error: Quartus's line
  await ok('write_file', { project: 's1', path: 'de1_soc/constraints/syn.qsf', text: 'set_location_assignment V16 -to led[0]\n' });
  const syn = await call('check_constraints', { project: 's1', file: 'de1_soc/constraints/syn.qsf' });
  assert.deepEqual(syn.data.errors.map(e => [e.line, e.message]), [[1, 'set_location_assignment V16: a pin is PIN_<ball> (PIN_A8, PIN_AA12)']]);
});

test('#6876 set_design_properties takes an Intel part\'s ordering code (its package and grade read from it); its chip on the bench by its package, its balls Quartus\'s', async () => {
  await ok('new_project', { name: 'oc1' });
  const r = await ok('set_design_properties', { project: 'oc1', part: '5CEBA4F23C7', synth_tool: 'quartus' });
  assert.equal(r.text, 'Its device\'s folder xc3s250e/ renamed device_5ceba4/ with its device.\nits bench bench.circ.json: its XC3S250E CP132 the 5CEBA4 F23 now, where it was\nDevice set to 5CEBA4F23C7; synthesis tool quartus.');
  assert.deepEqual((await P.readProject('oc1')).device, { family: 'cyclone5', part: '5ceba4', package: 'f23', speed: 'c7' });
  assert.equal((await ok('set_design_properties', { project: 'oc1', part: '10M50DAF484C7G' })).text,
    'Its device\'s folder device_5ceba4/ renamed device_10m50da/ with its device.\nits bench bench.circ.json: its 5CEBA4 F23 the 10M50DA F484 now, where it was\nDevice set to 10M50DAF484C7G; synthesis tool quartus.');
  // (a part with its package or speed given is a part's name, as before; an unknown code the database's error)
  await fails('set_design_properties', { project: 'oc1', part: '5CEBA4F23C7', package: 'f23' }, 'unknown part \'5CEBA4F23C7\' (list_devices)');
  await fails('set_design_properties', { project: 'oc1', part: '5CEBA9F23C7' }, 'unknown part \'5CEBA9F23C7\' (list_devices)');
  const c = await ok('circuit_parts', { type: 'chip:5ceba4-f23' });
  assert.match(c.text, /^chip:5ceba4-f23: 5CEBA4 F23; pins 1 PIN_A1 nc, 2 PIN_A2 nc, /);
  assert.match(c.text, /, 484 PIN_AB22 nc/);
});

test('#9219 clock_manager on the DE10-Nano: the Cyclone V\'s altera_pll, its outputs from one VCO, fractional-N when needed; made again by edit; its refusals', async () => {
  await ok('new_project', { name: 'pll', board: 'de10-nano' });
  const r = await ok('clock_manager', { project: 'pll', language: 'verilog', reset: '', outputs: [{ port: 'clk100', mhz: 100 }, { port: 'clk25', mhz: 25 }] });
  assert.equal(r.text, 'Clocking Wizard: created de10_nano/src/clkgen.v, the module clkgen: clk100 100 MHz, clk25 25 MHz.\n'
    + 'VCO: 50.000 MHz / 2 x 12 = 300.000 MHz (its range 300 to 1600 MHz).');
  assert.equal(r.data.primitive, 'altera_pll');
  assert.deepEqual(r.data.outputs.map(o => [o.pin, o.port, o.mhz]), [['outclk[0]', 'clk100', 100], ['outclk[1]', 'clk25', 25]]);
  const text = fs.readFileSync(path.join(P.projectDir('pll'), r.data.path), 'utf8');
  const { clockModule, readWizardSpec } = await import('../core/clocking.js');
  assert.equal(clockModule(readWizardSpec(text)).code, text);
  assert.match(text, /^  altera_pll #\($/m);
  assert.match(text, /^    \.rst    \(1'b0\),$/m);
  // (made again: VGA's pixel clock, fractional-N)
  const e = await ok('clock_manager', { project: 'pll', edit: r.data.path, outputs: [{ port: 'pixel', mhz: 25.175 }] });
  assert.equal(e.text, 'Clocking Wizard: wrote again de10_nano/src/clkgen.v, the module clkgen: pixel 25.175 MHz.\n'
    + 'VCO: 50.000 MHz / 1 x 8.056000 = 402.800 MHz (its range 300 to 1600 MHz).\nFractional-N: no whole multiplier makes these frequencies, a fractional one does.');
  assert.match(fs.readFileSync(path.join(P.projectDir('pll'), r.data.path), 'utf8'), /^    \.fractional_vco_multiplier \("true"\),$/m);
  const no = (args, msg) => fails('clock_manager', { project: 'pll', ...args }, msg);
  await no({ name: 'k1', ibufg: true }, 'ibufg: the Xilinx devices\' (the Cyclone V\'s altera_pll takes its input as it comes)');
  await no({ name: 'k2', outputs: [{ port: 'a', mhz: 100, phase: 90 }] }, 'outputs: the Cyclone V\'s altera_pll takes { port, mhz } (no pin, no phase)');
  await no({ name: 'k3', outputs: [{ port: 'a', mhz: 600 }] }, 'a (600.000 MHz) is out of the PLL\'s output range, 0.586 to 550 MHz.');
  await no({ name: 'k4', outputs: Array.from({ length: 10 }, (_, i) => ({ port: `o${i}`, mhz: 50 })) }, 'A PLL has 9 outputs.');
  // (#9614: nine with Quartus, its default; with the Silinx toolchain eight, from fpga_clk2_50, and four from clk)
  const many = n => ({ project: 'pll', language: 'verilog', outputs: Array.from({ length: n }, (_, i) => ({ port: `o${i}`, mhz: 50 })) });
  await ok('clock_manager', { ...many(9), name: 'k5' });
  await ok('set_design_properties', { project: 'pll', synth_tool: 'silinx' });
  const five = await ok('clock_manager', { ...many(5), name: 'k6' });
  assert.equal(five.data.notes.at(-1), '5 outputs: connect its input to fpga_clk2_50 (PIN_Y13); from clk (PIN_V11) the Silinx toolchain routes 4.');
  await no({ ...many(9), name: 'k7' }, 'k7: 9 outputs, and the Silinx toolchain routes 8 of a PLL at most: share them between two modules, or implement the design with Intel Quartus Prime.');
  // the DE0-CV's and the DE1-SoC's parts too (nextpnr-mistral 0.4.0); a MAX 10's not
  for (const board of ['de0-cv', 'de1-soc']) {
    await ok('new_project', { name: `p-${board}`, board });
    const made = await ok('clock_manager', { project: `p-${board}`, language: 'verilog', outputs: [{ port: 'clk100', mhz: 100 }, { port: 'clk25', mhz: 25 }] });
    assert.deepEqual([made.data.primitive, made.data.outputs.map(o => o.mhz)], ['altera_pll', [100, 25]]);
    await ok('set_design_properties', { project: `p-${board}`, synth_tool: 'silinx' });
    const eight = await ok('clock_manager', { ...many(8), project: `p-${board}`, name: 'k8' });
    assert.deepEqual(eight.data.notes.slice(1), board === 'de0-cv' ? [] : ['8 outputs: connect its input to clock2_50 (PIN_AA16); from clk (PIN_AF14) the Silinx toolchain routes 4.']);
  }
  await ok('new_project', { name: 'p-max10', board: 'de10-lite' });
  await no({ project: 'p-max10' }, 'The Clocking Wizard makes a DCM for the Spartan-3E, a PLL for the Spartan-6, for the Gowin GW5A-25A and for the Cyclone V: choose one of them as the target device (set_design_properties).');
});

for (const board of ['de10-lite', 'de10-nano', 'de0-nano']) {
  test(`#10608 clock-fpga on the ${board}: its buttons on the header at rest are released, so it starts at 00.00, on both engines`, async () => {
    const project = `clk_${board.replace(/-/g, '_')}`, device = board.replace(/-/g, '_');
    await ok('new_project_from_example', { name: project, example: 'clock-fpga', board });
    for (const engine of ['compiled', 'event']) {
      const r = await ok('try_it', { project, device, time_ns: 5e6, engines: { [device]: engine } });
      assert.deepEqual(r.data.boards[device].digits.map((d) => d.seg.join('')), Array(4).fill('1111110'), engine);
      assert.deepEqual(r.data.warnings ?? [], [], engine);
    }
  });
}
