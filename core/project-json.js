// A project's description, silinx.json, read from its text (#4755): a byte order mark at its start (an editor's on
// Windows, a file saved as "UTF-8 with BOM") is not part of the JSON and is skipped, as the ISE files' readers do
// (core/isesch.js). What is not JSON throws, its parser's message kept: the caller says which project it was. Read
// through its migrations (#5907, core/doc-envelope.js: version 1's kind as its profile), in memory: written in the new
// form on its next save (core/project-defaults.js projectJsonText, every writer's), a version of the project kept
// before (the stores').
import { DOCUMENTS, runMigrations, versionField } from './doc-envelope.js';
import { PROJECT_FILE } from './fold-name.js';

const PROJECT = DOCUMENTS.find(d => d.type === 'project');
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** A description (its object) of an older version taken to this Silinx's (#5907): a new object; the current one, a
 *  newer one (read as it is: core/doc-format.js newerProject says it) or what is not a description: as it is. */
export function migrateProject(pj) {
  if (!isObject(pj)) return pj;
  const from = versionField(pj) ?? 1;
  return from < PROJECT.version ? runMigrations(PROJECT, pj, from, 'silinx.json').doc : pj;
}

/** Whether a description (its object, as stored) is of an older version than this Silinx writes: its next save
 *  migrates it (a version of the project kept first). */
export const olderProject = pj => isObject(pj) && (versionField(pj) ?? 1) < PROJECT.version;

// (a value's text with its objects' keys in order: two descriptions compared whatever their fields' order)
const canonical = v => JSON.stringify(v, (k, x) => (isObject(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x));
/** Whether writing `next` over the stored description `stored` would change nothing but its version's form (#5907): the
 *  stores then keep the stored text as it is (a clone's silinx.json not made modified by a save that changes nothing;
 *  no version kept). */
export const sameDescription = (stored, next) => isObject(stored) && isObject(next) && canonical(migrateProject(stored)) === canonical(migrateProject(next));

/** The description in `text` (a silinx.json), its byte order mark skipped -> its object, migrated (`migrate: false`:
 *  as stored); throws a SyntaxError. A Top-Level Source Type of before #5786 (`topSourceType`, a System's too: its mode
 *  says it now) is dropped. */
export function parseDescription(text, { migrate = true } = {}) {
  const s = String(text);
  const pj = JSON.parse(s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
  if (pj && typeof pj === 'object' && !Array.isArray(pj)) delete pj.topSourceType;
  return migrate ? migrateProject(pj) : pj;
}

/** parseDescription's, of what is a description only: a text that is JSON but no object (a list, a number) throws too. */
export function readDescription(text, o) {
  const pj = parseDescription(text, o);
  if (!isObject(pj)) throw new SyntaxError('not an object');
  // (its lists of files that are none, #11410: damaged too, never read as empty, which the next save would write)
  if (pj.files != null && !(Array.isArray(pj.files) && pj.files.every(f => isObject(f) && typeof f.path === 'string'))) throw new SyntaxError("its 'files' is not a list of files");
  if (pj.excluded != null && !texts(pj.excluded)) throw new SyntaxError("its 'excluded' is not a list of paths");
  return pj;
}
/** A project whose silinx.json is no description (#4755; e: readDescription's error): why, as the lists show it. */
export const damagedText = e => `its ${PROJECT_FILE} cannot be read: ${e.message}`;
/** And the message of what reads it. */
export const damagedMessage = (name, e) => `the project '${name}' is damaged: ${damagedText(e)} (correct it in a text editor, or delete the project)`;

const texts = v => Array.isArray(v) && v.every(x => typeof x === 'string');
const whole = v => Number.isInteger(v) && v >= 0;
const word = v => typeof v === 'string' && /^\w+$/.test(v);
const optional = (v, is) => v == null || is(v);
/** The logic analyzer's settings (`capture`, core/ila-insert.js) of a description from outside, or null when they are not
 *  in its shape (#9331): the signals' names and values are checked against the design when it is implemented; the board
 *  clock's pin and names are words, as they are written in the constraints. */
export function captureOf(v) {
  const bc = v?.boardClock, t = v?.trigger;
  return isObject(v) && texts(v.probes) && optional(v.clock, x => typeof x === 'string') && optional(v.depth, whole) && optional(v.pre, whole)
    && optional(bc, c => isObject(c) && word(c.name) && word(c.pin) && Number.isFinite(c.period) && c.period > 0 && optional(c.iostandard, word) && optional(c.label, x => typeof x === 'string'))
    && optional(t, x => isObject(x) && optional(x.combine, word) && optional(x.conditions, cs => Array.isArray(cs)
      && cs.every(c => isObject(c) && typeof c.probe === 'string' && typeof c.op === 'string' && optional(c.value, y => ['string', 'number'].includes(typeof y))))) ? v : null;
}

// (what a description's reader checks one by one, web/js/project-store.js normalizeProjectJson; and what is never stored)
const CHECKED = new Set(['name', 'version', 'device', 'board', 'top', 'simTop', 'files', 'constraints', 'excluded', 'stimuli', 'impl', 'preferredLanguage', 'vhdlStandard',
  'verilogStandard', 'sourceLanguage', 'system', 'synthTool', 'profile', 'kind', 'trusted', 'id', 'origin', 'capture', 'fileTree', 'topSourceType', 'onBench', '__proto__']);
/** The fields of a description that this Silinx does not know (a newer one's), as they are (#9331). */
export const unknownFields = pj => Object.fromEntries(Object.entries(pj).filter(([k]) => !CHECKED.has(k)));
