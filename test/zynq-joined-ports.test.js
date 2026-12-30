// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Check Constraints of a Zynq device whose PL top Silinx writes (#11742): its module's ports joined to its processor (its
// register map's registers, their strobes, its interrupt, clk on the PS's clock) need no pin; a port that leaves the chip
// with none is warned of, as every port of a device with no such top. The rule and the MCP's check_constraints, on the
// examples, with the terminal beside the device and with the device alone. Exact warnings, or none.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { constraintsFileDiagnostics } from '../core/constraints-diagnostics.js';
import { psJoinedPorts } from '../core/zynq-joined-ports.js';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

const tmp = await scratchEnv('silinx-zynq-joined-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { ok, call } = mcpTools(handle);

const repo = p => fs.readFileSync(new URL(`../examples/${p}`, import.meta.url), 'utf8');
const bit = (name, dir) => ({ name, dir, width: 1, msb: null, lsb: null }), bus = (name, dir, w) => ({ name, dir, width: w, msb: w - 1, lsb: 0 });
const COUNTER = [bit('clk', 'in'), bit('enable', 'in'), bus('period', 'in', 32), bit('clear', 'in'), bit('clear_wr', 'in'), bus('count', 'out', 16), bus('led', 'out', 4)];
const Z7 = { board: 'Zybo Z7-20', device: { family: 'zynq', part: 'XC7Z020', package: 'CLG400', speed: '-1' }, top: 'counter' };
const pin = (port, loc) => `set_property PACKAGE_PIN ${loc} [get_ports {${port}}]\n`;
const LEDS = ['M14', 'M15', 'G14', 'D18'].map((l, i) => pin(`led[${i}]`, l)).join('');
const MAP = repo('regs-zynq/zybo/cnt_regs.regs.json');
/** The joined ports of the device `d`, and what the check says of its ports with no pin. */
async function said(d, text, { ports = COUNTER, map = MAP } = {}) {
  const joined = await psJoinedPorts(d, { ports, text, read: async () => { if (map == null) throw new Error('no such file'); return map; } });
  return [joined, constraintsFileDiagnostics('z.xdc', text, { ports, top: d.top, joined }).map(x => `${x.severity} ${x.line} ${x.message}`)];
}

test('#11742 a register map\'s registers, strobe and clk joined to the processor: no pin asked for; a LED with none is', async () => {
  const d = { ...Z7, psMap: 'zybo/cnt_regs.regs.json' }, all = ['clk', 'enable', 'period', 'clear', 'clear_wr', 'count'];
  assert.deepEqual(await said(d, LEDS), [all, []]);
  assert.deepEqual(await said(d, LEDS.split('\n').slice(0, 3).join('\n')), [all, ["warning 3 1 port bit(s) of 'counter' have no pin (get_ports): led[3]"]]);
  // (a port of the module that is no register: the top brings it out)
  assert.deepEqual((await said(d, LEDS, { ports: [...COUNTER, bit('buzzer', 'out')] }))[1], ["warning 4 1 port bit(s) of 'counter' have no pin (get_ports): buzzer"]);
});

test('#11742 the map\'s interrupt is joined; a clk given a pin is the board\'s', async () => {
  const d = { ...Z7, psMap: 'm' }, irq = JSON.stringify({ ...JSON.parse(MAP), irq: 'tick' });
  assert.deepEqual(await said(d, LEDS, { ports: [...COUNTER, bit('tick', 'out')], map: irq }), [['clk', 'enable', 'period', 'clear', 'clear_wr', 'count', 'tick'], []]);
  assert.deepEqual(await said(d, LEDS + pin('clk', 'K17')), [['enable', 'period', 'clear', 'clear_wr', 'count'], []]);
});

test('#11742 with EMIO lines or a function in the PL alone, clk is joined and nothing else', async () => {
  const ports = [bit('clk', 'in'), bit('go', 'in'), bus('led', 'out', 4)];
  for (const own of [{ psEmio: { 0: 'btn[0]' } }, { psFn: 'zybo/ps/main.c' }]) {
    assert.deepEqual(await said({ ...Z7, ...own }, LEDS, { ports }), [['clk'], ["warning 4 1 port bit(s) of 'counter' have no pin (get_ports): go"]]);
  }
});

test('#11742 a map that cannot be read: no port said to have no pin, its build says the map\'s error', async () => {
  for (const map of [null, 'not json']) assert.deepEqual(await said({ ...Z7, psMap: 'm' }, LEDS, { map }), [COUNTER.map(p => p.name), []]);
});

test('#11742 no top of Silinx\'s, a Zynq\'s PL alone or an Artix-7: every port with no pin is said, as #10807 has it', async () => {
  const none = ["warning 4 52 port bit(s) of 'counter' have no pin (get_ports): clk, enable, period[0], period[1], period[2], period[3], period[4], period[5], period[6], period[7], …"];
  assert.deepEqual(await said({ ...Z7 }, LEDS), [[], none]);
  assert.deepEqual(await said({ ...Z7, ps: 'zybo/ps/main.c', psEmio: {} }, LEDS), [[], none]);
  assert.deepEqual(await said({ board: 'Basys 3', top: 'counter' }, LEDS), [[], none]);
});

const check = async (project, file) => { const r = await call('check_constraints', { project, file }); assert.ok(r.data, r.text); return [r.data.errors, r.data.warnings].map(l => l.map(d => `${d.line}: ${d.message}`)); };
const MISSING = "1 port bit(s) of 'counter' have no pin (get_ports): led[3]";

for (const example of ['regs-zynq', 'irq-zynq']) {
  test(`#11742 the MCP's check_constraints of ${example}: no warning, its terminal beside it and alone; a LED taken off its pin, said`, async () => {
    const project = example.replace('-', '_');
    await ok('new_project_from_example', { name: project, example });
    const text = fs.readFileSync(`${(await import('../server/projects.js')).projectDir(project)}/zybo/counter.xdc`, 'utf8');
    const bench = JSON.parse(fs.readFileSync(`${(await import('../server/projects.js')).projectDir(project)}/bench.circ.json`, 'utf8'));
    const led3 = text.split('\n').filter(l => !l.includes('led[3]')).join('\n');
    const at = led3.replace(/\n$/, '').split('\n').length;
    for (const lone of [false, true]) {
      if (lone) {
        const { cables, ...b } = bench;
        await (await import('../server/projects.js')).writeFile(project, 'bench.circ.json', JSON.stringify({ ...b, parts: b.parts.filter(x => x.type !== 'terminal') }));
      }
      await ok('write_file', { project, path: 'zybo/counter.xdc', text });
      assert.deepEqual(await check(project, 'zybo/counter.xdc'), [[], []], `${example} alone: ${lone}`);
      await ok('write_file', { project, path: 'zybo/counter.xdc', text: led3 });
      assert.deepEqual(await check(project, 'zybo/counter.xdc'), [[], [`${at}: ${MISSING}`]], `${example} alone: ${lone}`);
    }
  });
}
