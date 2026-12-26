// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What an FPGA example shows on a board alone, with nothing wired to it (#9792): something of it (an LED, the display, a VGA
// monitor, the serial port), or nothing until the user adds parts to the board's headers. Told from the board's table alone:
// the pins its constraints give the example's ports, each on a part of the board's own or on a connector for one of the
// user's. New Project marks the examples that show nothing (web/js/project-start-ui.js markExamples), and the MCP's
// list_examples and new_project_from_example say it, by this one rule, with vga-fpga where the board's clock is too slow for a
// picture (aloneMark); test/bare-boards.test.js records what every board
// shows, by its parts (isOwnPart, isKind). Loaded when it is asked for, never at the start. Isomorphic module.
import { boardAutoAssign } from '../packages/silinx-fpga/src/parts.js';
import { boardGenericValues } from './board-generics.js';
import { resolveBoard } from './devices.js';
import { VGA_CLOCKS } from './example-clock.js';

// a resource of parts the user wires; one that holds the board's own first, those bits (its label says it: "BTN0, BTN1 (KEY1, KEY2)")
const WIRED = /breadboard|on (the )?Pmod|PmodUSBUART|PmodVGA|VHDCI|adapter/i;
const FIRST = { 'tangnano20k btn': 2, 'tangnano4k btn': 2, 'tangnano4k-vga btn': 2, 'tangnano1k btn': 2, 'tangnano1k-vga btn': 2, 'certus-nx-versa sw': 4, 'certus-nx-versa-vga sw': 4,
  'ulx3s sw': 4, 'ulx3s-vga sw': 4 };
/** Whether the pin `i` of the resource `r` of the board `board` (its id) is on a part of the board's own. */
export const isOwnPart = (board, r, i) => (FIRST[`${board} ${r.name}`] ? i < FIRST[`${board} ${r.name}`]
  : r.group !== 'Headers' && r.group !== 'VHDCI' && !WIRED.test(r.label || ''));

const KIND = { led: /^led|^rgb/, sw: /^(sw|dip)/, btn: /^(btn|rst|reset|cpu|ck_rst|key|rot_center)/, seg: /^seg/, dp: /^dp/, an: /^an/, rx: /rx/, tx: /tx/, clk: /./ };
/** Whether the resource `r` is of the kind of part that the example's port `port` is for. */
export const isKind = (port, r) => (port.startsWith('vga') ? r.name.startsWith('vga') : !KIND[port] || KIND[port].test(r.name));

// the examples' top ports, each name:width (one bit of its own: the name alone), the outputs after >; the level generics
// each top has (gates-fpga, a schematic, has none: its LEDs' inverter stands for LED_LOW, core/example-levels.js)
const SHOWN = 'led:8 seg:7 dp an:4';
const PORTS = {
  'gates-fpga': 'sw:4 > led:2',
  'traffic-fpga': `clk sw:2 btn:1 > ${SHOWN}`,
  'blinky-fpga': `clk sw:4 btn:2 > ${SHOWN}`,
  'pong-fpga': `clk sw:2 btn:4 > ${SHOWN}`,
  'stopwatch-fpga': `clk sw:1 btn:4 > ${SHOWN}`,
  'clock-fpga': `clk sw:2 btn:4 > ${SHOWN}`,
  'vga-fpga': 'clk sw:1 btn:4 > vga_red:3 vga_green:3 vga_blue:2 vga_hsync vga_vsync',
  'isqrt-fpga': 'clk sw:8 > led:2 seg:7 dp an:4',
  'uart-fpga': `clk rx btn:1 > tx ${SHOWN}`,
  'micro80-fpga': `clk sw:8 > ${SHOWN}`,
  'lock-fpga': `clk sw:4 btn:3 > ${SHOWN}`,
  'selftest-fpga': `clk sw:8 btn:4 > ${SHOWN}`,
};
/** The top's ports of the FPGA example `name` as boardAutoAssign takes them, or null (not an FPGA example). */
export function examplePorts(name) {
  if (!Object.hasOwn(PORTS, name)) return null;
  return PORTS[name].split('>').flatMap((side, k) => side.trim().split(/\s+/).map((p) => {
    const [n, w] = p.split(':');
    return { name: n, dir: k ? 'out' : 'in', width: Number(w ?? 1), msb: w ? w - 1 : null, lsb: w ? 0 : null };
  }));
}

// the FPGA example `name` on the board `id`: { board, pins: its ports' bits by the board's constraints }, or null
function placed(name, id) {
  const ports = examplePorts(name), r = ports && resolveBoard(id);
  if (!r) return null;
  const board = { ...r.board, device: r.device, resources: r.resources };
  const generics = name !== 'gates-fpga' ? ['BTN_LOW', 'SW_LOW', 'LED_LOW', 'AN_LOW'] : boardGenericValues(board).LED_LOW ? ['LED_LOW'] : [];
  return { board, pins: Object.entries(boardAutoAssign(ports, board, { byDirection: true, generics }).assignments).map(([net, a]) => [net.toLowerCase().replace(/<.*/, ''), a.loc]) };
}

// a board chosen with its VGA, the "+ VGA" ones (their ids end so): its module is there, a picture seen on it (#10891)
const withVga = (board, r) => /-vga$/.test(board) && r.name.startsWith('vga');

/** Whether the FPGA example `name` shows nothing on the board `id` alone; false for a board or an example that is not an FPGA's. */
export function showsNothing(name, id) {
  const p = placed(name, id);
  if (!p) return false;
  const { board, pins } = p;
  const own = new Map();
  for (const x of board.resources) x.pins.forEach((p, i) => { if (isOwnPart(id, x, i) || withVga(id, x)) own.set(String(p).toUpperCase(), [...own.get(String(p).toUpperCase()) ?? [], x]); });
  const seen = new Set(pins.filter(([port, loc]) => own.get(String(loc ?? '').toUpperCase())?.some((x) => isKind(port, x))).map(([port]) => port));
  return !(seen.has('led') || (seen.has('seg') && seen.has('an')) || seen.has('vga_red') || seen.has('tx'));
}

/** What is said of an example that shows nothing on the board alone, after its name (New Project's list, the MCP's). */
export const NOTHING_ALONE = 'shows nothing on this board alone';

// a pixel's clock, in Hz, of vga-fpga's 640x480 at 60 Hz: no picture from a slower one, whatever is wired, unless the project
// has it made by the FPGA's own PLL, MMCM or DCM (#10609, core/example-clock.js)
const PIXEL_HZ = 25e6;
/** Why vga-fpga gives no picture on the board `id`, or null: another example, VGA outputs with no pin (on no connector, nor on a
 *  module's Pmod), a clock fast enough, the pixels' clock made there (VGA_CLOCKS). */
function noPicture(name, id) {
  const p = name === 'vga-fpga' && !Object.hasOwn(VGA_CLOCKS, String(id)) ? placed(name, id) : null;
  if (!p?.pins.some(([port, loc]) => port === 'vga_red' && loc)) return null;
  const hz = boardGenericValues(p.board).CLK_HZ;
  return hz < PIXEL_HZ ? `no picture: its ${Number((hz / 1e6).toFixed(3))} MHz clock is slower than a pixel's` : null;
}

/** The mark of the FPGA example `name` on the board `id` chosen alone: why it gives no picture, else NOTHING_ALONE, else null. */
export const aloneMark = (name, id) => noPicture(name, id) ?? (showsNothing(name, id) ? NOTHING_ALONE : null);
