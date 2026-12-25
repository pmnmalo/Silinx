// Silinx - a System's nodes matched to the boards connected to the computer by their USB id (#5489's part 2, roadmap
// #5479's phase 2, docs/SPECIFICATION.md): each FPGA and microcontroller node's USB ids (its board's: an FPGA board's on-board
// programmer's, fpgaUsbIds; an Arduino's USB serial chips; the Explorer 16/32's
// on-board debugger, Microchip's), or the node's own (`usb`: { vendor, product, serial }, its board's serial number told
// apart from another of the same kind), matched to the devices the computer sees (server/usb-devices.js). A node with no
// board, and a board that could be one of two nodes or two boards that could be one node, are said, their exact messages
// the console's and the MCP's. The plan's order (core/bench-plan.js): the FPGA nodes first, then the microcontrollers.
//
//   const m = matchBoards(sys, devices);   // devices: [{ vendor: '2341', product: '0043', serial, name, port }]
//   m.nodes: [{ id, device, message, candidates, stale }]; boardLines(m, devices)
//
// Isomorphic ES module, no DOM.
import { mcuBoard } from './bench-doc.js';
import { nodeBoard } from './bench-fpga-project.js';
import { usbOf, usbTarget } from './usb-program.js';
import { bitstreamExtOf } from '../packages/silinx-fpga/src/parts.js';
import { usbIdText } from './usb-id.js';

const hex4 = v => Number(v).toString(16).padStart(4, '0');

/** The microcontroller boards' USB ids: { vendor, product } (product null: any of the vendor's), as their makers give
 *  them. The Uno's ATmega16U2 (Arduino's two vendor ids) and the CH340 of its clones; the Nano's FT232RL and CH340; the
 *  Explorer 16/32's PKOB4 debugger, a Microchip device; an STM32 board's ST-Link; an MSP430 LaunchPad's eZ-FET (TI's
 *  vendor id, its MSP Debug Interface). */
