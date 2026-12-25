// The PIC32MX's parallel master port (#5506, packages/silinx-pic24/src/pic32/pmp.js, against DS60001128H's section 13 and the
// PIC32MX360F512L's pins). The pins are read by the test at each cycle of the peripheral bus, and by a memory and the
// package's own character LCD that know nothing of the port.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CharacterLcd } from '../packages/silinx-pic24/src/lcd.js';
import { texts, chip, put, get, CONFIG } from './pic24-pic32-lib.mjs';

const PMD = ['RE0', 'RE1', 'RE2', 'RE3', 'RE4', 'RE5', 'RE6', 'RE7', 'RG0', 'RG1', 'RF1', 'RF0', 'RD12', 'RD13', 'RD6', 'RD7'];
const PMA = ['RB15', 'RB14', 'RG9', 'RG8', 'RG7', 'RG6', 'RA10', 'RA9', 'RF5', 'RF4', 'RB13', 'RB12', 'RB11', 'RB10', 'RD11', 'RD10'];
const RD = 'RD5', WR = 'RD4';
const bus = (pic, pins) => pins.reduce((v, p, i) => v + (pic.ports.driven(p) === 1 ? 2 ** i : 0), 0);
/** A pin's levels, a letter a cycle of PBCLK (2 of SYSCLK, in each one's middle), for n cycles from an access. */
function wave(pic, n, start) {
  const out = {};
  start();
  for (let i = 0; i < n; i++) {
    pic.run(1);
    const see = { rd: pic.ports.driven(RD), wr: pic.ports.driven(WR), cs2: pic.ports.driven('RD10'), all: pic.ports.driven('RB15'), alh: pic.ports.driven('RB14'), busy: get(pic, 'PMMODE') >>> 15 & 1, irq: pic.interrupts.flag('PMP') };
    for (const [k, v] of Object.entries(see)) out[k] = (out[k] ?? '') + (v ?? '-');
    (out.data ??= []).push(pic.ports.driven('RE0') === null ? null : bus(pic, PMD.slice(0, 8)));
    pic.run(1);
  }
  return out;
}
const half = () => chip([], { config: { DEVCFG1: CONFIG.DEVCFG1 | 0x1000 } });   // PBCLK SYSCLK / 2

test('#5506 the parallel port\'s write and read, no waits: 3 cycles and 2, the strobe in the second, BUSY down in the last, the request at the end', () => {
  const pic = half();
  assert.equal(pic.clock.pb, 2);
  put(pic, 'PMMODE', 0x2200); put(pic, 'PMAEN', 0x8000); put(pic, 'PMADDR', 0x8000); put(pic, 'PMCON', 0x8393);
  assert.deepEqual([RD, WR, 'RD10', 'RE0'].map((p) => pic.ports.driven(p)), [0, 0, 0, null], 'at rest');
  const w = wave(pic, 5, () => put(pic, 'PMDIN', 0x5a));
  assert.deepEqual(w, { rd: '00000', wr: '01000', cs2: '11100', all: '-----', alh: '-----', busy: '11000', irq: '00011', data: [0x5a, 0x5a, 0x5a, null, null] });
  put(pic, 'IFS1', 0);
  PMD.slice(0, 8).forEach((p, i) => pic.ports.setInput(p, (0xc3 >> i) & 1));
  let first;
  const r = wave(pic, 4, () => { first = get(pic, 'PMDIN'); });
  assert.deepEqual([first, r.rd, r.wr, r.cs2, r.busy, r.irq], [0x5a, '0100', '0000', '1100', '1000', '0011']);
  assert.deepEqual([pic.pmp.din.value, texts(pic.cpu)], [0xc3, []]);
});

