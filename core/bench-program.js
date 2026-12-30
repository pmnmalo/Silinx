// Silinx - a System's nodes programmed on their boards (#5489's part 3, #5447, roadmap #5479's phase 2, docs/SPECIFICATION.md):
// Program All and Program Device over the build plan (core/bench-plan.js: the FPGA nodes first, then the microcontrollers)
// and the boards matched by their USB id (core/bench-usb.js), or the board the user picks instead (`chosen`: { id: a
// connected board's serial number or port }). Each node's step: an FPGA node's bitstream over JTAG, an Arduino's .hex by
// avrdude (arduino-cli upload) on its board's serial port, an STM32's .hex by OpenOCD over its ST-Link (#6647), an MSP430
// LaunchPad's .hex by mspdebug or MSP430Flasher over its eZ-FET (#6648), a
// CircuitPython node's program copied to its CIRCUITPY drive
// (#5697: the local server's, the drive mounted, no board to match), a micro:bit's .hex to its MICROBIT drive (#6646), a MicroPython node's program as main.py, with its
// folder's .py files, over its board's raw REPL on its serial port (#8945, core/raw-repl.js); a PIC24's .hex by MPLAB IPE's
// ipecmd over its board's PKOB4, picked by its serial number (#8492, core/pic24-program.js); a Raspberry Pi Pico's C program
// given as its .uf2, which the user copies to its RPI-RP2 drive (#9231: `given`, neither programmed nor failed). A node not built, or with no board, is refused with its message; one out of date is programmed, warned.
//
//   const steps = programSteps(plan, match, devices, { node, chosen });
//   steps.map(stepLine)
//
// Isomorphic ES module, no DOM.
import { deviceText, boardKey, fitsUsbId } from './bench-usb.js';
import { PROGRAMMERS, programmedSaid } from './device-classes.js';
import { ownBuildLines, programRefusal } from './bench-plan.js';

export { programRefusal } from './bench-plan.js';   // (its module's: what the page loads at start-up, #10741)

/** The connected board `key` names (a serial number, or a serial port's address) among `devices`, or null. */
export const deviceByKey = (devices, key) => devices.find(d => boardKey(d, devices) === key) || devices.find(d => d.port === key) || null;

/** The boards Choose the Board offers for the plan's step `s` among the connected `devices`, those of the device's kind (its
 *  candidates) first (#11768), each in its order; none another device of the run has (`taken`: their keys, boardKey's), nor one with no key. */
export function boardsOffered(s, devices, taken = new Set()) {
  const own = d => !!s.candidates?.some(c => ['vendor', 'product', 'serial', 'port'].every(k => d[k] === c[k]));
  const free = devices.filter(d => boardKey(d, devices) && !taken.has(boardKey(d, devices)));
  return [...free.filter(own), ...free.filter(d => !own(d))];
}

/** Why the board `text` (deviceText's, or a serial port's) is not another device's in the same run: it is `who`'s (#11752). */
const takenText = (who, text, moved) => (moved ? `its programmer (${text}) is ${who}'s in this run: move it to this device's board and program it alone` : `its board (${text}) is ${who}'s already: a board holds one device's program`);

/** The boards of one run of Program (#11752), each one device's: take(id, board, text, moved) takes it, or says
 *  why not (`moved`: core/bench-usb.js movedProgrammer's); has(board); of(board), whose it is. */
export function runBoards() {
  const by = new Map();
  return {
    has: board => by.has(board),
    of: board => by.get(board) ?? null,
    take(id, board, text, moved = false) {
      if (by.has(board) && by.get(board) !== id) return takenText(by.get(board), text, moved);
      by.set(board, id);
      return null;
    },
  };
}

/**
 * The programming steps (`plan`: systemBuildPlan's; `match`: matchBoards's; `devices`: the connected ones): one a node of
 * the plan (`node`: its id alone, or '*'), in its order: { id, kind, programmer, image, device (the board it is
 * programmed on, or null), warning (out of date, or a board chosen by hand), refused (why it is not programmed, or
 * null), choose (true: its board missing or not told apart, one the user may pick), candidates (then: the connected boards of
 * its kind no node took), stale (its stored serial number, not connected) }. `chosen`: { id: a board's serial number or port } in place of the match.
 * A board is one step's alone: another's that has it too is refused (#11752).
 */
