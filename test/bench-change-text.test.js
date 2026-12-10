// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a bench's change says (core/bench-shape.js benchChangeText, the console's and the MCP's edit_circuit's lines): what
// its bench holds now, each device its part's title and its label, never a kind of project (there is none: the project is
// what its bench holds, the maintainer's decision, #7925); a Try it of an FPGA with no top module says what to do
// (core/system-build.js); the project opened names its bench's devices. Each in Portuguese (web/js/i18n-project.js,
// i18n-system.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { benchChange, benchChangeText } from '../core/bench-shape.js';
import { missingBench } from '../core/project-bench.js';
import { newProjectJson } from '../core/project-defaults.js';
import { setBuildChannel } from '../core/build-channel.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { t } = await import('../web/js/i18n.js');
const part = (id, type, label = null, x = 0) => ({ id, type, x, y: 0, ...(label ? { label } : {}) });

test('#7925 a bench\'s change says what its bench holds, never a kind: one board, several devices; in Portuguese', () => {
  setBuildChannel('dev');
  const c = { ...newProjectJson('C', { kind: 'design' }), name: 'C' }, b0 = JSON.parse(missingBench(c).text);
  const one = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', 'fpga-basys2', 'fpga')] }, { files: ['bench.circ.json'] });
  assert.deepEqual(benchChangeText('C', one).split('\n'), ['C: on its bench now: Digilent Basys2 (basys2).', '  its folder basys2/, its constraints file basys2/constraints/top.ucf; no top module yet: the bench\'s own modules stay where they are (a module\'s Move to moves one into it)']);
  // (in Portuguese, #7925 A3)
  assert.equal(t('its folder basys2/, its constraints file basys2/constraints/top.ucf; no top module yet: the bench\'s own modules stay where they are (a module\'s Move to moves one into it)'), 'a sua pasta basys2/, o seu ficheiro de restrições basys2/constraints/top.ucf; ainda sem módulo de topo: os módulos da própria bancada ficam onde estão (o Mover para de um módulo move um para ela)');
  // (several at once; a device with no label named by its id)
  const two = benchChange(c, b0, { ...b0, parts: [...b0.parts, part('F1', 'fpga-basys2'), part('A1', 'arduino-uno', 'uno', 40)] }, { files: ['bench.circ.json'] });
  assert.equal(benchChangeText('C', two), 'C: on its bench now: Digilent Basys2 (F1), Arduino Uno (uno).');
  assert.doesNotMatch(benchChangeText('C', two), /single device|multi-device|circuit/);
  assert.equal(benchChangeText('C', { devices: [] }), 'C: on its bench now: no device.');
  assert.deepEqual([t('C: on its bench now: Digilent Basys2 (F1), Arduino Uno (uno).'), t('C: on its bench now: no device.')],
    ['C: na sua bancada agora: Digilent Basys2 (F1), Arduino Uno (uno).', 'C: na sua bancada agora: nenhum dispositivo.']);
});

test('#7925 Try it of an FPGA with no top module: what to do said; the opened line names its bench\'s devices; in Portuguese', () => {
  assert.equal(t('upduino: no top module (Set as Top Module on one of its modules)'), 'upduino: sem módulo de topo (Definir como Módulo de Topo num dos seus módulos)');
  assert.equal(t('Project "P" opened (on its bench: fpga, uno).'), 'Projeto "P" aberto (na sua bancada: fpga, uno).');
});
