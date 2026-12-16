// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A register map's Try it (#8654; the map: core/regmap.js): its slave run by transactions, as the generated module
// (core/regmap-hdl.js, core/regmap-axi.js) answers them, with no HDL: a bench's map has none of its own (#8645, #8219).
// Its registers shown and written: an rw or wo register the module's output (its reset at first), an ro register its
// input (its logic's value, set by the one trying it: 0 at first). Its bus transactions stepped one by one, each its bytes
// on the bus (SPI's MOSI and MISO, I²C's, AXI4-Lite's channels) and the accesses they make (core/regmap-decode.js, as
// Simulate Bench says a cable's); its outputs follow, its strobes pulsed by the transaction that wrote their register's
// last byte. The editor's Try it panel (web/js/regmap-try.js) and the MCP's try_it (server/mcp-try-regmap.js) step it
// through these functions. Isomorphic ES module, no DOM.
//
//   const r = prepareRegmapTry(map);            // { sim } or { errors }
//   let st = regmapTryReset(r.sim);
//   const { st: next, step } = regmapTryStep(r.sim, st, { op: 'write', reg: 'duty', value: 0xa5 });
//
// A transaction: { op: 'write', reg | addr, value | bytes, wstrb }, { op: 'read', reg | addr, count },
// { op: 'set', reg, value } (an ro register's input). `bytes` a burst from the register's address (SPI and I²C: the
// address incremented after each byte, as the protocol has it), `count` a read's bytes; AXI4-Lite a word at a time, its
// bytes as `wstrb` says (0b1111 by default).
import { checkRegmap, regsByAddr, hexByte } from './regmap.js';
import { regAccesses, accessText } from './regmap-decode.js';

const OPS = ['write', 'read', 'set'];
const hex = (v, n) => `0x${(v >>> 0).toString(16).padStart(2 * n, '0')}`;
const BUS_NAME = { spi: 'SPI', i2c: 'I²C', axi: 'AXI4-Lite' };

/** The map ready to be tried: { sim } or, a map in error, { errors } (its check's errors' messages). */
export function prepareRegmapTry(m) {
  const errors = checkRegmap(m).filter(d => d.severity === 'error').map(d => d.message);
  if (errors.length) return { errors };
  const regs = regsByAddr(m), at = new Map();
  if (m.bus !== 'axi') for (const r of regs) for (let k = 0; k < r.bytes; k++) at.set(r.addr + k, { r, k });
  return { sim: { m, regs, at, byName: new Map(regs.map(r => [r.name, r])) } };
}

/** The state after a reset: each written register at its reset, each ro register's input 0, no strobe. */
export function regmapTryReset(sim) {
  return { values: Object.fromEntries(sim.regs.map(r => [r.name, r.access === 'ro' ? 0 : r.reset])), strobes: [] };
}

/** The module's outputs in a state: { reg: value } of each rw and wo register, and each strobe `<reg>_wr`, 1 when pulsed. */
export function regmapTryOutputs(sim, st) {
  const out = {};
  for (const r of sim.regs) if (r.access !== 'ro') out[r.name] = st.values[r.name];
  for (const r of sim.regs) if (r.strobe) out[`${r.name}_wr`] = st.strobes.includes(r.name) ? 1 : 0;
  return out;
}

// a transaction's register (by name) or address checked: { r, addr }
function target(sim, tx) {
  if (tx.reg != null) {
    const r = sim.byName.get(String(tx.reg));
    if (!r) throw new Error(`no register '${tx.reg}' (the registers: ${sim.regs.map(x => x.name).join(', ') || 'none'})`);
    return { r, addr: r.addr };
  }
  if (sim.m.bus === 'axi') {
    if (!(Number.isInteger(tx.addr) && tx.addr >= 0 && tx.addr < 0x1000 && tx.addr % 4 === 0)) throw new Error(`the offset '${tx.addr}' is not a word's: 0x000 to 0xffc, a multiple of 4`);
    return { r: sim.regs.find(x => x.addr === tx.addr) ?? null, addr: tx.addr };
  }
  if (!(Number.isInteger(tx.addr) && tx.addr >= 0 && tx.addr <= 127)) throw new Error(`the address '${tx.addr}' is not 0 to 127`);
  return { r: sim.at.get(tx.addr)?.r ?? null, addr: tx.addr };
}

// a value checked against a width
function fits(v, w, what) {
  if (!(Number.isInteger(v) && v >= 0 && v < 2 ** w)) throw new Error(`${what}: '${v}' does not fit its ${w} bit(s)`);
  return v;
}

// byte k of a register's value, as a read gives it: its bits, zeros above them; a wo register's 0
const readByte = (r, v, k) => (r.access === 'wo' ? 0 : Math.floor(v / 2 ** (8 * k)) & 0xff & (2 ** Math.min(8, r.width - 8 * k) - 1));
// byte k of a register written with `b`: its bits put in its value
function writeByte(r, v, k, b) {
  const sh = 2 ** (8 * k), mask = 2 ** Math.min(8, r.width - 8 * k) - 1;
  return v + ((b & mask) - (Math.floor(v / sh) & mask)) * sh;
}