export const MCU_USB = {
  'arduino-uno': [{ vendor: '2341', product: '0043' }, { vendor: '2341', product: '0001' }, { vendor: '2341', product: '0243' }, { vendor: '2a03', product: '0043' }, { vendor: '1a86', product: '7523' }],
  'arduino-nano': [{ vendor: '0403', product: '6001' }, { vendor: '1a86', product: '7523' }],
  // (#10121: no USB of its own: the adapter's on its serial header, an FT232R (SparkFun's FTDI Basic) or a CH340)
  'arduino-pro-mini': [{ vendor: '0403', product: '6001' }, { vendor: '1a86', product: '7523' }],
  'arduino-pro-mini-3v3': [{ vendor: '0403', product: '6001' }, { vendor: '1a86', product: '7523' }],
  // (#10121: the Mega's ATmega16U2 and the CH340 of its clones; the ids Arduino's own boards.txt gives it)
  'arduino-mega': [{ vendor: '2341', product: '0010' }, { vendor: '2341', product: '0042' }, { vendor: '2a03', product: '0010' }, { vendor: '2a03', product: '0042' }, { vendor: '2341', product: '0210' }, { vendor: '2341', product: '0242' }, { vendor: '1a86', product: '7523' }],
  // (#10121: the Leonardo's own USB, its bootloader's and its sketch's, Arduino's boards.txt's)
  'arduino-leonardo': [{ vendor: '2341', product: '0036' }, { vendor: '2341', product: '8036' }, { vendor: '2a03', product: '0036' }, { vendor: '2a03', product: '8036' }],
  // (#10121: the Pro Micro's own USB, its bootloader's and its sketch's, SparkFun's pin data sheet's; its sketch's built as a Leonardo's)
  'pro-micro': [{ vendor: '1b4f', product: '9205' }, { vendor: '1b4f', product: '9206' }, { vendor: '2341', product: '8036' }],
  // (#10430: the one at 3.3 V, SparkFun's own boards.txt's)
  'pro-micro-3v3': [{ vendor: '1b4f', product: '9203' }, { vendor: '1b4f', product: '9204' }, { vendor: '2341', product: '8036' }],
  // (#8492: its PKOB4, any Microchip product but the MCP2221A's 00dd, the board's USB-UART, which is not its debugger)
  'explorer-1632': [{ vendor: '04d8', product: null, not: ['00dd'] }],
  'explorer-1632-dspic33': [{ vendor: '04d8', product: null, not: ['00dd'] }],
  'explorer-1632-pic32': [{ vendor: '04d8', product: null, not: ['00dd'] }],
  // (#6647: the Nucleo's ST-Link/V2-1, with or without its mass storage; the Blue Pill's ST-Link V2 dongle, its programmer)
  'nucleo-f401re': [{ vendor: '0483', product: '374b' }, { vendor: '0483', product: '3752' }],
  'nucleo-f446re': [{ vendor: '0483', product: '374b' }, { vendor: '0483', product: '3752' }],   // (#10122: its ST-Link the F401RE's)
  bluepill: [{ vendor: '0483', product: '3748' }],
  blackpill: [{ vendor: '0483', product: '3748' }],   // (#10122: its ST-Link V2 dongle too)
  // (#6648: the eZ-FET's MSP Debug Interface, both LaunchPads')
  'msp-exp430g2et': [{ vendor: '2047', product: '0013' }],
  'msp-exp430fr2433': [{ vendor: '2047', product: '0013' }],
  // (#8945: MicroPython's USB serial port on the RP2040 and the RP2350; the ESP32 DevKits' USB-UART bridges, Silicon Labs'
  // CP210x and WCH's CH340 and CH9102, and the S3's and the C3's own USB, MicroPython's and the chip's USB serial / JTAG)
  pico: [{ vendor: '2e8a', product: '0005' }],
  'pico-w': [{ vendor: '2e8a', product: '0005' }],
  pico2: [{ vendor: '2e8a', product: '0005' }],
  'pico2-w': [{ vendor: '2e8a', product: '0005' }],
  'esp32-devkitc': [{ vendor: '10c4', product: 'ea60' }, { vendor: '1a86', product: '7523' }, { vendor: '1a86', product: '55d4' }],
  'esp32-devkit-v1': [{ vendor: '10c4', product: 'ea60' }],   // (#10123: its CP2102)
  'esp32-c3-devkitm': [{ vendor: '10c4', product: 'ea60' }, { vendor: '303a', product: '1001' }],
  'esp32-s3-devkitc': [{ vendor: '10c4', product: 'ea60' }, { vendor: '303a', product: '4001' }, { vendor: '303a', product: '1001' }],
  // (#10123: no USB-UART chip: the C3's own USB serial / JTAG)
  'xiao-esp32c3': [{ vendor: '303a', product: '1001' }],
  'esp32c3-supermini': [{ vendor: '303a', product: '1001' }],
  'nano-esp32': [{ vendor: '2341', product: '056b' }, { vendor: '2341', product: '0070' }],   // (#10123: MicroPython's, Arduino's own)
  'xiao-esp32s3': [{ vendor: '303a', product: '4001' }, { vendor: '303a', product: '1001' }],   // (MicroPython's own USB port, the S3's serial / JTAG)
  'd1-mini': [{ vendor: '1a86', product: '7523' }],   // (#10123: its CH340)
  'nodemcu-v1': [{ vendor: '10c4', product: 'ea60' }],   // (#10123: its CP2102)
  // (#8486: its DAPLink, the id the Micro:bit Educational Foundation's own library asks WebUSB for)
  'microbit-v2': [{ vendor: '0d28', product: '0204' }],
  'nano-33-ble': [{ vendor: '2341', product: '025a' }, { vendor: '2341', product: '805a' }],   // (#10124: MicroPython's, Arduino's own)
};

// (#8486: the Raspberry Pi boards' chips waiting in BOOTSEL, by Raspberry Pi's list of its USB product ids: no board of a
// device, since Silinx writes none there, #9231; said beside `no board connected for it`)
const BOOTSEL_USB = { pico: '0003', 'pico-w': '0003', pico2: '000f', 'pico2-w': '000f' };
const bootsel = (node, devices) => {
  const waits = devices.filter(d => d.vendor === '2e8a' && d.product === BOOTSEL_USB[node.board]);
  return waits.length ? `; in BOOTSEL mode: ${waits.map(deviceText).join('; ')}: copy a .uf2 to its drive, or plug it in again without BOOTSEL held to run what it has` : '';
};

