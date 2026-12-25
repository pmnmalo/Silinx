// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The MCP server's notation of the Boolean expressions it shows (#3915): the interface's Settings ▸ Boolean Notation,
// kept in config.json (`notation`) for the MCP's user. set_notation reads or sets it; the tools that show expressions
// (related_view's results and state diagrams, set_output_logic) and the conversions (convert_module, convert_drawing:
// the conditions they write, #3915 part 2) use it, or the notation a call names. A truth table may have its own
// (#3939: its `notation`, as its editor's ⋮ menu sets it), which set_notation reads, sets or clears with its path.
// set_schematic_symbols (#4113) is its sibling: Settings ▸ Schematic Symbols, the standard the gates are drawn in,
// kept in config.json (`symbols`); a view's preference only, which no file, netlist or HDL depends on. set_device_languages
// (#7192): Settings ▸ Device Languages, the language each kind of device takes when it is added (config.json's `languages`,
// core/device-languages.js), the interface's and the MCP's alike.
import * as P from './projects.js';
import { loadConfig, saveConfig } from './toolchain.js';
import { toolError, readProject, projectText, PROJECT, STR } from './mcp-util.js';
import { NOTATIONS, NOTATION_IDS, notationOf } from '../core/expr-notation.js';
import { SYMBOL_STANDARDS, SYMBOL_STANDARD_IDS, symbolStandardOf } from '../core/symbol-standard.js';
import { DEVICE_LANGUAGE_KINDS, deviceLanguagesOf, deviceLanguagesError } from '../core/device-languages.js';
import { TABLE_RE } from '../core/drawing-kinds.js';

/** The notation set (config.json's), the default when none is. */
export async function notationSetting() {
  return notationOf((await loadConfig()).notation);
}

/** The standard of the schematics' gates set (config.json's), the default when none is. */
async function symbolStandardSetting() {
  return symbolStandardOf((await loadConfig()).symbols);
}
const standardName = (id) => SYMBOL_STANDARDS.find(([x]) => x === id)[1];

const LIST = NOTATIONS.map(([id, name, ex]) => `${id} (${name}: ${ex})`).join(', ');

