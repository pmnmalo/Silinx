// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// When a bitstream was made (#7538, core/bit-time.js): the Silinx toolchain's .bit header carries its writers' fixed date
// (packages/silinx-fpga's writeBit, writeBit6), its file's time said instead, in local time as bitgen writes it; an ISE
// bitstream's header (its own date) as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bitMadeTime, FIXED_BIT_TIME } from '../core/bit-time.js';
import fs from 'node:fs';

const local = (d) => { const two = (n) => String(n).padStart(2, '0'); return { date: `${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())}`, time: `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}` }; };

test('#7538 the writers\' fixed header date is FIXED_BIT_TIME: the Spartan-3E\'s and the Spartan-6\'s writeBit\'s default', () => {
  for (const f of ['packages/silinx-fpga/src/fpga/bitstream.js', 'packages/silinx-fpga/src/fpga/s6/bitstream.js']) {
    assert.ok(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').includes(`date = '${FIXED_BIT_TIME.date}', time = '${FIXED_BIT_TIME.time}'`), f);
  }
});

test('#7538 bitMadeTime: the fixed header\'s, its file\'s time (an ISO string or a Date), local; another header\'s as it is; none, as it is', () => {
  const at = new Date(2026, 11, 6, 9, 5, 7);
  assert.deepEqual(bitMadeTime(FIXED_BIT_TIME, at.toISOString()), { date: '2026/12/06', time: '09:05:07' });
  assert.deepEqual(bitMadeTime({ ...FIXED_BIT_TIME, part: '3s250ecp132' }, at), local(at));
  // (ISE's header: its own date, the file's time not taken)
  assert.deepEqual(bitMadeTime({ date: '2025/10/01', time: '10:11:20' }, at), { date: '2025/10/01', time: '10:11:20' });
  // (no time known, or not a time: the header's; no header: empty)
  assert.deepEqual([bitMadeTime(FIXED_BIT_TIME), bitMadeTime(FIXED_BIT_TIME, 'never'), bitMadeTime(null, at)], [FIXED_BIT_TIME, FIXED_BIT_TIME, { date: '', time: '' }]);
});