export function programSteps(plan, match, devices = [], { node = '*', chosen = {} } = {}) {
  const out = [], boards = runBoards();
  for (const e of plan.nodes) {
    if (node !== '*' && e.id !== node) continue;
    const s = { id: e.id, kind: e.kind, programmer: e.programmer, image: e.image, ...(e.usb ? { usb: e.usb } : {}), device: null, warning: null, refused: programRefusal(e) };
    out.push(s);
    if (s.refused) continue;
    // (a CircuitPython node's: its drive found when it is copied, its files the plan's, #5697)
    if (e.programmer === 'circuitpy') { s.sources = e.sources; continue; }
    // (a MicroPython node's: its folder's .py files written with its program, #8945)
    if (e.programmer === 'repl') s.sources = e.sources;
    // (a micro:bit's: its .hex onto its MICROBIT drive, found when it is copied, #6646)
    if (e.programmer === 'microbit') continue;
    // (a Pico's C program, #9231: its .uf2 made, no board needed)
    if (e.programmer === 'uf2') { s.uf2 = uf2Path(e.id, e.image); if (e.state === 'out of date') s.warning = `out of date (${e.reason}): its .uf2 is its last build's`; continue; }
    const m = match.nodes.find(x => x.id === e.id);
    const pick = Object.hasOwn(chosen, e.id) ? chosen[e.id] : null;
    if (pick != null) {
      s.device = deviceByKey(devices, String(pick));
      if (!s.device) { s.refused = `no connected board with the serial number or port ${pick}`; continue; }
      s.warning = `its board chosen by hand: ${deviceText(s.device)}`;
    } else if (m?.device) s.device = m.device;
    // (no board, or more than one it could be: the user may pick one, `choose`)
    // (its candidates, the boards of its kind no node took, and its stored board's serial number when it is not connected:
    // Identify's and Use This Board's, #8232)
    else { s.refused = (m?.message || `${e.id}: no board for it`).replace(new RegExp(`^${e.id}: `), ''); s.choose = true; if (m?.candidates) s.candidates = m.candidates; if (m?.stale) s.stale = m.stale; continue; }
    // (a programmer that picks its board by its serial number, one another connected board shares: not this one, #8487)
    const shared = !PROGRAMMERS[e.programmer]?.port && s.device.serial && boardKey(s.device, devices) !== s.device.serial && devices.includes(s.device);
    if (shared) { s.refused = `its board's serial number ${s.device.serial} is another connected board's too: its programmer cannot pick it (${deviceText(s.device)})`; continue; }
    if (PROGRAMMERS[e.programmer]?.port && !s.device.port) { s.refused = `its board (${deviceText(s.device)}) has no serial port: arduino-cli's board list does not see it`; continue; }
    const taken = boards.take(e.id, s.device, deviceText(s.device), !!m?.moved);
    if (taken) { s.refused = taken; continue; }
    if (e.state === 'out of date') s.warning = [s.warning, `out of date (${e.reason}): its last build is programmed`].filter(Boolean).join('; ');
  }
  // (none left for one whose every candidate another device of the run took, #11752)
  for (const s of out) {
    if (!s.choose || !s.candidates?.length || !s.candidates.every(d => boards.has(d))) continue;
    s.refused = match.nodes.find(x => x.id === s.id)?.moved && s.candidates.length === 1 ? takenText(boards.of(s.candidates[0]), deviceText(s.candidates[0]), true)
      : `no board left for it: ${s.candidates.map(d => `${boards.of(d)} has ${deviceText(d)}`).join('; ')}`;
  }
  return out;
}

/** The .uf2 made of the firmware `hex` of the Raspberry Pi Pico `id` (#9231), in its folder's build/ wherever its .hex is: one beside
 *  a .hex outside it is the user's, never written over nor taken away (#10453). */
export const uf2Path = (id, hex) => `${id}/build/${hex.split('/').pop().replace(/\.hex$/i, '')}.uf2`;

/** The console's lines of the node `id`'s .uf2 (`file`; `blocks`: its 256-byte pages), #9231: made, not written on the board, and
 *  how the user puts it there. */
export const uf2Lines = (id, file, blocks) => [
  `${id}: ${file} made (${blocks} blocks of 256 bytes): Silinx does not write it on the board, you copy it there.`,
  `${id}: hold the board's BOOTSEL button while you plug in its USB cable, then copy ${file.split('/').pop()} to the RPI-RP2 drive that appears: the board starts the program.`,
  `${id}: the program takes the place of the board's MicroPython or CircuitPython, if it has one: copying that one's own .uf2 the same way puts it back.`,
];

/** The end of Program's count line for the nodes given as a .uf2 (#9231; `ids`), nothing when there is none. */
export const givenCount = ids => (ids.length ? `, ${ids.length} given as a .uf2 (${ids.join(', ')})` : '');

/** The console's line of a step before it runs: `<id>: <image> on <device> (<how>)`, or its refusal. */
export function stepLine(s) {
  if (s.refused) return `${s.id}: not programmed: ${s.refused}`;
  if (s.programmer === 'circuitpy') return `${s.id}: ${s.image} as code.py onto the Pico's CIRCUITPY drive`;
  if (s.programmer === 'microbit') return `${s.id}: ${s.image} onto the micro:bit's MICROBIT drive`;
  if (s.programmer === 'uf2') return `${s.id}: ${s.uf2} made from ${s.image}, for you to copy to its RPI-RP2 drive`;
  if (s.programmer === 'repl') return `${s.id}: ${s.image} as main.py on ${deviceText(s.device)}, over its raw REPL`;
  return `${s.id}: ${s.image} on ${deviceText(s.device)}, ${s.programmer === 'jtag' ? programmedSaid(s) : s.programmer === 'stlink' ? 'by OpenOCD over its ST-Link' : s.programmer === 'mspdebug' ? 'by mspdebug or MSP430Flasher over its eZ-FET' : s.programmer === 'pickit' ? 'by MPLAB IPE (ipecmd) over its PKOB4' : 'by avrdude (arduino-cli upload)'}`;
}

