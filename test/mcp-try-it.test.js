// The MCP's try_it (#7785: Try it runs whatever it is started on, the interface's Try it's functions): a drawing stepped
// (a state diagram written here), a processor program's routine called (uart-avr's Uno: uno/hello.asm), a
// bench's device run on its board (the Uno, with its bench; the FPGA, on its RTL model), the whole bench, a single device
// project's device (blinky-fpga's: its board); the warnings each says (a device run alone, its serial
// link's other end a terminal); the refusals: no target, two, a parameter of another target's, a file with no Try it, a
// device that is none, a model of another device's or of a single device's; a device with no clock (gates-fpga's, #7808).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { rewrite } from './mcp-rewrite-helper.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-try-it-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const FSM = { format: 'silinx-fsm', version: 1, name: 'tog', inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'lit', width: 1 }],
  states: [{ id: 's0', name: 'OFF', x: 0, y: 0, outputs: { lit: '0' } }, { id: 's1', name: 'ON', x: 100, y: 0, outputs: { lit: '1' } }],
  transitions: [{ from: 's0', to: 's1', cond: 'go' }, { from: 's1', to: 's0', cond: 'go' }], initial: 's0' };

test('#7785 try_it: a drawing, a program\'s routine, a bench\'s devices, the bench, a single device; the warnings; the refusals', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  const ok = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
  const err = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, true, r.content[0].text); return r.content[0].text; };
  // (in the core set, #5520: Pedro's, #7809)
  assert.equal((await import('../server/mcp-sets.js')).setOf('try_it'), 'core');
  // (the tools it replaces gone)
  for (const gone of ['simulate_drawing', 'try_routine']) { const x = await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: gone, arguments: {} } }); assert.ok(x.error || x.result?.isError, gone); }
  assert.equal((await call('new_project_from_example', { example: 'uart-avr', name: 'tb' })).isError, false);
  await P.writeFile('tb', 'uno/hello.asm', ['main: rjmp main', 'inc2: inc r24', 'inc r24', 'ret'].join('\n'));
  await P.writeFile('tb', 'uno/tog.fsm.json', JSON.stringify(FSM));

  // a drawing: stepped as its Try it
  const d = await ok({ project: 'tb', file: 'uno/tog.fsm.json', cycles: [{ go: 1 }, { go: 0 }, { go: 1 }] });
  assert.deepEqual(d.data.cycles.map((c) => [c.state, c.outputs.lit, c.next]), [['OFF', 0, 'ON'], ['ON', 1, 'ON'], ['ON', 1, 'OFF']]);
  // a program's routine: called
  const r = await ok({ project: 'tb', file: 'uno/hello.asm', routine: 'inc2', registers: { r24: 5 } });
  assert.match(r.text, /r24 0x05 → 0x07/);

  // a bench's microcontroller on its board, alone (its bench with it when it has one): its board's line, its warning
  const u = await ok({ project: 'tb', device: 'uno', time_ns: 2e6 });
  assert.ok(u.data.boards?.uno, 'the Uno\'s board shown');
  assert.deepEqual(u.data.warnings, ['WARNING: Try it: uno: link serial: fpga is not run, its end uno.Serial is the terminal serial here (9600 baud, 8N1)']);
  assert.deepEqual(u.data.nodes, ['uno', 'serial']);   // (its serial link's other end a terminal)
  // the FPGA on its RTL model, a button pressed
  const f = await ok({ project: 'tb', device: 'fpga', model: 'rtl', time_ns: 2e6, controls: [{ node: 'fpga', control: 'btn0', on: true, at_ns: 1e6 }] });
  assert.ok(f.data.boards?.fpga?.leds, 'the FPGA\'s board shown');
  assert.deepEqual(f.data.warnings, ['WARNING: Try it: fpga: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)']);
  // the whole bench: both, no warning
  const b = await ok({ project: 'tb', bench: true, time_ns: 2e6 });
  assert.ok(b.data.boards.uno && b.data.boards.fpga);
  assert.deepEqual([b.data.warnings, b.data.errors], [[], []]);

  // a single device project's device (blinky-fpga's): its board shown
  assert.equal((await call('new_project_from_example', { example: 'blinky-fpga', name: 'tg' })).isError, false);
  const info = (await call('project_info', { project: 'tg' })).structuredContent;
  const dev = info.deviceDetails?.[0]?.id ?? 'fpga';
  const g = await ok({ project: 'tg', device: dev, time_ns: 1e6 });
  assert.ok(g.data.boards[dev]?.leds, 'its board shown');
  assert.deepEqual([g.data.warnings, g.data.errors], [[], []]);

  // a device with no clock (gates-fpga's, combinational, #7808): run at its board's clock's steps, as the Board Emulator
  // runs it; its LEDs its test bench's prime function of the switches (ABCD = sw3…sw0: 3 a prime, 15 not)
  assert.equal((await call('new_project_from_example', { example: 'gates-fpga', name: 'tc' })).isError, false);
  const gd = (await call('project_info', { project: 'tc' })).structuredContent.deviceDetails?.[0]?.id ?? 'fpga';
  const sw = (on) => ({ project: 'tc', device: gd, time_ns: 1000, controls: on.map((c) => ({ node: gd, control: c, on: true, at_ns: 100 })) });
  const c3 = await ok(sw(['sw0', 'sw1']));
  assert.deepEqual(c3.data.boards[gd].leds, [1, 1]);
  assert.match(c3.text, new RegExp(`^Try it: ${gd}: 0\\.001 ms simulated\\.\n${gd}: not simulated: the gates' and wires' delays; clocks other than the main one\\.\n${gd}'s board: LEDs LD0 LD1\\.`));
  assert.deepEqual([c3.data.warnings, c3.data.errors], [[], []]);
  const c15 = await ok(sw(['sw0', 'sw1', 'sw2', 'sw3']));
  assert.deepEqual([c15.data.boards[gd].leds, c15.data.warnings, c15.data.errors], [[0, 0], [], []]);
  // its bench (#7785: its Basys2 on it, its own System), as the interface's bench's Try it: by bench, by its file the same
  const onBench = { time_ns: 1000, controls: [{ node: gd, control: 'sw1', on: true, at_ns: 100 }] };
  const tb2 = await ok({ project: 'tc', bench: true, ...onBench });
  assert.deepEqual([tb2.data.boards[gd].leds, tb2.data.warnings, tb2.data.errors], [[1, 1], [], []]);
  assert.match(tb2.text, /^Try it: bench: 0\.001 ms simulated\./);
  assert.equal((await ok({ project: 'tc', file: 'bench.circ.json', ...onBench })).text, tb2.text);

  // the refusals
  assert.equal(await err({ project: 'tb' }), 'try_it: file, device or bench: what is tried, one of them');
  assert.equal(await err({ project: 'tb', device: 'uno', bench: true }), 'try_it: file, device or bench: what is tried, one of them');
  assert.equal(await err({ project: 'tb', file: 'uno/hello.asm', routine: 'inc2', cycles: [] }), 'try_it: cycles: not a program\'s');
  assert.equal(await err({ project: 'tb', device: 'uno', routine: 'inc2' }), 'try_it: routine: not a device\'s');
  assert.equal(await err({ project: 'tb', file: 'uno/tog.fsm.json' }), 'try_it: cycles: a drawing\'s inputs, one object per clock cycle (a circuit\'s per step)');
  assert.equal(await err({ project: 'tb', file: 'uno/hello.asm' }), 'try_it: routine: the label of the routine, or the name of the function, to call');
  assert.equal(await err({ project: 'tb', file: 'silinx.json' }), 'try_it: file: \'silinx.json\' has no Try it: a drawing (.asm.json, .fsm.json, .pn.json, .bool.json, .tt.json, .sch.json, .circ.json, .regs.json), a part (.silinx-part.json), an HDL source (.vhd, .v) or a processor\'s program (.asm, .s, .c, .ino, .cpp, .py)');
  assert.equal(await err({ project: 'tb', device: 'nope' }), 'try_it: device: no device \'nope\' in the project \'tb\' (uno, fpga)');
  assert.equal(await err({ project: 'tb', device: 'bench' }), 'try_it: device: bench is a circuit, no device: its Try it is its file\'s (try_it file)');
  assert.equal(await err({ project: 'tb', device: 'uno', model: 'postsynth' }), 'try_it: model: uno\'s models are rtl');
  assert.equal(await err({ project: 'tb', bench: true, model: 'rtl' }), 'try_it: model: a device\'s (device), each bench\'s FPGA its Try it Properties\' (set_process_properties try_nodes)');
  // (its board taken off its bench: no device to try, its drawings by their file, #7892: a project is what its bench holds)
  assert.equal((await rewrite(call, { project: 'tg', path: 'bench.circ.json', text: JSON.stringify({ format: 'silinx-circuit', name: 'bench', parts: [], wires: [] }) })).isError, false);
  assert.equal(await err({ project: 'tg', device: dev }), 'try_it: the project \'tg\' has no device to try: its drawings are tried by their file');
  // (its bench, #8129: its circuit stepped, as the interface's Try it runs it; its cycles asked)
  assert.equal(await err({ project: 'tg', bench: true }), 'try_it: cycles: the bench\'s inputs, one object per step (its bench holds no device: its circuit is stepped)');
});

