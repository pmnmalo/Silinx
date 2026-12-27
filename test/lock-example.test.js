// The lock example (examples/lock-fpga, #5111): a combination lock made of every kind of source Silinx has, at the same time:
// VHDL and Verilog, schematics, a state diagram, a truth table, a Petri net, an ASM chart, a C and a C++ function (Silinx
// HLS; no digital circuit since #8042: a circuit is not a source of an FPGA, its input synchroniser a schematic now). Its
// sources, each drawing's HDL generated from it; the C's and the C++'s test benches (C simulation, C/RTL co-simulation in
// VHDL and in Verilog); the lock's self-checking test bench, with the drawings' HDL in VHDL and in Verilog (Check Syntax
// and the simulation with no warning, the MCP server's as the interface's); a lock made wrong fails it. The flows common
// to every example: test/examples.test.js, test/ise/examples.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { simulateC } from '../core/c-interp.js';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { example, runTestbench } from './examples-lib.mjs';

const ex = example('lock-fpga');
const read = (f) => fs.readFileSync(path.join(ex.dir, f), 'utf8');
let tmp, P, TOOLS;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-lock-'));
  process.env.SILINX_WORKSPACE = path.join(tmp, 'ws');
  process.env.SILINX_CONFIG_DIR = path.join(tmp, 'cfg');
  P = await import('../server/projects.js');
  ({ TOOLS } = await import('../server/mcp.js'));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const tool = (name, args) => TOOLS.find((t) => t.name === name).run(args);

// each kind of source, its file(s)
const KINDS = {
  vhdl: ['src/debounce.vhd', 'src/top.vhd'], verilog: ['src/sevenseg.v'], schematic: ['src/control.sch.json', 'src/sync.sch.json'], fsm: ['src/lock.fsm.json'],
  boolean: ['src/digit_ok.bool.json'], petri: ['src/alarm.pn.json'], asm: ['src/timer.asm.json'],
  c: ['src/penalty.c'], cpp: ['src/typed.cpp'],
};

test('#5111 lock: every kind of source; each drawing the base of its HDL file, the C and the C++ of their modules', () => {
  const drawn = Object.values(KINDS).flat().filter((f) => f.endsWith('.json'));
  assert.deepEqual(fs.readdirSync(path.join(ex.dir, 'src')).sort(), [...Object.values(KINDS).flat(), ...drawn.map((f) => f.replace(/\.\w+\.json$/, '.vhd'))].map((f) => f.slice(4)).sort());
  for (const f of drawn) {
    const j = JSON.parse(read(f));
    assert.equal(j.generatedFile, f.replace(/\.\w+\.json$/, '.vhd'), f);
    assert.ok(ex.project.files.some((x) => x.path === j.generatedFile), f);
  }
  assert.deepEqual(ex.project.files.map((f) => f.path), ['src/sync.vhd', 'src/debounce.vhd', 'src/digit_ok.vhd', 'src/lock.vhd', 'src/alarm.vhd', 'src/timer.vhd', 'src/control.vhd', 'src/sevenseg.v', 'src/top.vhd', 'sim/tb_lock.vhd']);
  assert.deepEqual([ex.project.top, ex.project.simTop, ex.project.board, ex.project.constraints], ['top', 'tb_lock', 'basys2', 'constraints/top.ucf']);
  // the schematic wires the controller's four drawings together
  const sch = JSON.parse(read('src/control.sch.json'));
  assert.deepEqual(sch.symbols.filter((s) => s.type === 'module').map((s) => s.params.module).sort(), ['alarm', 'digit_ok', 'lock', 'timer']);
  // the C and the C++: modules with Vitis HLS's ports, no warning
  for (const [f, ports] of [['src/penalty.c', [['fails', 'in', 2], ['ap_return', 'out', 4]]], ['src/typed.cpp', [['call', 'in', 1], ['clear', 'in', 1], ['digit', 'in', 4], ['shown', 'out', 16], ['shown_ap_vld', 'out', 1]]]]) {
    for (const lang of ['vhdl', 'verilog']) {
      const r = cToHdl(read(f), { file: f, lang });
      assert.deepEqual(r.diagnostics, [], `${f} ${lang}`);
      assert.deepEqual(r.ports.filter((p) => !/^ap_(clk|rst|start|done|idle|ready)$/.test(p.name)).map((p) => [p.name, p.dir, p.w]), ports, `${f} ${lang}`);
    }
  }
});

