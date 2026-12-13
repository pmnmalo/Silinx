// A drawing's signal renamed over a project (#7644, core/rename-signal-project.js), as the Properties' command and the
// MCP's rename_signal rename it: the lock's state diagram's input enter renamed press in it (its conditions), in its
// instance in the control schematic (its pin where it was: the schematic's wires unchanged), its HDL and the
// schematic's made again, the project's HDL compiling as before; a top's port in its test bench (named associations) and
// its device's constraints (UCF); its symbol file's pin; an ASM chart's register in the chart alone; a refusal writes
// nothing; a schematic's instance with no such pin said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { compile, elaborate } from '../core/compile.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-rename-signal-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const { renameSignalInProject } = await import('../core/rename-signal-project.js');
const json = async (pj, f) => JSON.parse(await P.readFile(pj, f));
// the project's HDL compiled and its top elaborated: the errors and warnings
async function hdlDiags(pj, top) {
  const src = (await P.readSources(pj)).filter((s) => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'));
  const lib = compile(src);
  return [...lib.errors, ...elaborate(lib, top).diags].filter((d) => d.severity !== 'info').map((d) => `${d.severity}: ${d.message}`);
}

test('#7644 the lock\'s input enter renamed press: its conditions, its instance\'s pin in the control schematic (wires kept), the HDL made again and compiling', async () => {
  await P.createProject({ name: 'lk', template: 'lock-fpga' });
  const F = 'basys2/src/lock.fsm.json', SCH = 'basys2/src/control.sch.json';
  const sch0 = await json('lk', SCH), was = await hdlDiags('lk', 'top');
  const r = await renameSignalInProject(P, 'lk', F, 'enter', 'press');
  assert.match(r.message, /^Input enter renamed press \(\d+ uses renamed\); 1 other file\(s\) updated: basys2\/src\/control\.sch\.json$/);
  assert.deepEqual([r.changed, r.warnings], [[F, SCH], []]);
  const m = await json('lk', F);
  assert.ok(m.inputs.some((p) => p.name === 'press') && !/\benter\b/.test(JSON.stringify(m.transitions)));
  // (the schematic: the instance's pin renamed in its place, the wires as they were)
  const sch = await json('lk', SCH), u = sch.symbols.find((s) => s.name === 'u_lock');
  assert.deepEqual(u.params.ports.map((p) => p.name), sch0.symbols.find((s) => s.name === 'u_lock').params.ports.map((p) => (p.name === 'enter' ? 'press' : p.name)));
  assert.deepEqual(sch.wires, sch0.wires);
  // (the HDL made again: the lock's port, the schematic's port map; the project compiles as before)
  assert.match(await P.readFile('lk', 'basys2/src/lock.vhd'), /\bpress\s*:\s*in\b/);
  assert.match(await P.readFile('lk', 'basys2/src/control.vhd'), /\bpress => enter\b/);
  assert.deepEqual(await hdlDiags('lk', 'top'), was);
  // (a register of an ASM chart: the chart alone)
  const t = await renameSignalInProject(P, 'lk', 'basys2/src/timer.asm.json', 'cnt', 'elapsed');
  assert.deepEqual(t.changed, ['basys2/src/timer.asm.json']);
  assert.deepEqual(await hdlDiags('lk', 'top'), was);
});

test('#7644 a top\'s port: its test bench\'s named associations, its device\'s UCF, its symbol file\'s pin; .* said; a refusal writes nothing', async () => {
  await P.createProject({ name: 'tp', template: 'lock-fpga' });
  const FSM = { name: 'blink', lang: 'vhdl', inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'led', width: 1, default: '0' }],
    states: [{ id: 'a', name: 'A', x: 100, y: 100, outputs: {} }, { id: 'b', name: 'B', x: 300, y: 100, outputs: { led: '1' } }],
    transitions: [{ id: 't1', from: 'a', to: 'b', cond: 'go' }, { id: 't2', from: 'b', to: 'a', cond: '!go' }], initial: 'a', generatedFile: 'basys2/src/blink.vhd' };
  await P.writeFile('tp', 'basys2/src/blink.fsm.json', JSON.stringify(FSM, null, 2));
  // (its HDL file, of the project's sources)
  const { generateFsm } = await import('../core/fsm-hdl.js');
  await P.writeFile('tp', 'basys2/src/blink.vhd', generateFsm(FSM, 'vhdl').code);
  const TB = `library ieee; use ieee.std_logic_1164.all;
entity tb_blink is end tb_blink;
architecture t of tb_blink is
  signal clk, rst, go, led : std_logic := '0';
begin
  uut : entity work.blink port map (clk => clk, rst => rst, go => go, led => led); -- go => comment
end t;
`;
  await P.writeFile('tp', 'basys2/sim/tb_blink.vhd', TB);
  await P.writeFile('tp', 'basys2/src/other.v', 'module other (input clk, output y); blink u (.*); endmodule\n');
  await P.writeFile('tp', 'basys2/src/blink.sym.json', JSON.stringify({ version: 1, kind: 'symbol', module: 'blink', pins: [{ name: 'clk', side: 'W' }, { name: 'go', side: 'W' }, { name: 'led', side: 'E' }] }));
  const UCF = 'basys2/constraints/top.ucf';   // (its device's, named after its top, #8302)
  await P.writeFile('tp', UCF, 'NET "go" LOC = "P11";\nNET "led" LOC = "M5";\n# NET "go" a comment\n');
  await P.updateProject('tp', (p) => ({ ...p, top: 'blink', files: [...p.files, ...['basys2/src/blink.vhd', 'basys2/src/other.v', 'basys2/sim/tb_blink.vhd'].filter((f) => !p.files.some((x) => x.path === f)).map((f) => ({ path: f, lang: f.endsWith('.v') ? 'verilog' : 'vhdl', role: f.includes('/sim/') ? 'sim' : 'design' }))] }));
  // (a refusal first: nothing written)
  const before = await P.readFile('tp', 'basys2/sim/tb_blink.vhd');
  await assert.rejects(renameSignalInProject(P, 'tp', 'basys2/src/blink.fsm.json', 'go', 'LED'), { message: "'LED' is already a name of blink: choose another name", rename: true });
  assert.equal(await P.readFile('tp', 'basys2/sim/tb_blink.vhd'), before);
  const r = await renameSignalInProject(P, 'tp', 'basys2/src/blink.fsm.json', 'go', 'start');
  assert.deepEqual(r.changed.sort(), ['basys2/constraints/top.ucf', 'basys2/sim/tb_blink.vhd', 'basys2/src/blink.fsm.json', 'basys2/src/blink.sym.json']);
  assert.deepEqual(r.warnings, ['basys2/src/other.v: 1 instance(s) of blink connected by .*: its port go is now start, connect it by name']);
  assert.equal(await P.readFile('tp', 'basys2/sim/tb_blink.vhd'), TB.replace('go => go', 'start => go'));
  assert.equal(await P.readFile('tp', UCF), 'NET "start" LOC = "P11";\nNET "led" LOC = "M5";\n# NET "go" a comment\n');
  assert.deepEqual((await json('tp', 'basys2/src/blink.sym.json')).pins.map((q) => q.name), ['clk', 'start', 'led']);
  assert.match(await P.readFile('tp', 'basys2/src/blink.vhd'), /\bstart\s*:\s*in\b/);
});

test('#7644 a schematic\'s instance with no such pin (its symbol out of date): said, not changed', async () => {
  await P.createProject({ name: 'od', template: 'lock-fpga' });
  const SCH = 'basys2/src/control.sch.json';
  const sch = await json('od', SCH);
  const u = sch.symbols.find((s) => s.name === 'u_lock');
  u.params.ports = u.params.ports.filter((p) => p.name !== 'clear');
  await P.writeFile('od', SCH, JSON.stringify(sch, null, 1));
  const r = await renameSignalInProject(P, 'od', 'basys2/src/lock.fsm.json', 'clear', 'reset_code');
  assert.deepEqual(r.warnings, ['basys2/src/control.sch.json: u_lock (lock) has no pin clear: its symbol is out of date (Update Symbol)']);
  assert.ok(!r.changed.includes(SCH));
});
