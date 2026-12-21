// The browser edition's board programming (#2298): which USB driver programs a board, by its programmer's webusb (core/boards.js:
// 'spi', the iCEBreaker's FT2232H (the UPduino's FT232H, #6638) on its SPI flash; a JTAG cable of core/ftdi-jtag.js, 'digilent' the Basys 3's and the Nexys
// A7's, 'ft2232' the Tang Nano 9K's BL702 (the Tang Primer 25K's BL616 too, its GW5A loaded as openFPGALoader does, #7043); 'ft231x', the ULX3S's FT231X in bit-bang mode, core/ft231x-jtag.js; 'dfu', the
// OrangeCrab's DFU bootloader, core/dfu.js (#6639); none: the Digilent
// Adept USB of the Basys2 / Nexys2) and by the file:
//   a .bin  the iCE40's SPI flash (core/ftdi-ice40.js)
//   a .fs   the Gowin's SRAM (core/ftdi-jtag.js programGowinSram), the file's IDCODE checked as the server checks it
//   a .bit  a Lattice FPGA's SRAM, its part and IDCODE checked: an ECP5's (the ULX3S's FT231X: core/ft231x-jtag.js
//           programEcp5Sram; the OrangeCrab's: its DFU bootloader writes it into its SPI flash, core/dfu.js), a MachXO2's or MachXO3's (an FT2232H's or FT232H's MPSSE, 'ft2232' or 'ft232': core/ftdi-jtag.js
//           programMachxoSram, #6200), a CrossLink-NX's or Certus-NX's (programNexusSram, #9212); a Xilinx FPGA's SRAM: through the FT2232H's JTAG (the 7-series) or the Adept's (core/adept.js)
// getUsb(vendor, filters): the WebUSB device (web/js/api-local.js asks the browser for it).
import { ADEPT_FILTERS, ADEPT_VENDOR, adeptSerial, scanAdept, programAdept } from './adept.js';
import { FTDI_VENDOR, ice40Filters, programIce40Flash } from './ftdi-ice40.js';
import { CABLES, scanFtdi, programFtdiXilinx, programGowinSram, programMachxoSram, programNexusSram } from './ftdi-jtag.js';
import { FT231X_FILTERS, scanFt231x, programEcp5Sram } from './ft231x-jtag.js';
import { gowinFsInfo, gowinFsChecksum, ecp5BitInfo, checkOpenBitstream, latticeBitFamily, nexusBitFamily, idHex } from './open-bitstream.js';
import { deviceFamily, familyName, openOnlyDevice } from '../packages/silinx-fpga/src/parts.js';

const fail = msg => { throw new Error(msg); };
// the OrangeCrab's DFU bootloader (#6639; core/dfu.js imported when it programs: start-up's budget of modules, #5093)
const DFU_VENDOR = 0x1209;
export const DFU_FILTERS = [{ vendorId: 0x1209, productId: 0x5af0 }];

/** The board's USB as the browser drives it: 'spi', a JTAG cable's name, or null (the Adept, or no board). */
export const usbOf = board => board?.programmer?.tools?.openFPGALoader?.webusb || null;

/** Whether the board's programmer is a Digilent Adept (djtgcfg's or adepttool's, as core/bench-usb.js fpgaUsbIds says it,
 *  #8494); no board: the Adept's, the browser edition's first boards (the Basys2 / Nexys2). */
export const adeptBoard = board => !board || !!(board.programmer?.tools?.djtgcfg || board.programmer?.tools?.adepttool);
/** Why the browser refuses a board whose USB it drives neither by its own cable nor as an Adept's (#8494), or null. */
export const notDrivenText = (board, what = 'program it') => (usbOf(board) || adeptBoard(board) ? null
  : `this browser does not drive the ${board.name}'s USB: ${what} from the local server`);

// (each WebUSB device's serial number read: a promise, and its value once read)
const reading = new WeakMap(), read = new WeakMap();
/** A WebUSB device's serial number (#8482): its USB descriptor's, else a Digilent Adept's own (core/adept.js adeptSerial,
 *  read once a device), or null. */