// (#8618) the state diagram checked with seven overlapping transitions: D1–D3's clear and enter both true, HOLD's alarm
// and done; its conditions are exclusive now, clear and alarm still taking precedence (the lock behaves as before; HOLD's
// done listed first, the open synthesis's netlist as small as before: 129 slices, test/slice-estimate.test.js). Every
// drawing checked as its editor's Check does (the MCP's check_drawing), with its exact warnings: the state diagram's ALARM
// and the Petri net's deadlock are the design (the third failure locks it until a reset)
test('#8618 lock: the drawings checked, their exact warnings; the state diagram\'s transitions exclusive', async () => {
  await P.createProject({ name: 'LockCheck', template: 'lock-fpga' });
  const expected = {
    'src/control.sch.json': [], 'src/sync.sch.json': [], 'src/timer.asm.json': [],
    'src/lock.fsm.json': ['State ALARM has no exit: once there, the machine stays in it until a reset'],
    'src/alarm.pn.json': ['the net can reach a deadlock, no transition able to fire: after fail1, fail2, fail3'],
  };
  const got = {};
  for (const f of Object.keys(expected)) {
    const r = await tool('check_drawing', { project: 'LockCheck', file: `basys2/${f}` });
    got[f] = r.text.split('\n').filter((l) => /^(WARNING|ERROR): /.test(l)).map((l) => l.replace(/^WARNING: /, ''));
  }
  assert.deepEqual(got, expected);
  const fsm = JSON.parse(read('src/lock.fsm.json'));
  const name = (id) => fsm.states.find((s) => s.id === id).name;
  assert.deepEqual(fsm.transitions.map((t) => `${name(t.from)} → ${name(t.to)}: ${t.cond}`), [
    'D0 → FAIL: enter && !ok', 'D0 → D1: enter && ok',
    ...['D1', 'D2', 'D3'].flatMap((s, i) => [`${s} → D0: clear`, `${s} → FAIL: enter && !clear && !ok`, `${s} → ${['D2', 'D3', 'OPEN'][i]}: enter && !clear && ok`]),
    'OPEN → D0: clear', 'FAIL → HOLD: ', 'HOLD → D0: done && !alarm', 'HOLD → ALARM: alarm',
  ]);
  // lock-circuit's diagram is the same one (but its link to an HDL file)
  const { generatedFile, ...rest } = fsm;   // eslint-disable-line no-unused-vars
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ex.dir, '..', 'lock-circuit', 'src', 'lock.fsm.json'), 'utf8')), rest);
});

