// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's Properties of a bench board part: its node's interfaces edited (#6656, the bench-only design #6431),
// as the System editor's side panel did (the editor gone since, #6678): one of each kind added (+ UART, + GPIO, + SPI, + I²C, a
// Zynq's + PS UART, a networked board's + MQTT), its fields changed, one removed. Each an edit of core/bench-node.js
// editInterface (core/bench-edit.js's checks and words: a refusal in the console), edit_circuit's interface op's.
import { h } from './ui.js';
import { benchModelOf, partNodeKind, mcuBoard } from '/core/bench-doc.js';
import { partDef } from '/core/circuit-parts.js';
import { interfaceAdds } from '/core/bench-node.js';

const KIND_NAMES = { uart: 'UART', gpio: 'GPIO', spi: 'SPI', i2c: 'I²C', mqtt: 'MQTT' };
// an FPGA's interface's signals (its module's ports, or its board's pins, #6477), each its field's label
const SIGNALS = { uart: [['tx', 'TX (a pin of the board, or an output of the module)'], ['rx', 'RX (a pin of the board, or an input of the module)']],
  spi: [['sck', 'SCK (a pin of the board, or an input of the module)'], ['mosi', 'MOSI (a pin of the board, or an input)'], ['miso', 'MISO (a pin of the board, or an output)'], ['ss', 'SS (a pin of the board, or an input)']],
  i2c: [['scl', 'SCL (a pin of the board, or an input of the module)'], ['sda', 'SDA (a pin of the board, or an inout port)']] };
// the node kinds whose board part's Properties edit its interfaces (#6656): an FPGA's are its module's ports, a
// microcontroller's its board's pins and buses (core/bench-doc.js's node kinds)
const IFACE_KINDS = { fpga: 'module', mcu: 'board' };
// the Picos' buses (the RP2040's since #9095, the RP2350's)
const PICO_BUSES = [['spi', '+ SPI', 'Add one of the board\'s SPI buses, the master: SPI0 (SCK GP18, MOSI GP19, MISO GP16, SS GP17) or SPI1 (GP10, GP11, GP8, GP9)'],
  ['i2c', '+ I²C', 'Add one of the board\'s I²C buses, the master: I2C0 (SCL GP5, SDA GP4) or I2C1 (GP7, GP6)']];
// (a board's buses by their names in its row, their pins)
const NAMED_BUSES = (b) => [...Object.entries(b.spis).map(([name, s]) => ['spi', '+ SPI', `Add the board's SPI bus (${name}), the master: SCK ${s.sck}, MOSI ${s.mosi}, MISO ${s.miso}, SS ${s.ss}`]),
    ...Object.entries(b.i2cs).map(([name, s]) => ['i2c', '+ I²C', `Add the board's I²C bus (${name}), the master: SCL ${s.scl}, SDA ${s.sda}`])];
// a microcontroller board's buses, the master, by its architecture (core/bench-doc.js MCU_BOARDS' arch): [kind, label, title]
// (or of its board `b`: an STM32's pins its board's)
const BUSES = {
  esp32: [['spi', '+ SPI', 'Add one of the board\'s SPI buses, the master: SPI1 (SCK GPIO14, MOSI GPIO13, MISO GPIO12, SS GPIO15) or SPI2 (GPIO18, GPIO23, GPIO19, GPIO5)'],
    ['i2c', '+ I²C', 'Add one of the board\'s I²C buses, the master: I2C0 (SCL GPIO18, SDA GPIO19) or I2C1 (GPIO25, GPIO26)']],
  pic24: [['spi', '+ SPI', 'Add one of the board\'s SPI buses, the master: mikroBUS_A (SCK RG6, MOSI RG8, MISO RG7, SS RG9) or mikroBUS_B (RB0, RF8, RD2, RB2), where the program maps an SPI module'],
    ['i2c', '+ I²C', 'Add the board\'s I²C bus (I2C1), the master: SCL RA14, SDA RA15']],
  pic16: [['i2c', '+ I²C', 'Add the board\'s I²C bus (I2C), the master: SCL RC3, SDA RC4']],   // (#5506)
  // (an STM32's SPI1 and I2C1, #9039; an MSP430's, #7360)
  stm32: NAMED_BUSES,
  nrf52840: NAMED_BUSES,   // (a Nano 33 BLE's SPI0 and I2C0, #10124)
  msp430: [],
  rp2040: PICO_BUSES,
  rp2350: PICO_BUSES,
  avr: [['spi', '+ SPI', 'Add the board\'s SPI bus, the master: SCK D13, MOSI D11, MISO D12, SS D10'], ['i2c', '+ I²C', 'Add the board\'s I²C bus (Wire), the master: SCL A5, SDA A4']],
};

/** An interface's add as its board part's Properties and the Cable tool's menu say it (#7790): [label, title] of
 *  core/bench-node.js interfaceAdds' `a`, on the node `n` (its board's buses' pins in the title). */
