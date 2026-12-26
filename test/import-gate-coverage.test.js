// Every importer goes through the import gate (core/import-gate.js, #2830): a module of the application that reads a
// file from outside (a file picked or dropped, a zip, an upload, the MCP's exchange folder, a design link's compressed
// text) imports the gate, or is listed below with the reason it needs none. A new importer that bypasses the gate fails
// here: route it through gateZip / gateEntries / gateFile, or say here why it reads nothing a project keeps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['core', 'server', 'web/js'];

// what reads a file from outside
const MARKERS = [
  [/h\('input',\s*\{[^}]*type:\s*'file'/, 'a file input'],
  [/dataTransfer\.files/, 'files dropped'],
  [/showOpenFilePicker/, 'a file picker'],
  [/\breadZip\(/, 'a zip read'],
  [/new FileReader\b/, 'a FileReader'],
  [/DecompressionStream\('deflate-raw'\)/, 'compressed text inflated (a zip, a design link)'],
  [/express\.raw\(/, 'an upload'],
  [/exchangePath\(/, "the MCP's exchange folder"],
  [/\bimport(Zip|Xise|Bundle):\s*async\b/, "the browser edition's import of a project"],
  [/api\.post\('\/projects\/import-/, "the server's import of a project"],
];
// the modules that read such a file but need no gate: why (`via`: the module that gates what they hand on)
const ALLOW = {
  'core/import-gate.js': { why: 'the gate itself' },
  'core/zip.js': { why: 'the zip reader the gate calls (gateZip), with its caps and its check of each entry' },
  'web/js/api.js': { why: 'the local server\'s client: it sends the zip or the .xise to the server, which gates them', via: 'server/xise-routes.js' },
  'web/js/wizards.js': { why: 'Add Copy to Project\'s and Import Test Bench\'s files go to importSources, through core/import-source.js importSourceFile, which gates each one (gateFile, #3546)' },
  'web/js/new-source.js': { why: 'Add Source\'s Import Files tab (#6417): its files picked go to wizards.js importSources, through core/import-source.js importSourceFile, which gates each one (gateFile)', via: 'core/import-source.js' },
  'server/server.js': { why: 'a file\'s bytes put back by the page\'s Undo (PUT file?bytes=1, #9291), as a text the page saves: nothing imported; its name checked by writeFile\'s rules (normalizePath)' },
  'web/js/project-chooser.js': { why: 'Import Project…\'s Project: row (#8837) and Merge Contribution…\'s Contribution: row (#8841): it hands the folder or the files picked or dropped to project-zip-dialogs.js and merge-dialog.js, whose import or merge the server (server/xise-routes.js, server/merge-routes.js) or the browser edition gates; its own zip read (zipNames) lists the entries\' names only, to find the project, none inflated nor kept', via: 'web/js/api-local.js' },
  'web/js/impact.js': { why: 'a bitstream programmed into a board, never kept in a project' },
  'server/mcp-hdl.js': { why: 'simulate writes a VCD into the exchange folder: an output, nothing read' },
  'server/mcp-bench-sim.js': { why: 'try_it writes a VGA frame (vga_image, #8051) into the exchange folder: an output, nothing read' },
  'server/mcp-chip.js': { why: 'export_chip writes a chip project\'s .zip (#11128) into the exchange folder: an output, nothing read' },
  'server/mcp-grade.js': { why: 'grade\'s submissions of the exchange folder are read by server/grade.js, through the gate; its CSV, student\'s copy and template are outputs; a class\'s results file (results, #3864) is read as data, checked by core/grade-class.js parseResults, never kept in a project', via: 'server/grade.js' },
  'core/kicad-pcm.js': { why: 'a KiCad package\'s zip (#4285): only its entries named as KiCad\'s symbols/ and footprints/ are inflated, a path out of it refused; core/kicad-import.js gates each file it writes into parts/ (gateFile)', via: 'core/kicad-import.js' },
  'web/js/part-editor.js': { why: 'Import Drawing…\'s SVG (#6394 phase 4c): over 16 KB refused unread, its text the draft\'s drawing, rebuilt by core/skin-svg.js before it is shown and by core/part-check.js before it is saved; the package written through core/part-package.js, which gates it', via: 'core/part-package.js' },
  'web/js/circuit-part-packages.js': { why: 'Import Part…\'s file (#6394): over 64 KB refused unread, checked by core/part-check.js; into the project through core/part-package.js, which gates the file it writes (gateFile); into your library, this browser\'s storage, only what the check wrote back', via: 'core/part-package.js' },
  'server/mcp-collab-class.js': { why: 'follow_project\'s links_file (#9238): a class\'s list, over 1 MB refused unread, read as lines of links by core/collab-class-list.js, nothing of it in a project; save_list is an output' },
  'server/mcp-parts.js': { why: 'import_part\'s part package of the exchange folder (#6394) goes to core/part-package.js, which checks it and gates the file it writes (gateFile)', via: 'core/part-package.js' },
  'server/mcp-kicad.js': { why: 'import_part\'s file, .zip or folder of the exchange folder (#4280, #4285) goes to core/kicad-import.js, which gates each file it writes (gateFile)', via: 'core/kicad-import.js' },
  'web/js/circuit-kicad-import.js': { why: 'Import KiCad Part…\'s file, .zip or folder picked (#4281, #4285) goes to core/kicad-import.js, which gates each file it writes (gateFile)', via: 'core/kicad-import.js' },
  'web/js/petri-toolbar.js': { why: 'Import PNML…\'s file picked (#8613) goes to core/petri-pnml.js pnmlNet, which gates it (gateFile)', via: 'core/petri-pnml.js' },
  'server/mcp-pnml.js': { why: 'pnml import\'s file of the exchange folder (#8613) goes to core/petri-pnml.js pnmlNet, which gates it (gateFile); pnml export writes a file: an output', via: 'core/petri-pnml.js' },
  'web/js/grade-results-view.js': { why: 'Class Results… (#3864): a results file picked is read as data, checked by core/grade-class.js parseResults and shown as text, never kept in a project' },
  'web/js/collab-class-dialogs.js': { why: 'Open List… (#9238): a class\'s list of links picked is read as text, over 1 MB refused unread, each line checked by core/collab-class-list.js parseClass; never kept in a project' },
  'web/js/skins-user.js': { why: 'Import Skin… (#6347, #6399): a skin\'s file is read as data, never kept in a project: core/skin-store.js addSkin checks it (core/skin-check.js, its drawings rebuilt by core/skin-svg.js, at most 64 KB) and keeps what passed in the browser\'s preferences' },
};

// (a module of core/ imports it as './import-gate.js')
const GATE = /(?:core\/|\.\/)import-gate\.js['"]/;
function files() {
  const out = [];
  const walk = (rel) => {
    for (const d of fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
      const r = `${rel}/${d.name}`;
      if (d.isDirectory()) { if (d.name !== 'vendor') walk(r); } else if (/\.m?js$/.test(d.name)) out.push(r);
    }
  };
  for (const d of DIRS) walk(d);
  return out;
}

test('every module that reads a file from outside imports the import gate, or says why it needs none', () => {
  const bypass = [], seen = new Set();
  for (const f of files()) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const found = MARKERS.filter(([re]) => re.test(src)).map(([, what]) => what);
    if (!found.length) continue;
    seen.add(f);
    const allow = ALLOW[f];
    if (allow) {
      if (allow.via) assert.match(fs.readFileSync(path.join(ROOT, allow.via), 'utf8'), GATE, `${f}: ${allow.via} imports the gate`);
      continue;
    }
    if (!GATE.test(src)) bypass.push(`${f} (${found.join(', ')})`);
  }
  assert.deepEqual(bypass, [], 'importers that bypass core/import-gate.js');
  // the list stays exact: an entry whose module no longer reads such a file leaves it
  assert.deepEqual(Object.keys(ALLOW).filter(f => !seen.has(f)), []);
  // the importers known today are among those found (the scan sees them)
  for (const f of ['web/js/wizards.js', 'web/js/petri-toolbar.js', 'web/js/api-local.js', 'server/xise-routes.js', 'server/mcp-transfer.js']) assert.ok(seen.has(f), f);
});

test('#6399 a skin\'s file picked goes only to core/skin-store.js addSkin, its checks, and never into a project', () => {
  const src = fs.readFileSync(path.join(ROOT, 'web/js/skins-user.js'), 'utf8');
  // the file's text read once, handed to addSkin (the size checked before it is read)
  assert.deepEqual(src.match(/\.text\(\)/g), ['.text()']);
  assert.match(src, /if \(f\.size > SKIN_LIMITS\.bytes\)[^\n]*\n[^\n]*\n[^\n]*addSkin\(getUserSkins\(\), await f\.text\(\)\)/);
  // nothing of it written to a project
  assert.doesNotMatch(src, /api\.|writeFile|importZip|import\('\.\/api/);
});

test('the project importers take only a gate\'s result; the MCP\'s write_file gates what it writes', () => {
  for (const [f, fn] of [['server/project-zip.js', 'importProjectEntries'], ['web/js/project-store.js', 'projectFromZip']]) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.match(src, new RegExp(`export (async )?function ${fn}\\([^)]*\\) \\{\\n  const entries = requireGated\\(`), `${f}: ${fn} starts with requireGated`);
  }
  const mcp = fs.readFileSync(path.join(ROOT, 'server/mcp-projects.js'), 'utf8');
  const write = mcp.slice(mcp.indexOf("name: 'write_file'"));
  assert.ok(write.indexOf('gateFile(') > 0 && write.indexOf('gateFile(') < write.indexOf('writeWhole('), 'write_file: gateFile before the file is written');
  // Import Source (#3546): the dialog and the MCP's import_source copy through importSourceFile, which gates the file
  const copy = fs.readFileSync(path.join(ROOT, 'core/import-source.js'), 'utf8');
  assert.match(copy, /export function importSourceFile\([^)]*\) \{\n {2}const path = [^\n]*\n {2}let text[^\n]*\n {2}try \{\n {4}const g = gateFile\(path, data\);/, 'importSourceFile gates first');
  for (const [f, from, write] of [['web/js/wizards.js', 'export async function importSources', 'api.writeFile('], ['server/mcp-transfer.js', "name: 'import_source'", 'writeWhole(']]) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const body = src.slice(src.indexOf(from));
    assert.ok(body.indexOf('importSourceFile(') > 0 && body.indexOf('importSourceFile(') < body.indexOf(write), `${f}: importSourceFile before the file is written`);
  }
});
