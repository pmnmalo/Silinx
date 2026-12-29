// A project's KiCad parts (#4280, #4278, docs/CIRCUITS.md): the KiCad symbol libraries of its parts/ folder (a
// .kicad_sym, a .kicad_symdir folder; their footprints in .pretty folders) are its circuits' parts, kept as KiCad
// wrote them: nothing converted is stored. Each symbol is a part, its type its library's path and its name
// (parts/gates.kicad_sym#74HC00), read again (core/kicad-sym.js, core/kicad-mod.js) whenever a circuit is. KiCad's parts
// have no logic: a symbol behaves as a part of Silinx's library when
//   - its property Silinx.Model names it (written in the file: KiCad keeps a property it does not know), or
//   - its part number is one of the library's (SN74LS00N, 74HC00, CD4011BE: the 7400, the 4011);
//   - or it is an LED, a slide switch or a push button by what its symbol says (core/circuit-kicad-parts.js, #4349);
// and its pins are that part's, pin by pin (their numbers and directions); it is then that part, its pins in the
// library part's places, under its own name (its Value), datasheet and source. Silinx.Family ('ttl' / 'cmos') makes
// its inputs read as that family's. A Silinx.Model naming another part of the library (its supply, a display: #4290) is
// drawn only, its pins where they are. Any other symbol is drawn only: its pins in its footprint's places on the 0.1 inch
// grid (a .kicad_mod of the project, else its footprint's name: DIP-14_W7.62mm, PinHeader_1x04_P2.54mm), not
// simulated, its pins driving nothing. A symbol with no through-hole footprint is no part: it does not plug into a
// breadboard. Silinx.Footprint gives a symbol a footprint its file has not (a breakout's), Silinx.Pins its pins' types where KiCad's are wrong (#9236). Silinx.Source, Silinx.Author
// and Silinx.Licence say where it comes from. Isomorphic module.
import { PARTS, setProjectParts, setModuleParts } from './circuit-parts.js';
import { dip } from './circuit-ics.js';
import { readKicadSymLib, readKicadSymDir, pinText, footprintFilters, PIN_TYPES } from './kicad-sym.js';
import { readKicadFootprint, gridPins, packageOfFootprint, originPad, GRID_MM } from './kicad-mod.js';
import { modelPins } from './circuit-kicad-hdl.js';
import { DISCRETE, discreteModel, discretePins } from './circuit-kicad-parts.js';

const LIB_RE = /^parts\/[^/]+\.kicad_sym$/i, DIR_FILE_RE = /^(parts\/[^/]+\.kicad_symdir)\/[^/]+\.kicad_sym$/i, FP_RE = /^parts\/([^/]+)\.pretty\/([^/]+)\.kicad_mod$/i;
/** Whether a project's file is one of its KiCad parts' files (a library, a symbol of a folder, a footprint). */
export const isKicadPartFile = (path) => LIB_RE.test(path) || DIR_FILE_RE.test(path) || FP_RE.test(path);
/** A project part's type: its library's path and its symbol's name. */
export const kicadPartType = (lib, symbol) => `${lib}#${symbol}`;

// ------------------------------------------------------------------ a part number
// (KiCad's _Split symbols, #4397: the same chip, its units split another way; LV4T: TI's level translating gates, #9236; CBT: TI's bus
// switches, #9237)
const SERIES74 = /^(?:SN|DM|MC|HD|MM|CD|IN|N)?(?:74|54)(?:CBTLV|CBTD|CBT|ALVC|AHCT|ALS|AHC|ABT|ACT|HCT|HCU|LVC|LCX|LV\dT|AC|AS|HC|LS|LV|F|S|H|L|C)?(\d{2,4})(?:[A-Z][A-Z0-9-]*)?(?:_SPLIT)?$/;
const SERIES4000 = /^(?:CD|HEF|MC1|MC|TC|NTE)?(40\d{3}|4\d{3})(?:[A-Z][A-Z0-9-]*)?$/;
/** The library part a part number is (SN74LS00N, 74HC00, CD4011BE → '7400', '4011'), or null. */
export function partOfNumber(number) {
  const s = String(number ?? '').trim().toUpperCase().replace(/^[^:]*:/, '');
  const m = SERIES74.exec(s), c = !m && SERIES4000.exec(s);
  // (Motorola's 14529, no 4000 series' number of its own, and National's MM74C923, #9237)
  // (a monostable's pulse is its family's own, #9237: only those whose data sheets were read)
  const mono = /^(?:(?:CD|SN)?74HCT?(123)|(?:SN)?(74AHCT123)|(?:SN)?(?:74|54)(?:LS)?(121)|(?:SN)?(?:74|54)LS(12[23]|221)|(?:CD1?|MC1|1)?(4098|4528|4538))(?:[A-Z][A-Z0-9-]*)?$/.exec(s);
  if (mono) return mono[1] ? '74HC123' : mono[2] ?? (mono[3] ?? mono[4] ? `74${mono[3] ?? mono[4]}` : mono[5]);
  const own = /^(?:MC)?(14529)(?:[A-Z][A-Z0-9-]*)?$/.exec(s) ?? /^(?:MM)?(74)C(923)(?:[A-Z][A-Z0-9-]*)?$/.exec(s);
  if (own) return own.slice(1).join('');
  // (the 74HC4060, #9236, the 74HC4051, #9237: the high speed CMOS family's 4060 and 4051, their pins and their function)
  const type = m ? (/^4\d{3}$/.test(m[1]) ? m[1] : `74${m[1]}`) : c ? c[1] : null;
  return type && PARTS[type]?.kind === 'ic' && !PARTS[type].pulse ? type : null;
}

