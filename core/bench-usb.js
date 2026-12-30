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
import { MCU_BOARDS, mcuBoard } from './bench-doc.js';
import { nodeBoard } from './bench-fpga-project.js';
import { usbOf, usbTarget } from './usb-program.js';
import { bitstreamExtOf } from '../packages/silinx-fpga/src/parts.js';
import { usbIdText } from './usb-id.js';

const hex4 = v => Number(v).toString(16).padStart(4, '0');

/** The microcontroller boards' USB ids, by board (those that have some: their rows' `usbIds`, core/boards-mcu.js). */
export const MCU_USB = Object.fromEntries(MCU_BOARDS.filter(b => b.usbIds).map(b => [b.id, b.usbIds]));

// (#8486: the Raspberry Pi boards' chips waiting in BOOTSEL, by Raspberry Pi's list of its USB product ids: no board of a
// device, since Silinx writes none there, #9231; said beside `no board connected for it`)
const bootsel = (node, devices) => {
  const waits = devices.filter(d => d.vendor === '2e8a' && d.product === mcuBoard(node.board)?.bootselUsb);
  return waits.length ? `; in BOOTSEL mode: ${waits.map(deviceText).join('; ')}: copy a .uf2 to its drive, or plug it in again without BOOTSEL held to run what it has` : '';
};

/** The USB ids of the node's serial port when it is a USB device of its own, not the one its board is programmed through
 *  ([{ vendor, product }]; [] when it is an adapter, any), or null: its board's own USB device has it. */
export const nodeSerialIds = node => mcuBoard(node?.board)?.serialUsbIds ?? null;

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

/** Why none of the devices `ids` has the board `text` that each of them is given (#11752). */
export const sameBoardText = (ids, text, moved = false) => (moved ? `${ids.join(', ')}: the same programmer is given to each (${text}), which does not say whose board is on it: move it to each one's board and program each alone` : `${ids.join(', ')}: the same board is given to each (${text}): identify each one's board, or give each its own serial number`);

/** Whether what a node's USB id says is a programmer moved from board to board, not its board (#11752): a USB-serial adapter, an
 *  ST-Link dongle, an FPGA board's external cable. */
export const movedProgrammer = n => { const b = mcuBoard(n?.board), f = b ? null : nodeBoard(n); return b ? !!(b.adapter || b.dongle) : !!f && !fpgaUsbIds(f).length; };

/** Why the board `serial` (boardKey's) is not stored for the node `id` of `nodes` (their boards as stored now): it is another
 *  one's (#11752), or null; a programmer moved from board to board is several's. */
