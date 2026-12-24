// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a processor board (#7604, its second part; the maintainer's decisions of 2026-12-06): a microcontroller board of
// the bench replaced by another of its type (an Arduino Uno by a Nano, a Pico by a Pico W or a Pico 2, an ESP32 DevKit by
// another), or, its program in MicroPython, by a board of another type that runs it unchanged (a Pico by an ESP32 or a
// micro:bit), its pins said to differ. Its part takes the new board's type where the old one was, its label (its folder's
// name), its program and language kept; its Python firmware kept when the new board has it, else its default, said; its
// interfaces each the new board's of its kind in the same order (its first UART the new board's first UART), its MQTT kept
// on a board with a network, its GPIO's pins those the new board has, else removed with the cables that reach it, the
// cables' ends following their new names; its wires on the pins of the same names, else removed. A name that is its old
// board's default (uno) follows the new board (nano). A microcontroller's bare chip (#7662) the same (#7675): its board's
// device, Change… makes it a board of its type, or its chip again from a board, each wire on the pin its board names the same
// (PB5 the Uno's D13), its name its part's (atmega328p) following as a board's. The interface's (web/js/device-change-ui.js)
// and the MCP server's change_device (server/mcp-device-change.js); one set of messages. Isomorphic module.
import { MCU_BOARDS, boardKind, mcuBoard, mcuType, benchModelOf } from './bench-doc.js';
import { partDef, partDefOf } from './circuit-parts.js';
import { BOARD_TYPES, processorNodeId } from './processor-board.js';
import { RUNTIME_NAMES } from './rp2040-firmware.js';
import { LANG_NAMES } from './bench-layout.js';
import { movedWires, followName } from './device-change.js';
import { MCU_CHIP_TYPES, MCU_CHIP_BOARDS } from './mcu-chip-index.js';

const lc = (s) => String(s ?? '').toLowerCase();
const typeName = (b) => BOARD_TYPES.find((t) => t.id === mcuType(b))?.label ?? mcuType(b);

/** Whether the part `p` of a bench is a processor board (a microcontroller's), or its bare chip (#7675), that Change… changes. */
export const isProcessorDevice = (p) => !!p && ['board', 'chip'].includes(partDefOf(p)?.kind) && !!mcuBoard(partDefOf(p).board);
// a processor device's title (its board's name, its chip's part and package) and its default name (uno, atmega328p)
const titleOf = (d) => (d.kind === 'chip' ? d.title : mcuBoard(d.board).name);
const defaultOf = (type) => { const d = partDef(type); return d?.kind === 'chip' ? lc(d.device) : processorNodeId(d?.board); };

// whether the board `b` takes a program in `lang` of the board `from`: a C one on a board of Python alone, no (a Pico's C on
// a Pico 2, #9231), nor one written for another architecture's registers (an Uno's on an Uno R4, #10124)
const takesLang = (b, lang, from) => lang === 'micropython' || (boardKind(b) === boardKind(from) && (lang !== 'c' || !b.langs || b.langs.includes('c')));

/** The processor boards the part `p` (its node's language `lang`) can become (#7604, decision 2): those of its type, and,
 *  its program in MicroPython, those of the other types that run it; its own left out. [{ id, name, type (its Board Type's
 *  label), cross (another type's: its pins differ) }], in their order (those with a part on the bench). */
export function processorTargets(p, lang) {
  const now = mcuBoard(partDefOf(p)?.board);
  const fits = (b) => (mcuType(b) === mcuType(now) && takesLang(b, lang, now)) || (lang === 'micropython' && (b.langs ?? []).includes('micropython'));
  // (the bare chips of its type too, #7675: an Uno's ATmega328P)
  const chips = now ? MCU_CHIP_TYPES.filter((t) => t !== p.type && mcuType(mcuBoard(MCU_CHIP_BOARDS[t])) === mcuType(now) && takesLang(mcuBoard(MCU_CHIP_BOARDS[t]), lang, now)).map((t) => ({ id: t, name: partDef(t).title, type: typeName(now), cross: false })) : [];
  return [...(now ? MCU_BOARDS.filter((b) => partDef(b.id)) : []).filter((b) => b.id !== p.type && fits(b)).map((b) => ({ id: b.id, name: b.name, type: typeName(b), cross: mcuType(b) !== mcuType(now) })), ...chips];
}

