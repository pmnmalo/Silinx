// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA device's Implement in Portuguese, in both editions (#9611): every text of server/bench-implement.js and
// web/js/api-local-device.js, read from their code (a refusal thrown, a line of the job), has its real example here and its
// translation; one added with none fails. The reasons other modules give are asked of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { nodeRefusal } from '../core/bench-fpga-project.js';
import { benchTopError } from '../core/bench-top.js';
import { benchFpgaModel } from '../core/bench-fpga-build.js';
import { readRegmap, writeRegmap } from '../core/regmap.js';
import { zynqPlTop } from '../core/zynq-pl-top.js';
import { nodePlTop } from '../core/zynq-pl-build.js';
import { plFunction } from '../core/zynq-pl-fn.js';
import { moveToPl } from '../core/zynq-partition.js';
import { deviceLibraryFiles } from '../core/library-hdl.js';
import { pageFlowRefusal } from '../web/js/api-local-device.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { lateDictionaries, t } = await import('../web/js/i18n.js');
await lateDictionaries;

const FILES = ['server/bench-implement.js', 'web/js/api-local-device.js'];
const CALL = /\bnew (?:P\.)?(?:Http)?Error\((?:\d+, )?|\b(?:job|j)\.log\(|(?<![.\w])push\(/g;   // (a list's own push, failed.push(…), is none)

/** The first argument of each call of `src` that says something: { text } a literal's (a template's with its ${…}, nested ones
 *  too), else { expr } the code. */
export function saidBy(src) {
  const out = [];
  const code = src.split('\n').map((l) => (/^\s*(\/\/|\*|\/\*)/.test(l) ? '' : l)).join('\n');
  for (const m of code.matchAll(CALL)) {
    const at = m.index + m[0].length, q = code[at];
    if (q !== '`' && q !== "'") { out.push({ expr: /^[^),;]*/.exec(code.slice(at))[0] }); continue; }
    const end = q === '`' ? templateEnd(code, at) : at + /^'(?:[^'\\]|\\.)*'/.exec(code.slice(at))[0].length;
    out.push({ text: code.slice(at + 1, end - 1) });
  }
  return out;
}
// (the index after the template literal that starts at `i`)
function templateEnd(s, i) {
  for (i++; s[i] !== '`'; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '$' && s[i + 1] === '{') {
      let depth = 1;
      for (i += 2; depth; i++) {
        if (s[i] === '`') i = templateEnd(s, i) - 1;
        else if (s[i] === "'") i += /^'(?:[^'\\]|\\.)*'/.exec(s.slice(i))[0].length - 1;
        else if (s[i] === '{') depth++;
        else if (s[i] === '}') depth--;
      }
      i--;
    }
  }
  return i + 1;
}

// each text's start (up to its first ${…} that follows a word), a real one of it
const REAL = {
  'path escapes project': ['path escapes project'],
  "no FPGA '": ["no FPGA 'x' on the bench of 'lab' (fpga, b)", "no FPGA 'x' on the bench of 'lab' (none)"],
  "the bench of '": ["the bench of 'lab' has no FPGA"],
  "an implementation of '": ["an implementation of 'lab' is already running (job local-3); wait for it or cancel it"],
  'an FPGA of a bench of several devices is implemented by the Silinx toolchain, for now': ['an FPGA of a bench of several devices is implemented by the Silinx toolchain, for now'],
  "the module '": ["the module 'counter' does not elaborate: it has errors", "fpga: the module 'counter' does not elaborate: it has errors"],
  'WARNING: ${node.id}: its module ': ['fpga: its module inv (its Modules) is no module of the Library (lib/)'],
  '${node.id}: its Library modules: ': ['fpga: its Library modules: lib/a.vhd, lib/b.vhd'],
  '${node.id}: ${node.module ? ': ['zybo: no module of its own on zybo-z7 (20), its constraints zybo.xdc from its EMIO lines, built in build/nodes/zybo/.', 'fpga: its module m on basys2 (100), its constraints fpga/m.ucf, built in build/nodes/fpga/.', 'fpga: its module m on basys2, its constraints fpga/constraints/fpga.ucf from its pins, built in build/nodes/fpga/.'],
  '${n.id}: done.': ['fpga: done.'],
  'the device(s) ': ['the device(s) fpga, b failed'],
  'cancelled by user': ['cancelled by user'],
  'WARNING: ${dir}/${path} was not written into the workspace folder: ': ['build/nodes/fpga/build/m.bit was not written into the workspace folder: the disk is full'],
  'Silinx toolchain failed': ['fpga: Silinx toolchain failed', "fpga: Silinx toolchain failed in step 'place': see the messages above.", 'fpga: Silinx toolchain failed: the design does not fit', 'Silinx toolchain failed'],
};
// a reason another module gives, named or not by its device or file: tested below
const PASSED = ['${n.id}: ${e.message}', 'ERROR: ${n.id}: ${e.message}'];
const PASSED_EXPR = ['m.error', 'why', 'l', 'ps.said', 'off'];   // (off: a top module on the bench, core/bench-top.js benchTopError, #10770)