// ------------------------------------------------------------------ the pins
const VCC_NAMES = /^(?:VCC|VDD|V\+|VS|VCC\d|VDD\d|\+?5V|\+?3V3|\+?3\.3V|VIN)$/i, GND_NAMES = /^(?:GND|VSS|V-|0V|AGND|DGND|GND\d|VEE)$/i;
/** A KiCad pin's direction in Silinx: in, out, oc, vcc, gnd, nc, or null (one Silinx has no logic for). */
export function pinDirection(p) {
  const name = pinText(p.name).text;
  switch (p.type) {
    case 'input': return 'in';
    case 'output': return 'out';
    case 'open_collector': return 'oc';
    case 'no_connect': return 'nc';
    case 'power_in': return VCC_NAMES.test(name) ? 'vcc' : GND_NAMES.test(name) ? 'gnd' : null;
    default: return null;
  }
}
// (a passive or unspecified pin says nothing of its direction: it fits any; a no-connect pin fits an unused one)
// (a 3-state output fits an output of the library, as the 74595's, #4285)
const fits = (kicad, silinx, q = {}) => kicad.type === 'passive' || kicad.type === 'unspecified' || kicad.type === 'free' || pinDirection(kicad) === silinx
  || (kicad.type === 'tri_state' && silinx === 'out')
  // (an open collector output KiCad's symbol says is an output: its 74LS22's, #4397)
  || (kicad.type === 'output' && silinx === 'oc')
  // (an output the chip pulls up inside, which KiCad's symbol says is an open collector: the 74LS48's and 74LS248's, #4397)
  || (kicad.type === 'open_collector' && silinx === 'out' && !!q.pullup)
  // (an open collector KiCad's symbol says is three-state: its 74LS170's, extending the 74LS670, #4397)
  || (kicad.type === 'tri_state' && silinx === 'oc')
  // (a pin the library's model does not read, #9237: the MM74C923's KBM, its capacitor's; a monostable's, its resistor's and capacitor's)
  || (kicad.type === 'input' && silinx === 'nc' && !!q.unread)
  // (a switch's terminal, #9237: neither an input nor an output, whichever KiCad's symbol says)
  || (silinx === 'sw' && ['bidirectional', 'input', 'output', 'tri_state'].includes(kicad.type));

/** The types a symbol's Silinx.Pins gives its pins ('9 output, 10 output', #9236: its datasheet's, where KiCad's differ,
 *  written by the catalogue as it imports one): { types: Map(number → type), error? }. */
function pinTypesOf(s) {
  const types = new Map(), numbers = new Set(s.pins.map((p) => p.number));
  for (const x of String(s.properties?.['Silinx.Pins'] ?? '').split(',').map((t) => t.trim()).filter(Boolean)) {
    const [, n, type] = /^(\S+) (\w+)$/.exec(x) ?? [];
    if (!numbers.has(n) || !PIN_TYPES.includes(type)) return { types, error: `its Silinx.Pins '${x}' is not a pin of it and a type of pin (9 output)` };
    types.set(n, type);
  }
  return { types };
}

/** A symbol's pins, each once (its normal body's; every unit's), their types as its Silinx.Pins corrects them: [{ number, name, type, … }]. */
export function symbolPins(s) {
  const seen = new Map(), { types } = pinTypesOf(s);
  for (const p of s.pins) if (p.body !== 2 && !seen.has(p.number)) seen.set(p.number, types.has(p.number) ? { ...p, type: types.get(p.number) } : p);
  return [...seen.values()];
}