export function usbSerial(d) {
  if (d.serialNumber) return Promise.resolve(d.serialNumber);
  if (d.vendorId !== ADEPT_VENDOR) return Promise.resolve(null);
  if (!reading.has(d)) reading.set(d, adeptSerial(d).then(s => { read.set(d, s); if (s == null) reading.delete(d); return s; }));
  return reading.get(d);
}
/** The serial number of a WebUSB device as known now (synchronous, at a click): its descriptor's, or the one usbSerial read. */
export const knownSerial = d => d.serialNumber || read.get(d) || null;

/**
 * The WebUSB device a program takes without asking (#8232, never another board silently), among the devices the browser
 * may use (`granted`) that `fits`: the device's stored board's (`serial`, its USB serial number), else the one fitting when
 * it is the only one and no board is stored; null: the browser's chooser asks (the stored board not among them, or
 * several fitting).
 */
export function grantedBoard(granted, fits, serial = null) {
  const mine = (granted || []).filter(fits);
  if (serial) return mine.find(d => knownSerial(d) === serial) || null;
  return mine.length === 1 ? mine[0] : null;
}

/**
 * The board's USB device as the browser asks for it (#4593): { vendor, filters } for programming `file` (op 'program'), scanning
 * the chain ('scan'), or the Adept's own operations ('prom', 'capture'); null: no device (the board is not driven from the
 * browser). The page asks for it at the click itself (web/js/api-local.js usbPick), before any await: Chrome shows its chooser only
 * then. The Adept's only for a Digilent Adept board (#8494): never a chooser of Digilent devices for another board.
 */
export function usbTarget({ board = null, device = null, file = '', op = 'program' } = {}) {
  const cable = usbOf(board), t = (vendor, filters) => ({ vendor, filters });
  const adept = () => (adeptBoard(board) ? t(ADEPT_VENDOR, ADEPT_FILTERS) : null);
  if (op === 'prom' || op === 'capture') return adept();
  if (op === 'scan') return cable === 'spi' || cable === 'dfu' ? null : cable === 'ft231x' ? t(FTDI_VENDOR, FT231X_FILTERS) : CABLES[cable] ? t(FTDI_VENDOR, CABLES[cable].filters) : adept();
  if (/\.bin$/i.test(file)) return t(FTDI_VENDOR, ice40Filters(board));
  if (/\.fs$/i.test(file)) return CABLES[cable] ? t(FTDI_VENDOR, CABLES[cable].filters) : null;
  if (latticeBitFamily(deviceFamily(device)) && cable === 'ft231x') return t(FTDI_VENDOR, FT231X_FILTERS);
  if (latticeBitFamily(deviceFamily(device)) && cable === 'dfu') return t(DFU_VENDOR, DFU_FILTERS);
  if (openOnlyDevice(device) && !(latticeBitFamily(deviceFamily(device)) && CABLES[cable])) return null;
  return CABLES[cable] ? t(FTDI_VENDOR, CABLES[cable].filters) : adept();
}

/** Scan the board's JTAG chain: { devices }. */
export async function scanUsb({ board = null, getUsb, log = () => {} }) {
  const cable = usbOf(board);
  if (cable === 'spi') fail(`${board.name} has no JTAG chain to scan: its FPGA loads its SPI flash`);
  if (cable === 'dfu') fail(`${board.name} has no JTAG chain to scan over its USB: its DFU bootloader writes its SPI flash`);
  if (cable === 'ft231x') return scanFt231x(await getUsb(FTDI_VENDOR, FT231X_FILTERS), { log });
  if (CABLES[cable]) return scanFtdi(await getUsb(FTDI_VENDOR, CABLES[cable].filters), { cable, log });
  if (notDrivenText(board)) fail(notDrivenText(board));
  return scanAdept(await getUsb(ADEPT_VENDOR, ADEPT_FILTERS), { log });
}

// (a Nexus's .bit cut short or damaged: refused before the USB is asked for, forced or not, #9212)
async function wholeNexusBit(file, data) {
  const { checkNexusBit } = await import('./nexus-bitstream.js');
  try { checkNexusBit(data); } catch (e) { fail(`${file}: ${e.message}`); }
}