export function storedElsewhere(nodes, id, serial) {
  const n = nodes.find(x => x.id === id), ids = nodeUsbIds(n);
  const alike = o => { const own = nodeUsbIds(o); return !ids.length || !own.length || own.some(a => ids.some(b => a.vendor === b.vendor && (!a.product || !b.product || a.product === b.product))); };
  const o = nodes.find(x => x.id !== id && x.usb?.serial === serial && alike(x) && !(movedProgrammer(x) && movedProgrammer(n)));
  return o ? `the board ${serial} is ${o.id}'s already: a board is one device's (forget it in ${o.id} first)` : null;
}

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
 * none, #8487); one that several connected boards share takes none of them, said; nor do
 * several nodes given one board (#11752). A Raspberry Pi board waiting in BOOTSEL
 * mode is matched to no node, said in the message of a node with no board that it could be (#8486).
 */
export function matchBoards(sys, devices = [], { node = '*' } = {}) {
  const all = (sys?.nodes || []).filter(n => n.kind === 'fpga' || n.kind === 'mcu');
  const nodes = [...all.filter(n => n.kind === 'fpga'), ...all.filter(n => n.kind === 'mcu')];
  const out = new Map(nodes.map(n => [n.id, { id: n.id, device: null, message: null }]));
  const taken = new Set();
  const want = n => `${viaAdapter(n) ? '' : `${boardName(n)}, `}USB ${nodeUsbIds(n).map(usbIdText).join(' or ') || '?'}`;
  const none = n => (viaAdapter(n) ? 'no USB-serial adapter connected for it' : 'no board connected for it');
  // (a serial number first: its own device)
  const kindOf = n => { const ids = nodeUsbIds(n); return x => !ids.length || ids.some(id => fits(x, id)); };
  const named = nodes.filter(x => x.usb?.serial).map(n => ({ n, d: devices.find(x => boardKey(x, devices) === n.usb.serial && kindOf(n)(x)) }));
  for (const { n, d } of named) {
    const mine = kindOf(n);
    // (one board given to several nodes, #11752: whose it is not known, none has it, nor does another node take it)
    const same = d ? named.filter(x => x.d === d).map(x => x.n.id) : [];
    // (`node` programmed alone: its stored board is its own, a programmer moved from board to board too)
    if (same.length > 1 && n.id !== node) { out.get(n.id).message = sameBoardText(same, deviceText(d), named.every(x => x.d !== d || movedProgrammer(x.n))); taken.add(d); continue; }
    const shared = d ? [] : devices.filter(x => x.serial === n.usb.serial && mine(x));
    if (d) { out.get(n.id).device = d; taken.add(d); } else if (shared.length > 1) out.get(n.id).message = `${n.id}: ${shared.length} connected boards share the serial number ${n.usb.serial} (${shared.map(deviceText).join('; ')}): identify the one to use (by its port)`;
    else Object.assign(out.get(n.id), { stale: n.usb.serial, message: `${n.id}: ${none(n)} (${want(n)}, serial ${n.usb.serial})${noBoardMore(n, devices)}` });
  }
  // (the others: a node whose one board is no other's alone takes it, until none is left to take; a Nano that can only be
  // the CH340 leaves the Uno its ATmega16U2)
  // (one asked for again, #11362, takes none, nor does another node a board that could be its)
  const asked = nodes.filter(n => n.askBoard);
  let rest = nodes.filter(n => !n.usb?.serial && !n.askBoard && nodeUsbIds(n).length);
  const cands = n => devices.filter(d => !taken.has(d) && nodeUsbIds(n).some(id => fits(d, id)));
  for (let more = true; more;) {
    more = false;
    for (const n of rest) {
      const mine = cands(n);
      if (mine.length !== 1 || asked.some(o => cands(o).includes(mine[0])) || rest.some(o => o !== n && cands(o).length === 1 && cands(o)[0] === mine[0])) continue;
      out.get(n.id).device = mine[0];
      taken.add(mine[0]);
      rest = rest.filter(o => o !== n);
      more = true;
      break;
    }
  }
  for (const n of nodes.filter(x => !x.usb?.serial && !nodeUsbIds(x).length)) out.get(n.id).message = `${n.id}: Silinx knows no USB id of its board ${n.board ?? '(none)'}: give it its board's (its usb vendor and product)`;
  for (const n of asked) {
    const mine = cands(n);
    out.get(n.id).message = !mine.length ? `${n.id}: ${none(n)} (${want(n)})${noBoardMore(n, devices)}`
      : `${n.id}: the bench's devices were renamed since its board was stored (connected: ${mine.map(deviceText).join('; ')}): identify it, or give its board's serial number again`;
  }
  for (const n of rest) {
    const r = out.get(n.id), mine = cands(n);
    if (!mine.length) r.message = `${n.id}: ${none(n)} (${want(n)})${noBoardMore(n, devices)}`;
    else if (mine.length > 1) r.message = `${n.id}: ${mine.length} connected ${viaAdapter(n) ? 'USB-serial adapters' : 'boards'} could be it${viaAdapter(n) ? 's' : ''} (${mine.map(deviceText).join('; ')}): give it its ${viaAdapter(n) ? 'adapter' : 'board'}'s serial number`;
    else {
      const rivals = [...rest, ...asked].filter(o => cands(o).includes(mine[0]));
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
  for (const n of nodes.filter(movedProgrammer)) out.get(n.id).moved = true;
  return { nodes: [...out.values()] };
}

/** The System `sys` with this computer's serial numbers of its devices (`serials`: { node id: serial, or null: any board
 *  of its kind }, server/board-serials.js's, #8232) in place of its nodes' own: a node this computer has none for keeps
 *  the project's; one of `ask` (core/device-identity.js boardsFor's, #11362) has none, `askBoard` says so to matchBoards. */
export function withSerials(sys, serials = {}, ask = []) {
  if (!sys?.nodes || !(Object.keys(serials).length || ask.length)) return sys;
  const nodes = sys.nodes.map(n => {
    if (ask.includes(n.id) && nodeUsbIds(n).length) {
      const { serial: _, ...own } = n.usb || {};
      return { ...n, usb: Object.keys(own).length ? own : undefined, askBoard: true };
    }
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
