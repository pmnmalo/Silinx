// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The project being made by the current command (#11405): New Project and the imports write it by its name, through
// server/projects.js, whose projectDir then gives the hidden folder it is made in (server/new-project-dir.js madeAside),
// never its place. For that command alone: any other request, and what it leaves running once it ends, has the place.
import { AsyncLocalStorage } from 'node:async_hooks';

const store = new AsyncLocalStorage();   // -> { key, dir, active, told }

/** The project `name` being made by the current command: { dir, told }, or null. */
export function making(name) {
  const m = store.getStore();
  return m?.active && m.key === String(name).toLowerCase() ? m : null;
}

/** Whether the current command is making a project, whichever it is. */
export const beingMade = () => !!store.getStore()?.active;

/** fn() run with the project `name` made in the folder `dir` -> { result, told: whether a change of it was to be told }. */
export async function whileMaking(name, dir, fn) {
  const m = { key: String(name).toLowerCase(), dir, active: true, told: false };
  try { return { result: await store.run(m, fn), told: m.told }; } finally { m.active = false; }
}