/**
 * Program the board with a file's bytes. device: the project's ({ part }), what the file must be built for; force: a file for
 * another device programmed anyway, warned (as the server's /program).
 */
export async function programUsb({ board = null, device = null, file = '', data, getUsb, log = () => {}, force = false }) {
  const cable = usbOf(board);
  if (/\.bin$/i.test(file)) return programIce40Flash(await getUsb(FTDI_VENDOR, ice40Filters(board)), data, { log });
  if (/\.fs$/i.test(file)) {
    if (!CABLES[cable]) fail(`${board?.name || 'this board'} is not programmed from the browser with a .fs`);
    let info;
    try { info = gowinFsInfo(data); } catch (e) { fail(`${file}: ${e.message}`); }
    log(`Bitstream ${file} (${data.length} bytes, a Gowin's .fs${info.idcode != null ? `, IDCODE ${idHex(info.idcode)}` : ''})`);
    const mismatch = checkOpenBitstream('gowin', info, device);
    if (mismatch && !force) fail(`${mismatch}: not programmed`);
    if (mismatch) log(`WARNING: ${mismatch}`);
    log('Programming (SRAM, volatile)');
    // (the checksum openFPGALoader sends a GW5A after the data, #7043: none for a .fs it cannot read)
    let checksum = null;
    try { checksum = gowinFsChecksum(data); } catch { /* the GW5A's load refuses it */ }
    return programGowinSram(await getUsb(FTDI_VENDOR, CABLES[cable].filters), info.bytes, { cable, idcode: mismatch ? null : info.idcode, checksum, log });
  }
  // (a Lattice .bit: the ULX3S's ECP5 over its FT231X; a MachXO2's or MachXO3's over an FT2232H's or FT232H's MPSSE, #6200)
  const family = deviceFamily(device);
  if (latticeBitFamily(family) && (cable === 'ft231x' || cable === 'dfu' || CABLES[cable])) {
    let info;
    try { info = ecp5BitInfo(data); } catch (e) { fail(`${file}: ${e.message}`); }
    if (nexusBitFamily(family)) await wholeNexusBit(file, data);
    const name = familyName(family);
    log(`Bitstream ${file} (${data.length} bytes, ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}'s .bit${info.part ? `: part ${info.part}` : ''}${info.idcode != null ? `, IDCODE ${idHex(info.idcode)}` : ''})`);
    const mismatch = checkOpenBitstream(family, info, device);
    if (mismatch && !force) fail(`${mismatch}: not programmed`);
    if (mismatch) log(`WARNING: ${mismatch}`);
    // (the OrangeCrab's DFU bootloader: the .bit into its SPI flash, #6639)
    if (cable === 'dfu') { log('Programming (SPI flash, non-volatile) through the DFU bootloader'); const usb = await getUsb(DFU_VENDOR, DFU_FILTERS); return (await import('./dfu.js')).programDfu(usb, data, { log }); }
    log('Programming (SRAM, volatile)');
    const idcode = mismatch ? null : info.idcode;
    if (cable === 'ft231x') return programEcp5Sram(await getUsb(FTDI_VENDOR, FT231X_FILTERS), data, { idcode, log });
    if (nexusBitFamily(family)) return programNexusSram(await getUsb(FTDI_VENDOR, CABLES[cable].filters), data, { cable, idcode, log });
    return programMachxoSram(await getUsb(FTDI_VENDOR, CABLES[cable].filters), data, { cable, idcode, log });
  }
  // (an open family's board whose USB the browser does not drive)
  if (openOnlyDevice(device)) fail(`the ${familyName(deviceFamily(device))}'s boards are not programmed from the browser yet: the local server programs them (silinx serve), with openFPGALoader`);
  if (CABLES[cable]) return programFtdiXilinx(await getUsb(FTDI_VENDOR, CABLES[cable].filters), data, { cable, part: device?.part || null, log });
  if (notDrivenText(board)) fail(notDrivenText(board));
  return programAdept(await getUsb(ADEPT_VENDOR, ADEPT_FILTERS), data, { part: device?.part || null, log });
}
