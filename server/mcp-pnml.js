// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Petri net and PNML (#8613, #2674: the Petri net editor's ⋮ ▸ PNML ⇩ and PNML ⇧): one tool's actions (#5520), export
// (the net written as PNML, core/petri.js toPnml, into the exchange folder) and import (a .pnml or .xml of the exchange
// folder in place of the net, core/petri-pnml.js pnmlNet: through the import gate, the net's name, language and generated
// file kept; a version kept first, as import_source's, server/mcp-versions.js), its HDL made again.
import fsp from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { actionTool } from './mcp-actions.js';
import { toolError, readProject, STR, PROJECT, projectText, writeWhole } from './mcp-util.js';
import { exchangePath, writeExchange } from './mcp-transfer.js';

// (a PNML file's most bytes: the import gate's limit for one file decides; this only stops a huge read)
const MAX_BYTES = 8 * 1024 * 1024;
const PN = STR('The Petri net: a .pn.json file of the project.');

async function readNet(name, rel) {
  await readProject(name);
  if (!/\.pn\.json$/i.test(rel)) throw toolError(`${rel}: not a Petri net (.pn.json)`);
  const text = await projectText(name, rel, `no file '${rel}' in the project '${name}'`);
  const { normalizePetri } = await import('../core/petri.js');
  try { return normalizePetri(JSON.parse(text)); } catch (e) { throw toolError(`${rel}: ${e.message}`); }
}
const counts = (m) => `${m.places.length} place(s), ${m.transitions.length} transition(s), ${m.arcs.length} arc(s)`;

const ACTIONS = {
  export: {
    name: 'pnml_export', title: 'Export a Petri net as PNML',
    description: 'Write a Petri net (.pn.json) as PNML into the exchange folder, as its editor\'s ⋮ ▸ PNML ⇩ does.',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: PN,
      file: STR('The .pnml to write in the exchange folder (default: the net\'s name.pnml); import: the .pnml or .xml to read.'),
      replace: { type: 'boolean', description: 'export: replace a file there already.' } }, required: ['project', 'path'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, path: rel, file, replace = false }) {
      const m = await readNet(name, rel);
      const { toPnml } = await import('../core/petri.js');
      const out = file ?? `${m.name}.pnml`;
      if (!/\.(pnml|xml)$/i.test(out)) throw toolError(`file: '${out}' is no PNML file (.pnml or .xml)`);
      const full = await exchangePath(out, 'file');
      if (!replace) { try { await fsp.stat(full); throw toolError(`file: '${out}' is in the exchange folder already (replace: true replaces it)`); } catch (e) { if (e.toolError) throw e; } }
      const xml = toPnml(m);
      await writeExchange(full, xml, { replace, taken: `file: '${out}' is in the exchange folder already (replace: true replaces it)` });
      return { text: `${path.basename(full)} written: the PNML of ${rel} (${counts(m)})`, data: { project: name, path: rel, file: path.basename(full), bytes: Buffer.byteLength(xml) } };
    },
  },
  import: {
    name: 'pnml_import', title: 'Import a PNML net into a Petri net',
    description: 'Replace a Petri net (.pn.json) by a PNML net of the exchange folder, as its editor\'s ⋮ ▸ PNML ⇧ does: through the import gate; its name, language and generated file kept; a version kept first; the net read (read_file) as it is now. Its HDL made again.',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: PN, file: STR('The .pnml or .xml to read in the exchange folder.') }, required: ['project', 'path', 'file'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true },
    async run({ project: name, path: rel, file }) {
      const m = await readNet(name, rel);
      if (typeof file !== 'string' || !file) throw toolError('file: the .pnml or .xml to read in the exchange folder');
      const full = await exchangePath(file, 'file');
      let st;
      try { st = await fsp.lstat(full); } catch { throw toolError(`file: no file '${file}' in the exchange folder`); }
      if (!st.isFile()) throw toolError(`file: '${file}' is not a file`);
      if (st.size > MAX_BYTES) throw toolError(`file: '${file}' is over ${MAX_BYTES / 1024 / 1024} MB`);
      const { pnmlNet } = await import('../core/petri-pnml.js');
      let net;
      try { net = pnmlNet(path.basename(full), new Uint8Array(await fsp.readFile(full)), m); } catch (e) { throw toolError(e.message); }
      // (a net changed since the assistant last read or wrote it, or never read, not replaced, #9426)
      const { refusal } = await writeWhole(name, rel, JSON.stringify(net, null, 2));
      if (refusal) throw toolError(refusal);
      const { syncDrawing } = await import('./drawing-sync.js');
      const sync = await syncDrawing(P, name, rel);
      return { text: [`${rel} replaced by the PNML net of ${path.basename(full)}: ${counts(net)}`, ...(sync?.messages || [])].join('\n'),
        data: { project: name, path: rel, file: path.basename(full), places: net.places.length, transitions: net.transitions.length, arcs: net.arcs.length,
          ...(sync ? { hdl: { file: sync.target, written: !!sync.written } } : {}) } };
    },
  },
};

export const PNML_TOOLS = [actionTool({
  name: 'pnml', title: 'A Petri net as PNML (export, import)',
  description: 'A Petri net (.pn.json) and PNML (PIPE, WoPeD, TINA…), as its editor\'s ⋮ menu: export (written into the exchange folder, PNML ⇩), import (a .pnml or .xml of the exchange folder replaces the net, PNML ⇧: through the import gate, its name, language and generated file kept, a version kept first; its HDL made again).',
  actions: ACTIONS,
  properties: { file: STR('export: the .pnml to write in the exchange folder (default: the net\'s name.pnml); import: the .pnml or .xml to read.') },
})];
