// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What an AVR node's program uses that its engine leaves out, said once a run (#5499; the node: core/bench-sim-avr.js, its
// notes AVR_FIDELITY): the SPI and the TWI as a peripheral, the analog comparator, timer 2's own crystal, an ATmega2560's external memory. Its registers'
// writes watched after avr8js's own hooks, set again by a watchdog's reset (the node's build()).
//
// Isomorphic ES module, no DOM.

const XMCRA = 0x74, SRE = 0x80;   // (a chip with an external memory interface, #10121)
const SPCR = 0x4c, ACSR = 0x50, ADCSRB = 0x7b, ASSR = 0xb6, TWAR = 0xba, TWCR = 0xbc;   // (their data addresses)
const SPE = 0x40, MSTR = 0x10, TWEN = 0x04, TWEA = 0x40, ACBG = 0x40, ACIE = 0x08, ACIC = 0x04, ACME = 0x40, AS2 = 0x20;

/** The registers of `node` (an AvrNode) watched: a use of what its engine leaves out a warning of its log, once. */
export function watchOmitted(node) {
  const { cpu } = node, said = node.omitsSaid ??= new Set();
  const say = (key, text) => { if (said.has(key)) return; said.add(key); node.log.push({ kind: 'warning', time: node.time, text }); };
  // (a register's write, before it is stored: seen(value), then its own hook as before)
  const onWrite = (addr, seen) => {
    const own = cpu.writeHooks[addr];
    cpu.writeHooks[addr] = (value, old, a, mask) => { seen(value); return own?.(value, old, a, mask); };
  };
  onWrite(SPCR, v => { if (v & SPE && !(v & MSTR)) say('spi', 'the SPI as a peripheral (SPCR\'s MSTR 0) is not simulated: it answers no master'); });
  // (Arduino's Wire.begin() sets TWEA for a master too: a peripheral has an address of its own, TWAR's)
  let own = 0;
  const twi = v => { if (own && (v & (TWEN | TWEA)) === (TWEN | TWEA)) say('twi', 'the TWI (I²C) as a peripheral (its address in TWAR) is not simulated: it answers no master'); };
  onWrite(TWAR, v => { own = v >> 1; twi(cpu.data[TWCR]); });
  onWrite(TWCR, twi);
  // (ACSR read twice with no write between: its ACO polled; once, then written: a program that turns the comparator off)
  const comparator = () => say('comparator', 'the analog comparator is not simulated: its output (ACSR\'s ACO) stays 0, with no interrupt');
  let reads = 0;
  onWrite(ACSR, v => { reads = 0; if (v & (ACBG | ACIE | ACIC)) comparator(); });
  cpu.readHooks[ACSR] = () => { if (++reads === 2) comparator(); return cpu.data[ACSR]; };
  onWrite(ADCSRB, v => { if (v & ACME) comparator(); });
  if (node.chip.xmem) onWrite(XMCRA, v => { if (v & SRE) say('xmem', 'the external memory interface (XMCRA\'s SRE) is not simulated: its addresses past the RAM hold nothing'); });
  if (node.chip.asyncTimer !== null) onWrite(ASSR, v => { if (v & AS2) say('timer2', 'timer 2\'s own crystal (ASSR\'s AS2) is not simulated: the timer goes on with the CPU\'s clock'); });
}