const inPortuguese = (l) => { const pt = t(l); assert.notEqual(pt, l, `no Portuguese: ${l}`); return pt; };

test('#9611 the scan reads a call\'s text: a template in a template, a quote, a status, an expression', () => {
  assert.deepEqual(saidBy("throw new P.HttpError(400, `no '${a.map(n => `<${n}>`).join('`')}' here`);\n// new Error('not this')\njob.log('it\\'s so'); push(l); throw new Error(m.error);"),
    [{ text: "no '${a.map(n => `<${n}>`).join('`')}' here" }, { text: "it\\'s so" }, { expr: 'l' }, { expr: 'm.error' }]);
});

test('#9611 every text of an FPGA device\'s Implement, read from the code of both editions, in Portuguese', () => {
  const missing = [], used = new Set();
  for (const f of FILES) {
    const said = saidBy(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
    assert.ok(said.length >= 15, `${f}: ${said.length} texts read`);
    for (const { text, expr } of said) {
      if (expr !== undefined) { if (PASSED_EXPR.includes(expr)) used.add(expr); else missing.push(`${f}: (${expr})`); continue; }
      if (PASSED.includes(text)) { used.add(text); continue; }
      const k = Object.keys(REAL).find((x) => text.startsWith(x));
      if (k) used.add(k); else missing.push(`${f}: ${text}`);
    }
  }
  assert.deepEqual(missing, [], 'a new text: give it a real example here (REAL) and its Portuguese (web/js/i18n-build.js)');
  for (const l of Object.values(REAL).flat()) inPortuguese(l);
  assert.deepEqual([...Object.keys(REAL), ...PASSED_EXPR].filter((k) => !used.has(k)), [], 'no longer in the code');
});

test('#9611 the words of the refusals', () => {
  assert.equal(t("no FPGA 'x' on the bench of 'lab' (none)"), "nenhuma FPGA 'x' na bancada de 'lab' (nenhuma)");
  assert.equal(t("the bench of 'lab' has no FPGA"), "a bancada de 'lab' não tem nenhuma FPGA");
  assert.equal(t("an implementation of 'lab' is already running (job 7); wait for it or cancel it"), "já está em curso uma implementação de 'lab' (tarefa 7); espere por ela ou cancele-a");
  assert.equal(t('fpga: Silinx toolchain failed: the design does not fit'), 'fpga: a Toolchain Silinx falhou: the design does not fit');   // (a tool's own words)
});

test('#9611 the reasons other modules give an Implement, its device named before them', () => {
  const n = { id: 'fpga', kind: 'fpga', module: 'm', board: 'basys2', variant: '100', pins: { a: 'P11' } };
  for (const x of [{ id: '2 x' }, { kind: 'mcu' }, { module: '' }, { board: '' }, { board: '', chip: 'xc3s100e' }, { board: 'none' }, { board: 'none', variant: null }, { pins: {} }]) {
    inPortuguese(`fpga: ${nodeRefusal({ ...n, ...x })}`);
  }
  // (its top a module of the bench alone, a drawn circuit too, #10770)
  for (const f of ['src/m.vhd', 'src/m.circ.json']) assert.match(inPortuguese(`fpga: ${benchTopError(n, [f])}`), /^fpga: 'm' não está na pasta de nenhuma placa da bancada: .*(mova-o primeiro para fpga|Converter em Esquema)/);
  let refused = 0;
  for (const part of ['xc3s50', 'xc4vlx25', 'xc5vlx50', 'xc7k70t']) { const why = pageFlowRefusal({ part }); if (why) { refused++; inPortuguese(`fpga: ${why}`); } }
  assert.ok(refused, 'no family refused');
  for (const text of ['', '{}', JSON.stringify({ format: JSON.parse(writeRegmap({})).format })]) inPortuguese(`fpga: fpga/ps.regmap.json: ${readRegmap(text).error}`);
  inPortuguese(benchFpgaModel({ files: [] }, 'lab', { files: [], texts: {} }).error);
  // (a Zynq's register map and its module's ports, one reason or several)
  const map = { name: 'ps', bus: 'axi', registers: [{ name: 'ctrl', access: 'rw', width: 8, strobe: true }, { name: 'stat', access: 'ro', width: 8 }] };
  const why = (ports, m = map) => `fpga: fpga: ${zynqPlTop({ module: { name: 'top', ports }, map: m, pins: {}, lang: 'vhdl' }).errors.join('; ')}`;
  assert.equal(inPortuguese(why([], { ...map, bus: 'simple' })), 'fpga: fpga: o mapa de registos ps não está em AXI4-Lite: o seu barramento é simple');
  assert.equal(inPortuguese(why([{ name: 'ctrl', dir: 'in', width: 4 }, { name: 'stat', dir: 'in', width: 8 }])),
    'fpga: fpga: ctrl de top tem 4 bit(s), ctrl do mapa de registos ps 8; stat de top é uma entrada: stat do mapa de registos ps é lido pelo PS, uma saída do módulo; o módulo top não tem nenhum porto ctrl_wr para o strobe de ctrl do mapa de registos ps');
  assert.equal(inPortuguese(why([{ name: 'ctrl', dir: 'out', width: 8 }, { name: 'ctrl_wr', dir: 'in' }, { name: 'stat', dir: 'out', width: 8 }])),
    'fpga: fpga: ctrl de top é uma saída: ctrl do mapa de registos ps é escrito pelo PS, uma entrada do módulo');
});

test('#9245 a Zynq\'s PL\'s top\'s line and its EMIO lines\' refusals', async () => {
  const n = { id: 'zybo', kind: 'fpga', module: 'm', board: 'zybo-z7', variant: '20', lang: 'verilog' }, map = writeRegmap({ format: 'silinx-regmap', version: 1, name: 'r', bus: 'axi', registers: [{ name: 'q', addr: 0, width: 1, access: 'rw', reset: 0 }] });
  const top = (x, ports = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'q', dir: 'in', width: 1 }]) => nodePlTop({ ...n, ...x }, { ports: async () => ports, read: async () => map });
  const emio = { 0: 'led[0]', 1: 'sw[0]' };
  assert.equal(inPortuguese((await top({ psMap: 'zybo/r.regs.json' })).said), 'zybo: o topo da sua PL m_zynq (zybo/m_zynq.v), escrito pelo Silinx: o PS7, o seu M_AXI_GP0 nos registos de zybo/r.regs.json, e m.');
  assert.equal(inPortuguese((await top({ psEmio: emio })).said), 'zybo: o topo da sua PL m_zynq (zybo/m_zynq.v), escrito pelo Silinx: o PS7, o EMIO do seu GPIO 0 em led[0], 1 em sw[0], e m.');
  assert.equal(inPortuguese((await top({ psMap: 'zybo/r.regs.json', psEmio: emio })).said),
    'zybo: o topo da sua PL m_zynq (zybo/m_zynq.v), escrito pelo Silinx: o PS7, o seu M_AXI_GP0 nos registos de zybo/r.regs.json, o EMIO do seu GPIO 0 em led[0], 1 em sw[0], e m.');
  // (no module of its own, #9657: its top's line, its constraints')
  assert.equal(inPortuguese((await top({ module: null, ps: 'zybo/ps/main.c', psEmio: emio })).said), 'zybo: o topo da sua PL zybo_zynq (zybo/zybo_zynq.v), escrito pelo Silinx: o PS7, o EMIO do seu GPIO 0 em led[0], 1 em sw[0]; o dispositivo não tem módulo próprio.');
  assert.equal(inPortuguese('zybo: no module of its own on zybo-z7 (20), its constraints zybo.xdc from its EMIO lines, built in build/nodes/zybo/.'),
    'zybo: sem módulo próprio na zybo-z7 (20), as suas restrições zybo.xdc feitas das suas linhas EMIO, construído em build/nodes/zybo/.');
  const why = (x, ports) => top(x, ports).then(() => assert.fail('not refused'), (e) => `zybo: ${e.message}`);
  assert.equal(inPortuguese(await why({ psEmio: { 0: 'led[9]', 1: 'clk', 2: 'sw[0]', 3: 'sw[0]', 4: 'q r', 64: 'led[0]' } })), 'zybo: zybo: a linha EMIO 0 do PS está em led[9], que não é um pino da zybo-z7 (os seus led: led[0] a led[3]); '
    + 'a linha EMIO 1 do PS está em clk, um relógio da zybo-z7; as linhas EMIO 2 e 3 do PS estão ambas em sw[0]; a linha EMIO 4 do PS está em q r, que não é um pino da zybo-z7; a linha EMIO 64 do PS não é uma das do seu GPIO, 0 a 63');
  assert.equal(inPortuguese(await why({ psEmio: { 0: 'led[0]' }, pins: { 'led<0>': 'M14' } })), 'zybo: zybo: a linha EMIO 0 do PS está em led[0] (pino M14), onde está o porto led<0> do seu módulo');
  assert.equal(inPortuguese(await why({ psEmio: { 0: 'led[0]' } }, [{ name: 'emio_0', dir: 'in', width: 1 }])), 'zybo: zybo: o porto emio_0 de m tem o nome da linha EMIO 0 do PS no topo da PL');
  assert.equal(inPortuguese(await why({ board: 'basys2', variant: '250', psEmio: { 0: 'led[0]' } })), 'zybo: zybo: a placa basys2 não tem sistema de processamento (as linhas EMIO do seu PS)');
});

