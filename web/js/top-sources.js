// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The project's sources a module is run, checked, drawn or proved from in the page (#10308): on a bench of several devices
// its own device's modules before others of their names (core/device-sources.js). Loaded on first use.
import { deviceSources, sourcesOfTop, withoutTwins } from '/core/device-sources.js';
import { PLAN_KINDS } from '/core/bench-doc.js';
import { shownDevices } from './design-bench.js';

const ids = () => { const n = shownDevices()?.nodes.filter((x) => PLAN_KINDS.includes(x.kind)).map((x) => x.id) ?? []; return n.length < 2 ? [] : n; };

/** `srcs` as the module `mod` is run from them: the device `device`'s, none given its own's. */
export const topSources = (srcs, mod, device = null) => (device == null ? sourcesOfTop(srcs, mod, ids()) : deviceSources(srcs, device));
/** The library `lib`, no message of a module of one name in two devices' folders: legal. */
export const quietTwins = (lib) => { lib.errors = withoutTwins(lib.errors, ids()); return lib; };
