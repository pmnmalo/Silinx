// Silinx - the MCP server's format_file (#6536): a source's Format Document, as the text editor's (core/format-source.js,
// the same function): its indentation and spaces set right, its code never rewritten; the file written when it changed.
import * as P from './projects.js';
import { toolError, readProject, projectText, STR, PROJECT } from './mcp-util.js';
import { VIEW_KINDS } from '../core/drawing-kinds.js';

// (a drawing, a project's own file, a build's output: not a source to format)
const NOT_SOURCE = new RegExp(`\\.(${VIEW_KINDS}|sys|sym|exercise)\\.json$|(^|\\/)silinx\\.json$|^build\\/`, 'i');

export const FORMAT_TOOLS = [
  {
    name: 'format_file', title: 'Format Document',
    description: 'Format a source as the editor\'s Format Document: C, C++ and sketches reindented by their braces, an assembly\'s labels at the margin and its statements in, Python\'s tabs made spaces, JSON written again; every line\'s end spaces removed. The code is never rewritten; the file is written when it changed.',
    inputSchema: { type: 'object', properties: { project: PROJECT, file: STR('The source\'s path in the project.'),
      indent: { description: 'The indentation: 2, 4 or "tab" (default: the language\'s, Python\'s 4, the others\' 2).', enum: [2, 4, 'tab'] } }, required: ['project', 'file'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run({ project: name, file: rel, indent }) {
      await readProject(name);
      if (NOT_SOURCE.test(String(rel ?? ''))) throw toolError(`${rel} is not a source to format (a drawing, the project's own file or a build's output)`);
      const text = await projectText(name, rel, `no file '${rel}' in the project '${name}'`);
      const [{ formatSource }, { editorLangOf, EDITOR_LANGS }, { cpuOfSources }] = await Promise.all([
        import('../core/format-source.js'), import('../core/editor-langs.js'), import('../core/cpu-c.js')]);
      // (its processor: an assembly's language its node's, core/editor-langs.js)
      const tree = await P.fileTree(name), texts = {};
      for (const f of tree.filter(f => /\.sys\.json$/i.test(f))) { try { texts[f] = await P.readFile(name, f); } catch { /* unreadable */ } }
      const syntax = editorLangOf(rel, { cpu: cpuOfSources(await P.readProject(name), { files: tree, texts })(rel) });
      const out = formatSource(text, syntax, { indent: indent ?? EDITOR_LANGS[syntax]?.indent ?? 2 });
      const changed = out !== text, lines = text.split('\n'), now = out.split('\n');
      const count = now.filter((l, i) => l !== lines[i]).length + Math.max(0, lines.length - now.length);
      if (changed) { try { await P.writeFile(name, rel, out); } catch (e) { throw toolError(e.message); } }
      return { text: changed ? `${rel} formatted (${syntax}): ${count} line(s) changed.` : `${rel} is formatted already (${syntax}).`,
        data: { project: name, file: rel, language: syntax, changed, lines: count } };
    },
  },
];
