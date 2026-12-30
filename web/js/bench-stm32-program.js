// An STM32 board's node programmed from the browser (#6647, phase 5b, docs/SPECIFICATION.md): its Program in the browser
// edition, and in the local server's when the user chooses the browser for its board (the server does not see it, or has
// no OpenOCD). Its firmware (a .hex, or an .elf: the node's) read, then either through an ST-Link over WebUSB (the
// Nucleo's own ST-Link/V2-1, a Blue Pill's ST-Link V2 dongle: core/stlink.js, core/stm32-program.js: the part halted,
// identified, its flash erased, programmed, verified, reset to run), or through the system bootloader of a board that
// has one on a USART a USB-serial adapter reaches (the Blue Pill's, its BOOT0 at 1 and its reset pressed: ST's AN3155
// over Web Serial at 8E1, core/stm32-uart-boot.js). Its lines in the run's log, as the local server's programming says
// them. Loaded on first use (web/js/bench-program-ui.js): start-up's budget (#5093).
//
//   const ok = await programStm32Node({ project, node, image, via: 'stlink' | 'bootloader', log });
import { api } from './api.js';
import { mcuBoard } from '/core/bench-doc.js';
import { movedProgrammer } from '/core/bench-usb.js';
import { readHex, readElf } from '/packages/silinx-cortexm/src/image.js';
import { STLINK_FILTERS, openStLink } from '/core/stlink.js';
import { programStm32 } from '/core/stm32-program.js';
import { uartBootUpload } from '/core/stm32-uart-boot.js';
import { serialTransport } from '/core/stk500.js';
import { noWebUsb, usbError } from '/core/webusb-support.js';
import { webSerialMissing, serialPortText } from '/core/serial-line.js';

/** The ways a board's node can be programmed from the browser: ['stlink'], and 'bootloader' when its board has one. */
export const stm32Ways = (board) => ['stlink', ...(mcuBoard(board)?.bootloader ? ['bootloader'] : [])];
/** Each way's name, as the run says it. */
export const STM32_WAYS = { stlink: 'ST-Link (WebUSB)', bootloader: 'its serial bootloader (Web Serial)' };

// the node's firmware read as an image ({ segments }): a .hex's text, an .elf's bytes
async function imageOf(project, image) {
  if (/\.hex$/i.test(image)) return readHex(await api.readFile(project, image));
  if (/\.elf$/i.test(image)) return readElf(new Uint8Array(await api.readFileBytes(project, image)));
  throw new Error(`${image}: an STM32 board is programmed with a .hex or an .elf`);
}

/**
 * The firmware `image` of the System node `node` (an STM32 board's) programmed `via` its ST-Link ('stlink') or its
 * serial bootloader ('bootloader'), `serial` its ST-Link's stored by Identify (#8232); `log(line, cls)` the run's. Whether it ended well; its errors logged (`ERROR:
 * <id>: …`).
 */
export async function programStm32Node({ project, node, image, via = 'stlink', log, nav = globalThis.navigator, serial = null, boards = null }) {
  const fail = why => { log(`ERROR: ${node.id}: ${why}`, 'err'); return false; };
  const b = mcuBoard(node.board), say = l => log(`${node.id}: ${l}`);   // (core/stm32-program.js's and core/stm32-uart-boot.js's lines)
  if (b?.build !== 'stm32') return fail(`Silinx programs an STM32 board here, not ${node.board}`);
  if (via === 'bootloader' && !b.bootloader) return fail(`the ${b.name} is programmed through its ST-Link, not a serial bootloader`);
  const missing = via === 'stlink' ? noWebUsb(nav) : webSerialMissing(nav);
  if (missing) return fail(missing);
  if (!image) return fail('it has no firmware to program (its .hex: its Build makes it)');
  let img;
  try { img = await imageOf(project, image); } catch (e) { return fail(`${image}: ${e.message}`); }
  let said = '';
  const onProgress = p => { if (p.done === p.total && said !== p.phase) { said = p.phase; say(`${p.phase === 'erase' ? 'erased' : p.phase === 'verify' ? 'verified' : 'written'}.`); } };
  if (via === 'stlink') {
    let usb;
    // (its board stored by Identify, #8232: its ST-Link taken among those this browser may use, without asking)
    try {
      usb = serial ? (await nav.usb.getDevices()).find(d => d.vendorId === STLINK_FILTERS[0].vendorId && d.serialNumber === serial) : null;
      if (serial && !usb) log(`${node.id}: its board (serial ${serial}) is not among the boards this browser may use: the ST-Link chosen in the browser's list is programmed.`);
      usb ||= await nav.usb.requestDevice({ filters: STLINK_FILTERS });   // (else the browser's list, every time: none taken silently)
    } catch (e) { return fail(usbError(e)); }
    const taken = boards?.take(node.id, usb, `serial ${usb.serialNumber || '?'}`, movedProgrammer(node));   // (another device's of the run, #11752)
    if (taken) return fail(taken);
    log(`${node.id}: programming ${image} on the ${b.name}'s ${b.mcu} through its ST-Link (WebUSB).`);
    try {
      const link = await openStLink(usb);
      const r = await programStm32(link, img, { part: b.chip, log: say, onProgress });
      log(`${node.id}: programmed (${r.bytes} bytes, verified); its program runs.`);
      return true;
    } catch (e) { return fail(e.message); } finally { await usb.close?.().catch(() => {}); }
  }
  let port;
  try { port = await nav.serial.requestPort(); } catch (e) { return fail(e?.name === 'NotFoundError' ? 'no serial port chosen' : e.message); }
  const taken = boards?.take(node.id, port, serialPortText(port.getInfo?.()), true);
  if (taken) return fail(taken);
  log(`${node.id}: programming ${image} on the ${b.name}'s ${b.mcu} through its bootloader on ${b.bootloader} (${serialPortText(port.getInfo?.())}, 115200 baud 8E1, Web Serial): its BOOT0 at 1, its reset pressed.`);
  let t;
  try { t = await serialTransport(port, 115200, { parity: 'even' }); } catch (e) { return fail(`${serialPortText(port.getInfo?.())} did not open: ${e.message}`); }
  try {
    const r = await uartBootUpload(t, img, { part: b.chip, log: say, onProgress });
    log(`${node.id}: programmed (${r.bytes} bytes, verified); its program runs.`);
    return true;
  } catch (e) { return fail(e.message); } finally { await t.close().catch(() => {}); }
}
