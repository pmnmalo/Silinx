// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The boards of a project's devices kept in this browser (#8232), each one's by its name and its part on the bench
// (core/device-identity.js, #11362), and the builds' records with their devices' parts: the local server's
// server/board-serials.js and server/device-identity.js. Loaded when a board is asked for, a build recorded or a git command run.
import { benchFileOf } from '../../core/bench-doc.js';
import { REWRITTEN, deviceBuildDir } from '../../core/bench-device-moves.js';
import { benchFpgaModel } from '../../core/bench-fpga-build.js';
import { storedElsewhere, withSerials } from '../../core/bench-usb.js';
import { boardsFor, deviceParts, recordWithPart, withBoard, withBoardParts } from '../../core/device-identity.js';

const CIRCUIT = /\.circ\.json$/i;

/** The part of each device of a project's `files` ({ path: text }): core/device-identity.js deviceParts's. */
export function partsOf(files) {
  const doc = benchFileOf(Object.keys(files));
  return doc ? deviceParts(files[doc], Object.fromEntries(Object.entries(files).filter(([f, t]) => CIRCUIT.test(f) && !f.startsWith('build/') && typeof t === 'string'))) : {};
}

/** The project `name`'s stored boards as its bench is now: { serials, ask }. `load(name)`: { files }; `read(name)`: those kept. */
export async function boardsNow(name, { load, read }) {
  const own = read(name);
  return Object.keys(own).length ? boardsFor(own, partsOf((await load(name)).files)) : { serials: {}, ask: [] };
}

/** The device `node`'s board kept in this browser: `serial`, or null (any board of its kind). */
export async function rememberHere(name, node, serial, { load, read, write }) {
  const { json, files } = await load(name), parts = partsOf(files), part = parts[node] ?? null;
  if (serial != null) {   // (another device's, #11752: the local server's rule)
    const paths = Object.keys(files), { model } = benchFpgaModel(json, name, { files: paths, texts: Object.fromEntries(paths.filter((f) => CIRCUIT.test(f) && !f.startsWith('build/')).map((f) => [f, files[f] ?? ''])) });
    const own = boardsFor(read(name), parts), why = storedElsewhere(withSerials(model ?? { nodes: [] }, own.serials, own.ask).nodes, node, String(serial).trim());
    if (why) throw new Error(`${node}: ${why}`);
  }
  write(name, withBoard(read(name), node, serial, part));
  return { node, serial };
}

/** What was kept with no part (before #11362) given its device's now, before a git command writes the bench: the boards, and
 *  the builds' records, in the storage `store` and this session's `build`. */
export async function keepDeviceParts(name, { load, read, write, store, build = null }) {
  const parts = partsOf((await load(name)).files);
  if (!Object.keys(parts).length) return;
  const own = read(name);
  if (Object.keys(own).length) write(name, withBoardParts(own, parts));
  for (const [id, part] of Object.entries(parts)) {
    for (const f of REWRITTEN.filter((x) => x.endsWith('.json'))) {
      const at = `${deviceBuildDir(id)}/${f}`;
      const kept = await store.readText(name, at).catch(() => null), text = typeof kept === 'string' && recordWithPart(kept, part);
      if (text) await store.writeFile(name, at, text).catch(() => {});
      const here = typeof build?.files?.[at] === 'string' && recordWithPart(build.files[at], part);
      if (here) build.files[at] = here;
    }
  }
}
