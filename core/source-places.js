// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// New Source's Location (#7592, the maintainer's): a list of the project's places, not a path typed. Each place (the
// bench, the project's root's src/ and sim/, #7427; each device, its folder, #7200; the Library, lib/, #7428; a guided
// lab's labs/, #7299) offers its folders: the one the source's kind goes in (its default), the place's folder, and the
// folders it holds already. The interface's (web/js/new-source.js) and the MCP's new_source's. Isomorphic module.

const dirsOf = (tree) => {
  const out = new Set();
  for (const f of tree) { const p = String(f).split('/').slice(0, -1); for (let i = 1; i <= p.length; i++) out.add(p.slice(0, i).join('/')); }
  return out;
};
const lc = (s) => String(s).toLowerCase();

/**
 * The Location list's options: `places` ([{ id, label, base, location }]: a place's id, its name, its folder ('' the
 * project's root: the bench's), the folder the source's kind goes in there), `tree` the project's file paths. Returns
 * [{ value: a folder, place: its place's id, label: its place's name }], each place's in turn: its kind's folder first,
 * then the place's own folder and those it holds (the bench's: only its src/ and sim/; never build/ nor a hidden one), by
 * name; each folder once.
 */
export function sourcePlaces(places = [], tree = []) {
  const dirs = [...dirsOf(tree)].filter((d) => !d.split('/').some((x) => x.startsWith('.')) && !/^build(\/|$)/i.test(d)).sort((a, b) => a.localeCompare(b));
  const seen = new Set(), out = [];
  const add = (value, p) => { if (!value || seen.has(lc(value))) return; seen.add(lc(value)); out.push({ value, place: p.id, label: p.label }); };
  for (const p of places) {
    add(p.location, p);
    const base = String(p.base ?? '');
    // (the bench's own folders at the root: its src/ and sim/, not the devices' nor the Library's, #7427)
    const own = base ? dirs.filter((d) => lc(d) === lc(base) || lc(d).startsWith(`${lc(base)}/`)) : dirs.filter((d) => /^(src|sim)(\/|$)/i.test(d));
    if (base) add(base, p);
    for (const d of own) add(d, p);
  }
  return out;
}

/** The place of the folder `folder` among `places` (sourcePlaces's): the one whose folder holds it, the deepest; null for
 *  none. */
export function placeOf(places = [], folder = '') {
  const f = lc(folder);
  const hit = places.filter((p) => (p.base ? f === lc(p.base) || f.startsWith(`${lc(p.base)}/`) : /^(src|sim|labs)(\/|$)/.test(f) || f === lc(p.location)))
    .sort((a, b) => String(b.base ?? '').length - String(a.base ?? '').length);
  return hit[0] ?? null;
}