/**
 * One transaction `tx` stepped from the state `st`: { st, step }. The step: { op, reg, addr, bytes (written, or read),
 * value (a whole register's), bus (its text on the bus), accesses ([{ op, reg, value, partial }]), strobes (the
 * registers whose strobe it pulsed), outputs, warnings }. A wrong transaction throws its reason.
 */
export function regmapTryStep(sim, st, tx) {
  if (!tx || typeof tx !== 'object' || !OPS.includes(tx.op)) throw new Error(`a transaction is a write, a read or a set: { op: '${OPS.join("' | '")}', reg, … }`);
  const m = sim.m, values = { ...st.values }, warnings = [], strobes = [];
  if (tx.op === 'set') {
    const r = sim.byName.get(String(tx.reg));
    if (!r) throw new Error(`set: no register '${tx.reg}' (the registers: ${sim.regs.map(x => x.name).join(', ') || 'none'})`);
    if (r.access !== 'ro') throw new Error(`set: ${r.name} is ${r.access}, the program's to write: set takes an ro register, an input of the module`);
    values[r.name] = fits(tx.value, r.width, r.name);
    const next = { values, strobes };
    return { st: next, step: { op: 'set', reg: r.name, value: values[r.name], bytes: [], bus: '', accesses: [], strobes, outputs: regmapTryOutputs(sim, next), warnings } };
  }
  const { r, addr } = target(sim, tx);
  if (m.bus === 'axi') return axiStep(sim, st, tx, r, addr);
  // the bytes written, or how many read
  let bytes;
  if (tx.op === 'write') {
    if (tx.bytes != null) {
      if (!Array.isArray(tx.bytes) || !tx.bytes.length || tx.bytes.some(b => !(Number.isInteger(b) && b >= 0 && b <= 255))) throw new Error('bytes: a list of bytes, 0 to 255');
      bytes = tx.bytes;
    } else {
      if (!r) throw new Error(`write: no register at the address ${hexByte(addr)}: its bytes (bytes) are written there`);
      const v = fits(tx.value, r.width, r.name);
      bytes = Array.from({ length: r.bytes }, (_, k) => Math.floor(v / 2 ** (8 * k)) & 0xff);
    }
  } else {
    const n = tx.count ?? (r ? r.bytes : 1);
    if (!(Number.isInteger(n) && n >= 1 && n <= 128)) throw new Error(`count: '${n}' is not 1 to 128 bytes`);
    bytes = Array(n).fill(0);
  }
  // each byte at its address, the address incremented after each (7 bits)
  const seen = [];
  bytes = bytes.map((b, i) => {
    const a = (addr + i) & 0x7f, hit = sim.at.get(a);
    if (!hit) { warnings.push(`${m.name}: a ${tx.op} at the address ${hexByte(a)}, no register's${tx.op === 'read' ? ': 0x00 read' : ''}`); return tx.op === 'read' ? 0 : b; }
    const { r: x, k } = hit;
    if (tx.op === 'read') return readByte(x, values[x.name], k);
    if (x.access === 'ro') { if (!seen.includes(x.name)) warnings.push(`${m.name}: ${x.name} is read only: its byte written is not kept`); seen.push(x.name); return b; }
    values[x.name] = writeByte(x, values[x.name], k, b);
    if (x.strobe && k === x.bytes - 1 && !strobes.includes(x.name)) strobes.push(x.name);
    return b;
  });
  const bus = m.bus === 'spi' ? spiBus(tx.op, addr, bytes) : i2cBus(m, tx.op, addr, bytes);
  const accesses = regAccesses(m, bus.transfers).accesses;
  const next = { values, strobes };
  const value = r && r.addr === addr ? (tx.op === 'read' ? regValue(r, bytes) : values[r.name]) : null;
  return { st: next, step: { op: tx.op, reg: r?.name ?? null, addr, bytes, value, bus: bus.text, accesses, strobes, outputs: regmapTryOutputs(sim, next), warnings } };
}

// a register's value from a read's first bytes
const regValue = (r, bytes) => bytes.slice(0, r.bytes).reduce((v, b, k) => v + b * 2 ** (8 * k), 0);

// an SPI transaction: SS low, the command byte (R << 7 | address) and the data bytes on MOSI, a read's on MISO from the
// second byte; as core/bench-decode.js decodeSpi gives its transfers
function spiBus(op, addr, bytes) {
  const cmd = (op === 'read' ? 0x80 : 0) | addr;
  const transfers = [{ t: 0, mosi: cmd, miso: 0 }, ...bytes.map((b, i) => ({ t: i + 1, mosi: op === 'read' ? 0 : b, miso: op === 'read' ? b : 0 }))];
  const mosi = transfers.map(x => hex(x.mosi, 1)).join(' ');
  return { transfers: { spi: transfers, ss: [] },
    text: `SPI: MOSI ${mosi}${op === 'read' ? `; MISO -- ${bytes.map(b => hex(b, 1)).join(' ')}` : ''}` };
}

