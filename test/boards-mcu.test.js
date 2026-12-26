// The processor boards' table in a module of its own (#5496, core/boards-mcu.js): core/bench-doc.js still gives the same
// names; each board's row complete, its buses' pins its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as boards from '../core/boards-mcu.js';
import * as doc from '../core/bench-doc.js';
import * as firmware from '../core/rp2040-firmware.js';

test('#5496 the processor boards moved: core/bench-doc.js gives the same functions and the same table', () => {
  const { RP2040_RUNTIMES, RUNTIME_NAMES, boardWithChip, chipOnBoard, pickitOf, ...table } = boards;   // (the last three its own, #5506, #11044)
  assert.deepEqual(Object.keys(table).sort(), ['MCU_BOARDS', 'boardKind', 'mcuBoard', 'mcuType']);
  for (const [name, v] of Object.entries(table)) assert.equal(doc[name], v, name);
  // (the Pico's firmwares' names, beside the table: the firmware's module gives the same ones, and the table's Picos have them)
  assert.deepEqual([firmware.RP2040_RUNTIMES, firmware.RUNTIME_NAMES], [RP2040_RUNTIMES, RUNTIME_NAMES]);
  assert.deepEqual(Object.keys(RUNTIME_NAMES), RP2040_RUNTIMES);
  for (const b of boards.MCU_BOARDS) assert.ok((b.runtimes ?? []).every((r) => RUNTIME_NAMES[r]), b.id);
  assert.equal(boards.mcuBoard('nope'), null);
  assert.deepEqual([boards.boardKind(null), boards.mcuType(null)], [null, null]);
  assert.deepEqual([boards.boardKind(boards.mcuBoard('pico2')), boards.mcuType(boards.mcuBoard('pico2'))], ['rp2350', 'rp2040']);
});

test('#5506 a board\'s name with its chip, said once where the name ends with it; what programs a board loaded by hand', () => {
  // (a build's line: the chip, then its board; the chip once, #11044)
  assert.deepEqual(['explorer-1632', 'explorer-1632-dspic33'].map((id) => boards.chipOnBoard(boards.mcuBoard(id))), ['PIC24FJ1024GB610 (Explorer 16/32)', 'Explorer 16/32 (dsPIC33EP512MU810)']);
  const said = (id) => boards.boardWithChip(boards.mcuBoard(id));
  assert.deepEqual(['explorer-1632', 'explorer-1632-dspic33', 'explorer-1632-pic32', 'esp32c3-supermini'].map(said), ['Explorer 16/32 (PIC24FJ1024GB610)', 'Explorer 16/32 (dsPIC33EP512MU810)', 'Explorer 16/32 (PIC32MX360F512L)', 'ESP32-C3 SuperMini (ESP32-C3)']);
  assert.deepEqual(['explorer-1632-dspic33', 'explorer-1632-pic32', 'picdem4'].map((id) => boards.pickitOf(boards.mcuBoard(id))), ['the board\'s own debugger (PKOB4)', 'the board\'s own debugger (PKOB4)', 'a PICkit on the board\'s ICD connector']);
});

test('#5496 each processor board: its pins once each, its level, its clock, and every bus on its own pins', () => {
  assert.equal(new Set(boards.MCU_BOARDS.map((b) => b.id)).size, boards.MCU_BOARDS.length);
  for (const b of boards.MCU_BOARDS) {
    assert.equal(new Set(b.pins).size, b.pins.length, `${b.id}: a pin twice`);
    assert.ok([3.3, 5].includes(b.vio) && b.clockHz > 0 && b.name && b.mcu && b.langs.length && b.firmwares.length, b.id);
    for (const bus of ['uarts', 'spis', 'i2cs']) for (const [name, pins] of Object.entries(b[bus])) {
      for (const [role, pin] of Object.entries(pins)) assert.ok((b.usbOnly?.includes(name) ? b.onBoard : b.pins).includes(pin), `${b.id} ${name} ${role} ${pin}`);   // (an Uno R4 WiFi's SCI9, its USB's, on no header)
      assert.equal(new Set(Object.values(pins)).size, Object.keys(pins).length, `${b.id} ${name}`);
    }
    for (const pin of [...(b.inputOnly ?? []), ...(b.led ? [b.led] : []), ...Object.values(b.leds ?? {}).map(([p]) => p)]) assert.ok(b.pins.includes(pin) || b.onBoard?.includes(pin), `${b.id} ${pin}`);
    assert.ok((b.onBoard ?? []).every((p) => !b.pins.includes(p)), `${b.id}: a pin on a header and on none`);   // (the Uno R4's TX and RX LEDs', #10124)
    if (b.usbUart) assert.ok(b.uarts[b.usbUart], b.id);
  }
});