export const NOTATION_TOOLS = [
  {
    name: 'set_notation', title: 'Boolean Notation',
    description: `The notation of the Boolean expressions Silinx shows (truth tables, K-map groups, state diagrams' tables, the conditions conversions write): ${LIST}; the first the default. As Settings ▸ Boolean Notation (kept in this server's configuration). With project and path of a truth table: that table's own notation, as its editor's ⋮ menu (settings: none of its own). Without notation: the one set (or the table's). Expressions are typed in any of them.`,
    inputSchema: { type: 'object', properties: { notation: { type: 'string', enum: [...NOTATION_IDS, 'settings'], description: 'The notation to set (settings: a table with none of its own).' },
      project: PROJECT, path: STR('A truth table of the project (.bool.json, .tt.json): its own notation.') }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run({ notation, project, path } = {}) {
      if (project !== undefined || path !== undefined) return tableNotation(project, path, notation);
      if (notation === 'settings') throw toolError('notation settings: a truth table\'s (its project and path)');
      const was = await notationSetting();
      if (notation === undefined) return { text: `Boolean notation: ${name(was)}`, data: { notation: was } };
      if (!NOTATION_IDS.includes(notation)) throw toolError(`notation: ${NOTATION_IDS.join(', ')}`);
      if (notation === was) return { text: `Boolean notation: already ${name(was)}`, data: { notation } };
      await saveConfig({ notation });
      return { text: `Boolean notation: ${name(notation)}`, data: { notation } };
    },
  },
  {
    name: 'set_schematic_symbols', title: 'Schematic Symbols',
    description: `The standard the schematics' gates, inverters and buffers are drawn in: ${SYMBOL_STANDARDS.map(([id, n]) => `${id} (${n})`).join(', ')}; the first the default. As Settings ▸ Schematic Symbols (kept in this server's configuration). The look only: the pins, the file, its netlist, HDL and ISE export are the same. Without symbols: the one set.`,
    inputSchema: { type: 'object', properties: { symbols: { type: 'string', enum: [...SYMBOL_STANDARD_IDS], description: 'The standard to set.' } }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run({ symbols } = {}) {
      const was = await symbolStandardSetting();
      if (symbols === undefined) return { text: `Schematic symbols: ${standardName(was)}`, data: { symbols: was } };
      if (!SYMBOL_STANDARD_IDS.includes(symbols)) throw toolError(`symbols: ${SYMBOL_STANDARD_IDS.join(', ')}`);
      if (symbols === was) return { text: `Schematic symbols: already ${standardName(was)}`, data: { symbols } };
      await saveConfig({ symbols });
      return { text: `Schematic symbols: ${standardName(symbols)}`, data: { symbols } };
    },
  },
  {
    name: 'set_device_languages', title: 'Device Languages',
    description: `The language each kind of device takes when it is added to a bench (and New Project's): ${DEVICE_LANGUAGE_KINDS.map((k) => `${k.id} (${k.name}): ${k.choices.map(([id]) => id).join(', ')}`).join('; ')}; the first of each the default. As Settings ▸ Device Languages (kept in this server's configuration, the interface's too). A device keeps the one it took (its part's lang, edit_circuit's set changes it). Without languages: the ones set.`,
    inputSchema: { type: 'object', properties: { languages: { type: 'object', description: 'The kinds to set: { fpga, python, c }, each one of its languages.', properties: Object.fromEntries(DEVICE_LANGUAGE_KINDS.map((k) => [k.id, { type: 'string', enum: k.choices.map(([id]) => id) }])), additionalProperties: false } }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run({ languages } = {}) {
      const was = deviceLanguagesOf((await loadConfig()).languages);
      const said = (l) => DEVICE_LANGUAGE_KINDS.map((k) => `${k.name} ${k.choices.find(([id]) => id === l[k.id])[1]}`).join(', ');
      if (languages === undefined) return { text: `Device languages: ${said(was)}`, data: { languages: was } };
      const why = deviceLanguagesError(languages);
      if (why) throw toolError(why);
      const now = { ...was, ...languages };
      await saveConfig({ languages: now });
      return { text: `Device languages: ${said(now)}`, data: { languages: now } };
    },
  },
];
const name = (id) => { const [, n, ex] = NOTATIONS.find(([x]) => x === id); return `${n} (${ex})`; };

// a truth table's own notation (#3939): read, set or cleared ('settings'), the table written as its editor saves it
async function tableNotation(project, rel, notation) {
  if (project === undefined || rel === undefined) throw toolError('a table\'s notation: its project and its path');
  await readProject(project);
  if (!TABLE_RE.test(rel)) throw toolError(`${rel}: a truth table (.bool.json, .tt.json) has a notation of its own`);
  const doc = JSON.parse(await projectText(project, rel, `no file '${rel}' in the project '${project}'`));
  const said = async id => (id ? name(id) : `as the settings, ${name(await notationSetting())}`);
  const was = NOTATION_IDS.includes(doc.notation) ? doc.notation : null;
  if (notation === undefined) return { text: `${rel}: Boolean notation: ${await said(was)}`, data: { project, path: rel, notation: was } };
  if (![...NOTATION_IDS, 'settings'].includes(notation)) throw toolError(`notation: ${[...NOTATION_IDS, 'settings'].join(', ')}`);
  const to = notation === 'settings' ? null : notation;
  if (to === was) return { text: `${rel}: Boolean notation: already ${await said(was)}`, data: { project, path: rel, notation: to } };
  if (to) doc.notation = to; else delete doc.notation;
  await P.writeFile(project, rel, JSON.stringify(doc, null, 2));
  return { text: `${rel}: Boolean notation: ${await said(to)}`, data: { project, path: rel, notation: to } };
}
