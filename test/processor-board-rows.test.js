// What Silinx knows of each processor board, table by table (#11096, the programming audit's phase 5): which boards have the
// fact and which have not, each gap with its reason. A board added and forgotten in one of them fails here, with the
// table's name; a gap filled is taken off its list. The list of the boards is the tests' own (test/processor-board-ids.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { PROCESSOR_BOARD_IDS as IDS } from './processor-board-ids.js';
import { MCU_BOARDS, mcuBoard, newSystem } from '../core/bench-doc.js';
import { addNode } from '../core/bench-edit.js';
import { processorNodeId } from '../core/processor-board.js';
import { placeBoard } from '../core/circuit-cables.js';
import { memorySizes } from '../core/mcu-memory.js';
import { MCU_USB, nodeSerialIds, nodeUsbIds } from '../core/bench-usb.js';
import { BOARD_SUFFIX, PROCESSOR_ORDER } from '../core/examples.js';
import { partDef } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { BOARD_ART } from '../core/circuit-boards-grid.js';
import { MCU_CHIP } from '../core/board-chip-mcu.js';
import { AVR_BOARDS } from '../core/avr-chips.js';
import { AVR_FQBN } from '../core/avr-compile.js';
import { BOARDS as GCC_BOARDS } from '../packages/silinx-avr-gcc/src/flags.js';
const { ledTip } = await import('../web/js/circuit-draw-tips.js');

const node = (board) => ({ id: 'n', kind: 'mcu', board, interfaces: [] });
/** The node's id a board placed on the bench takes. */
const placedId = (board) => placeBoard({ parts: [{ id: 'U1', type: board }] }, newSystem('s'), 'U1', { defOf: partDef, addNode, freeId: (s, want) => want }).id;
const without = (has) => IDS.filter((id) => !has(id));

test('#11096 the boards are the tests\' list, in its order', () => {
  assert.deepEqual(MCU_BOARDS.map((b) => b.id), IDS);
});

test('#11096 every processor board has its node\'s name, its memories, its part, its outline and its text', () => {
  assert.deepEqual(without((id) => processorNodeId(id) !== 'mcu'), [], 'no name for its node in a new project');
  assert.deepEqual(without((id) => !['mcu', 'fpga'].includes(placedId(id))), [], 'no name for its node when it is placed on the bench');
  // (the Pico W's and the Pico 2 W's node: the Pico's when it is placed, its own in a new project)
  assert.deepEqual(IDS.filter((id) => placedId(id) !== processorNodeId(id)).map((id) => [id, processorNodeId(id), placedId(id)]), [['pico-w', 'picow', 'pico'], ['pico2-w', 'pico2w', 'pico2']]);
  assert.deepEqual([processorNodeId('nope'), processorNodeId(undefined)], ['mcu', 'mcu']);
  assert.deepEqual(without((id) => memorySizes(node(id))?.ram.size > 0), [], 'no memories');
  // (a program in the flash, or a Python board's files)
  assert.deepEqual(without((id) => { const m = memorySizes(node(id)); return !!m.flash !== !!m.fs; }), [], 'neither its flash nor its file system, or both');
  assert.deepEqual(without((id) => partDef(id)?.board === id), [], 'no part');
  assert.deepEqual(without((id) => BOARD_ART[id]), [], 'no outline');
  assert.deepEqual(without((id) => partInfo(id)?.about), [], 'no text about it');
});

test('#11096 the boards with no USB identity, and those whose serial port is another USB device', () => {
  // (the PICDEMs are programmed by hand, through a PICkit; an Uno R4 not by Silinx yet, test/registries-agree.test.js)
  assert.deepEqual(without((id) => nodeUsbIds(node(id)).length), ['picdem2plus', 'picdem4', 'uno-r4-minima', 'uno-r4-wifi']);
  assert.deepEqual(Object.keys(MCU_USB).filter((id) => !IDS.includes(id)), [], 'an identity of no board');
  // (the Explorer 16/32's USB-UART, beside its debugger; an adapter of any kind on the others)
  assert.deepEqual(IDS.filter((id) => nodeSerialIds(node(id))).map((id) => [id, nodeSerialIds(node(id)).length]), [['explorer-1632', 1], ['explorer-1632-dspic33', 1], ['explorer-1632-pic32', 1],
    ['bluepill', 0], ['blackpill', 0], ['uno-r4-minima', 0], ['uno-r4-wifi', 0]]);
  assert.deepEqual([nodeUsbIds(node('nope')), nodeSerialIds(node('nope')), nodeSerialIds(null)], [[], null, null]);
});