// #8049: a device with no board (gates-fpga made with board none, #6898: its own chip on its bench, switches and LEDs wired to
// the pins its constraints place its ports on) tried as the bench is, from its device, its bench and the bench's file: the
// chip runs its top, its LEDs the prime function of the switches (sw[1] on: 2, a prime: both lit); none lit with every
// switch off; its bench gone, one refusal for the device and the bench (the interface's too)
test('#8049 try_it: a device with no board runs as its chip on its bench, from its device, its bench and its file', async () => {
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  const ok = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
  const err = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, true, r.content[0].text); return r.content[0].text; };
  assert.equal((await call('new_project_from_example', { example: 'gates-fpga', name: 'chip', board: 'none' })).isError, false);
  const dev = (await call('project_info', { project: 'chip' })).structuredContent.deviceDetails?.[0]?.id;
  assert.equal(dev, 'xc3s250e');
  const sw1 = { time_ns: 1e5, controls: [{ node: 'bench', control: 'S2', on: true, at_ns: 100 }] };   // (S2: sw[1]; a circuit's wire answers in 1 µs, #5384)
  const lit = (r) => [r.data.circuits.bench, r.data.boards.bench.leds, r.data.warnings, r.data.errors];
  const LIT = [{ 'led[0]': { on: true, times: 1 }, 'led[1]': { on: true, times: 1 } }, { D1: 'on', D2: 'on' }, [], []];
  const d = await ok({ project: 'chip', device: dev, ...sw1 });
  assert.deepEqual(lit(d), LIT);
  assert.match(d.text, /^Try it: xc3s250e: 0\.1 ms simulated\.\n/);
  assert.match(d.text, /\ncircuit bench: led\[0\] on, lit 1 time\(s\); led\[1\] on, lit 1 time\(s\)\n/);
  const b = await ok({ project: 'chip', bench: true, ...sw1 });
  assert.deepEqual(lit(b), LIT);
  assert.equal(b.text, d.text.replace('Try it: xc3s250e:', 'Try it: bench:'));
  assert.equal((await ok({ project: 'chip', file: 'bench.circ.json', ...sw1 })).text, b.text);
  // (every switch off: 0, no prime, none lit)
  const off = await ok({ project: 'chip', device: dev, time_ns: 1000 });
  assert.deepEqual([off.data.circuits.bench, off.data.warnings, off.data.errors], [{ 'led[0]': { on: false, times: 0 }, 'led[1]': { on: false, times: 0 } }, [], []]);
  // its bench gone (a project of before): the device and the bench refused, one message
  fs.rmSync(`${tmp}/ws/chip/bench.circ.json`);
  const NONE = 'xc3s250e: a device with no board is tried as its chip on its bench, with the circuit around it, and its bench holds no chip of it: place its chip on the bench, or choose its board (Design Properties)';
  assert.equal(await err({ project: 'chip', device: dev }), `try_it: ${NONE}`);
  assert.equal(await err({ project: 'chip', bench: true }), `try_it: bench: ${NONE}`);
});