// a node's interfaces as its part's (its own, else its board's default ones)
const interfacesOf = (p) => benchModelOf({ parts: [p] }, { defOf: partDef }).nodes[0]?.interfaces ?? [];
// a board's buses of a kind, by name, in order
const BUSES = { uart: 'uarts', spi: 'spis', i2c: 'i2cs' };

/**
 * The interfaces `list` of a processor on the board `from` remapped onto the board `to` (#7604): each UART, SPI or I²C the
 * new board's of its kind in the same order; an MQTT kept on a board with a network; a GPIO's pins those the new board has.
 * { interfaces, renamed: [{ from, to }], removed: [names] }.
 */
export function remapProcessorInterfaces(list, from, to) {
  const out = [], renamed = [], removed = [], seen = { uart: 0, spi: 0, i2c: 0 };
  const old = (k) => Object.keys(from?.[BUSES[k]] ?? {}), now = (k) => Object.keys(to?.[BUSES[k]] ?? {});
  for (const f of list) {
    if (BUSES[f.kind]) {
      // (its place among its kind's: by its bus's name on the old board, else its order)
      const i = old(f.kind).indexOf(f.name) >= 0 ? old(f.kind).indexOf(f.name) : seen[f.kind];
      seen[f.kind]++;
      const name = now(f.kind)[i];
      if (!name) { removed.push(f.name); continue; }
      if (name !== f.name) renamed.push({ from: f.name, to: name });
      out.push({ ...f, name });
    } else if (f.kind === 'mqtt') { if (to?.network) out.push(f); else removed.push(f.name); }
    else if (f.kind === 'gpio') { if ((f.pins ?? []).every((x) => (to?.pins ?? []).includes(x))) out.push(f); else removed.push(f.name); }
    else out.push(f);
  }
  return { interfaces: out, renamed, removed };
}

/** A processor board's part's language (its node's: its own, else its board's first). */
export const processorLanguage = (p) => benchModelOf({ parts: [p] }, { defOf: partDef }).nodes[0]?.lang ?? null;


/**
 * The bench `m` with its processor board's part `id` the board `board` now (#7604), its Python firmware `runtime` (a
 * Pico's: default its own when the new board has it, else the new board's first): { model, part, was, board (mcuBoard's),
 * name (its new name), runtime (the new one when it changed), interfaces, cables (the ids removed), lines } or { error }.
 * `taken`: the names a new name may not take (the bench's other devices', the project's root folders).
 */