/** Why a symbol's pins are not the library part `type`'s (its first difference), or null when they are. */
export function pinoutDifference(s, type) {
  const d = PARTS[type], pins = symbolPins(s);
  const mine = new Map(pins.map((p) => [p.number, p]));
  for (const q of d.pins) {
    const p = mine.get(String(q.n));
    if (!p) { if (q.dir !== 'nc') return `its pin ${q.n} is missing (the ${type}'s ${q.name})`; continue; }
    // (a transceiver's pin, #4397: an input and a three-state output at once, whatever KiCad's symbol says it is)
    if (!q.io && !fits(p, q.dir, q)) return `its pin ${q.n} (${pinText(p.name).text || 'no name'}) is ${p.type}, the ${type}'s pin ${q.n} (${q.name}) ${q.dir}`;
  }
  const extra = pins.find((p) => !d.pins.some((q) => String(q.n) === p.number));
  return extra ? `its pin ${extra.number} is not one of the ${type}'s ${d.pins.length}` : null;
}

// ------------------------------------------------------------------ the places on the grid
// (KiCad's footprints are drawn with pin 1 at the top left, its rows down: turned a quarter turn, as Silinx's DIP
// lies, pin 1 at the lower left and the rows along the breadboard)
const turned = ({ dx, dy }) => ({ dx: dy, dy: -dx || 0 });

/**
 * A footprint's drawing (#4315) as a part's look: its shapes in grid steps from its origin pad (pad 1), turned as its pins are (pt: [x, y],
 * a circle's c and r, a stroke's w); null for a footprint with no drawing.
 */
export function lookOf(fp) {
  const one = originPad(fp);
  if (!fp.drawing || !one) return null;
  const at = ([x, y]) => { const t = turned({ dx: (x - one.x) / GRID_MM, dy: (y - one.y) / GRID_MM }); return [t.dx, t.dy]; };
  return { layer: fp.drawing.layer, shapes: fp.drawing.shapes.map((sh) => ({ k: sh.k, fill: sh.fill, w: sh.w / GRID_MM,
    ...(sh.k === 'circle' ? { c: at(sh.c), r: sh.r / GRID_MM } : { pts: sh.pts.map(at) }) })) };
}

/** A KiCad part's LED colour (#4315: its body drawn in it), or null: an LED (by its symbol, keywords or description)
 *  whose value, symbol or description names one of the library LEDs' colours. `led`: it is one (#4349: Silinx.Model's). */
export function ledColour(k, led = false) {
  const text = `${k?.symbol ?? ''} ${k?.value ?? ''} ${k?.keywords ?? ''} ${k?.description ?? ''}`;
  if (!led && !/(?:^|[^A-Za-z])LED(?:[^A-Za-z]|$)/i.test(text)) return null;
  return /(?:^|[^A-Za-z])(red|green|yellow|blue|white)(?:[^A-Za-z]|$)/i.exec(`${k.value ?? ''} ${k.symbol ?? ''} ${k.description ?? ''}`)?.[1].toLowerCase() ?? null;
}

/** A footprint's name the symbol has: Silinx.Footprint's, else its Footprint property's (null: none). */
const footprintName = (s) => s.properties['Silinx.Footprint'] || s.properties.Footprint || null;

/**
 * The places of a drawn part's pins: { places: Map(number → { dx, dy }), dip?, look? (its footprint's drawing) } or { error }. From its footprint's file
 * among `footprints` (Map of 'Lib:Name' and 'Name' → parsed .kicad_mod), else its footprint's name, else its footprint
 * filters (a DIP of 7.62 mm whose pins are as many as the symbol's).
 */
