// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// gates-fpga on a board whose switches read '0' when on (#9753: the Mimas V2's, the Elbert V2's and the Certus-NX Versa's
// DIP switches). The other examples take the switches' level as a generic, SW_LOW (core/board-generics.js); gates is a
// schematic, which has none: its drawing gets a 4-bit inverter, inv_sw, between its port sw and its gates (the net sw_on),
// placed by hand in the drawing's own layout, and its test bench and its Try it stimuli give the switches inverted with it.
// On a board whose switches read '1' when on they go back to the example's. Only the example's own drawing is changed: its
// port sw, its wire and its four taps where the example has them; one the user changed there is left as it is.
// Used wherever an example's board is chosen or changed: New Project (server/project-create.js, web/js/project-store.js),
// Design Properties and Change… (server/mcp-settings.js, web/js/board-top.js) and the tests' projects
// (scripts/example-project.mjs). Isomorphic module.
import { viewHdl } from './view-hdl.js';
import { drawingHash, stampHdl } from './hdl-cache.js';

const TITLE = 'Logic gates: a 4-bit prime-number detector.';
const TAPS = { tap_d: 290, tap_c: 370, tap_b: 450, tap_a: 530 };
const INV = 'inv_sw', NET = 'sw_on';
// the port sw, and the bus from it to the first tap: the example's, and with the inverter between them
const PORT = { plain: { x: 120, y: 260 }, inverted: { x: 70, y: 260 } };
const BUS = { plain: [[120, 260], [160, 260], [160, 290]], inverted: [[160, 260], [160, 290]] };
const IN = [[70, 260], [80, 260]];
const NOTE = ` The switches read '0' when on: ${INV} turns them.`;
const NUMBER = 'std_logic_vector(to_unsigned(n, 4));';

const points = (w) => JSON.stringify((w.points || []).map((p) => [p.x, p.y]));
const at = (list) => list.map(([x, y]) => ({ x, y }));
const freeId = (list, letter) => { let n = 1; const ids = new Set(list.map((x) => x.id)); while (ids.has(letter + n)) n++; return letter + n; };

// whether a board's switches (resolveBoard's result) read '0' when on, for a top with no SW_LOW: those its `sw` goes on
function switchesLow(resolved) {
  const res = resolved?.resources || [], sw = res.find((r) => r.name === 'sw') || res.find((r) => r.group === 'Switches');
  return !!sw?.extra?.activeLow;
}

/** gates-fpga's drawing (its model) with its switches inverted (`low`) or as the example has it: the new model, or null when
 *  it is so already, or is not the example's drawing there. */
export function gatesDrawing(m, low) {
  if (!String(m?.description || '').startsWith(TITLE)) return null;
  const was = low ? 'plain' : 'inverted', to = low ? 'inverted' : 'plain';
  const port = (m.ports || []).find((p) => p.name === 'sw' && p.dir === 'in' && p.width === 4);
  const taps = Object.entries(TAPS).every(([name, y]) => m.symbols.some((s) => s.name === name && s.type === 'slice' && s.x === 160 && s.y === y));
  const bus = m.wires.find((w) => points(w) === JSON.stringify(BUS[was]));
  const inv = m.symbols.find((s) => s.name === INV), into = m.wires.find((w) => points(w) === JSON.stringify(IN));
  if (!port || port.x !== PORT[was].x || port.y !== PORT[was].y || !taps || !bus) return null;
  if (low ? inv || m.labels.some((l) => l.net === NET) : !inv || inv.type !== 'inv' || inv.x !== 80 || inv.y !== 250 || !into) return null;
  const d = structuredClone(m);
  Object.assign(d.ports.find((p) => p.id === port.id), PORT[to]);
  d.wires.find((w) => w.id === bus.id).points = at(BUS[to]);
  if (low) {
    d.symbols.push({ id: freeId(d.symbols, 'S'), type: 'inv', x: 80, y: 250, rot: 0, mirror: false, name: INV, params: { width: 4, bits: false } });
    d.wires.push({ id: freeId(d.wires, 'W'), points: at(IN), bus: true });
    d.labels.push({ id: freeId(d.labels, 'L'), x: 160, y: 280, net: NET });
    d.description += NOTE;
  } else {
    d.symbols = d.symbols.filter((s) => s.id !== inv.id);
    d.wires = d.wires.filter((w) => w.id !== into.id);
    d.labels = d.labels.filter((l) => l.net !== NET);
    d.description = d.description.replace(NOTE, '');
  }
  return d;
}

/** gates-fpga's test bench giving the switches inverted (`low`) or as the example does: its text, or null (nothing to change). */
export function gatesBench(text, low) {
  const s = String(text ?? ''), was = `sw <= ${low ? '' : 'not '}${NUMBER}`;
  if (!s.includes('uut: entity work.gates') || !s.includes(was)) return null;
  return s.replace(was, `sw <= ${low ? 'not ' : ''}${NUMBER}`);
}

const flipped = (v) => String(v).replace(/[01]/g, (b) => (b === '0' ? '1' : '0'));

/** A project made from gates-fpga for a board (resolveBoard's result): `texts` { path: text } its files, `project` its
 *  silinx.json. { files: { path: text } what to write, stimuli (its new ones, or null), path (its drawing), low, hdl: { path, lang,
 *  model } its drawing's HDL, written with no silinx-sync line }, or null: nothing to change. */
export function gatesChange(project, texts, resolved) {
  if (!resolved) return null;
  const low = switchesLow(resolved);
  for (const [path, text] of Object.entries(texts)) {
    if (!/\.sch\.json$/i.test(path) || !String(text).includes(TITLE)) continue;
    let m;
    try { m = gatesDrawing(JSON.parse(text), low); } catch { continue; }
    if (!m) continue;
    const drawing = `${JSON.stringify(m, null, 1)}\n`, files = { [path]: drawing };
    let hdl = null;
    if (m.generatedFile) {
      const r = viewHdl(path, drawing, { linked: () => false });
      if (!r?.text || r.errors.length) return null;
      files[m.generatedFile] = r.text;
      hdl = { path: m.generatedFile, lang: r.lang, model: m };
    }
    for (const f of project.files || []) {
      const tb = f.role === 'sim' && gatesBench(texts[f.path], low);
      if (tb) files[f.path] = tb;
    }
    const st = project.stimuli?.[m.name], sw = st?.inputs?.sw;
    const stimuli = Array.isArray(sw) ? { ...project.stimuli, [m.name]: { ...st, inputs: { ...st.inputs, sw: sw.map(flipped) } } } : null;
    return { files, stimuli, path, low, hdl };
  }
  return null;
}

/** gatesChange, its HDL with its silinx-sync line (core/hdl-cache.js), as Silinx writes a drawing's. */
export async function gatesForBoard(project, texts, resolved) {
  const r = gatesChange(project, texts, resolved);
  if (r?.hdl) r.files[r.hdl.path] = await stampHdl(r.files[r.hdl.path], await drawingHash(r.hdl.model), r.hdl.lang);
  return r;
}

/** The console's line of it. */
export const gatesForBoardText = (r, boardName) => (r.low
  ? `${r.path}: an inverter, ${INV}, after the switches, which read '0' when on on the ${boardName}; its test bench and its stimuli inverted with it.`
  : `${r.path}: its inverter ${INV} taken away, the ${boardName}'s switches read '1' when on; its test bench and its stimuli as the example's.`);
