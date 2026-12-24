// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Every FPGA board's switches and buttons in Try it, whatever their names (#10328: the MachXO3 Starter Kit's and the
// CrossLink-NX Evaluation Board's DIP switch sw_n and the Elbert V2's dip read as on, with no control): each input a
// board's description (core/boards*.js) has as a switch or a button, by its group or its label, read by a design with a
// port on each: off until used, at the level its data gives; its control turned by its name (core/bench-controls.js, the
// MCP's try_it's) changes its bit alone, and back. The expected levels are the descriptions' activeLow, no engine's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { emulationBoards, setBoardInput, watchBoards, withBoards } from '../core/bench-emu.js';
import { controlSteps } from '../core/bench-controls.js';
import { systemFromInputs, systemInputs } from '../core/bench-run.js';
import { normalizeSystem } from '../core/bench-doc.js';

// a board's switches and buttons as its description has them, one of a pin once (a header's over the same pin left out)
function ownInputs(r) {
  const taken = new Set();
  return r.resources.filter((x) => x.dir === 'in' && (/^(Switches|Buttons)$/.test(x.group) || /\b(switch|button)/i.test(x.label ?? '')) && x.pins.every((p) => !taken.has(p) && taken.add(p)));
}

// a lone board running a design with a port p_<name> on each of its inputs, q_<name> what it reads
async function reading(id) {
  const r = resolveBoard(id), own = ownInputs(r), vec = (x) => `std_logic_vector(${x.pins.length} downto 0)`;
  // (a bit more than its pins, the top one on no pin, so that a port of one pin is a vector too)
  const text = `library ieee; use ieee.std_logic_1164.all;
entity top is port(${own.map((x) => `p_${x.name} : in ${vec(x)}; q_${x.name} : out ${vec(x)}`).join('; ')}); end top;
architecture rtl of top is begin ${own.map((x) => `q_${x.name} <= p_${x.name};`).join(' ')} end rtl;`;
  const pins = Object.fromEntries(own.flatMap((x) => x.pins.map((p, i) => [`p_${x.name}<${i}>`, p])));
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 't', nodes: [{ id: 'fpga', kind: 'fpga', module: 'top', board: id, pins, interfaces: [] }], links: [] });
  const ports = { top: own.flatMap((x) => [{ name: `p_${x.name}`, dir: 'in', width: x.pins.length + 1 }, { name: `q_${x.name}`, dir: 'out', width: x.pins.length + 1 }]) };
  const ins = await systemInputs(sys, { ports, netlist: () => { throw new Error('not compiled'); }, firmware: () => '', engines: { fpga: 'event' }, rtl: () => ({ sources: [{ path: 'top.vhd', lang: 'vhdl', text }], top: 'top' }) });
  assert.equal(ins.error, undefined, id);
  const boards = emulationBoards(sys, ins), run = systemFromInputs(sys, withBoards(ins, boards));
  assert.equal(run.error, undefined, id);
  watchBoards(run.sim, boards);
  const names = own.flatMap((x) => x.pins.map((_, k) => `${x.name}${k}`));
  // (each input as it is read, on or off by its level)
  const on = () => own.flatMap((x) => x.pins.map((_, k) => (run.sim.nodes.get('fpga').value(`q_${x.name}[${k}]`) === (x.extra?.activeLow ? 0 : 1) ? `${x.name}${k}` : null))).filter(Boolean);
  return { boards, sim: run.sim, names, on };
}

test('#10328 every board\'s switches and buttons: off until used, each turned on and off by its name, alone', async () => {
  const wrong = [];
  let n = 0;
  for (const { id } of BOARDS) {
    const { boards, sim, names, on } = await reading(id);
    let t = 1e6;
    const step = () => { sim.run(t += 1e6); return on(); };
    const said = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${id} ${what}: ${JSON.stringify(got)}`); };
    said('at rest', step(), []);
    for (const c of names) {
      let s;
      try { s = controlSteps(boards, [{ node: 'fpga', control: c, on: true, at_ns: 0 }], 1e9)[0]; } catch (e) { wrong.push(`${id} ${c}: ${e.message}`); continue; }
      setBoardInput(sim, s.b, s.pin, true); said(`${c} on`, step(), [c]);
      setBoardInput(sim, s.b, s.pin, false); said(`${c} off`, step(), []);
      n++;
    }
  }
  assert.deepEqual(wrong, []);
  assert.ok(n > 400, `${n} switches and buttons`);
});

test('#10328 the boards whose switches have a name of their own', () => {
  const named = {};
  for (const b of BOARDS) for (const x of b.resources) if (x.group === 'Switches' && x.dir === 'in' && x.name !== 'sw') (named[x.name] ??= []).push(b.id);
  assert.deepEqual(named, { dip: ['elbert-v2'], dip_n: ['tangprimer20k', 'tangprimer20k-vga'],
    sw_n: ['machxo3-sk', 'machxo3-sk-vga', 'crosslink-nx-evn', 'crosslink-nx-evn-vga'] });
});