// (#9395: the boards whose serial port is not on the USB device they are programmed through: the Explorer 16/32's USB-UART,
// its MCP2221A, beside its PKOB4; the Blue Pill's and the Black Pill's ST-Link V2 dongle has none, their UART through an adapter of any kind)
const MCU_SERIAL_USB = { 'explorer-1632': [{ vendor: '04d8', product: '00dd' }], 'explorer-1632-dspic33': [{ vendor: '04d8', product: '00dd' }], 'explorer-1632-pic32': [{ vendor: '04d8', product: '00dd' }], bluepill: [], blackpill: [], 'uno-r4-minima': [], 'uno-r4-wifi': [] };
/** The USB ids of the node's serial port when it is a USB device of its own, not the one its board is programmed through
 *  ([{ vendor, product }]; [] when it is an adapter, any), or null: its board's own USB device has it. */
export const nodeSerialIds = node => (Object.hasOwn(MCU_SERIAL_USB, node?.board ?? '') ? MCU_SERIAL_USB[node.board] : null);

// (an FPGA board's on-board programmer whose USB the browser does not drive, by its tools' cable, #8485: an embedded
// Xilinx Platform Cable (xc3sprog's xpc: Xilinx's vendor id, its product before and after its firmware), an FT2232 (the
// EDGE Spartan 6's, the Papilio One's), an Intel board's USB-Blaster or USB-Blaster II (before and after its firmware))
const id = (vendor, product = null) => ({ vendor, product });
const CABLE_USB = {
  xpc: [id('03fd')], ft2232: [id('0403', '6010')], papilio: [id('0403', '6010')],
  'usb-blaster': [id('09fb', '6001')], 'usb-blasterII': [id('09fb', '6010'), id('09fb', '6810')],
};
// (a board openFPGALoader names, by its cable in openFPGALoader's own board.hpp and cable.hpp, #8486: the Tang Nano 4K's and
// 1K's BL702 (cable ft2232), the GateMate board's FT2232H (gatemate_evb_jtag), the Colorlight i5 extension board's
// DAPLink (cmsisdap))
const OFL_BOARD_USB = {
  tangnano4k: [id('0403', '6010')], tangnano1k: [id('0403', '6010')], gatemate_evb_jtag: [id('0403', '6010')],
  'colorlight-i5': [id('0d28', '0204')],
};
/** An FPGA board's USB ids: its programmer's the browser drives (core/usb-program.js usbTarget); a Digilent Adept board's
 *  (djtgcfg's or adepttool's: Digilent's vendor id); else the cable of a tool of its own programmer, not an external one
 *  (CABLE_USB), or openFPGALoader's own for the board (OFL_BOARD_USB); [] when it is programmed through an external cable only (the Mimas V2's, the S3 Starter's parallel port) or
 *  Silinx has no id of it. */
export function fpgaUsbIds(b) {
  if (!b) return [];
  const t = usbOf(b) && usbTarget({ board: b, device: b.device, file: `x${bitstreamExtOf(b.device)}` });
  if (t) return t.filters.map(f => id(hex4(f.vendorId), f.productId != null ? hex4(f.productId) : null));
  const tools = b.programmer?.tools || {};
  if (tools.djtgcfg || tools.adepttool) return [id('1443')];
  const own = Object.values(tools).filter(x => x.onboard !== false).map(x => CABLE_USB[x.cable]).find(Boolean) || OFL_BOARD_USB[tools.openFPGALoader?.board];
  return own ? own.map(x => ({ ...x })) : [];
}

/** The USB ids a node's board may have ([{ vendor, product }]): the node's own (its usb's vendor and product) when given,
 *  else its board's; [] when neither is known (a board Silinx has no USB id of). */
export function nodeUsbIds(node) {
  if (node?.usb?.vendor) return [{ vendor: node.usb.vendor, product: node.usb.product ?? null }];
  if (node?.kind === 'mcu') return MCU_USB[node.board] || [];
  if (node?.kind !== 'fpga') return [];
  return fpgaUsbIds(nodeBoard(node));
}

/** Whether the device `d` is one the USB id `id` names: its vendor, and its product when the id says one (or not one of
 *  those it leaves out, `not`). */
export const fitsUsbId = (d, id) => d.vendor === id.vendor && (!id.product || d.product === id.product) && !id.not?.includes(d.product);
// (what is connected for a node: its board, or for one with no USB of its own a USB-serial adapter, which does not say what is on it)
const viaAdapter = (n) => !!mcuBoard(n?.board)?.adapter;
/** How a board with no USB of its own (`adapter`, an Arduino Pro Mini, #10121) is joined to the computer, said where it is
 *  programmed; null for the others. */
