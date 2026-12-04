// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The messages of a project changing what it is (#7094, #6906's phase 5: core/mode-change.js, core/mode-parts.js) in the
// starts' words, a circuit, a single device, a multi-device project, never Board or System; each translated into
// Portuguese (web/js/i18n-wizards.js) from the message itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modeChangeText, confirmText } from '../core/mode-change.js';
import { PROJECT_TERM, START_PHRASE } from '../core/project-mode.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { t } = await import('../web/js/i18n.js');

test('#7094 the starts\' words: a circuit, a single device, a multi-device project', () => {
  assert.deepEqual(START_PHRASE, { circuit: 'a circuit', board: 'a single device', system: 'a multi-device project' });
  assert.deepEqual(PROJECT_TERM, { circuit: 'Circuit project', board: 'single device project', system: 'multi-device project' });
  const plan = { done: [], lost: [], down: false };
  assert.equal(modeChangeText('p', 'board', plan), 'p: a single device now (nothing lost).');
  assert.equal(modeChangeText('p', 'system', plan), 'p: a multi-device project now (nothing lost).');
  assert.equal(modeChangeText('p', 'circuit', { ...plan, down: true }), 'p: a circuit now (nothing deleted: what left the project stays on the disk).');
  assert.match(confirmText('p', 'board', { ...plan, lost: ['its bench bench/bench.circ.json'] }), /^going down to a single device loses, in 'p': its bench bench\/bench\.circ\.json\./);
});

test('#7094 their Portuguese, from the messages themselves', () => {
  const pt = [
    ['p: a single device now (nothing lost).', 'p: agora um dispositivo único (nada perdido).'],
    ['p: a multi-device project now (nothing lost).', 'p: agora um projeto multidispositivo (nada perdido).'],
    ['p: a circuit now (nothing deleted: what left the project stays on the disk).', 'p: agora um circuito (nada apagado: o que saiu do projeto fica no disco).'],
    ['the project \'p\' is a single device project already', 'o projeto \'p\' já é um projeto de dispositivo único'],
    ['the project \'p\' is a multi-device project already', 'o projeto \'p\' já é um projeto multidispositivo'],
    ['the project \'p\' is a Circuit project already', 'o projeto \'p\' já é um projeto de Circuito'],
    ['the project \'ua\' cannot go down to a single device: it holds 2 boards (uno, fpga): a single device project holds one, 1 link (serial), which a single device project has not; take them off its bench first (nothing is changed)',
      'o projeto \'ua\' não pode descer para dispositivo único: tem 2 placa(s) (uno, fpga): um projeto de dispositivo único tem uma, 1 ligação(ões) (serial), que um projeto de dispositivo único não tem; tire-os da sua bancada primeiro (nada é alterado)'],
    ['the project \'c\' is a Circuit project: going up to a multi-device project, its drawings go to an FPGA board first, the System\'s first node: give its board',
      'o projeto \'c\' é um projeto de Circuito: ao subir para multidispositivo, os seus desenhos passam primeiro para uma placa FPGA, o primeiro nó do Sistema: indique a sua placa'],
  ];
  for (const [en, want] of pt) assert.equal(t(en), want, en);
});
