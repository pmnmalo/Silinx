// The project of a sequence of the random search of live sharing's races, and what a person changes in each kind of drawing.
import { viewHdl } from '../../core/view-hdl.js';
import { drawingHash, stampHdl } from '../../core/hdl-cache.js';

const pick = (r, l) => l[Math.floor(r() * l.length)];
let count = 0;
const fresh = (list, letter) => { let k = 1; while (list.some(x => x.id === `${letter}${k}`)) k++; return `${letter}${k}`; };

/** By kind: change(model, r, { name }) changes the model in place as a person would, one thing: what it was (null: nothing);
 *  name() a mark, a name found nowhere else. */
export const DRAW = {
  fsm: {
    change(m, r, { name }) {
      const x = r(), s = pick(r, m.states), t = pick(r, m.transitions);
      if (x < 0.25) { const id = fresh(m.states, 's'), n = name(); m.states.push({ id, name: n, x: 60 * (1 + Math.floor(r() * 10)), y: 60 * (1 + Math.floor(r() * 6)), outputs: {} }); const from = pick(r, m.states); m.transitions.push({ id: fresh(m.transitions, 't'), from: from.id, to: id, cond: 'go' }); m.transitions.push({ id: fresh(m.transitions, 't'), from: id, to: from.id, cond: '' }); return `adds the state ${n} (${id}), joined to ${from.name}`; }
      if (!s) return null;
      if (x < 0.45) { const n = name('set'), was = s.name; s.name = n; return `renames the state ${was} ${n}`; }
      if (x < 0.65) { s.x += 20 * Math.ceil(r() * 5); return `moves the state ${s.name}`; }
      if (x < 0.75 && m.states.length > 1) { m.states = m.states.filter(y => y !== s); m.transitions = m.transitions.filter(y => y.from !== s.id && y.to !== s.id); if (m.initial === s.id) m.initial = m.states[0].id; return `deletes the state ${s.name}`; }
      if (x < 0.8) { const to = pick(r, m.states); m.transitions.push({ id: fresh(m.transitions, 't'), from: s.id, to: to.id, cond: 'stop' }); return `joins ${s.name} to ${to.name}`; }
      if (x < 0.86 && t) { t.cond = pick(r, ['go', 'stop', '!go', 'go & stop']); return `changes the condition of ${t.id}`; }
      const n = name(); m.inputs.push({ name: n, width: 1 }); return `adds the input ${n}`;
    },
  },
};

const FSM = { version: 1, kind: 'fsm', name: 'm', lang: 'vhdl', type: 'moore', clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, encoding: 'binary', style: '2process',
  inputs: [{ name: 'go', width: 1 }, { name: 'stop', width: 1 }], outputs: [{ name: 'lamp', width: 1, default: '0' }],
  states: [{ id: 's1', name: 'IDLE', x: 120, y: 120, outputs: {} }, { id: 's2', name: 'RUN', x: 360, y: 120, outputs: { lamp: '1' } }, { id: 's3', name: 'DONE', x: 360, y: 300, outputs: {} }],
  transitions: [{ id: 't1', from: 's1', to: 's2', cond: 'go' }, { id: 't2', from: 's2', to: 's3', cond: 'stop' }, { id: 't3', from: 's3', to: 's1', cond: '' }], initial: 's1', generatedFile: 'src/m.vhd' };

const TEXT = ['-- a', 'library ieee;', '-- first line', '-- the line all are at, here', '-- the line after', 'entity a is', 'end entity;', '', 'architecture x of a is', 'begin', 'end architecture;', ''].join('\n');

/** { files, json, kinds }: a small project, its drawing's HDL made from it. */
export async function fixture() {
  const files = { 'src/a.vhd': TEXT, 'notes.txt': 'notes\nhere\nend\n', 'src/m.fsm.json': JSON.stringify(FSM, null, 2) };
  const hdl = viewHdl('src/m.fsm.json', files['src/m.fsm.json'], { linked: () => false });
  files['src/m.vhd'] = await stampHdl(hdl.text, await drawingHash(FSM), 'vhdl');
  void count;
  return { files, kinds: ['fsm'], json: { version: 1, name: 'lab', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, board: 'basys2', top: 'a', files: [{ path: 'src/a.vhd', lang: 'vhdl', role: 'design' }, { path: 'src/m.vhd', lang: 'vhdl', role: 'design' }], constraints: '', impl: {}, preferredLanguage: 'vhdl' } };
}
