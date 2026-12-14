// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's FPGA's engine and timing in Try it (#8051, docs/SPECIFICATION.md, Emulation), as the Board Emulator chose them for a
// lone board (web/js/viewers.js openEmulator): the compiled engine by default, the event-driven one when it is chosen or
// when the design cannot be compiled; its timing generics (core/emulate.js timingGenerics: dividers, debouncers) divided
// by its scale, by default none with the compiled engine and the automatic one with the event-driven engine. An
// event-driven node's design travels as its sources (`{ sources, top, generics }`) and is elaborated where it runs (the
// System's worker, the MCP server): an elaborated design is not a message.
//
//   const t = nodeTiming(design.top.params, { engine: 'event' });     // { gens, scale, generics }
//   const d = eventDesign({ sources, top, generics: t.generics });
//
// Isomorphic ES module, no DOM.
import { compile, elaborate } from './compile.js';
import { timingGenerics, autoTimeScale, scaledGenerics } from './emulate.js';

/** The engines of an FPGA in Try it. */
export const ENGINES = Object.freeze(['compiled', 'event']);

/** An FPGA's timing in Try it (`params`: its top's elaborated generics): { gens (its timing generics), scale (the given
 *  one, else 1 with the compiled engine and autoTimeScale's with the event-driven one), generics (the overrides for
 *  elaborate(), none at scale 1) }. */
export function nodeTiming(params, { engine = 'compiled', scale = null } = {}) {
  const gens = timingGenerics(params);
  const k = scale ?? (engine === 'event' ? autoTimeScale(gens) : 1);
  return { gens, scale: k, generics: scaledGenerics(gens, k) };
}

/** An event-driven node's design elaborated from its sources ({ sources: [{ path, lang, text }], top, generics }): a new
 *  one each call (the simulator changes its signals). Throws what does not elaborate. */
export function eventDesign({ sources, top, generics = null }) {
  const d = elaborate(compile(sources), top, generics && Object.keys(generics).length ? { generics } : undefined);
  if (!d.top) throw new Error(d.diags?.find((x) => (x.severity || 'error') === 'error')?.message || `cannot elaborate '${top}'`);
  return d;
}
