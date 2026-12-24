// The inputs a board has on a header or a Pmod for the examples (sw, btn, rx: "(a breadboard)") with nothing wired there
// (#9752): each has the pull that reads as off, by its level in the board's table, in the constraints file of every example
// too. Without it a Gowin's pin reads '1' (its IBUF's pull-up when none is asked) and a GateMate's floats: blinky's sw(0)
// held it in reset on a bare board. The boards still without theirs are listed, each with its reason; a new board is not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, findBoard } from '../core/devices.js';
import { headerPull } from '../core/boards-family.js';
import { exampleBoardBench } from '../core/board-example-bench.js';
import { circuitNets } from '../core/circuit-net.js';
import { EXAMPLES, example, exampleUcf } from './examples-lib.mjs';
import './ui/core-hooks.js';

const { readPins } = await import('../web/js/constraints-format.js');

// (the iCEBreaker's switches are a PmodSWT's, which drives both levels; the MachXO's and the Nexus' inputs are pulled down by default)
const WITHOUT = /^(icebreaker|step-mxo2|machxo3-sk|crosslink-nx-evn)(-vga)?$/;
const onHeader = r => r.dir === 'in' && /\(a breadboard\)/.test(r.label || '');
const off = r => (r.extra?.activeLow || r.group === 'UART' ? 'up' : 'down');
const PULLED = BOARDS.filter(b => !WITHOUT.test(b.id) && b.resources.some(onHeader));

test('#9752 headerPull: down for an input active high or of no level, up for one active low and a serial rx; a pull of its own, an output and a part of the board as they are', () => {
  const r = { dir: 'in', label: 'Switches on J5 (a breadboard)', group: 'Switches' };
  assert.equal(headerPull(r).pull, 'down');
  assert.equal(headerPull({ ...r, extra: { activeHigh: true } }).pull, 'down');
  assert.equal(headerPull({ ...r, extra: { activeLow: true } }).pull, 'up');
  assert.equal(headerPull({ ...r, group: 'UART' }).pull, 'up');
  for (const same of [{ ...r, pull: 'up' }, { ...r, dir: 'out' }, { ...r, label: 'DIP switch' }, { dir: 'in' }]) assert.equal(headerPull(same), same);
});

test('#9752 every board\'s inputs on a header pulled to off, by their level', () => {
  for (const id of ['tangnano9k', 'tangnano20k', 'tangnano4k', 'tangnano1k', 'tangprimer20k', 'tangprimer25k', 'gatemate-evb']) for (const v of id === 'tangnano20k' ? [id] : [id, `${id}-vga`]) {
    assert.ok(PULLED.some(b => b.id === v), v);
  }
  for (const b of PULLED) for (const r of b.resources.filter(onHeader)) assert.equal(r.pull, off(r), `${b.id} ${r.name}`);
  // (the iCE40's: no pull-down, so active low, pulled up)
  for (const id of ['icestick', 'icestick-vga', 'upduino']) for (const name of ['sw', 'btn']) {
    const r = findBoard(id).resources.find(x => x.name === name);
    assert.deepEqual([r.extra, r.pull], [{ activeLow: true }, 'up'], `${id} ${name}`);
  }
});

test('#9752 every example\'s constraints on these boards: each switch, button and rx on a header pulled to off, at the level the top reads it', () => {
  let seen = 0;
  for (const b of PULLED) for (const name of EXAMPLES) {
    const { text, device } = exampleUcf(name, { board: b.id }), at = readPins(device, text).assignments;
    for (const r of findBoard(b.id).resources.filter(onHeader)) {
      const own = r.first && b.resources.find(x => x.name === r.first);
      for (const [net, a] of Object.entries(at)) {
        if (net.replace(/[[<(].*$/, '') !== r.name || !r.pins.includes(a.loc) || own?.pins.includes(a.loc)) continue;
        // (the board's own parts first: the whole bus at their level)
        const level = own && Object.values(at).some(x => own.pins.includes(x.loc)) ? own : r;
        assert.equal(a.pull, off({ ...level, group: r.group }), `${b.id} ${name} ${net}`);
        seen++;
      }
    }
  }
  assert.ok(seen > 200, String(seen));
});

test('#9752 the bench an example gets on these boards (#10324): a switch\'s or a button\'s resistor pulls as the FPGA\'s pin does, never against it', async () => {
  let seen = 0;
  // (selftest: all the switches and all the buttons)
  const { project, sources } = example('selftest-fpga'), files = Object.fromEntries(sources.map(s => [s.path, s.text]));
  for (const b of PULLED) {
    const board = findBoard(b.id), text = await exampleBoardBench({ ...project, board: b.id, device: board.device }, files);
    if (!text) continue;
    const m = JSON.parse(text), { nets, pinNet } = circuitNets(m), cst = exampleUcf('selftest-fpga', { board: b.id });
    const at = Object.fromEntries(Object.entries(readPins(cst.device, cst.text).assignments).map(([k, a]) => [k.replace(/[[\]<>()]/g, ''), a.pull]));
    for (const p of m.parts.filter(q => /^(spdt|button)$/.test(q.type))) {
      const net = nets[pinNet.get(`${p.id}.2`)].pins.map(q => m.parts.find(x => x.id === q.part).type), port = p.label.replace(/[[\]]/g, '');
      assert.ok(port in at, `${b.id} ${port}`);
      if (!at[port]) continue;   // (no pull asked for: a pin of the board's own)
      assert.deepEqual(net.filter(t => /^pull-/.test(t)), [`pull-${at[port]}`], `${b.id} ${port}`);
      seen++;
    }
  }
  assert.ok(seen > 40, String(seen));
});
