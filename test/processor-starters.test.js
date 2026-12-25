// The processor boards' starters in one table by their kind (#7899, core/processor-starters.js): every kind of the registry has
// the ones its languages need, and none is left over; every board's is one of its kind's, whatever is asked for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MCU_KINDS, outsideCompiler } from '../core/device-classes.js';
import { MCU_BOARDS, boardKind } from '../core/bench-doc.js';
import { STARTERS, starterDoes, starterFiles } from '../core/processor-starters.js';
import * as board from '../core/processor-board.js';

// (an Arduino's starter is an assembly program, whatever its language, C or C++: Silinx's assembler makes its .hex at once)
const ASSEMBLY = ['avr'];

test('#7899 every kind of processor board has a starter in each language its boards take, and the table no other kind', () => {
  assert.deepEqual(Object.keys(STARTERS).sort(), Object.keys(MCU_KINDS).sort());
  for (const [kind, { langs }] of Object.entries(MCU_KINDS)) {
    const has = Object.keys(STARTERS[kind]).filter((l) => l !== 'circuitpython');
    assert.deepEqual(has.sort(), ASSEMBLY.includes(kind) ? ['assembly'] : [...langs].sort(), kind);
    // (CircuitPython's where a board of the kind runs it, and only there)
    assert.equal('circuitpython' in STARTERS[kind], MCU_BOARDS.some((b) => boardKind(b) === kind && b.runtimes?.includes('circuitpython')), kind);
  }
});

test('#7899 every board starts with a program of its own name, in the language asked for when its kind has it, else its first', () => {
  for (const b of MCU_BOARDS) {
    const kind = boardKind(b), c = 'c' in STARTERS[kind];
    for (const [runtime, lang] of [[null, null], [null, 'c'], ['micropython', null], ['circuitpython', null]]) {
      const { firmware, files } = starterFiles(b.id, 'n1', runtime, lang), what = `${b.id} ${runtime} ${lang}`;
      assert.equal(files.length, 1, what);
      const { path, text } = files[0];
      const circuit = b.runtimes?.includes('circuitpython') && (runtime ?? b.runtimes[0]) === 'circuitpython';
      const want = lang === 'c' && c ? 'main.c' : circuit ? 'code.py' : { assembly: 'blink.asm', c: 'main.c', micropython: 'main.py' }[Object.keys(STARTERS[kind])[0]];
      assert.equal(path, `n1/${want}`, what);
      // (a program compiled or assembled: its firmware the .hex its Build makes; built outside Silinx, #5506: none yet; a Python
      // one's: itself)
      if (outsideCompiler(kind)) assert.equal(firmware, null, what);
      else if (want.endsWith('.py')) assert.equal(firmware, path, what); else assert.match(firmware, /^n1\/build\/\w+\.hex$/, what);
      assert.ok(text.length > 100 && !/undefined|NaN|\[object/.test(text), `${what}: ${text.slice(0, 200)}`);
    }
  }
  assert.deepEqual(MCU_BOARDS.filter((b) => starterDoes(b.id) !== 'blinks its LED').map((b) => b.id), ['microbit-v2']);
});

test('#7899 the boards of one kind whose LED or clock is their own: their starter says so', () => {
  const text = (id) => starterFiles(id, 'n1').files[0].text;
  // (an Uno R4 WiFi's LED is on P102, the Minima's on P111)
  assert.deepEqual(['uno-r4-minima', 'uno-r4-wifi'].map((id) => /PODR \^= 1U << (\d+);/.exec(text(id))[1]), ['11', '2']);
  // (the Pro Mini's and the Pro Micro's at 3.3 V: 8 MHz, half the turns; the Pro Micro's LED PB0)
  assert.deepEqual(['arduino-uno', 'arduino-pro-mini', 'arduino-pro-mini-3v3', 'pro-micro', 'pro-micro-3v3'].map((id) => [/at (\d+) MHz/.exec(text(id))[1], /ldi r16, (\w+)/.exec(text(id))[1], /ldi r20, (\d+)/.exec(text(id))[1]]),
    [['16', '0x20', '21'], ['16', '0x20', '21'], ['8', '0x20', '10'], ['16', '0x01', '21'], ['8', '0x01', '10']]);
});

test('#7899 a board that is no processor board has no starter; core/processor-board.js still gives what moved', async () => {
  assert.deepEqual([starterFiles('basys2', 'n1'), starterFiles(null, 'n1')], [{ firmware: null, files: [] }, { firmware: null, files: [] }]);
  const S = await import('../core/processor-starters.js');
  for (const name of ['AVR_BLINK_HEX', 'msp430Starter', 'picoCStarter', 'starterFiles', 'stm32Starter']) assert.equal(board[name], S[name], name);
});