/** A step's board for the FPGA programmer `tool`: the request's options that pick it (djtgcfg's device by its serial
 *  number, adepttool's by its index, openFPGALoader's FTDI cable by its serial), or null when the tool cannot pick a board by its serial number (the first one
 *  it finds is programmed). */
export function toolBoard(tool, device) {
  if (!device?.serial) return null;
  if (tool === 'djtgcfg') return { device: `SN:${device.serial}` };
  // (adepttool's basys2_prog.py: the board's index in its order, the listing's, server/adept-serials.js, #8484)
  if (tool === 'adepttool') return device.adept != null ? { device: String(device.adept) } : null;
  // (openFPGALoader picks an FTDI cable by its serial number only, #8485: not a DFU bootloader nor a USB-Blaster)
  if (tool === 'openFPGALoader') return device.vendor === '0403' ? { ftdiSerial: device.serial } : null;
  return null;
}

/** Why a node's step is refused when its programmer picks no board by its serial number and programs the first one it finds
 *  (`tool`: its name), with more than one board of the node's kind connected (`ids`: its USB ids, core/bench-usb.js
 *  nodeUsbIds; `devices`: the connected ones), or null (#9287): any of them could be written, whatever board was picked. */
export function firstFoundRefusal(tool, ids, devices) {
  const mine = devices.filter(d => ids.some(id => fitsUsbId(d, id)));
  return mine.length < 2 ? null : `${mine.length} boards of its kind are connected (${mine.map(deviceText).join('; ')}) and ${tool} cannot pick one by its serial number: connect only this device's board`;
}

/** Why a board programmed alone (Configure Target Device: no board picked) is refused with more than one device of its
 *  programmer's USB `ids` connected, or null (#9356, #9287's rule): `tool` would take the first one it finds. An id with a
 *  `name` is that product name's alone (xc3sprog compares it; a device listed with no name may have it). `act`: what the tool
 *  does to the board ('program', or 'use': a PROM's operations). */
export function severalFoundRefusal(tool, ids, devices, act = 'program') {
  const mine = devices.filter(d => ids.some(id => fitsUsbId(d, id) && (!id.name || !d.name || d.name === id.name)));
  return mine.length < 2 ? null : `${mine.length} devices of the board's USB kind are connected (${mine.map(deviceText).join('; ')}) and ${tool} would ${act} the first one it finds: connect only the board to ${act}`;
}

/** Program All's summary (#6651: each board in turn, after their programmers' lines): its heading, then a line a node
 *  (`nodes`: { id, status ('programmed' | 'failed' | 'refused' | 'given'), image, programmer, board, error }): programmed, its
 *  image by its programmer on its board; failed, the same and why; not programmed, why; a Pico's .uf2 given (#9231), to copy. */
export function summaryLines(nodes) {
  const line = r => {
    if (r.status === 'refused') return `  ${r.id}: not programmed: ${r.error}`;
    if (r.status === 'given') return `  ${r.id}: ${r.image} made, not written on its board: copy it to its RPI-RP2 drive`;
    const how = [r.image, r.programmer && `by ${r.programmer}`, r.board && `on ${r.board}`].filter(Boolean).join(' ');
    return r.status === 'programmed' ? `  ${r.id}: programmed, ${how}` : `  ${r.id}: failed, ${how}: ${r.error}`;
  };
  return nodes.length ? ['Program summary (each board in turn):', ...nodes.map(line)] : [];
}

/** Which lines of a Program's run are Silinx's own, said in the interface's language (#10298), the others a programmer's
 *  output, as it wrote them: a function of each line in turn (as core/bench-plan.js ownBuildLines, whose lines these are too: the
 *  firmware built first). `devices`: the ids of the devices programmed; the plan and the summary name theirs. */
export function ownProgramLines(devices = []) {
  const ids = new Set(devices), build = ownBuildLines(devices);
  let rows = false;
  return line => {
    const built = build(line);
    if (/^Program (?:plan|summary) \(/.test(line)) { rows = true; return true; }
    const row = rows && /^ {2}([A-Za-z]\w*): /.exec(line);
    if (row) { ids.add(row[1]); return true; }
    rows = false;
    return built || /^Program: \d/.test(line) || /^ERROR: the device\(s\) .+ not programmed$/.test(line)
      || ids.has(/^(?:(?:ERROR|WARNING|NOTE): )?([A-Za-z]\w*): /.exec(line)?.[1]) || ids.has(/^Building (\w+)'s bitstream first \(/.exec(line)?.[1]);
  };
}
