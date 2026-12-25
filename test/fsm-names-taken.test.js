// The names a state diagram's ports cannot have (#10796): a state's constant in the generated HDL, S_<state>, as an ASM
// chart's check says; the message says what has the name (the module, the clock, another port, a name of the HDL), in
// Portuguese too; the HDL of the names accepted compiled and simulated as the model, in VHDL and in Verilog, no
// warnings; the MCP's check_drawing the same, the diagram saved still opened.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fsmToAsm, generateFsm, normalizeFsm, validateFsm, FSM_ALL_ENCODINGS } from '../core/fsm.js';
import { compile, elaborate } from '../core/compile.js';
import { validate as validateAsm } from '../core/asm.js';
import { randomVectors, runHdl, runModel } from './fsm-sim.js';
import { scratchEnv } from './server-helpers.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t } = await import('../web/js/i18n.js');

const machine = (go, extra = {}) => normalizeFsm({
  name: 'me', lang: 'vhdl', inputs: [{ name: go, width: 1 }], outputs: [{ name: 'z', width: 1, default: '0' }],
  states: [{ id: 'a', name: 'S0', x: 0, y: 0, code: '01' }, { id: 'b', name: 'B', x: 200, y: 0, code: '10', outputs: { z: '1' } }],
  transitions: [{ id: 't1', from: 'a', to: 'b', cond: go }, { id: 't2', from: 'b', to: 'a', cond: go }], initial: 'a', ...extra,
});
const said = (m) => validateFsm(m).filter((d) => d.severity !== 'info');
const twice = (n, what) => `The name '${n}' is used twice: it is also ${what} (letter case does not count)`;

test('#10796 an input, an output, the clock or the reset named as a state\'s constant: an error, as in an ASM chart, in every encoding', () => {
  const S0 = 'the constant of state S0 in the generated HDL';
  for (const lang of ['vhdl', 'verilog']) for (const encoding of FSM_ALL_ENCODINGS) {
    const m = machine('S_S0', { lang, encoding });
    assert.deepEqual(said(m), [{ severity: 'error', message: twice('S_S0', S0), state: 'a' }], `${lang} ${encoding}`);
    assert.throws(() => generateFsm(m, lang), /is used twice/);
  }
  assert.deepEqual(said(machine('s_b')).map((d) => [d.message, d.state]), [[twice('s_b', 'the constant of state B in the generated HDL'), 'b']]);
  assert.deepEqual(said(machine('go', { clock: 'S_S0' })).map((d) => d.message), [twice('S_S0', S0)]);
  assert.deepEqual(said(machine('go', { reset: { name: 'S_S0' } })).map((d) => d.message), [twice('S_S0', S0)]);
  assert.ok(said(machine('go', { outputs: [{ name: 'S_S0', width: 1, default: '0' }] })).some((d) => d.message === twice('S_S0', S0)));
  // the chart of it, the same clash
  assert.ok(validateAsm(fsmToAsm(machine('S_S0'))).some((d) => d.severity === 'error' && /State constant 'S_S0' clashes with input 'S_S0'/.test(d.message)));
});

test('#10796 the message says what has the name; in Portuguese', () => {
  const cases = [
    [machine('state_reg'), twice('state_reg', 'a name of the generated HDL'), "O nome 'state_reg' é usado duas vezes: é também um nome do HDL gerado (maiúsculas e minúsculas não contam)"],
    [machine('Output_Logic'), twice('Output_Logic', 'a name of the generated HDL'), "O nome 'Output_Logic' é usado duas vezes: é também um nome do HDL gerado (maiúsculas e minúsculas não contam)"],
    [machine('ME'), twice('ME', 'the name of the module'), "O nome 'ME' é usado duas vezes: é também o nome do módulo (maiúsculas e minúsculas não contam)"],
    [machine('clk'), twice('clk', 'the clock'), "O nome 'clk' é usado duas vezes: é também o relógio (maiúsculas e minúsculas não contam)"],
    [machine('rst'), twice('rst', 'the reset'), "O nome 'rst' é usado duas vezes: é também o reset (maiúsculas e minúsculas não contam)"],
    [machine('go', { inputs: [{ name: 'go', width: 1 }, { name: 'GO', width: 1 }] }), twice('GO', 'an input'), "O nome 'GO' é usado duas vezes: é também uma entrada (maiúsculas e minúsculas não contam)"],
    [machine('go', { outputs: [{ name: 'z', width: 1, default: '0' }, { name: 'Z', width: 1, default: '0' }] }), twice('Z', 'an output'), "O nome 'Z' é usado duas vezes: é também uma saída (maiúsculas e minúsculas não contam)"],
    [machine('S_S0'), twice('S_S0', 'the constant of state S0 in the generated HDL'), "O nome 'S_S0' é usado duas vezes: é também a constante do estado S0 no HDL gerado (maiúsculas e minúsculas não contam)"],
  ];
  for (const [m, en, pt] of cases) {
    const e = said(m).filter((d) => /used twice/.test(d.message)).map((d) => d.message);
    assert.deepEqual(e, [en]);
    assert.equal(t(en), pt);
  }
});

test('#10796 names beside the constants\' accepted: compiled and simulated as the model in VHDL and in Verilog, no warnings', () => {
  for (const n of ['S_S1', 'S0', 'S_S0_x']) for (const lang of ['vhdl', 'verilog']) {
    const m = machine(n, { lang });
    assert.deepEqual(said(m), [], n);
    const g = generateFsm(m, lang), lib = compile([{ path: g.filename, text: g.code }]);
    assert.deepEqual([...lib.errors, ...elaborate(lib, 'me').diags].map((d) => d.message), [], `${lang} ${n}`);
    const v = randomVectors(m, 40, 7);
    assert.deepEqual(runHdl(g.code, lang, m, v), runModel(m, v), `${lang} ${n}`);
  }
});

let tmp;
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
test('#10796 the MCP\'s check_drawing says it; the diagram saved still opens', async () => {
  tmp = await scratchEnv('silinx-mcp-fsm-taken-');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r.content[0].text; };
  await call('new_project', { name: 'taken' });
  await call('write_file', { project: 'taken', path: 'src/me.fsm.json', text: JSON.stringify(machine('S_S0')) });
  const text = await call('check_drawing', { project: 'taken', file: 'src/me.fsm.json' });
  assert.ok(text.includes(twice('S_S0', 'the constant of state S0 in the generated HDL')), text);
  assert.deepEqual(JSON.parse(await call('read_file', { project: 'taken', path: 'src/me.fsm.json' })).inputs, [{ name: 'S_S0', width: 1 }]);
});
