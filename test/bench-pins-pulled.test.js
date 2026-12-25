// Whether a processor's pin is pulled (#10653): a circuit on the bench asks it of every pin at every window, a thousand times
// for each simulated ms. The answer over every state of a pin against the definition, and what it costs, in counts, not times.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { Rp2040Node, loadRp2040 } from '../core/bench-sim-rp2040.js';
import { Msp430Node, assemble } from '../packages/silinx-msp430/src/index.js';
import { ORG, STACK, WDTCTL } from './msp430-lib.mjs';
import { normalizeCircuit } from '../core/circuit.js';
import { PARTS } from '../core/circuit-parts.js';
import { CircuitNode } from '../core/bench-sim-circuit.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/rp2040-firmware.js'); await loadRp2040(['micropython']); });

const pico = () => new Rp2040Node({ program: { name: 'main.py', data: 'pass\n' } });

test('#10653 a Pico\'s pin pulled: its pad one pull on, its output off, no UART\'s TX and no bus driving it; in every state of its registers', () => {
  const node = pico(), { gpio, sio } = node.mcu;
  let yes = 0, no = 0;
  for (const gp of [0, 1, 2, 3, 4, 5, 25]) {
    const pin = gpio[gp];
    // (SPI, UART, I²C, PWM, SIO, PIO 0, none; the output enable as the function gives it, inverted, off, on)
    for (const f of [1, 2, 3, 4, 5, 6, 0x1f]) for (const over of [0, 1, 2, 3]) for (const pulls of [0, 4, 8, 12]) for (const oe of [0, 1]) {
      pin.ctrl = f | (over << 12);
      pin.padValue = 0x72 | pulls;
      sio.gpioOutputEnable = oe ? 1 << gp : 0;
      const bus = node.busOf(gp), other = node.uartOf(gp)?.role === 'tx' || !!bus?.bus.drives(bus.role);
      const input = [node.S.InputPullUp, node.S.InputPullDown].includes(pin.value);
      assert.equal(node.pulled(`GP${gp}`), input && !other, `GP${gp}, function ${f}, override ${over}, pulls ${pulls}, output ${oe}`);
      if (input && !other) yes++; else no++;
    }
  }
  assert.ok(yes > 100 && no > 100, `${yes} pulled, ${no} not`);
  assert.equal(node.pulled('GND'), false);
});

test('#10653 a Pico\'s pins asked at every window: no pin\'s whole value worked out', () => {
  const node = pico(), pin = node.mcu.gpio[7];
  let read = 0;
  const { get } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(pin), 'value');
  Object.defineProperty(pin, 'value', { configurable: true, get() { read++; return get.call(this); } });
  for (let i = 0; i < 1000; i++) assert.equal(node.pulled('GP7'), true, 'its pull-down since the reset');
  assert.equal(read, 0);
});

// the bytes of PxDIR and PxREN of P1
const REGS = { MSP430G2553: { dir: 0x22, ren: 0x27, sel: 0x26 }, MSP430FR2433: { dir: 0x204, ren: 0x206, sel: 0x20a } };
for (const device of Object.keys(REGS)) {
  test(`#10653 an ${device}'s pin pulled: its resistor on, an input, driven by nothing; its name read once however often it is asked`, () => {
    const node = new Msp430Node({ device }), { bus, ports } = node.cpu, r = REGS[device];
    let yes = 0;
    const same = () => { for (let b = 0; b < 8; b++) for (const outside of [null, 0, 1]) {
      const pin = `P1_${b}`;
      node.setInput(pin, outside);
      const want = !!((bus.read8(r.ren) >> b) & 1) && !((bus.read8(r.dir) >> b) & 1) && outside === null && ports.driven(`P1.${b}`) === null;
      assert.equal(node.pulled(pin), want, `${pin}, ${outside} outside`);
      yes += want;
    } };
    for (const dir of [0, 0x5a, 0xff]) for (const ren of [0, 0x3c, 0xff]) for (const sel of [0, 0x66]) {
      bus.write8(r.dir, dir); bus.write8(r.ren, ren); bus.write8(r.sel, sel);
      same();
    }
    assert.ok(yes > 20, `${yes} pulled`);
    const { exec } = RegExp.prototype;
    let read = 0;
    RegExp.prototype.exec = function (...a) { read++; return exec.apply(this, a); };
    try { for (let i = 0; i < 1000; i++) node.pulled('P1_3'); } finally { RegExp.prototype.exec = exec; }
    assert.equal(read, 0);
    assert.throws(() => node.pulled('P9_9'), /has no pin P9.9/);
  });
}

// ---- the circuit sees a pull that changes in the same window as with the definition

