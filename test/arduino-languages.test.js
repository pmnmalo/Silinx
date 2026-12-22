// Unit tests (#9619): an Arduino's languages are C and C++. MicroPython, which it does not run, is refused when it is given
// (a node added, its Properties); a bench that has it already opens as it is, and Check Bench, its Build and the build plan
// say what is wrong, with nothing to program over a REPL; in Portuguese.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MCU_BOARDS, boardLangError, mcuBoard, newSystem, normalizeSystem } from '../core/bench-doc.js';
import { addNode, changeNode } from '../core/bench-edit.js';
import { checkSystem } from '../core/bench-check.js';
import { firmwareFirst, needsBuild, planLine, systemBuildPlan } from '../core/bench-plan.js';
import { firmwareRefusal } from '../core/avr-compile.js';
import { isPythonNode } from '../core/python-build.js';
import { programSteps } from '../core/bench-program.js';
import './ui/core-hooks.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const ARDUINOS = [['arduino-uno', 'Arduino Uno'], ['arduino-nano', 'Arduino Nano']];
const bench = (board, lang) => normalizeSystem({ ...newSystem('t'), nodes: [{ id: 'uno', kind: 'mcu', board, lang, interfaces: [] }] });
const said = (s, files) => checkSystem(s, { files }).map((m) => `${m.severity}: ${m.message}`);

test('#9619 every processor board says its languages; an Arduino\'s are C and C++, C its default', () => {
  for (const b of MCU_BOARDS) assert.ok(b.langs?.length, b.id);
  for (const [id, name] of ARDUINOS) {
    assert.deepEqual(mcuBoard(id).langs, ['c', 'cpp']);
    assert.equal(boardLangError(mcuBoard(id), 'micropython'), `the ${name} runs C or C++, not MicroPython`);
    for (const l of ['c', 'cpp', null, undefined, '']) assert.equal(boardLangError(mcuBoard(id), l), null, String(l));
    assert.equal(addNode(newSystem('t'), { kind: 'mcu', board: id }).system.nodes[0].lang, 'c');
  }
  assert.equal(boardLangError(null, 'micropython'), null, 'no board: another message\'s');
});

test('#9619 an Arduino given MicroPython: refused, added or changed; C and C++ taken', () => {
  for (const [board, name] of ARDUINOS) {
    assert.deepEqual(addNode(newSystem('t'), { kind: 'mcu', id: 'uno', board, lang: 'micropython' }), { error: `the ${name} runs C or C++, not MicroPython` });
    const s = addNode(newSystem('t'), { kind: 'mcu', id: 'uno', board }).system;
    assert.deepEqual(changeNode(s, 'uno', { lang: 'micropython' }), { error: `uno: the ${name} runs C or C++, not MicroPython` });
    for (const lang of ['cpp', 'c']) assert.equal(changeNode(s, 'uno', { lang }).system.nodes[0].lang, lang);
  }
});

test('#9619 a bench that has it already: kept as it is, said by the check, the Build and the plan; right again in C', () => {
  const files = ['uno/uno.ino', 'uno/main.py'];
  for (const [board, name] of ARDUINOS) {
    const s = bench(board, 'micropython'), n = s.nodes[0], why = `the ${name} runs C or C++, not MicroPython: set its Base language in its Properties`;
    assert.equal(n.lang, 'micropython', 'opened: not changed');
    assert.deepEqual(said(s, files), [`error: uno: the ${name} runs C or C++, not MicroPython`]);
    assert.equal(firmwareRefusal(n), `uno: ${why}`);
    assert.equal(isPythonNode(n), false);
    const plan = systemBuildPlan(s, { files }), [e] = plan.nodes;
    assert.deepEqual(e, { id: 'uno', kind: 'mcu', board, build: null, image: null, programmer: null, sources: [], state: 'not buildable', reason: why });
    assert.equal(planLine(e), `uno: not buildable (${why})`);
    assert.deepEqual([needsBuild(e, true), firmwareFirst(plan)], [false, []]);
    assert.equal(programSteps(plan, { nodes: [] })[0].refused, `it has nothing to program (${why})`);
    // (its Base language C again, its .py no longer there: its sketch built, nothing said)
    const c = changeNode(s, 'uno', { lang: 'c' }).system;
    assert.deepEqual(said(c, ['uno/uno.ino']), []);
    assert.equal(systemBuildPlan(c, { files: ['uno/uno.ino'] }).nodes[0].build, 'avr-gcc');
  }
});

test('#9619 its words in Portuguese', () => {
  assert.equal(t('uno: the Arduino Uno runs C or C++, not MicroPython'), 'uno: a Arduino Uno corre C ou C++, não MicroPython');
  assert.equal(t('uno: not buildable (the Arduino Uno runs C or C++, not MicroPython: set its Base language in its Properties)'),
    'uno: não se pode construir (a Arduino Uno corre C ou C++, não MicroPython: escolha a sua Linguagem de base nas suas Propriedades)');
  assert.equal(t('the ESP32 DevKitC runs MicroPython, not C'), 'a ESP32 DevKitC corre MicroPython, não C', 'another board\'s as before');
});
