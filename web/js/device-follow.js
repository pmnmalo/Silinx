// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the page keeps by the names of a bench's devices follows them when they are renamed, as their builds do
// (core/bench-device-moves.js, whose moves these are): the marks of their rows on the Implementation tab and their open views,
// each a document with its `device` and `named(device)`, its { id, title } for a device's name, and the files of their builds
// open in an editor. One of a device taken off, or left under a name now another's, is closed. A process asked for a device
// (withDevice) keeps to it too: the save it starts with may be that of its new name.
import { deviceBuildDir, deviceMoves, namedInBuild } from '../../core/bench-device-moves.js';

/** The devices' names on the bench, watched: `see(project, text)` with the project's bench as it is now: what became of the names since the
 *  last one seen (deviceMoves'), or null: nothing, or another project's. */
export function watchNames() {
  let seen = { project: null, text: null };
  return {
    see(project, text) {
      const was = seen;
      if (was.project === project && (text == null || text === was.text)) return null;
      seen = { project, text };
      const m = was.project === project && was.text != null ? deviceMoves(was.text, text) : null;
      return m && (m.renames.length || m.drop.length) ? m : null;
    },
    forget() { seen = { project: null, text: null }; },
  };
}

// a device's name after the moves: its new one, itself, or null: that name is no longer the device's it was
const nameAfter = ({ renames, drop }) => {
  const to = new Map(renames.map((r) => [r.from, r.to])), taken = new Set([...drop, ...renames.map((r) => r.to)]);
  return (n) => to.get(n) ?? (taken.has(n) ? null : n);
};

const held = new Set();
/** `run(h)` for the device `id`, `h.id` its name now, null once it is no longer on the bench: read again after each wait. */
export async function withDevice(id, run) {
  const h = { id };
  held.add(h);
  try { return await run(h); } finally { held.delete(h); }
}
/** The devices of the processes under way after `moves`. */
export function followHeld(moves) {
  const after = nameAfter(moves);
  for (const h of held) if (h.id !== null) h.id = after(h.id);
}
/** Why the process `what` of the device it called `id` stops: it is no longer there. */
export const deviceGone = (what, id) => `Process "${what}" stopped: ${id} is no longer on the bench.`;

/** The marks `status` ({ row's id: state }) after `moves`: a renamed device's rows' (impl-<process>-<device>) under its new name. */
export function movedMarks(status, moves) {
  const after = nameAfter(moves);
  return Object.fromEntries(Object.entries(status).map(([k, v]) => {
    const [, row, id] = /^(impl-.+)-([^-]+)$/.exec(k) ?? [];
    const now = id && after(id);
    return id ? [now && `${row}-${now}`, v] : [k, v];
  }).filter(([k]) => k));
}

/** The open documents `docs` after `moves`: a renamed device's views under its new name (`retitle(doc, { id, title })`), read again
 *  when they can be; its build's files opened where they are now (`open(path)`); the others' of those names closed (`close(doc)`). */
export async function followDocs(moves, { docs, retitle, close, open }) {
  const after = nameAfter(moves), views = [], files = [];
  for (const d of [...docs]) {
    const dev = d.named ? d.device : /^build\/nodes\/([^/]+)\//.exec(d.path ?? '')?.[1];
    if (dev == null || after(dev) === dev) continue;
    const to = after(dev);
    if (to !== null && d.named) { views.push([d, to]); continue; }
    if (to !== null) {
      const f = d.path.slice(deviceBuildDir(dev).length + 1);
      files.push(`${deviceBuildDir(to)}/${namedInBuild({ from: dev, to }).find(([a]) => a === f)?.[1] ?? f}`);
    }
    await close(d);
  }
  for (const [d, to] of views) { d.device = to; retitle(d, d.named(to)); }
  for (const [d] of views) await d.refresh?.();
  for (const f of files) await open(f);
}
