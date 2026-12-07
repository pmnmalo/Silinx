// The MCP's try_it (#7785: Try it runs whatever it is started on, the interface's Try it's functions): a drawing stepped
// (a state diagram written here), a processor program's routine called (uart-avr's Uno: uno/hello.asm), a
// bench's device run on its board (the Uno, with its bench; the FPGA, on its RTL model), the whole bench, a single device
// project's device (blinky-fpga's: its board); the warnings each says (a device run alone, its serial
// link's other end a terminal); the refusals: no target, two, a parameter of another target's, a file with no Try it, a
// device that is none, a model of another device's or of a single device's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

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
  // (in the verify set, #5520)
  assert.equal((await import('../server/mcp-sets.js')).setOf('try_it'), 'verify');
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
  const dev = info.nodes?.[0]?.id ?? 'fpga';
  const g = await ok({ project: 'tg', device: dev, time_ns: 1e6 });
  assert.ok(g.data.boards[dev]?.leds, 'its board shown');
  assert.deepEqual([g.data.warnings, g.data.errors], [[], []]);

  // the refusals
  assert.equal(await err({ project: 'tb' }), 'try_it: file, device or bench: what is tried, one of them');
  assert.equal(await err({ project: 'tb', device: 'uno', bench: true }), 'try_it: file, device or bench: what is tried, one of them');
  assert.equal(await err({ project: 'tb', file: 'uno/hello.asm', routine: 'inc2', cycles: [] }), 'try_it: cycles: not a program\'s');
  assert.equal(await err({ project: 'tb', device: 'uno', routine: 'inc2' }), 'try_it: routine: not a device\'s');
  assert.equal(await err({ project: 'tb', file: 'uno/tog.fsm.json' }), 'try_it: cycles: a drawing\'s inputs, one object per clock cycle (a circuit\'s per step)');
  assert.equal(await err({ project: 'tb', file: 'uno/hello.asm' }), 'try_it: routine: the label of the routine, or the name of the function, to call');
  assert.equal(await err({ project: 'tb', file: 'silinx.json' }), 'try_it: file: \'silinx.json\' has no Try it: a drawing (.asm.json, .fsm.json, .sch.json, .circ.json) or a processor\'s program (.asm, .s, .c, .ino, .cpp, .py)');
  assert.equal(await err({ project: 'tb', device: 'nope' }), 'try_it: device: no device \'nope\' in the project \'tb\' (uno, fpga)');
  assert.equal(await err({ project: 'tb', device: 'bench' }), 'try_it: device: bench is a circuit, no device: its Try it is its file\'s (try_it file)');
  assert.equal(await err({ project: 'tb', device: 'uno', model: 'postsynth' }), 'try_it: model: uno\'s models are rtl');
  assert.equal(await err({ project: 'tb', bench: true, model: 'rtl' }), 'try_it: model: a device\'s (device), each bench\'s FPGA its Emulation Properties\' (set_process_properties emulate_nodes)');
  assert.equal(await err({ project: 'tg', bench: true }), `try_it: bench: the project 'tg' is a single device's: try_it device ${dev}`);
  assert.equal(await err({ project: 'tg', device: dev, model: 'postsynth' }), 'try_it: model: a single device project\'s device is tried on its behavioral model (rtl); its Post-Synthesis model by simulate\'s model');
});
