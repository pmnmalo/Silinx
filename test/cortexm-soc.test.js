// A part's time, pins and node whichever its maker (#10124; packages/silinx-cortexm/src/soc.js, soc-node.js, moved from
// the STM32's): a part made of the base class alone, with a peripheral that toggles a pin at a known period, checked for
// its peripherals' ticks, its pins' levels (the part's drive, the outside's, a pull), the short circuit and the echo, and
// the node's run. The STM32's own tests (test/stm32-*.test.js) check that it runs as before the move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Soc } from '../packages/silinx-cortexm/src/soc.js';
import { SocNode } from '../packages/silinx-cortexm/src/soc-node.js';
import { Mcu } from '../packages/silinx-cortexm/src/mcu.js';
import { Stm32, Stm32Node } from '../packages/silinx-cortexm/src/index.js';

const PS = 100e3;   // a 10 MHz core: 100 ns a cycle
const PART = { name: 'a part', core: 'cortex-m4', hz: 10e6, maxHz: 10e6, flash: 1024, sram: 1024, irqs: 4 };

// a pin toggled every `period` cycles
class Toggler {
  constructor(soc, pin, period) { Object.assign(this, { soc, pin, period, left: period, v: 0 }); }
  tick(cycles, t0) {
    for (let done = 0; cycles - done >= this.left;) {
      done += this.left;
      this.left = this.period;
      this.v ^= 1;
      this.soc.eventTime = t0 + done * PS;
      this.soc.pinChanged(this.pin, this.v, null);
      if (cycles - done < this.left) { this.left -= cycles - done; return; }
    }
    if (this.left > cycles) this.left -= cycles;
  }
  next() { return this.left; }
}

class Part extends Soc {
  constructor(period = 0) {
    super(new Mcu(PART));
    this.psPerCycle = PS;
    if (period) this.peripherals.push(new Toggler(this, 'P1', period));
    this.cpu.tickers.push(this);
    this.cpu.clock = () => this.time;
  }
  load(image) { for (const s of image.segments) this.bus.load(s.address, s.bytes); this.cpu.reset(); }
}

// SP 0x20000400, the reset at 0x40; there `b .`
const bytes = new Uint8Array(0x42);
bytes.set([0x00, 0x04, 0x00, 0x20, 0x41, 0x00, 0x00, 0x00]);
bytes.set([0xfe, 0xe7], 0x40);
const LOOP = { segments: [{ address: 0x08000000, bytes }] };

test('#10124 a part\'s time and its peripherals\' events: a pin toggled every 50 cycles of 100 ns', () => {
  const node = new SocNode(new Part(50), { image: LOOP, pins: ['P1'] });
  const { outputs, t } = node.run(22e6);
  assert.deepEqual(outputs, [
    { pin: 'P1', t: 5e6, value: 1 }, { pin: 'P1', t: 10e6, value: 0 },
    { pin: 'P1', t: 15e6, value: 1 }, { pin: 'P1', t: 20e6, value: 0 },
  ]);
  assert.ok(t >= 22e6 && t < 22.5e6, `${t} ps`);
  assert.deepEqual(node.pins, ['P1']);
  assert.deepEqual(node.messages(), []);
});

test('#10124 a pin\'s level: the part\'s drive, else the outside\'s, else its pull, else floating; a short circuit said once, an open drain\'s not', () => {
  const soc = new Part();
  const levels = [];
  soc.onLevel((pin, level) => levels.push([pin, level]));
  assert.equal(soc.pinLevel('P2'), null);
  soc.pinChanged('P2', null, 1);
  assert.equal(soc.pinLevel('P2'), 1);
  soc.setInput('P2', 0);
  assert.equal(soc.pinLevel('P2'), 0);
  soc.pinChanged('P2', 1, null, true);     // (open drain: no short)
  assert.deepEqual(soc.cpu.log, []);
  soc.pinChanged('P2', null, null);
  soc.pinChanged('P2', 1, null);
  soc.setInput('P2', 0);
  assert.equal(soc.pinLevel('P2'), 1);
  assert.deepEqual(levels, [['P2', 1], ['P2', 0], ['P2', 1], ['P2', 0], ['P2', 1]]);
  assert.deepEqual(soc.cpu.log.map((l) => l.message), ['P2 driven to 1 by the part and to 0 from outside: a short circuit on the board']);
  soc.setAnalog('P2', 2.5);
  assert.equal(soc.pin('P2').analog, 2.5);
  soc.setAnalog('P2', null);
  assert.equal(soc.pin('P2').analog, null);
});

test('#10124 the node: the part\'s own drive heard back is no short circuit, a level it has not driven for 50 us is one', () => {
  const echo = new SocNode(new Part(50), { image: LOOP, pins: ['P1'] });
  echo.run(12e6, [{ pin: 'P1', t: 11e6, value: 1 }]);   // (driven to 0 at 10 us; its 1 of 5 us comes back)
  assert.deepEqual(echo.messages(), []);
  const real = new SocNode(new Part(1000), { image: LOOP, pins: ['P1'] });
  real.run(180e6, [{ pin: 'P1', t: 170e6, value: 0 }]);   // (driven to 1 since 100 us, never to 0 before)
  assert.deepEqual(real.messages().map((m) => [m.kind, m.text]), [['warning', 'P1 driven to 1 by the part and to 0 from outside: a short circuit on the board']]);
});

test('#10295 a pin on a circuit, pulled up, its level heard back, then driven to 0: no short said by the part, its circuit\'s to say; any other pin\'s, said', () => {
  const said = (circuit) => {
    const node = new SocNode(new Part(50), { image: LOOP, pins: ['P2', 'P3'], circuit });
    for (const p of ['P2', 'P3']) {
      node.soc.pinChanged(p, null, 1);
      node.setInput(p, 1);
      node.soc.pinChanged(p, 0, null);
    }
    assert.deepEqual([node.value('P2'), node.value('P3')], [0, 0]);
    return node.messages().map((m) => m.text);
  };
  const short = (p) => `${p} driven to 0 by the part and to 1 from outside: a short circuit on the board`;
  assert.deepEqual([said(['P2']), said([])], [[short('P3')], [short('P2'), short('P3')]]);
});

test('#10124 the STM32 and its node are this part and this node', () => {
  const node = new Stm32Node({ part: 'stm32f401re', image: { segments: [] } });
  assert.ok(node instanceof SocNode);
  assert.ok(node.soc instanceof Soc && node.soc instanceof Stm32);
  assert.equal(node.pins.length, 51);
});
