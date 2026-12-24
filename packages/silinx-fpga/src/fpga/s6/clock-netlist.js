// Silinx toolchain - the clocks of a Spartan-6 netlist (Yosys's, before Map) as the device's sites take them (#9905): an
// inverter on a clock as the inversion each site has on its own clock pin, and what reads a clock as data (a LUT, an
// output) on the clock before its global buffer: of the 16 global clock lines only 0 to 7 have a switch to a LUT's inputs,
// and the Nexys3's clock pad (V10) is line 12's.
//
//   lowerClocksS6(text) -> the netlist's text so (the same text when there is nothing to change)
import { paramInt } from '../netlist.js';

const topModule = j => Object.values(j.modules).find(m => m.attributes?.top) ?? Object.values(j.modules)[0];
const STORAGE = /^(FD\w*?|LD\w*?)(_1)?$/;
// a RAM's or shift register's clock pins that its site inverts (the slice's CLKINV, the block RAM's CLKAINV, CLKBINV…)
const memClock = (type, pin) => (/^RAM(32X1|64X1|128X1)[SD]$|^RAM256X1S$|^RAM(32|64)M$/.test(type) ? pin === 'WCLK'
  : /^SRL(C?16E?|C32E)$/.test(type) ? pin === 'CLK'
    : type === 'RAMB16BWER' ? pin === 'CLKA' || pin === 'CLKB'
      : type === 'RAMB8BWER' && (pin === 'CLKAWRCLK' || pin === 'CLKBRDCLK'));
const storageClock = (type, pin) => STORAGE.test(type) && pin === (type[0] === 'L' ? 'G' : 'C');
// the clock pins of the other cells: they stay on the global buffer
const otherClock = (type, pin) => /^(BUFG\w*|BUFH|BUFIO2\w*|DCM\w*|PLL\w*)$/.test(type) || /^(C[01]?|CLK\w*|\w*CLK)$/.test(pin);

const isInput = (c, pin) => c.port_directions?.[pin] === 'input';
const readers = (mod, bit) => Object.values(mod.cells).flatMap(c => Object.entries(c.connections || {}).filter(([p, b]) => isInput(c, p) && b.includes(bit)).map(([pin, bits]) => ({ c, pin, bits })));

// the inverters on clock pins: each reads the inverter's input at its other edge; an inverter nothing else reads left out
function foldInverters(mod, ports) {
  let n = 0;
  for (const [name, inv] of Object.entries(mod.cells)) {
    if (inv.type !== 'INV') continue;
    const src = inv.connections.I?.[0], out = inv.connections.O?.[0];
    if (typeof src !== 'number' || typeof out !== 'number') continue;
    const all = readers(mod, out), clocks = all.filter(r => r.bits.length === 1 && (memClock(r.c.type, r.pin) || storageClock(r.c.type, r.pin)));
    for (const { c, pin } of clocks) {
      c.connections[pin] = [src];
      if (storageClock(c.type, pin)) { const [, base, neg] = STORAGE.exec(c.type); c.type = neg ? base : `${base}_1`; } else {
        const p = `IS_${pin}_INVERTED`;
        c.parameters = { ...c.parameters, [p]: String((paramInt(c.parameters?.[p], 0) & 1) ^ 1) };
      }
      n++;
    }
    if (clocks.length && clocks.length === all.length && !ports.has(out)) delete mod.cells[name];
  }
  return n;
}

// what reads a clock as data, from the pad's input buffer: a global buffer that an input buffer drives
function dataBeforeBuffer(mod) {
  let n = 0;
  const padNets = new Set(Object.values(mod.cells).filter(c => /^IBUFG?$/.test(c.type)).map(c => c.connections.O?.[0]));
  for (const b of Object.values(mod.cells)) {
    if (b.type !== 'BUFG') continue;
    const src = b.connections.I?.[0], out = b.connections.O?.[0];
    if (typeof out !== 'number' || !padNets.has(src)) continue;
    for (const { c, pin, bits } of readers(mod, out)) {
      if (memClock(c.type, pin) || storageClock(c.type, pin) || otherClock(c.type, pin)) continue;
      c.connections[pin] = bits.map(x => (x === out ? src : x));
      n++;
    }
  }
  return n;
}

/** The text of Yosys's netlist with its clocks as the Spartan-6's sites take them. */
export function lowerClocksS6(text) {
  const j = JSON.parse(text), mod = topModule(j);
  if (!mod?.cells) return text;
  const ports = new Set(Object.values(mod.ports || {}).flatMap(p => p.bits));
  return foldInverters(mod, ports) + dataBeforeBuffer(mod) ? JSON.stringify(j) : text;
}
