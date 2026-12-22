// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Whether a board programmed with none picked (Configure Target Device, its PROM's operations, the MCP's program_board with no
// device) may be any of several connected (#9356; the Nexus boards' first, #9212; the bench's rule, #9287): the devices the
// programmer itself would choose from, by its tool and its cable, not by the board alone (a Nexys2 through an external
// JTAG-HS2 is the HS2's USB id). A tool that tells them apart by itself is not refused:
//   openFPGALoader  the first device of its cable's USB id (its -b board's cable, or -c's), whatever its name: an FTDI's
//                   (0403:6010, another board's too), a USB-Blaster's, a DFU bootloader's, a Platform Cable's. A CMSIS-DAP (the
//                   Colorlight i5's): it refuses several by itself, so none is counted here
//   xc3sprog        the first of its cable's USB id (its cablelist.txt), and of its product name where the list gives one
//   djtgcfg         the Adept board of the name it is given (-d Basys2): a Nexys2 beside a Basys2 is told apart, two Basys2 are not
//   adepttool       the first Adept board (its --device 0), a Basys2 or not
//   impact          -port auto: the first Platform Cable, or the first board's own USB of its Digilent plug-in
// Picked already, so never refused: openFPGALoader's --ftdi-serial, djtgcfg's SN:<serial>, adepttool's index, iMPACT's port
// (usb21). Read from openFPGALoader 1.2.0's, xc3sprog's and adepttool's sources; nothing is sent to a board.
import { capture } from './jobs.js';
import { detectIse, resolveTool } from './toolchain.js';
import { listUsbDevices } from './usb-devices.js';
import { readDjtgEnum } from './adept-serials.js';
import { fitsUsbId, fpgaUsbIds } from '../core/bench-usb.js';
import { severalFoundRefusal } from '../core/bench-program.js';

const id = (vendor, product = null, name = null) => ({ vendor, product, ...(name && { name }) });
const FT2232 = [id('0403', '6010')], FT232H = [id('0403', '6014')], ADEPT = [id('1443')];
const CABLES = {
  // (its cable.hpp; the USB-Blaster II before its firmware, 6810, and after it, 6010)
  openFPGALoader: {
    ft2232: FT2232, digilent: FT2232, digilent_b: FT2232, papilio: FT2232, bus_blaster: FT2232, bus_blaster_b: FT2232, gatemate_evb_jtag: FT2232,
    ft232: FT232H, digilent_hs2: FT232H, digilent_hs3: FT232H, digilent_ad: FT232H, gatemate_pgm: FT232H,
    ft231X: [id('0403', '6015')], digilent_ft4232: [id('0403', '6011')],
    'usb-blaster': [id('09fb', '6001')], 'usb-blasterII': [id('09fb', '6810'), id('09fb', '6010')],
    xilinxPlatformCableUsb: [id('03fd', '0013')], xilinxPlatformCableUsb_alt: [id('03fd', '000d')],
  },
  // (its cablelist.txt: vendor, product, the USB product name it compares)
  xc3sprog: {
    ftdi: FT2232, papilio: FT2232, minila: FT2232, saturn: FT2232, bbv2: FT2232, ft232h: FT232H,
    jtaghs1: [id('0403', '6010', 'Digilent Adept USB Device')], jtaghs1_fast: [id('0403', '6010', 'Digilent Adept USB Device')],
    nexys4: [id('0403', '6010', 'Digilent USB Device')], jtaghs2: [id('0403', '6014', 'Digilent USB Device')],
    xpc: [id('03fd', '0008')], xpc_internal: [id('03fd', '0008')],
  },
};
// (an openFPGALoader board whose USB Silinx has no id of otherwise, by its board.hpp's cable)
const OFL_BOARDS = { tangnano4k: FT2232, tangnano1k: FT2232 };
const cableIds = (tool, cable) => (Object.hasOwn(CABLES[tool], cable) ? CABLES[tool][cable] : []);

