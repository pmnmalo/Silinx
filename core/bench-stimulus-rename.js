// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The devices and the terminals of a bench renamed in the project's stimulus files (#10016, core/bench-stimulus.js), which
// name them: a step's `node`, a `terminal`, a board's own one too, its device's name before the dot (uno.usb,
// microbit.repl). A name alone is replaced where it is, the file's own layout kept. With what silinx.json keeps by their
// names: core/project-entries.js renameSettingsIn. Isomorphic module.
import { isStimulusFile, readStimulus } from './bench-stimulus-file.js';

const LISTS = ['controls', 'type', 'expect'];
// (one step's names given by `name`, its other keys as they were)
const renamedStep = (s, name) => (s && typeof s === 'object' && !Array.isArray(s)
  ? Object.fromEntries(Object.entries(s).map(([k, v]) => [k, (k === 'node' || k === 'terminal') && typeof v === 'string' ? name(v) : v])) : s);

/** The stimulus file's `text` with the names of `renames` ([{ from, to }], at once: two may take each other's) followed;
 *  null when it names none of them, or is no stimulus file this Silinx reads (left as it is). */
export function renamedStimulus(text, renames) {
  if (readStimulus(text).error) return null;
  const now = new Map(renames.map(r => [r.from, r.to]));
  const name = x => { const dot = x.indexOf('.'), id = dot < 0 ? x : x.slice(0, dot); return now.has(id) ? now.get(id) + x.slice(id.length) : x; };
  const had = JSON.parse(text), next = { ...had };
  for (const k of LISTS) if (Array.isArray(had[k])) next[k] = had[k].map(s => renamedStep(s, name));
  const want = JSON.stringify(next);
  if (want === JSON.stringify(had)) return null;
  // (a quote inside a text typed is written \", so these are keys; checked, a file written otherwise made again whole)
  const out = text.replace(/("(?:node|terminal)"\s*:\s*")([^"\\]*)(?=")/g, (_, key, x) => key + name(x));
  return JSON.stringify(JSON.parse(out)) === want ? out : `${JSON.stringify(next, null, 2)}\n`;
}

/** The project's stimulus files among `files` that name a device or a terminal of `renames`, as they are to be written:
 *  [{ path, text }]; `read(path)` a file's text. */
export async function stimuliRenamed(files, read, renames) {
  const out = [];
  for (const path of files.filter(isStimulusFile)) {
    const text = renamedStimulus(await read(path), renames);
    if (text !== null) out.push({ path, text });
  }
  return out;
}
