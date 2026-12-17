// UI: a SystemVerilog test bench's strings, queues, dynamic and associative arrays in SSim (#8782, #8664 phase 1):
// the Objects panel shows each one's value as text ("hi", '{3, 4}, '{"a":1}) and its type, SSim's `show value`
// prints it, and the simulation says no warning; a class handle (#8804) as its object, Packet#1, or null.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const BLINK = 'module blink(input clk, output reg led);\n  always @(posedge clk) led <= ~led;\nendmodule\n';
const TB = [
  'module tb_sv;',
  '  string s;',
  '  int q[$];',
  '  int d[];',
  '  int m[string];',
  '  initial begin',
  '    s = "hi"; q.push_back(3); q.push_back(4); d = new[2]; d[0] = 7; d[1] = -1;',
  '    m["b"] = 2; m["a"] = 1;',
  '  end',
  'endmodule',
  '',
].join('\n');

uiTest('#8782 SSim shows a test bench\'s string, queue, dynamic and associative array as text: Objects, show value', E, async (page) => {
  await makeProject(env, { name: 'SvWaves', top: 'blink', simTop: 'tb_sv', files: { 'xc3s250e/src/blink.v': BLINK, 'xc3s250e/sim/tb_sv.sv': TB }, roles: { 'xc3s250e/sim/tb_sv.sv': 'sim' } });
  await page.openProject('SvWaves');
  await page.eval(() => window.SilinxApp.runSimulation('tb_sv'));
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_sv' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'SSim ran', timeout: 30000 });
  const rows = await page.eval(() => [...document.querySelectorAll('.isim-objs tbody tr')]
    .map((tr) => `${tr.querySelector('.c-name').textContent.trim()}|${tr.querySelector('.c-val').textContent}|${tr.querySelector('.c-type').textContent}`));
  assert.deepEqual(rows, ['s|"hi"|string', "q|'{3, 4}|queue", "d|'{7, -1}|dynamic array", `m|'{"a":1, "b":2}|associative array`]);
  // SSim's command line: show value
  await page.showMessages();
  for (const [sig, v] of [['q', "'{3, 4}"], ['m', `'{"a":1, "b":2}`], ['s', '"hi"']]) {
    const cmd = `show value /tb_sv/${sig}`;
    await page.click('#mc-cmd input');
    await page.type(cmd);
    await page.key('Enter');
    await page.waitFor((c) => [...document.querySelectorAll('.doc:not([hidden]) .isim-ln')].at(-2)?.textContent === `SSim> ${c}`, [cmd], { what: cmd });
    assert.equal(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-ln')].at(-1).textContent), v, cmd);
  }
  const lines = await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].map((d) => d.className));
  assert.deepEqual(lines.filter((c) => /k-(warning|error|failure)/.test(c)), [], 'no warning');
});

const CTB = [
  'class Packet;',
  '  int addr;',
  '  function new(int a); addr = a; endfunction',
  'endclass',
  'module tb_cls;',
  '  Packet p, q;',
  '  initial p = new(3);',
  'endmodule',
  '',
].join('\n');

uiTest('#8804 SSim shows a test bench\'s class handles: their object as Packet#1 or null, their type class Packet', E, async (page) => {
  await makeProject(env, { name: 'SvClass', top: 'blink', simTop: 'tb_cls', files: { 'xc3s250e/src/blink.v': BLINK, 'xc3s250e/sim/tb_cls.sv': CTB }, roles: { 'xc3s250e/sim/tb_cls.sv': 'sim' } });
  await page.openProject('SvClass');
  await page.eval(() => window.SilinxApp.runSimulation('tb_cls'));
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_cls' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'SSim ran', timeout: 30000 });
  const rows = await page.eval(() => [...document.querySelectorAll('.isim-objs tbody tr')]
    .map((tr) => `${tr.querySelector('.c-name').textContent.trim()}|${tr.querySelector('.c-val').textContent}|${tr.querySelector('.c-type').textContent}`));
  assert.deepEqual(rows, ['p|Packet#1|class Packet', 'q|null|class Packet']);
  await page.showMessages();
  const cmd = 'show value /tb_cls/p';
  await page.click('#mc-cmd input');
  await page.type(cmd);
  await page.key('Enter');
  await page.waitFor((c) => [...document.querySelectorAll('.doc:not([hidden]) .isim-ln')].at(-2)?.textContent === `SSim> ${c}`, [cmd], { what: cmd });
  assert.equal(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-ln')].at(-1).textContent), 'Packet#1');
  const lines = await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].map((d) => d.className));
  assert.deepEqual(lines.filter((c) => /k-(warning|error|failure)/.test(c)), [], 'no warning');
});
