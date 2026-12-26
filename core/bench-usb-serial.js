// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor board's USB serial port as a terminal (#5885, docs/SPECIFICATION.md, Emulation): an Arduino Uno's or Nano's
// Serial (D1, D0: its ATmega16U2's, its FT232RL's or its CH340's USB serial port; a Pro Mini's its adapter's, #10121) and the Explorer 16/32's USB-UART
// (the MCP2221A, RF5 and RF4: the UART its program maps there through PPS) are a terminal of their own, `<id>.usb`, when
// the board is alone in its System (a single device project's, #5756), or with its shield (#5898, #6172: the single device project's circuit
// around it, its bench, #6477), no link takes the UART and no other wire uses its pins: what the program sends shows there, a line typed reaches the
// program, at the node's UART's baud and frame when it declares one, else 9600 8N1 (a wrong baud gives garbage, as on a
// real terminal). A Raspberry Pi Pico's and an ESP32's USB console is their REPL's (`<id>.repl`, core/bench-build.js); an
// ESP32-C3's in C (#9232) is its UART0's, GPIO21 and GPIO20 (its board's `cConsole`: its library's printf, at 115200 8N1), no
// interface of the board's: shown as its REPL is, whatever else is on the bench, while no wire uses its pins.
// An Arduino Leonardo's Serial is its chip's own USB (#10121: its board's `usbCdc`): its terminal is `<id>.usb` too, whatever is on
// the bench, no UART's pins nor baud (core/bench-build.js, core/bench-sim-avr-usb.js).
// The terminal is a node of the scheduler, `<id>_usb`, its two wires the plan's (core/bench-build.js systemPlan).
// Isomorphic module (browser + Node).
import { boardKind, nodeMcuBoard } from './bench-doc.js';
import { MCU_KINDS } from './device-classes.js';

/** The terminal of node `id`'s USB serial port, as the terminals are named. */
export const usbTerminalId = id => `${id}.usb`;
/** Whether the terminal `id` is a board's USB serial port. */
export const isUsbTerminal = id => /\.usb$/.test(String(id));
/** Its node of the scheduler (`<id>_usb`: no dot, a waveform's scope). */
export const usbSimNode = id => `${id}_usb`;

/** The USB serial port of the node `n` of `sys`: { id (its terminal's), node, uart (its UART's name), tx, rx (the board's
 *  pins), baud, frame }, or null (not a processor board with one, or its UART a link's). */
export function usbSerialOf(sys, n) {
  const b = n?.board && nodeMcuBoard(n), c = b?.cConsole;
  if (c) return n.lang === 'c' ? { id: usbTerminalId(n.id), node: n.id, uart: c.uart, tx: c.tx, rx: c.rx, baud: c.baud, frame: '8N1', console: true } : null;
  const name = b?.usbUart ?? MCU_KINDS[boardKind(b)]?.usbUart, u = name && b.uarts?.[name];
  if (!u) return null;
  const f = (n.interfaces || []).find(x => x.kind === 'uart' && x.name === name);
  const end = f && `${n.id}.${f.name}`;
  if (end && (sys?.links || []).some(l => l.a === end || l.b === end)) return null;
  return { id: usbTerminalId(n.id), node: n.id, uart: name, tx: u.tx, rx: u.rx, baud: f?.baud ?? 9600, frame: f?.frame ?? '8N1' };
}

/** The plan's USB serial ports (`wires`: the plan's so far, `held`: the pins held at 0, `node.pin`): [usbSerialOf's], and
 *  their wires pushed onto `wires` (the board's TX to its terminal's RX, the terminal's TX to its RX); a port whose pins
 *  another wire uses (a shield's, a GPIO link's) has none, nor a board with other nodes than its shield (a System's, its
 *  pins its links'). */
export function usbSerialPlan(sys, wires, held = []) {
  const used = new Set([...wires.flatMap(w => [w.from, w.to]), ...held]), out = [];
  for (const n of sys.nodes || []) {
    const u = usbSerialOf(sys, n);
    // (a board alone, or with its shield or its bench, #6477: no other node but circuits; a program's console always)
    if (!u || (!u.console && sys.nodes.some(x => x.id !== n.id && !x.circuit)) || used.has(`${n.id}.${u.tx}`) || used.has(`${n.id}.${u.rx}`)) continue;
    const t = usbSimNode(n.id), uart = { kind: 'uart', link: u.id, baud: u.baud, frame: u.frame };
    wires.push({ name: `${t}_rx`, ...uart, from: `${n.id}.${u.tx}`, to: `${t}.rx` }, { name: `${t}_tx`, ...uart, from: `${t}.tx`, to: `${n.id}.${u.rx}` });
    out.push(u);
  }
  return out;
}

/** The caption of the terminal of a board whose chip has its own USB (`name`: its `usbCdc`). */
export const usbCdcCaption = (node, name) => `${node} · ${name} (USB)`;
/** A USB serial terminal's caption: its node, its port and its baud and frame. */
export const usbCaption = u => `${u.node} · ${u.uart} (USB) · ${u.baud} ${u.frame}`;