export function pinPlaces(s, footprints = new Map()) {
  const pins = symbolPins(s), name = footprintName(s);
  // (a library the PCM installed is named PCM_<its name> in KiCad's table, #4285)
  const fp = name && (footprints.get(name) ?? footprints.get(name.replace(/^PCM_/, '')) ?? footprints.get(name.replace(/^[^:]*:/, '')));
  if (fp) {
    const g = gridPins(fp);
    if (!g.pins.length) return { error: g.smd.length ? `its footprint ${fp.name} is surface-mount: it does not plug into a breadboard` : `its footprint ${fp.name} has no pad 1 through the board` };
    const at = new Map(g.pins.map((p) => [p.number, turned(p)]));
    const off = pins.find((p) => !at.has(p.number));
    if (off) return { error: g.offGrid.includes(off.number) ? `its pin ${off.number}'s pad is off the 0.1 inch grid` : `its pin ${off.number} has no pad in its footprint ${fp.name}` };
    return { places: at, look: lookOf(fp) };
  }
  let pkg = name ? packageOfFootprint(name) : null;
  if (!pkg && !name) {
    // (no footprint named: a DIP filter, DIP*W7.62mm* or KiCad's DIP?16* (#4397), as many pins as it says, else as its
    // highest number, made even; its rows 7.62 mm apart, 15.24 mm when it says so or, saying no width, from 24 pins)
    const f = footprintFilters(s).map((x) => /^\*?DIP[*?]?(\d+)?\*?/i.exec(x) && { count: Number(/^\*?DIP[*?]?(\d+)/i.exec(x)?.[1]) || 0, wide: /15\.24/.test(x), narrow: /7\.62/.test(x) }).find(Boolean);
    const n = Math.max(pins.length, f?.count ?? 0, ...pins.map((p) => Number(p.number)).filter(Number.isInteger));
    if (f && pins.every((p) => /^\d+$/.test(p.number))) pkg = { kind: 'dip', pins: n + (n % 2), rows: f.wide || (!f.narrow && n >= 24) ? 6 : 3 };
  }
  if (!pkg) return { error: name ? `its footprint ${name} is not in the project's parts nor a DIP or a pin header` : 'it has no footprint: give it Silinx.Footprint (DIP-14_W7.62mm, PinHeader_1x04_P2.54mm)' };
  if (pkg.kind === 'smd') return { error: `its footprint ${name} is surface-mount: it does not plug into a breadboard` };
  if (pkg.kind === 'header' && pkg.pitch !== 2.54) return { error: `its footprint ${name}'s pins are ${pkg.pitch} mm apart, not a breadboard's 2.54` };
  const count = pkg.kind === 'dip' ? pkg.pins : pkg.rows * pkg.cols;
  const kicadAt = (k) => (pkg.kind === 'dip' ? null : pkg.rows === 1 ? { dx: 0, dy: k - 1 } : { dx: (k - 1) % pkg.rows, dy: Math.floor((k - 1) / pkg.rows) });
  const at = new Map();
  for (let k = 1; k <= count; k++) at.set(String(k), pkg.kind === 'dip' ? dip(count, pkg.rows)(k) : turned(kicadAt(k)));
  const off = pins.find((p) => !at.has(p.number));
  if (off) return { error: `its pin ${off.number} is not one of its footprint ${name ?? `DIP-${count}`}'s ${count}` };
  return { places: at, ...(pkg.kind === 'dip' ? { dip: count } : {}) };
}

// ------------------------------------------------------------------ a symbol made a part
/** What a project part says of its KiCad origin: its file, its symbol and properties, its source. */
function originOf(lib, s) {
  const p = s.properties, v = (k) => (p[k] ? String(p[k]) : undefined);
  return Object.fromEntries(Object.entries({ library: lib, symbol: s.name, value: v('Value') ?? s.name, description: v('Description'), datasheet: v('Datasheet'),
    keywords: v('ki_keywords'), footprint: v('Silinx.Footprint') ?? v('Footprint'), hdl: v('Silinx.HDL'), source: v('Silinx.Source'), author: v('Silinx.Author'), licence: v('Silinx.Licence') })
    .filter(([, x]) => x !== undefined && x !== '' && x !== '~'));
}

// (an HDL name made of a part number: 74HC00 → 74hc00; its entity is <circuit>_74hc00)
const hdlChip = (s) => String(s).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'part';

/**
 * A symbol of the library `lib` (its path) made a part: { def, note? } or { error } (a symbol that is no part, and why).
 * note: what the part's reading says (a part number matched whose pins are not the library part's: drawn only).
 */