export const adapterNote = node => (mcuBoard(node?.board)?.adapter ? `the ${mcuBoard(node.board).name} has no USB: its programs go in through a USB-serial adapter on its serial header, the adapter's DTR joined to its DTR; an adapter does not say which board is on it: it is taken for the project's` : null);
const noBoardMore = (n, devices) => (adapterNote(n) ? `; ${adapterNote(n)}` : '') + bootsel(n, devices);
const fits = fitsUsbId;
const boardName = n => (n.kind === 'mcu' ? mcuBoard(n.board)?.name : nodeBoard(n)?.name) || n.board || n.kind;

/** A device as the console says it: `USB vvvv:pppp, serial S (name, port P)`. */
export function deviceText(d) {
  const more = [d.name, d.port && `port ${d.port}`].filter(Boolean);
  return `USB ${d.vendor}:${d.product}${d.serial ? `, serial ${d.serial}` : ', no serial number'}${more.length ? ` (${more.join(', ')})` : ''}`;
}

/**
 * A connected device's key, the one a node's stored board names (#8487): its serial number when no other connected device
 * of its USB id has it (a CH340 has none, an older CP2102 gives every board 0001, ST-Link V2 clones one serial number), else
 * its port (its serial port's address: stable while it stays in the same USB socket), or null (none to tell it by).
 */
export function boardKey(d, devices = []) {
  if (d.serial && !devices.some(o => o !== d && o.vendor === d.vendor && o.product === d.product && o.serial === d.serial)) return d.serial;
  return d.port ?? null;
}

/**
 * The System `sys`'s FPGA and microcontroller nodes matched to the connected `devices` ([{ vendor, product (4 hex
 * digits, lower case), serial, name, port }]): { nodes: [{ id, device (the matched one, or null), message (a problem,
 * or null), adapter (true: a board with no USB of its own, the device its USB-serial adapter, #10121) }] } in the plan's order. A node with a serial number takes the device with it; the others a device of their
 * ids that no other node could take. A node with no device (`<id>: no board connected for it (…)`), with two devices
 * that could be it, or one device two nodes could take (`… could be …: give … its board's serial number`), has its
 * message; a node with no known USB id too. A node with no device has its `candidates`: the connected boards of its kind
 * that no node took (Identify's, #8232); one whose serial number is not connected, `stale` (that serial number): another
 * board of its kind is never taken in its place, its message says it is there (use it, or identify it). A node's serial
 * number is its board's key (boardKey: a port for a board whose serial number another connected board shares, or that has
 * none, #8487); one that several connected boards share takes none of them, said. A Raspberry Pi board waiting in BOOTSEL
 * mode is matched to no node, said in the message of a node with no board that it could be (#8486).
 */