test('#5111 lock: the C and the C++ test benches: C simulation PASS, C/RTL co-simulation in VHDL and in Verilog; a wrong one fails', () => {
  const pen = simulateC(read('src/penalty.c'), { file: 'src/penalty.c' });
  assert.deepEqual([pen.ok, pen.exitCode, pen.diagnostics], [true, 0, []]);
  assert.equal(pen.output, '0 failure(s): 0 s\n1 failure(s): 3 s\n2 failure(s): 6 s\n3 failure(s): 9 s\nPASS\n');
  const typ = simulateC(read('src/typed.cpp'), { file: 'src/typed.cpp' });
  assert.deepEqual([typ.ok, typ.exitCode, typ.diagnostics], [true, 0, []]);
  assert.equal(typ.output, 'typed 2: fff2\ntyped 0: ff20\ntyped 2: f202\ntyped 6: 2026\nPASS\n');
  for (const f of ['src/penalty.c', 'src/typed.cpp']) {
    for (const lang of ['vhdl', 'verilog']) {
      const r = cosimulate(read(f), { file: f, lang });
      assert.deepEqual([r.ok, r.pass, r.mismatches, r.errors], [true, true, [], []], `${f} ${lang}`);
    }
  }
  // (typed running by itself, #5841: a call each clock cycle; its RTL made wrong, a digit not shifted in, found)
  for (const lang of ['vhdl', 'verilog']) {
    const bad = cosimulate(read('src/typed.cpp'), { file: 'src/typed.cpp', lang, alter: (h) => h.replace(lang === 'vhdl' ? /shift_left\(resize\((\w+), 16\), 4\)/ : /\{4'b0, (\w+)\} << 4/, lang === 'vhdl' ? 'resize($1, 16)' : "{4'b0, $1}") });
    assert.deepEqual([bad.ok, bad.pass, bad.mismatches.length > 0], [true, false, true], lang);
  }
  const wrong = simulateC(read('src/penalty.c').replace('{0, 3, 6, 9}', '{0, 3, 5, 9}'), { file: 'src/penalty.c' });
  assert.match(wrong.output, /\nFAIL: 1 wrong result\(s\)\n$/);
});

test('#5111 lock: its test bench passes with no warning; a wrong code or a wrong penalty fails it', async () => {
  const r = await runTestbench('lock-fpga');
  assert.equal(r.passed, true, r.log.slice(-5).join('\n'));
  assert.deepEqual(r.warnings, []);
  // the code's last digit 7, not 6 (the truth table's minimal sum: its term of position 3)
  const code = await runTestbench('lock-fpga', { edit: { 'src/digit_ok.vhd': read('src/digit_ok.vhd').replace('pos1 and pos0 and not d3 and d2 and d1 and not d0', 'pos1 and pos0 and not d3 and d2 and d1 and d0') } });
  assert.equal(code.passed, false, 'the code 2 0 2 7');
  assert.ok(code.log.some((l) => /ERROR: the code typed: open: the LEDs are /.test(l)), code.log.filter((l) => /ERROR/.test(l)).join('\n'));
  // the lock-out a second short (the timer's last count one sooner)
  const short = await runTestbench('lock-fpga', { edit: { 'src/timer.vhd': read('src/timer.vhd').replaceAll('(resize(unsigned(secs), 32) - 1)', '(resize(unsigned(secs), 32) - 2)') } });
  assert.equal(short.passed, false, 'a lock-out one second short');
  assert.ok(short.log.some((l) => /ERROR: the first failure: (unlocked after \d+ clock cycles, 3 s expected|the count down to 2)/.test(l)), short.log.filter((l) => /ERROR/.test(l)).join('\n'));
});

test('#5111 lock: Check Syntax and the simulation with no warning, the drawings\' HDL in VHDL, then in Verilog (the MCP server\'s)', async () => {
  await P.createProject({ name: 'Lock', template: 'lock-fpga' });
  const run = async (lang) => {
    for (const simulation of [false, true]) {
      const cs = await tool('check_syntax', { project: 'Lock', simulation });
      assert.match(cs.text, /^Process "Check Syntax" of <(top|tb_lock)> completed successfully \(\d+ signals?, \d+ process(?:es)?\)\.$/, `${lang}: ${cs.text}`);
    }
    const sim = await tool('simulate', { project: 'Lock', time_ns: 100000, signals: [] });
    assert.deepEqual(sim.data.log.filter((l) => /WARNING|ERROR|finished/.test(l.text)).map((l) => l.text), ['Simulation finished OK'], lang);
  };
  await run('vhdl');
  const v = await tool('set_design_properties', { project: 'Lock', preferred_language: 'verilog' });
  assert.match(v.text, /^Preferred Language: Verilog \(6 drawing\(s\) now in it, their HDL made again in it\)\./);
  assert.deepEqual(fs.readdirSync(path.join(P.projectDir('Lock'), 'basys2', 'src')).filter((f) => /\.(v|vhd)$/.test(f)).sort(),
    ['alarm.v', 'control.v', 'debounce.vhd', 'digit_ok.v', 'lock.v', 'sevenseg.v', 'sync.v', 'timer.v', 'top.vhd']);
  await run('verilog');
});

// (#5180) XST refused top.vhd: its signal tick redeclared its generic TICK (a VHDL name ignores case, and an entity and
// its architecture are one declarative region; Silinx's front end did not say so). No name of top's architecture is
// one of its entity's generics or ports.
// #11269: typed.cpp's static has its value from a reset: without one at power-up the first digit, 2, was shown 0002
for (const [where, given, device, control] of [
  ['the Basys2', { board: 'basys2' }, { device: 'basys2' }, (m, port, k) => ({ node: 'basys2', control: `${{ sw: 'SW', btn: 'BTN' }[port]}${k}` })],
  ['a bare XC3S250E CP132', { board: 'none', part: 'xc3s250e', package: 'cp132' }, { bench: true }, (m, port, k) => ({ node: 'bench', control: m.parts.find((p) => p.label === `${port}[${k}]`).id })],
]) test(`#11269 lock on ${where}: the first digit typed, Reset never pressed: it alone on the display, no warning`, { timeout: 120000 }, async () => {
  const name = `PowerUp-${device.device ?? 'bare'}`;
  await tool('new_project_from_example', { example: 'lock-fpga', name, ...given });
  const m = device.bench ? JSON.parse(await P.readFile(name, 'bench.circ.json')) : null;
  const at = (port, k, on, ms) => ({ ...control(m, port, k), on, at_ns: ms * 1e6 });
  const r = (await tool('try_it', { project: name, ...device, time_ns: 120e6, controls: [at('sw', 1, true, 10), at('btn', 0, true, 15), at('btn', 0, false, 50)] })).data;
  assert.deepEqual([r.warnings, r.errors], [[], []]);
  // the segments lit of each digit, digit 0 (the right one) first
  const SEG = [...'abcdefg'], b = r.boards[device.device ?? 'bench'];
  const shown = [0, 1, 2, 3].map((k) => SEG.filter((s, i) => (device.bench ? b.lit.includes(`digit${k}_${s}`) : b.digits[k].seg[i])).join(''));
  assert.deepEqual(shown, ['abdeg', '', '', ''], 'a 2 on the right, the others blank');
});

test('#5180 lock: top.vhd declares none of its generics\' or ports\' names again, in any case', () => {
  const src = read('src/top.vhd').replace(/--.*$/gm, '');
  const entity = /\bentity\s+top\s+is([\s\S]*?)\bend\s+top\s*;/i.exec(src)[1];
  const names = (decls) => [...decls.matchAll(/(?:^|[(;])\s*((?:\w+\s*,\s*)*\w+)\s*:(?!=)/g)].flatMap((m) => m[1].split(',').map((n) => n.trim().toLowerCase()));
  const own = new Set(names(entity));
  assert.ok(own.has('tick') && own.has('clk'), 'its generics and ports read');
  const arch = /\barchitecture\s+\w+\s+of\s+top\s+is([\s\S]*?)^begin\b/im.exec(src)[1];
  const declared = [...arch.matchAll(/^\s*(?:signal|constant|variable)\s+([\w\s,]+?)\s*:/gim)].flatMap((m) => m[1].split(',').map((n) => n.trim().toLowerCase()));
  assert.ok(declared.includes('sec_tick'), 'its signals read');
  assert.deepEqual(declared.filter((n) => own.has(n)), []);
});

// #6296: ISE's project flow builds control from its schematic, whose HDL (sch2hdl's) declares a component for each module
// the schematic instantiates; in VHDL an entity and its architecture are one declarative region, so a port, a net or an
// instance named after such a module is a redeclaration ISE refuses (control's port alarm and the module alarm: the
// exported project never built). Silinx's own HDL instantiates the entities directly and never sees it.
test('#6296 the examples\' schematics: no port, net or instance named after a module they instantiate, in any case', () => {
  const root = path.dirname(ex.dir);
  const schematics = fs.readdirSync(root).flatMap((e) => (fs.existsSync(path.join(root, e, 'src')) ? fs.readdirSync(path.join(root, e, 'src'))
    .filter((f) => f.endsWith('.sch.json')).map((f) => `${e}/src/${f}`) : []));
  assert.ok(schematics.includes('lock-fpga/src/control.sch.json'), schematics.join(' '));
  const clashes = schematics.flatMap((f) => {
    const sch = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
    const modules = new Set(sch.symbols.filter((s) => s.type === 'module').map((s) => s.params.module.toLowerCase()));
    const names = [...(sch.ports || []).map((p) => p.name), ...(sch.labels || []).map((l) => l.net), ...sch.symbols.map((s) => s.name)];
    return names.filter((n) => n && modules.has(n.toLowerCase())).map((n) => `${f}: ${n}`);
  });
  assert.deepEqual(clashes, []);
  assert.match(read('src/control.vhd'), /^\s+siren : out STD_LOGIC;$/m);
});