export function addLabel(n, a) {
  if (a.ps) return ['+ PS UART', 'Add its processing system\'s UART: the board\'s USB serial port, for a serial terminal'];
  if (IFACE_KINDS[n.kind] === 'module') return FPGA_ADDS[a.kind];
  if (a.kind === 'gpio') return ['+ GPIO', 'Add GPIO wires: the board\'s pins and their direction'];
  if (a.kind === 'mqtt') return ['+ MQTT', 'Add its MQTT interface: its link to a broker'];
  // (the board's buses, the master: an ESP32's two of each, #5495; the Explorer 16/32's mikroBUS, #6074; an Arduino's)
  const b = mcuBoard(n.board), list = BUSES[b?.arch] ?? BUSES.avr;
  const bus = (typeof list === 'function' ? list(b) : list).find(([k]) => k === a.kind);
  return bus ? [bus[1], bus[2]] : [`+ ${KIND_NAMES[a.kind] ?? a.kind}`, ''];
}
// an FPGA's adds: its module's ports
const FPGA_ADDS = {
  uart: ['+ UART', 'Add a UART interface: its TX and RX ports'],
  gpio: ['+ GPIO', 'Add GPIO wires: their ports and direction'],
  spi: ['+ SPI', 'Add an SPI bus, the peripheral: its SCK, MOSI, MISO and SS ports'],
  i2c: ['+ I²C', 'Add an I²C bus, the peripheral: its SCL port and its SDA, an inout port'],
};

/** The interfaces' fields of the board part `p` (`d` its definition), each edit made by `edit(op)` (op: { add }, { change,
 *  fields }, { remove }, core/bench-node.js editInterface's); none for a part that is no FPGA's or microcontroller's board. */
export function interfaceFields(p, d, edit, field) {
  const kind = partNodeKind(p, d);
  if (!IFACE_KINDS[kind]) return [];
  const n = benchModelOf({ parts: [p] }, { defOf: partDef }).nodes[0];
  const btn = (label, title, onClick, cls) => { const b = h('button', { type: 'button', class: `asm-small ${cls}`, title }, label); b.addEventListener('click', onClick); return b; };
  const add = (label, title, f, cls) => btn(label, title, () => edit({ add: f }), `circ-add-iface ${cls}`);
  const out = [];
  for (const f of n.interfaces) out.push(...ifaceFields(n, f, edit, field, btn));
  // (the kinds its board takes, core/bench-node.js interfaceAdds: its Cable tool's menu's too, #7790)
  const adds = interfaceAdds(p, d).map((a) => { const [label, title] = addLabel(n, a); return add(label, title, a, `circ-add-${a.ps ? 'ps-uart' : a.kind}`); });
  return [...out, h('div', { class: 'asm-row circ-iface-adds' }, ...adds)];
}

// an interface's fields, as the System editor's (its name an FPGA's or a GPIO's; a UART's signals, baud and frame; an
// SPI bus's signals, rate and mode; an I²C bus's signals and rate; GPIO's pins and direction), and its Remove
function ifaceFields(n, f, edit, field, btn) {
  const change = (fields) => edit({ change: f.name, fields }), fpga = IFACE_KINDS[n.kind] === 'module';
  const text = (k, value, onChange) => { const i = h('input', { type: 'text', class: `circ-iface-in mono`, 'data-iface': f.name, 'data-field': k, value: value ?? '', spellcheck: 'false', 'data-no-i18n': 'true' }); i.addEventListener('change', () => onChange(i.value.trim())); return i; };
  const num = (k) => { const i = h('input', { type: 'number', class: 'circ-iface-in', 'data-iface': f.name, 'data-field': k, value: String(f[k]), min: '1' }); i.addEventListener('change', () => change({ [k]: Math.round(+i.value) })); return i; };
  const choose = (k, options) => {
    const s = h('select', { class: 'circ-iface-in', 'data-iface': f.name, 'data-field': k }, ...options.map(([v, t]) => h('option', { value: v, selected: String(f[k]) === v, 'data-no-i18n': 'true' }, t)));
    s.addEventListener('change', () => change({ [k]: k === 'mode' ? Number(s.value) : s.value }));
    return s;
  };
  const out = [h('div', { class: 'circ-iface', 'data-iface': f.name, 'data-no-i18n': 'true' }, `${f.ps ? 'PS UART' : KIND_NAMES[f.kind] ?? f.kind} ${f.name}`)];
  if (fpga || f.kind === 'gpio') out.push(field('Name', text('name', f.name, (v) => change({ name: v }))));
  if (fpga && !f.ps) for (const [k, label] of SIGNALS[f.kind] ?? []) out.push(field(label, text(k, f[k], (v) => change({ [k]: v }))));
  if (f.kind === 'uart') out.push(field('Baud', num('baud')), field('Frame', text('frame', f.frame, (v) => change({ frame: v.toUpperCase() }))));
  else if (f.kind === 'spi') out.push(field('SCK rate (Hz)', num('hz')), field('Mode', choose('mode', [0, 1, 2, 3].map((m) => [String(m), String(m)]))));
  else if (f.kind === 'i2c') out.push(field('SCL rate (Hz)', num('hz')));
  else if (f.kind === 'gpio') out.push(field('Pins', text('pins', (f.pins ?? []).join(', '), (v) => change({ pins: v.split(/[,;\s]+/).filter(Boolean) }))), field('Direction', choose('dir', [['in', 'in'], ['out', 'out']])));
  // (a microcontroller's UARTs its board's: they stay)
  if (fpga || f.kind !== 'uart') out.push(h('div', { class: 'asm-row' }, btn('Remove Interface', 'Remove the interface and its link', () => edit({ remove: f.name }), 'asm-danger circ-remove-iface')));
  return out;
}
