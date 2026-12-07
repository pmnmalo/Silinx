// The microcontroller chips' index (#7662, core/mcu-chip-index.js): before their pins' tables are loaded, a chip's
// description is its index's (its title, its board, no pins: `loading`), its node its board's already (the bench's reader,
// partNodeKind); loaded when first used (a chip drawn, listed: loadMcuChips), then its tables'. Its own process: nothing
// here imports core/mcu-chips.js first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MCU_CHIP_TYPES, mcuChipPart, loadMcuChips } from '../core/mcu-chip-index.js';
import { partDef } from '../core/circuit-parts.js';
import { benchPartDef, partNodeKind } from '../core/system-doc.js';

test('#7662 a microcontroller chip before and after its tables load', async () => {
  const d = partDef('chip:atmega328p-pdip28');
  assert.deepEqual([d.title, d.board, d.kind, d.pins.length, d.loading], ['ATMEGA328P PDIP28', 'arduino-uno', 'chip', 0, true]);
  assert.deepEqual(benchPartDef('chip:rp2040-qfn56'), { kind: 'chip', board: 'pico' });
  assert.equal(partNodeKind({ type: 'chip:atmega328p-pdip28' }, d), 'mcu');
  assert.equal(mcuChipPart('chip:xc3s250e-cp132'), null);
  await loadMcuChips();
  const full = partDef('chip:atmega328p-pdip28');
  assert.deepEqual([full.pins.length, full.loading, full.maker], [28, undefined, 'MICROCHIP']);
  assert.deepEqual(MCU_CHIP_TYPES.map((t) => partDef(t).pins.length), [28, 56, 20]);
});