export function matchBoards(sys, devices = []) {
  const all = (sys?.nodes || []).filter(n => n.kind === 'fpga' || n.kind === 'mcu');
  const nodes = [...all.filter(n => n.kind === 'fpga'), ...all.filter(n => n.kind === 'mcu')];
  const out = new Map(nodes.map(n => [n.id, { id: n.id, device: null, message: null }]));
  const taken = new Set();
  const want = n => `${viaAdapter(n) ? '' : `${boardName(n)}, `}USB ${nodeUsbIds(n).map(usbIdText).join(' or ') || '?'}`;
  const none = n => (viaAdapter(n) ? 'no USB-serial adapter connected for it' : 'no board connected for it');
  // (a serial number first: its own device)
  for (const n of nodes.filter(x => x.usb?.serial)) {
    const ids = nodeUsbIds(n);
    const mine = x => !ids.length || ids.some(id => fits(x, id));
    const d = devices.find(x => boardKey(x, devices) === n.usb.serial && mine(x));
    const shared = d ? [] : devices.filter(x => x.serial === n.usb.serial && mine(x));
    if (d) { out.get(n.id).device = d; taken.add(d); } else if (shared.length > 1) out.get(n.id).message = `${n.id}: ${shared.length} connected boards share the serial number ${n.usb.serial} (${shared.map(deviceText).join('; ')}): identify the one to use (by its port)`;
    else Object.assign(out.get(n.id), { stale: n.usb.serial, message: `${n.id}: ${none(n)} (${want(n)}, serial ${n.usb.serial})${noBoardMore(n, devices)}` });
  }
  // (the others: a node whose one board is no other's alone takes it, until none is left to take; a Nano that can only be
  // the CH340 leaves the Uno its ATmega16U2)
  let rest = nodes.filter(n => !n.usb?.serial && nodeUsbIds(n).length);
  const cands = n => devices.filter(d => !taken.has(d) && nodeUsbIds(n).some(id => fits(d, id)));
  for (let more = true; more;) {
    more = false;
    for (const n of rest) {
      const mine = cands(n);
      if (mine.length !== 1 || rest.some(o => o !== n && cands(o).length === 1 && cands(o)[0] === mine[0])) continue;
      out.get(n.id).device = mine[0];
      taken.add(mine[0]);
      rest = rest.filter(o => o !== n);
      more = true;
      break;
    }
  }
  for (const n of nodes.filter(x => !x.usb?.serial && !nodeUsbIds(x).length)) out.get(n.id).message = `${n.id}: Silinx knows no USB id of its board ${n.board ?? '(none)'}: give it its board's (its usb vendor and product)`;
  for (const n of rest) {
    const r = out.get(n.id), mine = cands(n);
    if (!mine.length) r.message = `${n.id}: ${none(n)} (${want(n)})${noBoardMore(n, devices)}`;
    else if (mine.length > 1) r.message = `${n.id}: ${mine.length} connected ${viaAdapter(n) ? 'USB-serial adapters' : 'boards'} could be it${viaAdapter(n) ? 's' : ''} (${mine.map(deviceText).join('; ')}): give it its ${viaAdapter(n) ? 'adapter' : 'board'}'s serial number`;
    else {
      const rivals = rest.filter(o => cands(o).includes(mine[0]));
      r.message = `${rivals.map(o => o.id).join(', ')}: one connected board could be any of them (${deviceText(mine[0])}): give each its board's serial number`;
    }
  }
  // (the free boards of a node's kind: Identify's candidates; its board's serial number not connected, another of its kind
  // said, never taken silently, #8232)
  for (const n of nodes) {
    const r = out.get(n.id);
    if (r.device || !nodeUsbIds(n).length) continue;
    r.candidates = cands(n);
    if (!r.stale || !r.candidates.length) continue;
    const one = r.candidates.length === 1;
    if (viaAdapter(n)) {
      r.message = `${n.id}: its adapter (serial ${r.stale}) is not connected; ${one ? `another USB-serial adapter is (${deviceText(r.candidates[0])}): use it if its board is on it` : `${r.candidates.length} other USB-serial adapters are (${r.candidates.map(deviceText).join('; ')}): use the one its board is on`}`;
      continue;
    }
    r.message = `${n.id}: its board (serial ${r.stale}) is not connected; ${one ? `another ${boardName(n)} is (${deviceText(r.candidates[0])}): use it, or identify it` : `${r.candidates.length} other boards of its kind are (${r.candidates.map(deviceText).join('; ')}): identify the one to use`}`;
  }
  for (const n of nodes.filter(viaAdapter)) out.get(n.id).adapter = true;
  return { nodes: [...out.values()] };
}

/** The System `sys` with this computer's serial numbers of its devices (`serials`: { node id: serial, or null: any board
 *  of its kind }, server/board-serials.js's, #8232) in place of its nodes' own: a node this computer has none for keeps
 *  the project's. */
export function withSerials(sys, serials = {}) {
  if (!sys?.nodes || !Object.keys(serials).length) return sys;
  const nodes = sys.nodes.map(n => {
    if (!Object.hasOwn(serials, n.id) || !nodeUsbIds(n).length) return n;
    const { serial, ...rest } = n.usb || {};
    const usb = serials[n.id] ? { ...rest, serial: serials[n.id] } : rest;
    return { ...n, usb: Object.keys(usb).length ? usb : undefined };
  });
  return { ...sys, nodes };
}

/** The console's lines of a match (`devices`: those listed): each device, then each node's board, or its problem as a
 *  warning (a problem two nodes share said once). */
export function boardLines(match, devices) {
  const lines = [devices.length ? `Connected USB devices (${devices.length}):` : 'No USB device connected.', ...devices.map(d => `  ${deviceText(d)}`)];
  if (match.nodes.length) lines.push('The bench\'s devices:');
  const said = new Set();
  for (const r of match.nodes) {
    const l = r.device ? `  ${r.id}: ${r.adapter ? 'a USB-serial adapter, ' : ''}${deviceText(r.device)}` : `WARNING: ${r.message}`;
    if (!said.has(l)) { said.add(l); lines.push(l); }
  }
  return lines;
}