test('#5506 the waits and the multiplexed address: the manual\'s figures\' cycles, their latches, their data', () => {
  // WAITB 2, WAITM 3, WAITE 2 (a read's 1); ADRMUX: the cycles of a read and of a write, without waits and with them
  for (const [mux, plain, waits] of [[0, [2, 3], [6, 7]], [1, [5, 6], [10, 11]], [2, [8, 9], [14, 15]], [3, [5, 6], [10, 11]]]) {
    for (const [w, cycles] of [[0, plain], [0x49, waits]]) for (const k of [0, 1]) {
      const pic = half(), n = cycles[k];
      put(pic, 'PMMODE', 0x2200 | (mux === 3 ? 0x400 : 0) | w); put(pic, 'PMAEN', 0x8003); put(pic, 'PMADDR', 0x9234); put(pic, 'PMCON', 0x83b3 | (mux << 11));
      const v = wave(pic, n + 1, () => (k ? put(pic, 'PMDIN', 0xa5) : get(pic, 'PMDIN'))), what = `ADRMUX ${mux}, waits ${w}, ${k ? 'write' : 'read'}`;
      assert.deepEqual([v.cs2, v.busy, v.irq], [`${'1'.repeat(n)}0`, `${'1'.repeat(n - 1)}00`, `${'0'.repeat(n)}1`], what);
      const b = w ? 2 : 1, m = w ? 3 : 1, e = n - (mux === 0 ? 0 : (mux === 2 ? 2 : 1) * (b + 2)) - b - m;
      const strobe = `${'0'.repeat(n - e - m)}${'1'.repeat(m)}${'0'.repeat(e + 1)}`, none = '0'.repeat(n + 1);
      assert.deepEqual([v.rd, v.wr], k ? [none, strobe] : [strobe, none], what);
      const latch = (at) => `${'0'.repeat(at)}${'1'.repeat(b)}`.padEnd(n + 1, '0');
      if (mux) assert.deepEqual([v.all, v.alh], [latch(1), mux === 1 ? '-'.repeat(n + 1) : mux === 2 ? latch(b + 3) : latch(1)], what);
      // (PMCS2 is a chip select: its bit is not sent)
      if (mux) assert.deepEqual(v.data.slice(0, b + 2), Array(b + 2).fill(0x34), what);
      if (mux === 2) assert.deepEqual(v.data.slice(b + 2, 2 * b + 4), Array(b + 2).fill(0x12), what);
      assert.deepEqual(v.data.slice(n - b - m - e), [...Array(b + m + e).fill(k ? 0xa5 : null), null], what);
      assert.deepEqual(texts(pic.cpu), []);
    }
  }
});

/** A memory of 64 K on the pins: it takes a write as PMWR falls, and gives a read's data while PMRD is high. */
function memory(pic, width, cells = new Map()) {
  let wr = 0;
  const data = PMD.slice(0, width), address = () => bus(pic, PMA) & 0x7fff;
  pic.ports.onChange((pin, v) => {
    if (pin === WR) { if (wr && v === 0 && pic.ports.driven('RD10') === 0) cells.set(address(), bus(pic, data)); wr = v; }
    if (pin === RD) data.forEach((p, i) => pic.ports.setInput(p, v && pic.ports.driven('RD10') === 0 ? ((cells.get(address()) ?? 0) >> i) & 1 : null));
  });
  return cells;
}

test('#5506 the parallel port and a memory: written, read with the dummy read, 8 and 16 bits, the address up and down, the chip select kept', () => {
  for (const width of [8, 16]) {
    const pic = chip(), cells = memory(pic, width), v = [0x1234, 0xabcd, 0x0ff0, 0x8001], mask = width === 8 ? 0xff : 0xffff;
    const ready = () => { while (get(pic, 'PMMODE') & 0x8000) pic.run(1); };
    // (PMCS2 active low, the strobes high)
    put(pic, 'PMAEN', 0xffff); put(pic, 'PMMODE', 0x0a04 | (width === 16 ? 0x400 : 0)); put(pic, 'PMCON', 0x8343);
    put(pic, 'PMADDR', 0xfffe);
    for (const x of v) { ready(); put(pic, 'PMDIN', x); }
    ready(); pic.run(4);
    assert.deepEqual([[...cells], get(pic, 'PMADDR')], [[0x7ffe, 0x7fff, 0, 1].map((a, i) => [a, v[i] & mask]), 0x8002], `${width}`);
    put(pic, 'PMMODE', get(pic, 'PMMODE') & 0x7fff ^ 0x1800); put(pic, 'PMADDR', 0x8001);
    get(pic, 'PMDIN');
    const read = v.map(() => { ready(); return get(pic, 'PMDIN'); });
    assert.deepEqual(read, v.map((x) => x & mask).reverse());
    ready(); pic.run(4);
    assert.deepEqual([get(pic, 'PMADDR'), texts(pic.cpu)], [0xfffc, []]);
  }
});

