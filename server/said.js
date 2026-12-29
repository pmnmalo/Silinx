// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a write of a project has to say besides its result (#10853: a version of the project that could not be kept before
// it): kept by the project until the answer to the page that writes it (server/server.js, X-Silinx-Said), or the result of
// the MCP's tool (server/mcp.js), says it, once. The project's opening says its own: nothing is kept while it runs.
const lines = new Map(), opening = new Map();
const key = name => String(name).toLowerCase();

/** The line `line` of the project `name`, to be said with the next answer. */
export function say(name, line) {
  const k = key(name);
  if (!opening.has(k)) lines.set(k, [...new Set([...(lines.get(k) ?? []), line])]);
}
/** The lines of the project `name` not said yet, now said. */
export function takeSaid(name) {
  const k = key(name), out = lines.get(k) ?? [];
  lines.delete(k);
  return out;
}
/** fn() run, the project's opening, which says its lines itself. */
export async function openingSays(name, fn) {
  const k = key(name);
  opening.set(k, (opening.get(k) ?? 0) + 1);
  try { return await fn(); } finally { if (opening.get(k) > 1) opening.set(k, opening.get(k) - 1); else opening.delete(k); }
}