test('#11096 the boards with no examples of their own: their type\'s first board\'s are theirs', () => {
  assert.deepEqual(without((id) => BOARD_SUFFIX[id]), ['arduino-uno', 'arduino-nano', 'arduino-pro-mini', 'arduino-pro-mini-3v3', 'arduino-mega', 'arduino-leonardo', 'pro-micro', 'pro-micro-3v3',
    'explorer-1632', 'explorer-1632-dspic33', 'explorer-1632-pic32', 'pico', 'pico-w', 'pico2', 'pico2-w', 'microbit-v2']);
  assert.deepEqual(Object.keys(BOARD_SUFFIX).filter((id) => !IDS.includes(id)), [], 'a suffix of no board');
  const suffixes = Object.values(BOARD_SUFFIX);
  assert.equal(new Set(suffixes).size, suffixes.length, 'a suffix of two boards');
  assert.deepEqual(suffixes.filter((s) => !PROCESSOR_ORDER.some((n) => n.endsWith(`-${s}`))), [], 'a suffix of no example');
});

test('#11096 the boards whose own LED has no name, and those whose chip is not shown on them', () => {
  assert.deepEqual(without(ledTip), ['explorer-1632', 'explorer-1632-dspic33', 'explorer-1632-pic32', 'picdem2plus', 'picdem4', 'pico-w', 'pico2-w', 'esp32-devkitc', 'esp32-c3-devkitm',
    'esp32-s3-devkitc', 'xiao-esp32c3', 'microbit-v2', 'msp-exp430g2et', 'msp-exp430fr2433']);
  // (none of them has an LED on a pin by its row, but the LaunchPads, whose LEDs have a name each: `leds`)
  assert.deepEqual(without(ledTip).filter((id) => mcuBoard(id).led && !mcuBoard(id).leds), []);
  assert.equal(ledTip('nope'), null);
  // (a tip that names the pin names the row's)
  for (const id of IDS.filter(ledTip)) { const pin = /\((P[A-D]\d+|GPIO\d+)/.exec(ledTip(id))?.[1]; if (pin) assert.equal(pin, mcuBoard(id).led, id); }
  assert.deepEqual(without((id) => MCU_CHIP[id]), ['picdem2plus', 'picdem4', 'microbit-v2']);
  assert.deepEqual(Object.keys(MCU_CHIP).filter((id) => !IDS.includes(id)), [], 'a chip on no board');
});

test('#11096 every AVR board, and no other, has its chip\'s pins, arduino-cli\'s name and Arduino\'s compiler\'s settings', () => {
  const avr = MCU_BOARDS.filter((b) => b.arch === 'avr').map((b) => b.id).sort();
  for (const [what, table] of Object.entries({ AVR_BOARDS, AVR_FQBN, GCC_BOARDS })) assert.deepEqual(Object.keys(table).sort(), avr, what);
});

test('#11096 every STM32 board says what its pins are used for, and the ESP boards which UART is their console\'s', () => {
  const stm32 = MCU_BOARDS.filter((b) => b.arch === 'stm32');
  assert.deepEqual(MCU_BOARDS.filter((b) => b.pinsUsed).map((b) => b.id), stm32.map((b) => b.id));
  for (const b of stm32) {
    const free = [...(b.pinsFirst ?? []), ...(b.pinsLast ?? [])];
    for (const p of [...free, ...Object.keys(b.pinsUsed)]) assert.ok(b.pins.includes(p), `${b.id} ${p}`);
    assert.deepEqual(free.filter((p) => b.pinsUsed[p] || p === b.led), [], `${b.id}: a pin given to a program and used`);
  }
  // (the others' the chip's own USB; the DevKitC and the DevKit V1 have a row of their own, core/reactive-py-pins.js PY_BOARDS)
  const esp = MCU_BOARDS.filter((b) => b.arch === 'esp32');
  assert.deepEqual(esp.filter((b) => !b.consolePins).map((b) => b.id), ['esp32-devkitc', 'esp32-devkit-v1', 'xiao-esp32c3', 'xiao-esp32s3', 'nano-esp32']);
  for (const b of esp) for (const n of b.consolePins ?? []) assert.ok(b.pins.includes(`GPIO${n}`), `${b.id} GPIO${n}`);
});