// an I²C transaction: a write [address+W, register, data…]; a read [address+W, register], a repeated START, [address+R,
// data…]; as core/bench-decode.js decodeI2c gives its transfers
function i2cBus(m, op, addr, bytes) {
  const aw = hex(m.address << 1, 1), ar = hex((m.address << 1) | 1, 1);
  if (op === 'write') {
    return { transfers: { i2c: [{ t: 0, addr: m.address, read: false, ack: true, data: [addr, ...bytes].map(byte => ({ byte })) }] },
      text: `I²C: START ${aw} ${hexByte(addr)} ${bytes.map(b => hex(b, 1)).join(' ')} STOP` };
  }
  return { transfers: { i2c: [{ t: 0, addr: m.address, read: false, ack: true, data: [{ byte: addr }] }, { t: 1, addr: m.address, read: true, ack: true, data: bytes.map(byte => ({ byte })) }] },
    text: `I²C: START ${aw} ${hexByte(addr)} START ${ar} ← ${bytes.map(b => hex(b, 1)).join(' ')} STOP` };
}

// an AXI4-Lite transaction: a write's address and data (its bytes as WSTRB says), a read's address and data; responses OKAY
function axiStep(sim, st, tx, r, off) {
  const m = sim.m, values = { ...st.values }, warnings = [], strobes = [];
  if (tx.bytes != null || tx.count != null) throw new Error(`${tx.bytes != null ? 'bytes' : 'count'}: an AXI4-Lite map's transactions are words (value, wstrb)`);
  const at = `0x${(m.base + off).toString(16).padStart(8, '0')}`;
  let word, bus;
  if (tx.op === 'write') {
    const wstrb = tx.wstrb ?? 0b1111;
    if (!(Number.isInteger(wstrb) && wstrb >= 0 && wstrb <= 15)) throw new Error(`wstrb: '${tx.wstrb}' is not 4 bits`);
    word = r ? fits(tx.value, r.width, r.name) : fits(tx.value, 32, 'value');
    if (!r) warnings.push(`${m.name}: a write at the offset ${hex(off, 2).replace(/^0x0/, '0x')}, no register's`);
    else if (r.access === 'ro') warnings.push(`${m.name}: ${r.name} is read only: its word written is not kept`);
    else {
      let v = values[r.name];
      for (let k = 0; 8 * k < r.width; k++) if (wstrb >> k & 1) v = writeByte(r, v, k, Math.floor(word / 2 ** (8 * k)) & 0xff);
      values[r.name] = v;
      if (r.strobe) strobes.push(r.name);
    }
    bus = `AXI4-Lite: AW ${at}; W ${hex(word, 4)} WSTRB ${wstrb.toString(2).padStart(4, '0')}; B OKAY`;
  } else {
    if (!r) warnings.push(`${m.name}: a read at the offset ${hex(off, 2).replace(/^0x0/, '0x')}, no register's: 0x00000000 read`);
    word = !r || r.access === 'wo' ? 0 : values[r.name];
    bus = `AXI4-Lite: AR ${at}; R ${hex(word, 4)} OKAY`;
  }
  const next = { values, strobes };
  // (a write whose WSTRB leaves out one of the register's bytes: partial)
  const all = r ? 2 ** Math.ceil(r.width / 8) - 1 : 0;
  const accesses = r ? [{ t: 0, op: tx.op, reg: r.name, value: word, partial: tx.op === 'write' && ((tx.wstrb ?? 15) & all) !== all }] : [];
  return { st: next, step: { op: tx.op, reg: r?.name ?? null, addr: off, bytes: [], value: r ? (tx.op === 'write' ? values[r.name] : word) : word, bus, accesses, strobes, outputs: regmapTryOutputs(sim, next), warnings } };
}

/** A step as the console says it: its accesses (write duty = 0xa5, read count → 0x0123), its bus, its strobes; a set, the
 *  input's new value. */
export function regmapTryText(sim, step) {
  const r = step.reg ? sim.byName.get(step.reg) : null;
  if (step.op === 'set') return `set ${step.reg} = ${hex(step.value, r.bytes)} (its input)`;
  const acc = step.accesses.map(a => accessText(sim.m, a)).join(', ') || `${step.op} at ${sim.m.bus === 'axi' ? 'the offset' : 'the address'} ${hexByte(step.addr)}, no register's`;
  return `${acc}; ${step.bus}${step.strobes.length ? `; ${step.strobes.map(s => `${s}_wr`).join(', ')} pulsed` : ''}`;
}

/** The bus's name, as the panel says it. */
export const regmapBusName = m => BUS_NAME[m.bus] ?? m.bus;