test('#5506 the parallel port and the LCD, as the Explorer 16/32 has it: RS PMA0, R/W PMRD, E PMWR, mode 1', () => {
  const pic = chip(), lcd = new CharacterLcd({ now: () => pic.cpu.now * 125000, say: (t) => assert.fail(t) }), pins = pic.ports;
  pins.onChange((pin, e) => {
    if (pin !== WR || e === null) return;
    const rs = pins.driven('RB15'), reading = pins.driven(RD) === 1;
    if (reading) { const v = e ? lcd.read(rs) : 0; PMD.slice(0, 8).forEach((p, i) => pins.setInput(p, e ? (v >> i) & 1 : null)); } else if (!e) lcd.write(rs, bus(pic, PMD.slice(0, 8)));
  });
  put(pic, 'PMMODE', 0x03ff); put(pic, 'PMAEN', 1); put(pic, 'PMCON', 0x8303);
  assert.deepEqual([pins.driven(RD), pins.driven(WR), pins.driven('RB15'), pins.driven('RB14')], [1, 0, 0, null], 'at rest it reads');
  const send = (rs, v, wait) => { put(pic, 'PMADDR', rs); put(pic, 'PMDIN', v); pic.run(8 * wait); };
  pic.run(8 * 40000);
  for (const [c, us] of [[0x38, 5000], [0x38, 200], [0x38, 50], [0x0c, 50], [0x01, 2000], [0x06, 50]]) send(0, c, us);
  for (const c of 'PIC32') send(1, c.charCodeAt(0), 60);
  assert.equal(lcd.lines()[0].trimEnd(), 'PIC32');
  // (the address counter, by a read of the busy flag; the character there)
  put(pic, 'PMADDR', 0); get(pic, 'PMDIN'); pic.run(400);
  assert.equal(get(pic, 'PMDIN'), 5); pic.run(400);
  assert.deepEqual(texts(pic.cpu), []);
});

test('#5506 the parallel port\'s pins: those it is asked for alone, the ports\' again when off; an access with BUSY set ignored, said; the slave modes said', () => {
  const pic = chip(), { ports } = pic;
  put(pic, 'TRISD', 0); put(pic, 'LATD', 0x30); put(pic, 'PMMODE', 0x02ff);
  put(pic, 'PMCON', 0x8003);
  assert.deepEqual([ports.driven(RD), ports.driven(WR), ports.driven('RB15'), ports.driven('RE0')], [1, 1, null, null], 'no strobe, no address');
  put(pic, 'PMAEN', 0x4001); put(pic, 'PMADDR', 0x4001); put(pic, 'PMCON', 0x8300);
  assert.deepEqual([ports.driven(RD), ports.driven(WR), ports.driven('RB15'), ports.driven('RD11')], [1, 1, 1, 1], 'active low, PMA14 an address');
  put(pic, 'PMDIN', 0x11); put(pic, 'PMDIN', 0x22); get(pic, 'PMDIN'); pic.run(2);
  assert.deepEqual([bus(pic, PMD.slice(0, 8)), pic.pmp.din.value], [0x11, 0x11]);
  put(pic, 'PMCONCLR', 0x8000);
  assert.deepEqual([ports.driven('RE0'), ports.driven('RB15'), ports.driven(RD), get(pic, 'PMMODE')], [null, null, 1, 0x02ff]);
  pic.run(100);
  assert.deepEqual([pic.interrupts.flag('PMP'), get(pic, 'PMADDR'), get(pic, 'PMSTAT')], [0, 0x4001, 0x8f]);
  put(pic, 'PMMODE', 0x100); put(pic, 'PMCONSET', 0x8000);
  assert.deepEqual(texts(pic.cpu), ["warning: PMDIN is written with the parallel port busy (PMMODE's BUSY): ignored, the data is lost",
    "warning: the parallel port's slave modes (PMMODE's MODE 0 and 1) are not emulated: it does nothing"]);
});

test('#5506 the parallel port in Idle: with SIDL an access stops where it is and goes on after', () => {
  const pic = chip();
  put(pic, 'PMMODE', 0x223c); put(pic, 'PMCON', 0xa303); put(pic, 'PMDIN', 1);
  pic.run(8);
  pic.power('idle'); pic.run(200);
  assert.deepEqual([pic.ports.driven(WR), get(pic, 'PMMODE') >>> 15, pic.interrupts.flag('PMP')], [1, 1, 0]);
  pic.power(null); pic.run(7);
  assert.equal(pic.interrupts.flag('PMP'), 0);
  pic.run(6);
  assert.deepEqual([pic.ports.driven(WR), pic.interrupts.flag('PMP'), texts(pic.cpu)], [0, 1, []]);
});