// (#8135: what the page's Try it asks, "Run anyway?", a warning here)
test('#8135 try_it on a bench FPGA\'s netlist model with a cell that has no model: run, its warning says it; a clean model none', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  const ok = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
  assert.equal((await call('new_project_from_example', { example: 'uart-avr', name: 'tm' })).isError, false);
  // what netgen writes for the FPGA's module (uart's ports), the post-synthesis model of its node's build
  const netlist = (cell) => `library IEEE; use IEEE.STD_LOGIC_1164.ALL;
library UNISIM; use UNISIM.VCOMPONENTS.ALL;
entity uart is port ( clk : in STD_LOGIC; rx : in STD_LOGIC; tx : out STD_LOGIC; btn : in STD_LOGIC_VECTOR ( 0 downto 0 );
  led : out STD_LOGIC_VECTOR ( 7 downto 0 ); seg : out STD_LOGIC_VECTOR ( 6 downto 0 ); dp : out STD_LOGIC; an : out STD_LOGIC_VECTOR ( 3 downto 0 ) ); end uart;
architecture Structure of uart is
begin
  tx_OBUF : OBUF port map ( I => rx, O => tx );
  led_0_OBUF : ${cell} port map ( I => btn(0), O => led(0) );
end Structure;
`;
  await P.writeFile('tm', 'build/nodes/fpga/build/reports.json', JSON.stringify({ simModels: { postsynth: { path: 'build/netgen/synthesis/uart_synthesis.vhd' } } }));
  // (the build's record of what it was made from, as its flow leaves it: the model up to date, not made again, #9827, #10064)
  const { projectSystemOf, takeBuildRecord, writeBuildRecord } = await import('../server/bench-plan.js');
  const { fpgaBuildSources } = await import('../core/bench-plan.js');
  const { files, model } = await projectSystemOf('tm'), node = model.nodes.find((n) => n.id === 'fpga');
  await writeBuildRecord('tm', node, await takeBuildRecord('tm', node, fpgaBuildSources(files, node, [])));
  const LINK = 'WARNING: Try it: fpga: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)';
  const run = async () => { const r = await ok({ project: 'tm', device: 'fpga', model: 'postsynth', time_ns: 1000 }); assert.doesNotMatch(r.text, /model was/, 'the model written here run, not one made again'); return r; };
  await P.writeFile('tm', 'build/nodes/fpga/build/netgen/synthesis/uart_synthesis.vhd', netlist('SILINX_NO_SUCH_CELL'));
  const bad = await run();
  assert.deepEqual([bad.data.warnings, bad.data.errors], [[LINK, 'WARNING: Try it: fpga: fpga\'s post-synthesis model has 1 elaboration error(s), 1 of them instances of cells or entities that have no model (they would do nothing) (module/entity \'silinx_no_such_cell\' not found (instance \'led_0_obuf\')): the results will not match the hardware'], []]);
  await P.writeFile('tm', 'build/nodes/fpga/build/netgen/synthesis/uart_synthesis.vhd', netlist('OBUF'));
  const good = await run();
  assert.deepEqual([good.data.warnings, good.data.errors], [[LINK], []]);
});

