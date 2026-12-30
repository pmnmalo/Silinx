// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// gates-fpga on a board whose switches read '0' when on (the Mimas V2's, the Elbert V2's and the Certus-NX Versa's DIP
// switches, the iCEstick's and the UPduino's on their headers, #9752) or whose LEDs light at '0' (the OrangeCrab + VGA's and the Tang Nano 1K + VGA's, their RGB LEDs, #10299), #9753. The other examples take the levels as
// generics, SW_LOW and LED_LOW (core/board-generics.js); gates is a schematic, which has none: its drawing gets a 4-bit
// inverter, inv_sw, between its port sw and its gates (the net sw_on), and a 2-bit one, inv_led, between its gates and its
// port led (the net led_on), each on its own, placed by hand in the drawing's own layout, within the sheet's frame (the switches' upright on the bus, above its first tap: at the port's left its name crossed the frame, #10112); its test bench and its Try it
// stimuli give the switches inverted, and expect the LEDs inverted, with them. On another board they go back to the
// example's. Only the example's own drawing is changed: a port, its wire and the symbols beside it where the example has
// them; one the user changed there is left as it is.
// Used wherever an example's board is chosen or changed: New Project (server/project-create.js, web/js/project-store.js),
// Design Properties and Change… (server/mcp-settings.js, web/js/board-top.js, core/device-change-apply.js) and the tests'
// projects (scripts/example-project.mjs). Isomorphic module.
import { viewHdl } from './view-hdl.js';
import { severalDevices } from './project-devices.js';
import { stimuliOf, stimuliWith } from './stimuli-place.js';
import { drawingHash, stampHdl } from './hdl-cache.js';

const TITLE = 'Logic gates: a 4-bit prime-number detector.';
// each side: its port (where it is, `plain` as the example has it, `inverted` with the inverter), the symbols beside it (left
// where they are), the wire from it, the inverter, the wire added with it, its net and its line in the description
const SIDES = {
  sw: {
    port: { name: 'sw', dir: 'in', width: 4 }, plain: { x: 120, y: 260 }, inverted: { x: 120, y: 170 },
    beside: [['tap_d', 'slice', 160, 290], ['tap_c', 'slice', 160, 370], ['tap_b', 'slice', 160, 450], ['tap_a', 'slice', 160, 530]],
    wire: { plain: [[120, 260], [160, 260], [160, 290]], inverted: [[160, 270], [160, 290]] },
    inv: { name: 'inv_sw', x: 150, y: 190, rot: 90 }, added: [[120, 170], [160, 170], [160, 190]], label: { net: 'sw_on', x: 160, y: 280 },
    note: " The switches read '0' when on: inv_sw turns them.",
  },
  led: {
    port: { name: 'led', dir: 'out', width: 2 }, plain: { x: 1200, y: 980 }, inverted: { x: 1320, y: 980 },
    beside: [['join_led', 'busjoin', 1100, 960]],
    wire: { plain: [[1160, 980], [1200, 980]], inverted: [[1160, 980], [1200, 980]] },
    inv: { name: 'inv_led', x: 1200, y: 970, rot: 0 }, added: [[1280, 980], [1320, 980]], label: { net: 'led_on', x: 1160, y: 980 },
    note: " The LEDs light at '0': inv_led turns them.",
  },
};
const NUMBER = 'std_logic_vector(to_unsigned(n, 4));';
// (the test bench's expected outputs, and its comment on them: the LEDs lit at '1', and at '0')
const PRIME = { plain: 'PRIME : std_logic_vector(0 to 15) := "0011010100010100";', inverted: 'PRIME : std_logic_vector(0 to 15) := "1100101011101011";' };
const PRIME_NOTE = { plain: "'1' for the primes", inverted: "'0' (an LED lit) for the primes" };

const same = (w, pts) => JSON.stringify((w.points || []).map((p) => [p.x, p.y])) === JSON.stringify(pts);
const at = (list) => list.map(([x, y]) => ({ x, y }));
const freeId = (list, letter) => { let n = 1; const ids = new Set(list.map((x) => x.id)); while (ids.has(letter + n)) n++; return letter + n; };