function kicadPartDef(lib, s, footprints) {
  const origin = originOf(lib, s), type = kicadPartType(lib, s.name), title = origin.description || origin.value;
  const { error: pinsError } = pinTypesOf(s);
  if (pinsError) return { error: pinsError };
  // (modelled by a module of the project, #4283: Silinx.HDL first)
  if (s.properties['Silinx.HDL']) {
    const at = pinPlaces(s, footprints);
    if (at.error) return { error: at.error };
    const r = modelPins(symbolPins(s), s.properties, at.places);
    if (r.error) return { error: r.error };
    return { def: { type, title, kind: 'model', pins: r.pins.sort((a, b) => String(a.n).localeCompare(String(b.n), 'en', { numeric: true })), module: r.module, kicad: origin, behaves: null,
      ...(at.dip ? { dip: at.dip } : {}), ...(at.look ? { look: at.look } : {}) } };
  }
  let named = s.properties['Silinx.Model'], unlike = null;   // (unlike: a part number matched whose pins are not the library part's; a symbol like an LED whose pins are not one's)
  // (another part of the library's, #4290: Silinx's library in KiCad's format names them all; drawn only, its pins where they
  // are, until a KiCad part behaves as it, #4452)
  if (named && PARTS[named]?.pins.length && PARTS[named].kind !== 'ic' && !DISCRETE[named]) { unlike = `its Silinx.Model is the library's ${named}, which a KiCad part does not behave as yet`; named = null; }
  else if (named && PARTS[named]?.kind !== 'ic' && !DISCRETE[named]) return { error: `its Silinx.Model '${named}' is no part of the library with pins (circuit_parts)` };
  // (an LED, a switch, a button, a display of the library, #4349: by Silinx.Model, else by what the symbol says)
  const other = named ? (DISCRETE[named] ? named : null) : unlike || partOfNumber(origin.value) || partOfNumber(s.name) ? null : discreteModel(s, symbolPins(s));
  if (other) {
    const at = pinPlaces(s, footprints), base = PARTS[other];
    const r = at.error ? at : discretePins(base, symbolPins(s), at.places);
    if (!r.error) {
      return { def: { ...base, type, title, kicad: origin, behaves: other, how: named ? 'Silinx.Model' : 'symbol', pins: r.pins,
        ...(at.dip ? { dip: at.dip } : {}), ...(at.look ? { look: at.look } : {}), ...(base.lamps ? { color: ledColour(origin, true) ?? 'red' } : {}) } };
    }
    if (named) return { error: `its Silinx.Model is ${other} but ${r.error}` };
    unlike = at.error ? null : `it looks like a ${other} but ${r.error}`;
  }
  const model = other || unlike ? null : named || partOfNumber(origin.value) || partOfNumber(s.name);
  if (model) {
    const why = pinoutDifference(s, model);
    if (!why) {
      const fam = s.properties['Silinx.Family'];
      if (fam && fam !== 'ttl' && fam !== 'cmos') return { error: `its Silinx.Family '${fam}' is neither ttl nor cmos` };
      const base = PARTS[model], other = fam && fam !== base.family;
      return { def: { ...base, type, kicad: origin, behaves: model, how: named ? 'Silinx.Model' : 'part number',
        // (another family's inputs: an entity of its own in the HDL, named after the part)
        ...(other ? { family: fam, chip: hdlChip(origin.value) } : {}) } };
    }
    if (named) return { error: `its Silinx.Model is ${model} but ${why}` };
    unlike = `its part number is the ${model}'s but ${why}`;
  }
  const at = pinPlaces(s, footprints);
  if (at.error) return { error: unlike ? `${unlike}, and ${at.error}` : at.error };
  const pins = symbolPins(s).map((p) => ({ n: Number.isInteger(Number(p.number)) ? Number(p.number) : p.number, name: pinText(p.name).text || p.number, dir: 'none',
    kicadType: p.type, ...at.places.get(p.number) })).sort((a, b) => String(a.n).localeCompare(String(b.n), 'en', { numeric: true }));
  return { def: { type, title, kind: 'drawn', pins, kicad: origin, behaves: null, ...(at.dip ? { dip: at.dip } : {}), ...(at.look ? { look: at.look } : {}) }, ...(unlike ? { note: `${s.name}: ${unlike}: drawn only` } : {}) };
}

/**
 * A project's KiCad parts from its files (`files`: { path: text } of its parts/ folder; the others left out): { defs
 * (their descriptions, for setProjectParts), skipped: [{ type, reason }] (the symbols that are no part), notes (the
 * readers' warnings and the parts' notes), errors: [the files not read, and why] }. Power symbols (VCC, GND) are left
 * out: a circuit has its supply.
 */