// (#8135: the side panel's Timing list, try_it's timing)
test('#8135 try_it timing: an FPGA\'s timing generics divided as chosen (said), the engine\'s default otherwise; one of no FPGA refused', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  const ok = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
  const err = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, true, r.content[0].text); return r.content[0].text; };
  assert.equal((await call('new_project_from_example', { example: 'blinky-fpga', name: 'tt' })).isError, false);
  // (blinky's base tick a timing generic of its own: CLK_HZ / 80)
  const dev = (await call('project_info', { project: 'tt' })).structuredContent.deviceDetails?.[0]?.id ?? 'fpga';
  const top = await P.readFile('tt', `${dev}/src/top.vhd`);
  await P.writeFile('tt', `${dev}/src/top.vhd`, top.replace(/DIV {6}: integer := 0;/, 'DIV      : integer := 625_000;'));
  const said = (r) => r.text.split('\n').filter((l) => /timing generics divided/.test(l));
  assert.deepEqual(said(await ok({ project: 'tt', device: dev, time_ns: 1000 })), [], 'the compiled engine: real');
  assert.deepEqual(said(await ok({ project: 'tt', device: dev, time_ns: 1000, timing: { [dev]: 1000 } })),
    [`Try it: ${dev}: ${dev}: its timing generics divided by 1,000 (div), so that its counters advance at Try it's speed; the design is not changed.`]);
  assert.deepEqual(said(await ok({ project: 'tt', device: dev, time_ns: 1000, engines: { [dev]: 'event' }, timing: { [dev]: 1 } })), [], 'real on the event-driven engine too, as chosen');
  assert.equal(await err({ project: 'tt', device: dev, time_ns: 1000, timing: { nope: 10 } }), `try_it: timing: 'nope' is not an FPGA of the run (${dev})`);
});
