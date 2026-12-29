// The plain-language messages of the FSM state diagrams (core/fsm.js validation, tables, the
// editor's texts with names in them) have Portuguese translations (web/js/i18n-fsm.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFsm, validateFsm, encodedTable } from '../core/fsm.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, LOCALES } = await import('../web/js/i18n.js');
const { FSM_PT } = await import('../web/js/i18n-fsm.js');

/** Models that produce every kind of message. */
function models() {
  return [
    normalizeFsm({
      name: 'my fsm', inputs: [{ name: 'x', width: 1 }, { name: 'X', width: 1 }, { name: 'begin', width: 1 }, { name: 'd', width: 40 }, { name: '', width: 1 }],
      outputs: [{ name: 'z', width: 1, default: 'x' }, { name: 'q', width: 1, default: '3' }],
      states: [{ id: 'a', name: 'A', outputs: { k: '1', z: 'x', q: '5' } }, { id: 'b', name: 'a' }, { id: 'c', name: '2nd' }],
      transitions: [
        { id: 't1', from: 'a', to: 'b', cond: 'x &&' }, { id: 't2', from: 'a', to: 'c', cond: 'foo' },
        { id: 't3', from: 'b', to: 'a', cond: 'z', outputs: { z: '1' } }, { id: 't4', from: 'b', to: 'zz' }, { id: 't5', from: 'c', to: 'a', cond: 'x[3]' },
      ],
      initial: 'a',
    }),
    normalizeFsm({ states: [] }),
    normalizeFsm({ clock: 'end', reset: { name: 'rst' }, states: [{ id: 'a', name: '' }] }),
    normalizeFsm({
      type: 'mealy', inputs: [{ name: 'go', width: 1 }, { name: 'op', width: 2 }, { name: 'w', width: 12 }, { name: 'v', width: 12 }], outputs: [{ name: 'z', width: 1 }, { name: 'n', width: 1 }],
      states: [{ id: 'i', name: 'IDLE' }, { id: 'r', name: 'RUN' }, { id: 'w', name: 'WAIT' }, { id: 'l', name: 'LOST' }, { id: 'e', name: 'END' }],
      transitions: [
        { id: 't1', from: 'i', to: 'r', cond: 'go && op != 0', outputs: { z: '1' } }, { id: 't2', from: 'i', to: 'w', cond: 'go' },
        { id: 't3', from: 'w', to: 'i', cond: 'go || !go' }, { id: 't4', from: 'w', to: 'r', cond: 'go' }, { id: 't5', from: 'r', to: 'e', cond: 'w == v' },
        { id: 't6', from: 'r', to: 'l', cond: 'go && !go' }, { id: 't7', from: 'l', to: 'i', cond: '' },
      ],
      initial: 'i',
    }),
    // two otherwise transitions (#3907)
    normalizeFsm({ states: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
      transitions: [{ id: 't1', from: 'a', to: 'b', cond: 'else' }, { id: 't2', from: 'a', to: 'a', cond: 'default' }, { id: 't3', from: 'b', to: 'a' }] }),
  ];
}

