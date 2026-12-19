// Silinx - the MCP server's quick fixes (#8947): the "Fix: …" of a Check Syntax message, as the Errors / Warnings tabs
// and the editor offer them (web/js/console.js, web/js/editor-fixes.js), computed by the same function
// (core/quickfix.js): check_syntax lists each message's fixes (their titles), quick_fix applies one and writes the file.
// A fix is offered as the interface offers it: on a VHDL or Verilog source of the project, not on a drawing's generated
// HDL (read-only: its drawing is edited), the first three of a message.
import * as P from './projects.js';
import { toolError, readProject, elaborateView, diagLine, diagJson, STR, PROJECT } from './mcp-util.js';
import { quickFixes, applyFix } from '../core/quickfix.js';

/** The modules of a compiled library (core/compile.js's lib.modules) as quickFixes' `modules`: { name, ports, params }
 *  (the generics / parameters that are not local), as the interface's designState.modules give them (web/js/app.js). */
export function fixModules(lib) {
  return [...(lib?.modules?.values() || [])].map(m => ({ name: m.name, ports: (m.ports || []).map(p => p.name), params: (m.params || []).filter(p => !p.local).map(p => p.name) }));
}

const MAX_FIXES = 3;   // (the console's row shows three, web/js/console.js diagFixes)

// the HDL files generated from a drawing (its generatedFile): read-only, no fix offered (as mcp-find.js finds them)
async function generatedFiles(name) {
  const tree = await P.fileTree(name), out = new Set();
  for (const f of tree.filter(f => /\.json$/i.test(f))) {
    try { const d = JSON.parse(await P.readFile(name, f)); if (d.generatedFile) out.add(d.generatedFile); } catch { /* not a drawing */ }
  }
  return out;
}

/** The fixes of the messages of a checked view ({ srcs, lib, diags } of elaborateView): a function of a message, its
 *  fixes [{ title, edits }] (none when its file is no editable VHDL / Verilog source). */
export async function fixesOfView(name, view) {
  const generated = await generatedFiles(name);
  const texts = new Map(view.srcs.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && !generated.has(s.path)).map(s => [s.path, s]));
  const modules = fixModules(view.lib);
  return d => {
    const s = d.file && texts.get(d.file);
    if (!s) return [];
    try { return quickFixes(s.text, s.lang, d, { modules }).slice(0, MAX_FIXES); } catch { return []; }
  };
}

/** A message as data with its fixes' titles (check_syntax's errors and warnings). */
export const diagWithFixes = (fixesOf, d) => { const f = fixesOf(d); return { ...diagJson(d), ...(f.length ? { fixes: f.map(x => x.title) } : {}) }; };

export const QUICKFIX_TOOLS = [
  {
    name: 'quick_fix', title: 'Quick Fix',
    description: 'Apply a quick fix of a Check Syntax message, as its "Fix: …" in the Errors / Warnings tabs or the editor\'s Ctrl+.: check_syntax lists each message\'s fixes. Without fix, the fixes of the line; with it, that fix applied, the file written and checked again.',
    inputSchema: { type: 'object', properties: { project: PROJECT, file: STR('The VHDL or Verilog source (a message\'s file).'), line: { type: 'integer', minimum: 1, description: 'The message\'s line.' },
      fix: STR('The fix\'s title, as check_syntax lists it (Change \'cnt\' to \'count\').'), simulation: { type: 'boolean', description: 'A message of the simulation view (check_syntax with simulation).' } },
    required: ['project', 'file', 'line'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, file: rel, line, fix: title, simulation = false }) {
      await readProject(name);
      if ((await generatedFiles(name)).has(rel)) throw toolError(`'${rel}' is generated from its drawing: fix the drawing`);
      const view = await elaborateView(name, { sim: simulation });
      if (!view.srcs.some(s => s.path === rel && (s.lang === 'vhdl' || s.lang === 'verilog')))
        throw toolError(`'${rel}' is no VHDL or Verilog source of the ${simulation ? 'simulation' : 'implementation'} view of '${name}'`);
      const fixesOf = await fixesOfView(name, view);
      // (the fixes of the line: its messages' together, each title once, as the editor's Ctrl+. lists them)
      const fixes = [], seen = new Set();
      for (const d of view.diags.filter(d => d.file === rel && d.line === line)) for (const f of fixesOf(d)) if (!seen.has(f.title)) { seen.add(f.title); fixes.push(f); }
      if (!fixes.length) throw toolError('No quick fix here.');
      if (title == null) {
        return { text: [`The quick fixes of ${rel} line ${line}:`, ...fixes.map(f => `Fix: ${f.title}`)].join('\n'),
          data: { project: name, file: rel, line, fixes: fixes.map(f => f.title) } };
      }
      const f = fixes.find(x => x.title === title);
      if (!f) throw toolError(`No quick fix '${title}' on ${rel} line ${line}: ${fixes.map(x => `'${x.title}'`).join(', ')}`);
      const text = view.srcs.find(s => s.path === rel).text;
      try { await P.writeFile(name, rel, applyFix(text, f)); } catch (e) { throw toolError(e.message); }
      // (the file's messages checked again, as the interface's lint after a fix)
      const after = (await elaborateView(name, { sim: simulation })).diags.filter(d => d.file === rel);
      return { untrusted: after.length ? 'the compiler\'s messages, which quote the design\'s names and files' : undefined,
        text: [`Fix: ${f.title} (${rel} line ${line}).`, ...after.map(diagLine), after.length ? `${rel}: ${after.length} message(s) left.` : `${rel}: no message left.`].join('\n'),
        data: { project: name, file: rel, line, applied: f.title, messages: after.map(diagJson) } };
    },
  },
];