export function kicadPartsOf(files = {}) {
  const libs = new Map(), footprints = new Map(), errors = [], notes = [], defs = [], skipped = [];
  for (const [path, text] of Object.entries(files)) {
    const fp = FP_RE.exec(path), inDir = DIR_FILE_RE.exec(path);
    if (fp) {
      try { const f = readKicadFootprint(text); footprints.set(`${fp[1]}:${fp[2]}`, f); if (!footprints.has(fp[2])) footprints.set(fp[2], f); } catch (e) { errors.push(`${path}: ${e.message}`); }
    } else if (inDir) (libs.get(inDir[1]) ?? libs.set(inDir[1], []).get(inDir[1])).push({ name: path.slice(inDir[1].length + 1), text });
    else if (LIB_RE.test(path)) libs.set(path, text);
  }
  for (const [lib, src] of [...libs].sort(([a], [b]) => a.localeCompare(b))) {
    let read;
    try { read = typeof src === 'string' ? readKicadSymLib(src) : readKicadSymDir(src); } catch (e) { errors.push(`${lib}: ${e.message}`); continue; }
    notes.push(...read.warnings.map((w) => `${lib}: ${w}`));
    for (const s of read.symbols) {
      if (s.power) continue;
      const r = kicadPartDef(lib, s, footprints);
      if (r.error) skipped.push({ type: kicadPartType(lib, s.name), reason: r.error });
      else { defs.push(r.def); if (r.note) notes.push(`${lib}: ${r.note}`); }
    }
  }
  return { defs, skipped, notes, errors };
}

/**
 * A project's KiCad parts and part packages (#6394) read and set (setProjectParts), its modules' parts too (#6839), the project's files read through
 * `P` (the server's projects or the browser's store: fileTree, readFile): kicadPartsOf's result, the packages' parts,
 * notes and errors added.
 */
export async function useProjectParts(P, name) {
  const r = await useKicadParts(P, name);
  // (the project's modules, each a part of its own, #6839: core/circuit-modules.js; a circuit's ICs' entities none)
  // (where its sources can be read, the server's; the interface's are its compile's, web/js/app.js)
  if (P.readSources) {
    // (its drawings with no HDL file theirs made in memory, #8219: a bench's modules, core/drawn-sources.js)
    // (of a name several places have, the bench's module, else the Library's, #11308)
    const D = await import('./drawing-sync.js'), { chipSources } = await import('./device-sources.js');
    const hdl = chipSources(await (await import('./drawn-sources.js')).sourcesWithDrawn(P, name).catch(() => []), await D.placeIds(P, name).catch(() => []));
    const mods = await D.projectModules(P, name, hdl).catch(() => ({}));
    // (a schematic's palette blocks by their symbols, their compositions' levels parts too, #7052: its HDL's texts)
    const sources = Object.fromEntries(hdl.map((s) => [s.path, s.text]));
    // (its circuits: which hold devices through their sub-circuits, #7772)
    const circuits = {};
    for (const f of (await P.fileTree(name)).filter((x) => /\.circ\.json$/i.test(x) && !/^build\//.test(x))) { try { circuits[f] = await P.readFile(name, f); } catch { /* unreadable */ } }
    setModuleParts((await import('./circuit-modules.js')).moduleParts(mods, { sources, circuits }).defs);
    // (a module's instance with parameters, #7194: its own pins, its module elaborated with them)
    let lib = null;
    try { lib = (await import('./compile.js')).compile(hdl); } catch { /* none */ }
    (await import('./circuit-parts.js')).setInstanceDefs(lib ? (await import('./circuit-live-model.js')).instanceDefs(lib) : null);
  }
  return r;
}
const PACKAGE_RE = /^parts\/[a-z][a-z0-9_]*\.silinx-part\.json$/;

/** The project's KiCad parts and part packages alone read and set (useProjectParts' first part, its modules' parts not:
 *  core/drawn-sources.js's, which makes those, #8219): kicadPartsOf's result, the packages' parts, notes and errors added. */
export async function useKicadParts(P, name) {
  const files = {}, packages = {}, tree = await P.fileTree(name);
  for (const f of tree.filter(isKicadPartFile)) { try { files[f] = await P.readFile(name, f); } catch { /* unreadable */ } }
  // (its part packages, #6394: core/part-package.js, loaded when it has one)
  const pkgFiles = tree.filter((f) => PACKAGE_RE.test(f));
  for (const f of pkgFiles) { try { packages[f] = await P.readFile(name, f); } catch { /* unreadable */ } }
  const r = kicadPartsOf(files);
  if (pkgFiles.length) {
    const k = await (await import('./part-package.js')).partPackagesOf(packages);
    r.defs.push(...k.defs);
    r.notes.push(...k.notes);
    r.errors.push(...k.errors);
  }
  setProjectParts(r.defs);
  return r;
}