test('every validation message of core/fsm.js has a Portuguese translation', () => {
  const msgs = new Set();
  for (const m of models()) for (const d of validateFsm(m)) msgs.add(d.message);
  // every kind of message is produced
  for (const re of [/has no name/, /is not a valid name/, /reserved word/, /used twice/, /the width must be/, /default value 'x' must be a constant/,
    /default value 3 does not fit/, /no states/, /Two states/, /is not an output$/, /must be a constant/, /does not fit in/, /does not exist/,
    /is not valid \(/, /is an output; conditions/, /is not an input/, /never true/, /always taken first/, /cannot be reached/,
    /has no exit/, /both true when/, /no transition is true when/, /random combinations/, /is never set/, /: 'x' has 1 bit/, /otherwise transitions/]) {
    assert.ok([...msgs].some((x) => re.test(x)), `${re} produced`);
  }
  const missing = [...msgs].filter((x) => t(x) === x);
  assert.deepEqual(missing, []);
  // names, conditions and values are kept
  assert.equal(t('Transition A → 2nd: \'foo\' in the condition \'foo\' is not an input'), "Transição A → 2nd: 'foo' na condição 'foo' não é uma entrada");
  assert.equal(t('State IDLE: no transition is true when go=0, op=00 (and 3 other combination(s)); the machine stays in IDLE'),
    'Estado IDLE: nenhuma transição é verdadeira quando go=0, op=00 (e mais 3 combinação(ões)); a máquina fica em IDLE');
  assert.equal(t("Input 'begin' is a reserved word in Verilog and VHDL"), "A entrada 'begin' é uma palavra reservada em Verilog e VHDL");
  // the Outputs fields' own errors (parseOutputs, #3288)
  assert.equal(t("'q' is not an output"), "'q' não é uma saída");
  assert.equal(t("the value '1z=1' of z0 must be a constant (e.g. 0, 1, 4'b1010, 5)"), "o valor '1z=1' de z0 tem de ser uma constante (p.ex. 0, 1, 4'b1010, 5)");
  assert.equal(t("'3 = z' is not an output assignment (write output=value, e.g. z=1)"), "'3 = z' não é uma atribuição de saída (escreva saída=valor, p.ex. z=1)");
});

test('table messages, editor texts with names and the out-of-sync reasons are translated; the dictionary does not change other translations', () => {
  const m = models()[3];
  for (const s of [encodedTable({ ...m, encoding: 'onehot' }).error, encodedTable(m).error,
    // (a machine's table past a truth table's 16 inputs, #3939: 11 state bits, more than 1024 states)
    'A truth table has at most 16 inputs; this machine needs 17 (11 state bit(s) + 6 input bit(s))',
    '5 state(s), 7 transition(s)', 'The diagram has 2 error(s): see Problems', 'Code: 01 (binary)', 'Transitions out of S0 (the first true condition is taken)',
    'Priority 1 of 2 in S0', 'Next state, for the inputs x y_1', 'Outputs z w', 'q1 q0: present state (flip-flop outputs), d1 d0: next state (D flip-flop inputs). Unused codes: X (don\'t care).',
    'next clock edge → S1', 'no transition is true: stays in S0', "— the diagram cannot show it: process at line 40 is not part of the state machine (it drives 'cnt')",
    '— the state diagram has errors: Two states are named \'a\'', "'det' cannot be shown as a state diagram: no clocked process found"]) {
    assert.ok(s, 'message');
    assert.notEqual(t(s), s, s);
  }
  // only new keys are added to the dictionary: existing translations stay as they were
  assert.equal(LOCALES.pt.strings.Default, 'Predefinida');
  for (const [k, v] of Object.entries(FSM_PT)) assert.ok(LOCALES.pt.strings[k] === v || LOCALES.pt.strings[k], k);
});

test('#3883 a look\'s messages (Check\'s, with the state or the transition, and Properties\', alone) and its labels in Portuguese', async () => {
  const { styleValue } = await import('../core/fsm-style.js');
  const m = normalizeFsm({ inputs: [{ name: 'x', width: 1 }], states: [{ id: 'a', name: 'A', look: { fill: 'blue', stroke: '#1', strokeWidth: 0, color: 'x', fontSize: 2, textStyle: 'heavy', font: 'x', dash: 'dashed' } },
    { id: 'b', name: 'B' }], transitions: [{ id: 't1', from: 'a', to: 'b', cond: 'x', look: { stroke: 'red', strokeWidth: 20, dash: 'wavy', color: '#zzz', fontSize: 7.5, textStyle: 'x', font: 'x' } },
    { id: 't2', from: 'b', to: 'a', look: 'red' }], initial: 'a' });
  const msgs = validateFsm(m).filter((d) => /look|colour|size|width|style|font/.test(d.message)).map((d) => d.message);
  assert.equal(msgs.length, 16);
  for (const x of msgs) assert.notEqual(t(x), x, x);
  assert.deepEqual(msgs.map(t).slice(0, 2), ["Estado A: a cor de preenchimento 'blue' não é uma cor: #rrggbb (p.ex. #ffcc00)", "Estado A: a cor do contorno '#1' não é uma cor: #rrggbb (p.ex. #ffcc00)"]);
  assert.equal(t(styleValue('trans', 'strokeWidth', '0').error), "a largura da linha '0' tem de ser um número de 0.5 a 10");
  assert.equal(t(styleValue('state', 'fontSize', 50).error), 'o tamanho do texto 50 tem de ser um número inteiro de 6 a 48');
  assert.equal(t('Transition A → B: its look must be an object { stroke }'), 'Transição A → B: o seu aspeto tem de ser um objeto { stroke }');
  for (const l of ['Look', 'Fill colour', 'Border colour', 'Border width', 'Text colour', 'Line colour', 'Line width', 'Line style', 'Text size', 'Text style', 'Font',
    'Default (name bold)', 'Regular', 'Bold', 'Italic', 'Bold italic', 'Sans-serif', 'Serif', 'Monospace', 'Solid', 'Dashed', 'Dotted', 'Default look',
    'Back to the colour of the theme', 'Draw it with the default look, in the colours of the theme']) assert.notEqual(t(l), l, l);
});

test('#10815, #10818 the refusal of a chart with errors, and the Petri net Analysis\'s clock steps, in Portuguese', () => {
  const missing = t("Decision 'x' has no 0 (false) branch");
  assert.notEqual(missing, "Decision 'x' has no 0 (false) branch");
  assert.equal(t("c.asm.json cannot be shown as a state diagram: the chart has 1 error: Decision 'x' has no 0 (false) branch"), `c.asm.json não pode ser representado como diagrama de estados: o fluxograma tem 1 erro: ${missing}`);
  assert.equal(t("c.asm.json cannot be shown as a state diagram: a state diagram's inputs and outputs have at most 32 bits (w: 40)"), 'c.asm.json não pode ser representado como diagrama de estados: as entradas e saídas de um diagrama de estados têm no máximo 32 bits (w: 40)');
  assert.equal(t('The token game and the clock step, whatever the inputs (the guards are not taken into account): 5 reachable markings.'),
    'O jogo das marcas e o passo de relógio, sejam quais forem as entradas (as guardas não são tidas em conta): 5 marcações alcançáveis.');
  assert.equal(t('after t1+t2, t3'), 'depois de t1+t2, t3');
  assert.equal(t('after t1 (in the token game, not by the clock step)'), 'depois de t1 (no jogo das marcas, não pelo passo de relógio)');
  assert.equal(t('the net can reach a deadlock, no transition able to fire: after t1+t2 (in the token game, not by the clock step)'),
    'a rede pode chegar a um bloqueio, sem nenhuma transição capaz de disparar: depois de t1+t2 (no jogo das marcas, não pelo passo de relógio)');
  assert.equal(t('the net can reach a deadlock, no transition able to fire: at once'), 'a rede pode chegar a um bloqueio, sem nenhuma transição capaz de disparar: logo de início');
});