const WINDOW = 1e6;   // (ps: the bench's with a GPIO)
// a board's pin (the Uno's D2 its place) at 1 and a logic switch at 0 on one net: 0 while the pin is only pulled
function switched(weak) {
  const q = PARTS['arduino-uno'].pins.find((x) => x.name === 'D2');
  const model = normalizeCircuit({ name: 'c', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }, { id: 'S1', type: 'logic-switch', x: 25, y: -8 }], wires: [{ id: 'a', points: [[q.dx, q.dy], [25, -8]] }] });
  const c = new CircuitNode({ model, pins: [{ name: 'p', part: 'A1', n: q.n }] });
  c.weakWhile('p', weak);
  c.setPin('p', 1);
  return c;
}
// `n` windows of run(k), one circuit asking pulled(), its twin the definition: the windows at which the pin's strength in the
// circuit changed ([k, weak]), the same in both, and its level
function seen(n, run, pulled, definition) {
  const [c, twin] = [pulled, definition].map(switched), out = [];
  let was = null;
  for (let k = 1; k <= n; k++) {
    run(k);
    for (const x of [c, twin]) x.advanceTo(k * WINDOW);
    const w = c.weak.get('p').was;
    assert.equal(w, twin.weak.get('p').was, `window ${k}`);
    assert.equal(c.value('p'), twin.value('p'), `window ${k}`);
    if (w !== was) out.push([k, was = w]);
  }
  return out;
}

test('#10653 a Pico\'s pull turned on and off, its pin an output, a UART\'s TX, its output forced on, no function: seen by the circuit in the window of the write', () => {
  const node = pico(), { mcu, S } = node, PAD = 0x4001c004 + 4 * 4, CTRL = 0x40014004 + 8 * 4, OE_SET = 0xd0000024, OE_CLR = 0xd0000028;
  const w = (a, v) => mcu.writeUint32(a, v);
  // GP4: [window, the write, whether it is pulled from then on]
  const writes = [[10, () => w(PAD, 0x52), false], [20, () => w(PAD, 0x5a), true], [30, () => w(CTRL, 5), true], [40, () => w(OE_SET, 1 << 4), false], [50, () => w(OE_CLR, 1 << 4), true],
    [60, () => w(CTRL, 2), false], [70, () => w(CTRL, 5), true], [80, () => w(PAD, 0x5e), false], [90, () => w(PAD, 0x56), true], [100, () => w(CTRL, 5 | (3 << 12)), false], [110, () => w(CTRL, 0x1f), true]];
  const definition = () => { const st = mcu.gpio[4].value; return node.uartOf(4)?.role !== 'tx' && (st === S.InputPullUp || st === S.InputPullDown); };
  const got = seen(120, (k) => { node.advanceTo(k * WINDOW); writes.find(([x]) => x === k)?.[1](); }, () => node.pulled('GP4'), definition);
  assert.deepEqual(got, [[1, true], ...writes.filter(([, , v], i) => v !== (i ? writes[i - 1][2] : true)).map(([k, , v]) => [k, v])]);
});

test('#10653 an MSP430\'s program turns P1.3\'s resistor on, makes it an output, an input, its resistor off, and is reset: the circuit sees each in its window', () => {
  const device = 'MSP430G2553', pause = (n) => `\tmov.w #${n}, R5\nd${n}: dec.w R5\n\tjnz d${n}`;
  const { bytes } = assemble(`\t.org 0x${ORG[device].toString(16)}
__start:
\tmov.w #0x5A80, &0x${WDTCTL[device].toString(16)}
\tmov.w #0x${STACK[device].toString(16)}, SP
${pause(11)}
\tbis.b #8, &0x0027
${pause(12)}
\tbis.b #8, &0x0022
${pause(13)}
\tbic.b #8, &0x0022
${pause(14)}
\tbic.b #8, &0x0027
${pause(15)}
\tbis.b #8, &0x0027
${pause(16)}
\tmov.w #0, &0x${WDTCTL[device].toString(16)}
\t.org 0xFFFE
\t.word __start
`, { x: false });
  const node = new Msp430Node({ device, image: bytes }), { bus } = node.cpu;
  const definition = () => !!(bus.read8(0x27) & 8) && !(bus.read8(0x22) & 8);
  const got = seen(2000, (k) => node.run(k * WINDOW), () => node.pulled('P1_3'), definition);
  // (each turn of the program: on, off as an output, on, off, on, off by the reset of the watchdog's password)
  assert.deepEqual(got.slice(0, 8).map(([, v]) => v), [false, true, false, true, false, true, false, true]);
  assert.ok(got.length > 12, `${got.length} changes`);
  assert.equal(node.cpu.resetCause === 'power-on', false, 'reset by its program');
});