/** The USB ids the programmer `o` (server/programmer.js resolveOptions's) chooses its board from, in groups, each one a
 *  choice of its own: [[{ vendor, product, name? }]]; [] when it picks none by USB, tells several apart by itself, or
 *  Silinx does not know its cable's. `board`: core/boards.js's, or null. */
export function programmerUsb(o, board = null) {
  if (o.tool === 'djtgcfg') return [ADEPT];
  if (o.tool === 'adepttool') return [[id('1443', '0007')]];
  const own = fpgaUsbIds(board);
  // (-port auto: a Platform Cable, whatever the board, or the board's own USB)
  if (o.tool === 'impact') return [[id('03fd')], ...(own.length && own[0].vendor !== '03fd' ? [own] : [])];
  if (o.tool === 'xc3sprog') return [cableIds('xc3sprog', o.cable)].filter(g => g.length);
  if (o.tool !== 'openFPGALoader') return [];
  const ids = o.cable ? cableIds('openFPGALoader', o.cable) : !o.fpgaBoard ? FT2232 : own.length ? own : Object.hasOwn(OFL_BOARDS, o.fpgaBoard) ? OFL_BOARDS[o.fpgaBoard] : [];
  return ids.length ? [ids] : [];
}

/** Whether the request already says which board `o` programs (`device`: the request's own, not the board's default). */
function boardPicked(o, device) {
  if (o.tool === 'openFPGALoader') return !!o.ftdiSerial;
  if (o.tool === 'djtgcfg') return /^SN:/i.test(o.device || '');
  if (o.tool === 'adepttool') return device != null && device !== '';
  return o.tool === 'impact' && !!o.cable && o.cable !== 'auto';
}

/** djtgcfg's `enum` read by name: the Adept boards of the name `name` ([{ serial }]), as its -d takes it. */
function djtgNamed(text, name) {
  const names = [...String(text).matchAll(/^\s*Device:\s*(.*?)\s*$/gim)].map(m => m[1].toLowerCase());
  return readDjtgEnum(text).filter((b, i) => names[i] === String(name).toLowerCase());
}

// The devices of the group `ids` that djtgcfg could take for `o.device`: those of its name; every one when its enum says nothing
async function sameNameAdepts(o, mine, cfg) {
  const bin = resolveTool('djtgcfg', cfg, detectIse(cfg));
  const r = bin ? await capture(bin, ['enum'], { timeoutMs: 20000 }) : { code: 1, out: '' };
  if (r.code !== 0 || !readDjtgEnum(r.out).length) return mine;
  const named = djtgNamed(r.out, o.device);
  if (named.length < 2) return [];
  const serials = new Set(named.map(b => b.serial).filter(Boolean)), known = mine.filter(d => serials.has(d.serial));
  return known.length === named.length ? known : mine;
}

// iMPACT's own USB boards on an FTDI's common id (the EDGE Spartan 6's): it sees those of its plug-in alone, told here by their
// product name: several of one name could each be the board, one of another is not
const sameName = mine => mine.filter(d => mine.filter(x => x.name === d.name).length > 1);

/** Why `o` is refused with no board picked, or null: several connected devices it would take the first of. `device`: the
 *  request's own; `act`: what it does to the board ('program', or 'use': a PROM's operations). */
export async function severalBoardsRefusal(o, { board = null, device, act = 'program' } = {}, cfg) {
  const groups = boardPicked(o, device) ? [] : programmerUsb(o, board);
  if (!groups.length) return null;
  const devices = await listUsbDevices(cfg);
  for (const ids of groups) {
    let mine = devices;
    if (devices.filter(d => ids.some(x => fitsUsbId(d, x))).length > 1) {
      if (o.tool === 'djtgcfg') mine = await sameNameAdepts(o, devices.filter(d => fitsUsbId(d, ids[0])), cfg);
      else if (o.tool === 'impact' && ids[0].vendor === '0403') mine = sameName(devices.filter(d => ids.some(x => fitsUsbId(d, x))));
    }
    const why = severalFoundRefusal(o.tool, ids, mine, act);
    if (why) return why;
  }
  return null;
}