// whether a board's switches (resolveBoard's result) read '0' when on and its LEDs light at '0', for a top with no SW_LOW and
// no LED_LOW: those its `sw` and its `led` go on
function boardLevels(resolved) {
  const res = resolved?.resources || [], low = (name, group) => !!(res.find((r) => r.name === name) || res.find((r) => r.group === group))?.extra?.activeLow;
  // (its `led` on the board's own LEDs first, a header's `first`: at their level, #9792)
  const own = res.find((r) => r.name === res.find((x) => x.name === 'led')?.first);
  return { sw: low('sw', 'Switches'), led: own ? !!own.extra?.activeLow : low('led', 'LEDs') };
}

// one side of the drawing `d` (changed in place) inverted (`low`) or as the example has it: whether it changed
function side(d, k, low) {
  const S = SIDES[k], was = low ? 'plain' : 'inverted', to = low ? 'inverted' : 'plain';
  const port = (d.ports || []).find((p) => p.name === S.port.name && p.dir === S.port.dir && p.width === S.port.width);
  const beside = S.beside.every(([name, type, x, y]) => d.symbols.some((s) => s.name === name && s.type === type && s.x === x && s.y === y));
  const wire = d.wires.find((w) => same(w, S.wire[was]));
  const inv = d.symbols.find((s) => s.name === S.inv.name), added = d.wires.find((w) => same(w, S.added));
  if (!port || port.x !== S[was].x || port.y !== S[was].y || !beside || !wire) return false;
  if (low ? inv || d.labels.some((l) => l.net === S.label.net) : !inv || inv.type !== 'inv' || inv.x !== S.inv.x || inv.y !== S.inv.y || (inv.rot || 0) !== S.inv.rot || !added) return false;
  Object.assign(port, S[to]);
  wire.points = at(S.wire[to]);
  if (low) {
    d.symbols.push({ id: freeId(d.symbols, 'S'), type: 'inv', x: S.inv.x, y: S.inv.y, rot: S.inv.rot, mirror: false, name: S.inv.name, params: { width: S.port.width, bits: false } });
    d.wires.push({ id: freeId(d.wires, 'W'), points: at(S.added), bus: true });
    d.labels.push({ id: freeId(d.labels, 'L'), x: S.label.x, y: S.label.y, net: S.label.net });
    d.description += S.note;
  } else {
    d.symbols = d.symbols.filter((s) => s !== inv);
    d.wires = d.wires.filter((w) => w !== added);
    d.labels = d.labels.filter((l) => l.net !== S.label.net);
    d.description = d.description.replace(S.note, '');
  }
  return true;
}

/** gates-fpga's drawing (its model) with its switches and its LEDs inverted or as the example has them, `levels` { sw, led }
 *  (true: inverted): { model, changed: { sw?, led? } (the new level of each side changed) }, or null when it is so already, or
 *  is not the example's drawing there. */
export function gatesDrawing(m, levels) {
  if (!String(m?.description || '').startsWith(TITLE)) return null;
  const model = structuredClone(m), changed = {};
  for (const k of ['sw', 'led']) if (side(model, k, !!levels[k])) changed[k] = !!levels[k];
  return Object.keys(changed).length ? { model, changed } : null;
}

/** Whether gates-fpga's drawing (its text) has its LEDs' inverter; undefined: not the example's drawing. */
export function ledsInverted(text) {
  let m;
  try { m = JSON.parse(text); } catch { return undefined; }
  return String(m?.description || '').startsWith(TITLE) ? (m.symbols ?? []).some((s) => s.name === SIDES.led.inv.name && s.type === 'inv') : undefined;
}

/** gates-fpga's test bench giving the switches and expecting the LEDs inverted (true) or as the example does (false), `changed`
 *  { sw?, led? }: its text, or null (nothing to change). */
