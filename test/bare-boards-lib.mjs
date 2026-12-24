// What a board with nothing wired to it shows of an FPGA example (#9752, #9753, #8770): each example offered on each FPGA
// board (New Project's: all of them), its constraints made from the board, each port on a part of the board, on a connector
// for a part of the user's, or on no pin. Read from the boards' tables alone: nothing is built.
import fs from 'node:fs';
import { BOARDS } from '../core/boards.js';
import { resolveBoard } from '../core/devices.js';
import { compile, elaborate } from '../core/compile.js';
import { ucfPort } from '../core/board-constraints.js';
import { boardGenericValues } from '../core/board-generics.js';
import { boardAutoAssign } from '../packages/silinx-fpga/src/parts.js';
import { gatesChange } from '../core/example-levels.js';
import { EXAMPLES, example } from './examples-lib.mjs';

// a resource of parts the user wires; one that holds the board's own first, those bits (its label says it: "BTN0, BTN1 (KEY1, KEY2)")
const WIRED = /breadboard|on (the )?Pmod|PmodUSBUART|PmodVGA|VHDCI|adapter/i;
const FIRST = { 'tangnano20k btn': 2, 'tangnano4k btn': 2, 'tangnano4k-vga btn': 2, 'tangnano1k btn': 2, 'tangnano1k-vga btn': 2, 'certus-nx-versa sw': 4, 'certus-nx-versa-vga sw': 4 };
const isOwn = (board, r, i) => (FIRST[`${board} ${r.name}`] ? i < FIRST[`${board} ${r.name}`]
  : r.group !== 'Headers' && r.group !== 'VHDCI' && !WIRED.test(r.label || ''));
const KIND = { led: /^led|^rgb/, sw: /^(sw|dip)/, btn: /^(btn|rst|reset|cpu|ck_rst|key|rot_center)/, seg: /^seg/, dp: /^dp/, an: /^an/, rx: /rx/, tx: /tx/, clk: /./ };
const ofKind = (port, r) => (port.startsWith('vga') ? r.name.startsWith('vga') : !KIND[port] || KIND[port].test(r.name));
// the bits an example uses of a port wider than it needs
const NEEDS = { 'gates-fpga': { sw: '0123', led: '01' }, 'traffic-fpga': { led: '01567' }, 'lock-fpga': { led: '0124567' } };
const INPUTS = /^(sw|btn)$/;
const LEVEL = { led: 'LED_LOW', btn: 'BTN_LOW', sw: 'SW_LOW', an: 'AN_LOW' };

// gates, a schematic with no level generic: its inverters on this board (#9753), { sw?, led? }
const gatesFile = f => fs.readFileSync(new URL(`../examples/gates-fpga/${f}`, import.meta.url), 'utf8');
const GATES = JSON.parse(gatesFile('silinx.json')), GATES_FILES = { 'src/gates.sch.json': gatesFile('src/gates.sch.json') };
const gatesLevels = b => gatesChange(GATES, GATES_FILES, b)?.changed ?? {};
// a part's level: of a header's after the board's own (`first`), all at the own's where the port is on one of them
const partLow = (b, r, at) => {
  const own = r.first && b.resources.find(x => x.name === r.first);
  return !!(own && at.some(p => own.pins.includes(p)) ? own : r).extra?.activeLow;
};

const DESIGNS = EXAMPLES.map(name => {
  const ex = example(name), { top } = elaborate(compile(ex.design), ex.project.top);
  return { name, ports: top.ports.map(ucfPort), generics: top.params.map(g => g.name.toUpperCase()) };
});

/** An example on a board: { sees: 'C' (every port it uses on a part of the board), 'P' (something of it seen on the board: an
 *  LED, the display, a VGA monitor, the serial port) or 'N' (nothing), faults: [text] (a pin given twice, a port on another
 *  kind's part, a part read or lit at the wrong level) }. */
export function onBareBoard(b, d) {
  const inverted = d.name === 'gates-fpga' ? gatesLevels(b) : {};
  // (gates' inverter before its LEDs: they are the board's own, core/board-constraints.js topGenerics, #9792)
  const { assignments } = boardAutoAssign(d.ports, b, { byDirection: true, generics: inverted.led ? [...d.generics, 'LED_LOW'] : d.generics }), levels = boardGenericValues(b);
  const pins = b.resources.flatMap(r => r.pins.map((p, i) => ({ r, i, pin: String(p).toUpperCase() })));
  const faults = [], user = new Map(), own = {}, missing = [];
  const at = Object.fromEntries(Object.entries(assignments).map(([net, a]) => [net.toLowerCase(), a]));
  for (const p of d.ports) {
    own[p.name] = 0;
    for (let k = 0; k < p.width; k++) {
      const bit = p.msb === null ? 0 : Math.min(p.msb, p.lsb) + k, net = p.msb === null ? p.name : `${p.name}<${bit}>`;
      const pin = String(at[net.toLowerCase()]?.loc ?? '').toUpperCase(), parts = pins.filter(x => pin && x.pin === pin && isOwn(b.id, x.r, x.i));
      if (pin && user.has(pin)) faults.push(`${net} and ${user.get(pin)} both on ${pin}`);
      if (pin) user.set(pin, net);
      const part = parts.find(x => ofKind(p.name, x.r)), g = LEVEL[p.name];
      // (its level, the header's parts too: what the user is told to wire)
      const wired = part ?? pins.find(x => pin && x.pin === pin && x.r.name === p.name);
      const portPins = Object.entries(at).filter(([n]) => n.replace(/<.*/, '') === p.name).map(([, a]) => String(a.loc));
      if (g && wired && partLow(b, wired.r, portPins) !== (inverted[p.name] ?? (d.generics.includes(g) ? levels[g] ?? g === 'AN_LOW' : g === 'AN_LOW'))) faults.push(`${net} at the wrong level`);
      // (a switch's port on a button and a button's on a switch: allowed, both inputs of the user's, #8356)
      // (an LED on a line its board's data says it `shares` with this port: the Tang Nano 4K's on the display's DP, #10299)
      for (const x of parts) if (!ofKind(p.name, x.r) && x.r.shares !== p.name && !(INPUTS.test(p.name) && (KIND.sw.test(x.r.name) || KIND.btn.test(x.r.name)))) faults.push(`${net} on ${x.r.name}<${x.i}>`);
      if (!part) { if (NEEDS[d.name]?.[p.name]?.includes(String(bit)) ?? true) missing.push(net); continue; }
      own[p.name]++;
    }
  }
  const seen = own.led || (own.seg && own.an) || own.vga_red || own.tx;
  return { sees: !seen ? 'N' : missing.length || faults.length ? 'P' : 'C', faults };
}

/** Every FPGA board: { board: { sees: a letter an example (EXAMPLES' order), faults: { example: [text] } } }. */
export function bareBoards() {
  return Object.fromEntries(BOARDS.map(({ id }) => {
    const r = resolveBoard(id), b = { ...r.board, device: r.device, resources: r.resources }, each = DESIGNS.map(d => [d.name, onBareBoard(b, d)]);
    return [id, { sees: each.map(([, x]) => x.sees).join(''), faults: Object.fromEntries(each.filter(([, x]) => x.faults.length).map(([n, x]) => [n, x.faults])) }];
  }));
}