export function changedProcessorPart(m, id, board, { runtime = null, taken = [] } = {}) {
  const old = (m.parts ?? []).find((p) => p.id === id);
  if (!old) return { error: `no part ${id} on the bench` };
  if (!isProcessorDevice(old)) return { error: `${old.label || old.id} (${partDefOf(old)?.title ?? old.type}) is no processor board` };
  // (`board` a board's id, or a bare chip's type, #7675: chip:atmega328p-pdip28)
  const dTo = partDef(board), was = partDefOf(old), from = mcuBoard(was.board), to = mcuBoard(dTo?.board), name = String(old.label || old.id);
  const lang = processorLanguage(old);
  if (!to || !dTo || !['board', 'chip'].includes(dTo.kind)) return { error: `'${board}' is no processor board of the bench (list_devices)` };
  const toName = titleOf(dTo), fromName = titleOf(was);
  if (dTo.type === old.type && (runtime == null || runtime === (old.runtime ?? from.runtimes?.[0] ?? null))) return { error: `${name} is already the ${toName}` };   // (no article to choose, #7685)
  if (!takesLang(to, lang, from) || mcuType(to) !== mcuType(from) && !(lang === 'micropython' && (to.langs ?? []).includes('micropython'))) {
    return { error: `${name}: its program in ${LANG_NAMES[lang] ?? lang} does not run on the ${to.name} (${typeName(to)}): a board of its type, ${typeName(from)} (${processorTargets(old, lang).filter((t) => !t.cross).map((t) => t.id).join(', ') || 'none'})${lang === 'micropython' ? '' : ', or a MicroPython program on another type'}` };
  }
  if (runtime != null && !(to.runtimes ?? []).includes(runtime)) return { error: `the ${to.name}'s Python firmware is ${(to.runtimes ?? ['none to choose']).join(' or ')}, not ${runtime}` };
  if (runtime != null && lang === 'c') return { error: `${name}: its program is in C: no Python firmware to choose (its Base language, in its Properties)` };
  const lines = [];
  // (its Python firmware: the one chosen, else its own when the new board has it, else the new board's default)
  // (a board with none to choose runs MicroPython's when it runs Python)
  const py = (b, r) => r ?? ((b.langs ?? []).includes('micropython') ? 'micropython' : null);
  const had = py(from, old.runtime ?? from.runtimes?.[0]), rt = runtime ?? ((to.runtimes ?? []).includes(had) ? had : to.runtimes?.[0] ?? null);
  if (runtime && runtime !== had) lines.push(`${name}: its Python firmware ${RUNTIME_NAMES[runtime] ?? runtime} now`);
  else if (had && py(to, rt) !== had) lines.push(`${name}: its Python firmware ${RUNTIME_NAMES[py(to, rt)] ?? py(to, rt)} now (the ${to.name} has no ${RUNTIME_NAMES[had] ?? had})`);
  // (its interfaces, its own or its board's: the new board's of their kind; written when they were its own)
  const f = remapProcessorInterfaces(interfacesOf(old), from, to);
  const { runtime: _r, mcu: _m, usb, interfaces: own, ...rest } = old;
  const keep = dTo.type === old.type && _m ? { ...rest, mcu: _m } : rest;   // (its chip its board's, #10068)
  const part = { ...keep, type: dTo.type, ...(rt && rt !== to.runtimes?.[0] ? { runtime: rt } : {}), ...(own ? { interfaces: f.interfaces } : {}) };
  // (its name its old board's or chip's default: the new one's, decision 3; a chip's its part's, #7675)
  const to2 = followName(name, old.type, dTo.type, taken, defaultOf);
  // (the cables: an end on a renamed interface following it, one on a removed interface removed with it)
  const end = (e) => { const [n, x] = String(e).split('.'); if (lc(n) !== lc(name)) return e; const r = f.renamed.find((y) => y.from === x); return `${n}.${r ? r.to : x}`; };
  const gone = new Set(f.removed.map((x) => lc(`${name}.${x}`)));
  const cut = (m.cables ?? []).filter((c) => gone.has(lc(c.a)) || gone.has(lc(c.b)));
  const w = movedWires(m, old, part);
  const model = { ...m, parts: m.parts.map((p) => (p === old ? part : p)), wires: w.wires, ...(m.cables ? { cables: m.cables.filter((c) => !cut.includes(c)).map((c) => ({ ...c, a: end(c.a), b: end(c.b) })) } : {}) };
  if (dTo.type !== old.type) lines.unshift(`${name}: its ${fromName} the ${toName} now, where it was`);
  if (mcuType(to) !== mcuType(from)) lines.push(`WARNING: ${name}: its program's pins are the ${from.name}'s: check them on the ${to.name} (${typeName(to)})`);
  for (const r of f.renamed) lines.push(`${name}: its ${r.from} the ${to.name}'s ${r.to} now`);
  for (const x of f.removed) lines.push(`WARNING: ${name}: its ${x} removed, the ${to.name} has none of its kind${cut.some((c) => [c.a, c.b].some((e) => lc(e) === lc(`${name}.${x}`))) ? `, and its cable ${cut.filter((c) => [c.a, c.b].some((e) => lc(e) === lc(`${name}.${x}`))).map((c) => c.id).join(', ')}` : ''}`);
  if (usb) lines.push(`${name}: its USB id taken off (the ${from.name}'s)`);
  if (w.moved) lines.push(`${name}: ${w.moved} wire(s) moved to the ${toName}'s pins of the same names`);
  if (w.removed) lines.push(`WARNING: ${name}: ${w.removed} wire(s) removed, the ${toName} has no pin of their names`);
  return { model, part, was: old, board: to, name: to2, runtime: py(to, rt) !== had ? py(to, rt) : null, interfaces: f, cables: cut.map((c) => c.id), lines };
}