export function gatesBench(text, changed) {
  const s = String(text ?? '');
  if (!s.includes('uut: entity work.gates')) return null;
  let out = s;
  if ('sw' in changed) out = out.replace(`sw <= ${changed.sw ? '' : 'not '}${NUMBER}`, `sw <= ${changed.sw ? 'not ' : ''}${NUMBER}`);
  const [was, to] = changed.led ? ['plain', 'inverted'] : ['inverted', 'plain'];
  if ('led' in changed && out.includes(PRIME[was])) out = out.replace(PRIME[was], PRIME[to]).replace(PRIME_NOTE[was], PRIME_NOTE[to]);
  return out === s ? null : out;
}

const flipped = (list) => list.map((v) => String(v).replace(/[01]/g, (b) => (b === '0' ? '1' : '0')));

// a module's stimuli with the sides changed inverted, or null
function gatesStimuli(st, changed) {
  const sw = 'sw' in changed && Array.isArray(st?.inputs?.sw), led = 'led' in changed && Array.isArray(st?.expected?.led);
  if (!sw && !led) return null;
  return { ...st, ...(sw && { inputs: { ...st.inputs, sw: flipped(st.inputs.sw) } }), ...(led && { expected: { ...st.expected, led: flipped(st.expected.led) } }) };
}

/** A project made from gates-fpga for a board (resolveBoard's result): `texts` { path: text } its files, `project` its
 *  silinx.json. { files: { path: text } what to write, stimuli (its new ones, or null), path (its drawing), changed: { sw?, led? },
 *  hdl: { path, lang, model } its drawing's HDL, written with no silinx-sync line }, or null: nothing to change. */
export function gatesChange(project, texts, resolved) {
  if (!resolved) return null;
  for (const [path, text] of Object.entries(texts)) {
    if (!/\.sch\.json$/i.test(path) || !String(text).includes(TITLE)) continue;
    let r;
    try { r = gatesDrawing(JSON.parse(text), boardLevels(resolved)); } catch { continue; }
    if (!r) continue;
    const { model: m, changed } = r, drawing = `${JSON.stringify(m, null, 1)}\n`, files = { [path]: drawing };
    let hdl = null;
    if (m.generatedFile) {
      const v = viewHdl(path, drawing, { linked: () => false });
      if (!v?.text || v.errors.length) return null;
      files[m.generatedFile] = v.text;
      hdl = { path: m.generatedFile, lang: v.lang, model: m };
    }
    for (const f of project.files || []) {
      const tb = f.role === 'sim' && gatesBench(texts[f.path], changed);
      if (tb) files[f.path] = tb;
    }
    const st = gatesStimuli(stimuliOf(project, m.name, path), changed);
    return { files, stimuli: st && stimuliWith(project, m.name, path, st, { shared: severalDevices(project) }), path, changed, hdl };
  }
  return null;
}

/** gatesChange, its HDL with its silinx-sync line (core/hdl-cache.js), as Silinx writes a drawing's. */
export async function gatesForBoard(project, texts, resolved) {
  const r = gatesChange(project, texts, resolved);
  if (r?.hdl) r.files[r.hdl.path] = await stampHdl(r.files[r.hdl.path], await drawingHash(r.hdl.model), r.hdl.lang);
  return r;
}

/** The console's lines of it, one a side changed. */
export function gatesForBoardLines(r, boardName) {
  const { sw, led } = r.changed, rest = 'its test bench and its stimuli', out = [];
  if (sw === true) out.push(`${r.path}: an inverter, inv_sw, after the switches, which read '0' when on on the ${boardName}; ${rest} inverted with it.`);
  if (sw === false) out.push(`${r.path}: its inverter inv_sw taken away, the ${boardName}'s switches read '1' when on; ${rest} as the example's.`);
  if (led === true) out.push(`${r.path}: an inverter, inv_led, before the LEDs, which light at '0' on the ${boardName}; ${rest} inverted with it.`);
  if (led === false) out.push(`${r.path}: its inverter inv_led taken away, the ${boardName}'s LEDs light at '1'; ${rest} as the example's.`);
  return out;
}
