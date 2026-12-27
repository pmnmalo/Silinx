// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The project's sources a module is run, checked, drawn or proved from in the page (#10308): on a bench of several devices
// its own device's modules before others of their names (core/device-sources.js), a project of one FPGA's too (#10562).
import { compile } from '/core/compile.js';
import { designState } from './state-design.js';
import { devicesWith, nodeSources, placeSources, sourcesOfTop, twinRefusal, withoutTwins } from '/core/device-sources.js';
import { PLAN_KINDS } from '/core/bench-doc.js';
import { nodeOfPath } from '/core/bench-layout.js';
import { shownDevices } from './design-bench.js';
import { loneDevice } from '/core/import-source.js';
import { S } from './app.js';

/** The devices of the open project's bench whose modules are each their own: several's ids, an FPGA's alone, else none. */
export const benchDevices = () => { const alone = loneDevice(S.project); if (alone != null) return [alone]; const n = shownDevices()?.nodes.filter((x) => PLAN_KINDS.includes(x.kind)).map((x) => x.id) ?? []; return n.length < 2 ? [] : n; };

/** `srcs` as the module `mod` is run from them: the device `device`'s (or the place's, 'bench', 'lib', #11301), none given its
 *  own's. */
export const topSources = (srcs, mod, device = null) => (device == null ? sourcesOfTop(srcs, mod, benchDevices()) : placeSources(srcs, device, benchDevices()));
/** The device of several on the bench whose folder `path` is in, or null (one alone too). */
export const deviceAt = (path) => (benchDevices().length > 1 ? nodeOfPath(path, benchDevices()) ?? null : null);
/** Why a test bench in the file `path` of the module `mod`, one of several devices each, is not made there, or null (#11287). */
export function twinProblem(srcs, mod, path) {
  const its = benchDevices().length > 1 ? devicesWith(srcs, mod, benchDevices()) : [];
  return its.length > 1 && !its.includes(deviceAt(path)) ? twinRefusal(mod, its) : null;
}
// (its last: made again when the design changed)
let own = null;
/** The library the project's top is read from: the project's (designState.lib), but on a bench of one FPGA with a module of
 *  one name in its folder and in the bench's own: its device's sources compiled (#10562). */
export function projectLib() {
  if (own?.of === designState.lib && own.project === S.project) return own.lib;
  const hdl = (designState.sources || []).filter((s) => s.lang === 'vhdl' || s.lang === 'verilog'), its = nodeSources(S.project, hdl);
  if (its === hdl) return designState.lib;
  own = { of: designState.lib, project: S.project, lib: compile(its) };
  return own.lib;
}
/** The library `lib`, no message of a module of one name in two devices' folders: legal. */
export const quietTwins = (lib) => { lib.errors = withoutTwins(lib.errors, benchDevices()); return lib; };