test('#9611 a Library drawing\'s HDL made for a device, its lines', async () => {
  const chart = { ...JSON.parse(fs.readFileSync(new URL('../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8')), generatedFile: 'lib/traffic.vhd' };
  const lines = async (text) => (await deviceLibraryFiles({ languages: {} }, { id: 'fpga', kind: 'fpga', lang: 'verilog' }, ['lib/traffic.vhd'],
    { paths: ['lib/traffic.fsm.json', 'lib/traffic.vhd'], read: async (f) => (f.endsWith('.json') ? JSON.stringify(text) : ''), modules: async () => [] })).lines;
  const made = await lines(chart), not = await lines({ ...chart, states: [], transitions: [] });
  assert.equal(made.length, 1, JSON.stringify(made)); assert.equal(not.length, 1, JSON.stringify(not));
  inPortuguese(made[0]); inPortuguese(not[0].replace(/^WARNING: /, ''));
});

test('#9246 a Zynq\'s program\'s function in the PL: its top\'s line, its source\'s refusals, a run ended while it is waited for', async () => {
  const n = { id: 'zybo', kind: 'fpga', module: 'm', board: 'zybo-z7', variant: '20', lang: 'vhdl', ps: 'zybo/ps/main.c', psFn: 'zybo/gcd.c' };
  const { hls } = moveToPl('unsigned char gcd(unsigned char a, unsigned char b) { while (a != b) { if (a > b) a -= b; else b -= a; } return a; }\nint main(void) { return gcd(48, 36); }\n', 'gcd', { lang: 'vhdl' });
  const top = await nodePlTop({ ...n, psEmio: { 0: 'led[0]' } }, { ports: async () => [{ name: 'clk', dir: 'in', width: 1 }], read: async () => hls });
  assert.equal(t(top.said), 'zybo: o topo da sua PL m_zynq (zybo/m_zynq.vhd), escrito pelo Silinx: o PS7, a função do seu programa gcd (zybo/gcd.c), o EMIO do seu GPIO 0 em led[0], e m.');
  const why = (text) => plFunction(n, text).error;
  assert.equal(t(why('int f(int a) { return a; }\n')), 'zybo: a fonte da sua função na PL zybo/gcd.c: não define nenhuma função gcd');
  assert.equal(t(why('int gcd(int a) { return a; }\n')), 'zybo: a fonte da sua função na PL zybo/gcd.c: os argumentos de gcd e o seu retorno estão todos em s_axilite, sem mais nenhum porto (#pragma HLS INTERFACE s_axilite port=…): ap_rst, ap_start, ap_done, ap_idle, ap_ready, a, ap_return');
  const F = "zybo: its PL function's source";
  for (const [en, pt] of [
    [`${F} b2/gcd.c is not in zybo/`, 'zybo: a fonte da sua função na PL b2/gcd.c não está em zybo/'],
    [`${F} zybo/ps/gcd.c is in the PS's program's folder: the program would define the function twice`, 'zybo: a fonte da sua função na PL zybo/ps/gcd.c está na pasta do programa do PS: o programa definiria a função duas vezes'],
    [`${F} zybo/gcd.v is not a .c named as its function (gcd.c)`, 'zybo: a fonte da sua função na PL zybo/gcd.v não é um .c com o nome da sua função (gcd.c)'],
    ["zybo: no PL function's source zybo/lcm.c in the project", 'zybo: não há nenhuma fonte de função na PL zybo/lcm.c no projeto'],
    ['zybo: its PL function zybo/gcd.c has no PS program to call it', 'zybo: a sua função na PL zybo/gcd.c não tem nenhum programa do PS que a chame'],
    ['zybo: the board basys2 has no processing system (its PL function zybo/gcd.c)', 'zybo: a placa basys2 não tem sistema de processamento (a sua função na PL zybo/gcd.c)'],
    ["zybo: the function gcd in the PL makes a module gcd, the name of the device's own: rename one of them", 'zybo: a função gcd na PL faz um módulo gcd, o nome do próprio dispositivo: mude o nome a um deles'],
    ["zybo: the function gcd's window, 0x43C10000, is the register map regs's", 'zybo: a janela da função gcd, 0x43C10000, é a do mapa de registos regs'],
    ['zybo_ps: f, in the PL, had not finished when the run ended: started at 95.2 µs, its ap_done still 0 at 2000 µs (a function that never ends, or a run too short)',
      'zybo_ps: f, na PL, não tinha terminado quando a simulação terminou: iniciada aos 95.2 µs, o seu ap_done ainda a 0 aos 2000 µs (uma função que nunca termina, ou uma simulação demasiado curta)'],
  ]) assert.equal(t(en), pt);
});
