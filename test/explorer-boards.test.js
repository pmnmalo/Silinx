// The Explorer 16/32 by its board's id (#5506, core/explorer-boards.js): the one table its part, its chip inside, its tips,
// its drawing and the bench's emulator read, whatever its processor module; the module loads no emulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPLORERS, EXPLORER_NC, explorerOf, explorerOfBoard } from '../core/explorer-boards.js';
import { BOARD_PARTS, EXPLORER_NC as NC_BEFORE } from '../core/circuit-boards.js';
import { MCU_CHIP } from '../core/board-chip-mcu.js';
import { MCU_BOARDS, mcuBoard } from '../core/bench-doc.js';
import { explorerBoard } from '../core/bench-emu-explorer.js';
import * as sim from '../core/bench-sim-pic24.js';
import './ui/core-hooks.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('#5506 each Explorer 16/32 is a board of its own, its chip the one its row says; another board is none', () => {
  assert.deepEqual(MCU_BOARDS.filter((b) => /^Explorer 16\/32/.test(b.name)).map((b) => b.id), Object.keys(EXPLORERS));
  for (const [id, x] of Object.entries(EXPLORERS)) {
    assert.equal(explorerOfBoard(id), x);
    assert.equal(mcuBoard(id).mcu, x.chip, id);
    assert.equal(x.mark.join(''), x.chip, `${id}: its chip's name in two lines`);
  }
  for (const id of ['pico', 'picdem4', 'basys2-100', 'toString', '', null, undefined]) assert.equal(explorerOfBoard(id), null, String(id));
  assert.equal(NC_BEFORE, EXPLORER_NC);
});

test('#5506 its part\'s holes are its module\'s pins, each a pin of its board; its parts on pins the module brings out', () => {
  for (const [id, x] of Object.entries(EXPLORERS)) {
    const part = BOARD_PARTS.find((d) => d.type === id), pins = mcuBoard(id).pins;
    assert.equal(part.title, mcuBoard(id).name);
    for (const p of part.pins.filter((q) => /^P\d+$/.test(q.name))) {
      const want = x.nc.has(p.name) ? undefined : x.pim[p.name.slice(1)];
      assert.deepEqual([p.as, p.dir], [want, want ? 'board' : 'nc'], `${id} ${p.name}`);
      if (want) assert.ok(pins.includes(want), `${id}: ${want}`);
    }
    // (every part of the board is wired to the chip drawn inside, at a point of the drawing)
    const { to, points } = MCU_CHIP[id], tied = Object.entries(to).flatMap(([pin, names]) => names.map((n) => [n, pin]));
    const at = new Map(tied);
    for (const [name, pin] of [...Object.entries(x.parts.leds), ...Object.entries(x.parts.buttons)]) assert.ok(to[pin].includes(name), `${id} ${name}`);
    assert.deepEqual([at.get('J27 CS'), at.get('LCD RS'), at.get('LCD DB7'), at.get('U10 TX')], [x.parts.eeprom.cs, x.parts.lcd.rs, x.parts.lcd.data[7], x.parts.uart.rx]);
    assert.deepEqual(Object.keys(points).filter((n) => !at.has(n)), [], `${id}: a point with no wire`);
  }
});

test('#5506 the bench\'s emulator: the board\'s LEDs and buttons by its row, its model by its node\'s engine', () => {
  for (const [id, x] of Object.entries(EXPLORERS)) {
    const b = explorerBoard({ id: 'n' }, mcuBoard(id), new Set([`n.${x.parts.buttons.S3}`]));
    assert.deepEqual([b.arch, b.leds], [mcuBoard(id).arch, x.parts.leds]);
    assert.deepEqual(b.inputs.filter((i) => i.kind === 'button').map((i) => [i.pin, i.nodePin]), Object.entries(x.parts.buttons).filter(([n]) => n !== 'S3'), 'S3 driven by a wire');
  }
  const explorer = {};
  assert.equal(explorerOf({ node: { engine: { explorer } } }), explorer);
  for (const none of [null, {}, { node: {} }, { node: { engine: {} } }]) assert.equal(explorerOf(none), null);
  assert.equal(sim.explorerOf, explorerOf);
});

test('#5506 the drawing: the module\'s chip by its name, the rest the same', async () => {
  const { explorerArt } = await import('../web/js/emulator-explorer.js');
  const { partTip } = await import('../web/js/circuit-draw-tips.js');
  const pic24 = explorerArt(EXPLORERS['explorer-1632'].mark), other = explorerArt(['ABC', '123']);
  assert.match(pic24, />PIC24FJ<[\s\S]*>1024GB610</);
  assert.equal(other.replace('>ABC<', '>PIC24FJ<').replace('>123<', '>1024GB610<'), pic24);
  for (const [id, x] of Object.entries(EXPLORERS)) assert.deepEqual([partTip(id, 'D3'), partTip(id, 'S5'), partTip(id, 'none')], [`LED D3 (${x.parts.leds.D3})`, `Button S5 (${x.parts.buttons.S5})`, null]);
  // (D10 on S5's pin: why it is lit with no program that lights it)
  for (const id of Object.keys(EXPLORERS)) assert.equal(partTip(id, 'D10'), 'LED D10 (RA7, S5\'s pin too: while the pin is an input, S5\'s pull-up shows it lit; the real one is almost dark)', id);
});

test('#5506 it loads no emulator: the pins\' tables alone', () => {
  const src = fs.readFileSync(path.join(ROOT, 'core/explorer-boards.js'), 'utf8');
  assert.deepEqual([...src.matchAll(/^import .* from '(.*)';$/gm)].map((m) => m[1]), ['../packages/silinx-pic24/src/explorer1632-pins.js']);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'core/bench-emu-explorer.js'), 'utf8'), /silinx-pic24|bench-sim-pic24/);
});
