#!/usr/bin/env node
// The test files of the modules a pull request changes (#637), run on GitHub before the merge: CI runs at a
// release only (#607), and a change merged after a single test of its module, run by name, broke the
// module's other tests (#635). For each file the change touches, every unit test file (test/*.test.js, and the
// toolchain package's, packages/silinx-fpga/test/*.test.js, #1680) that imports it, directly or through one of the
// tests' helper modules (the .js and .mjs of those folders, at any depth but test/ui/, that are not tests), and through a module that only
// re-exports it (the toolchain package's entries, #1677, #1678; core/'s old paths of the HDL front end's package,
// packages/silinx-hdl, #1710); a changed test file itself; <name>.test.js of
// those folders for a changed <name>.js; a test that names a changed
// file in quotes, by its path or its name (one that reads it: docs.test.js CLAUDE.md, ci-workflow.test.js the
// workflows); test/code-size.test.js for a changed source of core/, web/js/, server/, scripts/ or the packages' src/
// (it measures them all, #405); test/toolchain-boundary.test.js, test/hdl-boundary.test.js and test/layering.test.js
// for a changed source of the IDE or the packages (they read every source's imports, #2356, #1710). The UI tests (test/ui/) run when they changed, or when the page script of their name did
// (web/js/<name>.js), or when they name a changed file (a page script's whole path in a comment too, #11520). A changed data file (any file not JavaScript: the bit
// database's JSON, a device description, an example, a fixture, #772) counts as a change of every source that
// reads it, found from the code (a file or folder named from the source's own place: path.join(path.dirname(
// fileURLToPath(import.meta.url)), '..', 'db') or path.join(import.meta.dirname, '..', 'db'), a constant holding one,
// new URL('../db/', import.meta.url)), and of the modules that import one of those, at any depth. A changed module no test imports (#3544: about 60, the
// translators', the HLS's, the simulator's parts) counts through its importers, up to the modules a test imports
// (untestedReach). A changed module that a program of scripts/ reaches, at any depth, selects the tests that start that
// program, whether it has tests of its own or not (scriptTests, #9732); not one that only bin/'s or server/'s programs
// reach. A changed module of the MCP server's tools (server/mcp-new-source.js) selects the MCP tests that call
// one of its tools by name (call('new_source', …): through server/mcp.js, no import of theirs, #5951), and the other unit
// tests that call one through a helper (ok('set_process_properties', …), #8675); a module those tool modules import, at any
// depth (core/device-change-apply.js), the same tests of their tools, at most MCP_TOOL_TESTS (#7918), over it
// only those named after a tool of the nearest tool modules or after the module (try_it: test/mcp-try-it.test.js), at most
// NAMED_TOOL_TESTS (#10065); a changed board or
// device description (core/boards*.js, core/devices*.js) the MCP tests that list them all (list_devices) and its boards'
// and parts' own (test/mcp-<id>.test.js, #6905); a changed board description the quick unit tests that check every board
// (BOARD_TESTS, #10962); a changed board drawing the UI tests that draw every board, and an emulator's
// (web/js/emulator-<id>.js) its board's UI test (#8382); a changed module of a family's flow (packages/silinx-fpga/src)
// the examples' test files of that family's boards, and the MCP tests that run its flow on one of them (mcpFlowTests, #9628),
// one shared by several one file of the examples of each (familyExamples, #9363), and, when the browser's flow worker loads
// it, the UI test that runs the family's flow there (flowWorkerTests, #9808). The Spartan-3E's static timing and the
// post-place & route model (TIMED_MODEL) select the short timed simulation and vga-fpga's (TIMED_MODEL_TESTS, #10211). A list
// that core/circuit-parts.js spreads into PARTS (core/circuit-msi.js) selects the tests that read the whole library and the
// UI tests of the lists' names (libraryLists, #10010), and a changed core/<name>.js test/ui/<name>.test.js. And always the
// repository's checks (REPO_WIDE, #3461): the
// tests that scan the whole repository, which a pull request can break with a file none of them imports.
// The hubs (HUBS, #4166: the page scripts most of the others import, web/js/i18n.js, app.js, ui.js, drawings.js…)
// select fewer UI tests: a hub's change selects only its own UI test (test/ui/<name>.test.js, when the hub itself
// changed); the UI tests that import a hub or name it ('/js/i18n.js': 202 of them), and those of the page scripts that
// import a hub (or a hub that only re-exports a changed module: web/js/drawings.js of drawings-tt.js) are the
// nightly's, which runs them all. A changed page script that is no hub selects its importers' UI tests as before, and
// the unit tests are selected the same for a hub and any other module.
//
//   node scripts/related-tests.mjs <base> <head> [--shard i/n] [--list | --plan] [node --test options …]
//   → runs node --test with those options on the unit tests, then (one at a time) on the UI tests; --list
//     prints them instead. --shard i/n: part i of n of them, of about the same time (scripts/test-shard.mjs,
//     the UI tests balanced too, #1032). No test related to the change (nor a
//     repository-wide one, as in a repository without them): nothing runs, the exit is 0.
//     --plan: how many parts the tests need (planShards, #1982), as the PR tests' outputs (parts=n, shards=[1, …, n],
//     for $GITHUB_OUTPUT; the estimate on stderr), and nothing runs.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { weights, balance, parseShard, readTimings, UNIT_DIRS, UNIT_TESTS } from './test-shard.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The relative module paths a source imports (static imports and exports, import() of a literal). */
export function imports(text) {
  const out = new Set();
  for (const m of text.matchAll(/(?:^|[;\s])(?:import|export)\s[^'";]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/g)) out.add(m[1]);
  for (const m of text.matchAll(/(?:^|[;\s])import\s*['"](\.{1,2}\/[^'"]+)['"]/g)) out.add(m[1]);
  for (const m of text.matchAll(/\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) out.add(m[1]);
  return [...out];
}

/** The folders of the repository's JavaScript (sources()). */
const SOURCE_DIRS = ['core', 'packages', 'server', 'web', 'scripts', 'test', 'bin', 'research'];
// a source's own folder (import.meta.dirname too, #9732); path.join / path.resolve of it (or of a constant) and literal
// parts; new URL(…, import.meta.url)
const HERE = String.raw`(?:import\.meta\.dirname\b|(?:path\.)?dirname\(\s*(?:fileURLToPath\(\s*import\.meta\.url\s*\)|new URL\(\s*import\.meta\.url\s*\)\.pathname)\s*\))`;
const LIT = String.raw`'[^'\n]*'|"[^"\n]*"`;
const JOIN = String.raw`\b(?:path\.)?(?:join|resolve)\(\s*(${HERE}|[A-Za-z_$][\w$]*)((?:\s*,\s*(?:${LIT}))*)`;
const URL_OF = String.raw`\bnew URL\(\s*(?:'([^'\n]*)'|"([^"\n]*)"|\x60([^\x60$\n]*)(\$\{)?[^\x60\n]*\x60)\s*,\s*import\.meta\.url\s*\)`;

/** The repository paths (files or folders, from the root) a source names as data it reads, from its own place:
 *  path.join / path.resolve of its folder, or of a constant holding a path, with literal parts; new URL of a literal
 *  and import.meta.url (of a template: its folder before the first ${…}). The root, a folder of the sources as a
 *  whole (web/, which a server serves) and a path out of the repository are no data. */
export function dataPaths(file, text) {
  const dir = path.posix.dirname(file);
  const named = new Map(), out = new Set();
  const at = (from, ...parts) => path.posix.normalize(path.posix.join(from, ...parts)).replace(/\/$/, '');
  const evaluate = m => {   // the path of a match of JOIN or URL_OF; null for a constant not known
    if (m[0].startsWith('new')) return at(dir, m[1] ?? m[2] ?? (m[4] ? m[3].replace(/[^/]*$/, '') : m[3]));
    const from = new RegExp(`^(?:${HERE})$`).test(m[1]) ? dir : named.get(m[1]);
    return from == null ? null : at(from, ...[...m[2].matchAll(new RegExp(LIT, 'g'))].map(l => l[0].slice(1, -1)));
  };
  const sticky = (re, i) => Object.assign(new RegExp(re, 'y'), { lastIndex: i });
  // the constants that hold a path, in order (const ROOT = path.join(HERE, '..'); const DB = path.join(ROOT, 'db'))
  for (const d of text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:fileURLToPath\(\s*)?/g)) {
    const i = d.index + d[0].length;
    const m = sticky(JOIN, i).exec(text) ?? sticky(URL_OF, i).exec(text);
    const v = m ? evaluate(m) : sticky(HERE, i).test(text) ? dir : null;
    if (v != null) named.set(d[1], v);
  }
  for (const re of [JOIN, URL_OF]) for (const m of text.matchAll(new RegExp(re, 'g'))) {
    const p = evaluate(m);
    if (p != null && p !== '.' && !p.startsWith('../') && !SOURCE_DIRS.includes(p)) out.add(p);
  }
  return [...out];
}

/** The entry files a source starts (#6292), which run its code as imports do: a worker's
 *  (new Worker(new URL('./x.js', import.meta.url)), a page's new Worker('/js/x.js') or '/core/x.js') and a child
 *  process's (spawn(…, [path.join(HERE, 'x.js')])): the repository paths of the JavaScript files it names, as dataPaths
 *  reads them, and the page's absolute workers as the server serves them. */
export function entryFiles(file, text) {
  const out = new Set(dataPaths(file, text).filter(p => /\.m?js$/.test(p)));
  for (const m of text.matchAll(/\bnew (?:Shared)?Worker\(\s*['"]\/(js|core|packages)\/([^'"]+\.m?js)['"]/g))
    out.add(m[1] === 'js' ? `web/js/${m[2]}` : `${m[1]}/${m[2]}`);
  return [...out];
}

/** Does a module only re-export others (export … from, comments)? */
export function reexportsOnly(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').trim();
  return code !== '' && code.split(/;\s*/).filter(Boolean).every(s => /^export\s+(\*|\{[^}]*\})\s+from\s+['"][^'"]+['"]$/.test(s.trim()));
}

/** files: { 'test/a.test.js': text, … } (paths relative to the root, with '/'); changed: the paths changed. */
/** A page script's absolute imports (static): '/core/schdoc.js', '/js/ui.js'. */
export function pageImports(text) {
  return [...new Set([...String(text).matchAll(/(?:^|[;\s])(?:import|export)\s[^'";]*?from\s*['"](\/(?:core|js|packages)\/[^'"]+)['"]/g)].map(m => m[1]))];
}

/** The modules a module's text re-exports names of (export { … } from '…', export * from '…'), as written. */
export function reexported(text) {
  return [...String(text).matchAll(/^\s*export\s+(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/gm)].map(m => m[1]);
}

/** The modules a module's text wraps, as written: an exported function of one line that only calls a name it imports from it
 *  (export const pcfDiagnostics = (text, ports, opts) => constraintsDiagnostics('pcf', …), #9472). */
export function wrapped(text) {
  const calls = new Set([...String(text).matchAll(/^export const \w+ = (?:async )?(?:\(.*?\)|\w+) => \(?(\w+)\(/gm)].map(m => m[1]));
  return [...String(text).matchAll(/^import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/gm)]
    .filter(m => m[1].split(',').some(n => calls.has(n.trim().split(/\s+as\s+/).pop()))).map(m => m[2]);
}

/** How many importers up a changed module no test imports is followed (#3544): the deepest today is 3
 *  (packages/silinx-hdl/src/native-gowin.js, 2026-11-12). */
export const UNTESTED_DEPTH = 4;

/** The modules a test imports that stand for the changed modules no test imports (#3544), the IDE's and the packages'
 *  sources outside web/ (whose page scripts have their UI tests): each one's importers, then theirs, up to a module a
 *  test (or a helper of the tests) imports, at most UNTESTED_DEPTH levels; the web/ pages and the tests are not
 *  followed. deps: each file's imports resolved; ch: the changed modules. */
function untestedReach(files, deps, ch, isTest, inTests, reexports = () => false) {
  const tested = new Set(Object.keys(files).filter(isTest).flatMap(f => deps[f]));
  const source = f => /\.m?js$/.test(f) && !inTests(f) && !f.startsWith('web/');
  const importers = {};
  for (const f of Object.keys(files)) if (source(f)) for (const d of deps[f]) (importers[d] ||= []).push(f);
  const out = new Set();
  for (const f of ch) {
    // (imported by the tests through a module that re-exports it, core/'s old path of a package's module: tested)
    if (!source(f) || tested.has(f) || (importers[f] || []).some(g => tested.has(g) && reexports(g, f))) continue;
    const seen = new Set([f]);
    let level = [f];
    for (let k = 0; k < UNTESTED_DEPTH && level.length; k++) {
      const next = [];
      for (const g of level) for (const i of importers[g] || []) {
        if (seen.has(i)) continue;
        seen.add(i);
        if (tested.has(i)) out.add(i); else next.push(i);
      }
      level = next;
    }
  }
  return [...out];
}

/** The unit tests that start a program of scripts/ (their own entry files, or their helpers') that reaches a changed module,
 *  at any depth (#9732: scripts/circuit-example-benches.mjs, which test/mcp-circuit-example-bench.test.js runs, imports
 *  core/circuit.js, whose own tests hid that one). Only scripts/: bin/silinx.js and the server's programs reach most of the
 *  core, and would add 495 minutes of tests to 30 pull requests, scripts/ adds 8 (measured 2026-12-22). deps: each file's
 *  imports resolved; starts: the entry files each names; ch: the changed modules. */
function scriptTests(files, deps, starts, ch, isUnit, isHelper) {
  const reaches = new Map();
  const reached = p => {
    if (!reaches.has(p)) {
      const seen = new Set([p]);
      for (const f of seen) for (const d of deps[f] || []) seen.add(d);
      reaches.set(p, [...seen].some(f => ch.has(f)));
    }
    return reaches.get(p);
  };
  const programs = f => starts[f].filter(p => p.startsWith('scripts/') && files[p] != null);
  return Object.keys(files).filter(t => isUnit(t) && [t, ...deps[t].filter(d => files[d] != null && isHelper(d))].some(f => programs(f).some(reached)));
}

/** The hubs (#4166): web/js's shared modules, each imported by 15 page scripts or more (2026-11-15: ui.js 123, dom.js
 *  82, app.js 77, api.js 61, console.js 40, prefs.js 33, wizards.js 25, processes.js 24, i18n.js 23, drawings.js 19, design.js 18, icons.js 17, clipboard.js 17, narrow.js 15; toolbar-menu.js 14 since #4240 removed
 *  drawing-lang-menu.js, and design-only.js since #7892 took its project kind out, no hubs any more), whose change selected
 *  dozens of UI tests or hundreds (i18n.js 202, app.js 37). Not hubs, though as imported: the editors whose importers
 *  are their own panels (sch-editor.js, isim.js, emulator-pcb.js: their UI tests are the editor's), and core/'s and
 *  the packages' modules (the UI tests that import core/schdoc.js test it). relatedTests' UI selection reads it. */
export const HUBS = ['ui', 'dom', 'app', 'api', 'console', 'prefs', 'wizards', 'processes', 'i18n',
  'drawings', 'design', 'icons', 'clipboard', 'narrow'].map((n) => `web/js/${n}.js`);

/** The page scripts that import each hub, at least (HUBS; test/related-tests.test.js checks it on the repository). */
export const HUB_IMPORTERS = 15;

/** The boards' descriptions and drawings (#8382): core/'s boards and their art (core/circuit-boards.js and its -grid and -mcu), the circuit
 *  editor's board drawings and the emulators' (web/js/emulator-*.js), which the circuit editor draws a board with. */
export const BOARD_LOOKS = /^(?:core\/(?:boards[^/]*|circuit-boards(?:-(?:grid|mcu))?)\.js|web\/js\/(?:circuit-draw-(?:board|explorer|shield|mcu)[^/]*|emulator-[^/]+)\.js)$/;

/** The UI tests that draw every board and count its parts (#5366's circuit-board-look and its parts, the Parts panel's
 *  drawings). */
export const BOARD_LOOK_TESTS = /^test\/ui\/(?:circuit-board-look[^/]*|circuit-parts-panel)\.test\.js$/;

/** The quick unit tests that check every FPGA board (#10962), which read the boards through core/devices.js or the server's database, no
 *  import of a board's description: a changed one (core/boards*.js) selects them, about 20 s in all. The long ones (board-chip-wiring,
 *  grade-boards, open-flow-clocks) are the nightly's. A new test that goes over every board is added here. */
export const BOARD_TESTS = ['web-emulator', 'boards', 'board-description', 'board-drawn-parts', 'board-generics', 'board-name', 'board-port-kinds',
  'board-own-inputs', 'board-supply-pins', 'board-resolver', 'own-leds', 'header-pulls', 'example-levels', 'registries-agree', 'pin-board',
  'package-pins', 'input-only-pins', 'identify-design'].map((n) => `test/${n}.test.js`);

/** The MCP tools a module of the server defines (#5951): each tool's name, as its definition gives it with its title
 *  ({ name: 'new_source', title: 'New Source', … }). */
export function mcpTools(text) {
  return [...String(text).matchAll(/\bname:\s*'([a-z][a-z0-9_]*)',\s*title:/g)].map(m => m[1]);
}

/** The tests a changed module's MCP tools select at most (#7918): more, and none (as a hub's, #4166: the nightly runs
 *  them). The whole server imports most core modules through server/projects.js (core/project-open.js, project-json.js:
 *  50 of the 51 tool modules), and the common tools (new_project, write_file, run_process) are in most MCP tests: on
 *  2026-12-17, of the 975 modules with a tool module above them, 104 selected under 10 MCP tests, 80 from 10 to 49, the
 *  rest 50 to 186 of the 187. */
export const MCP_TOOL_TESTS = 50;

/** The MCP tool modules (toolModule(f)) above a module f in the importers' graph (above: each file's importers), the walk
 *  stopping at each one it finds; sorted. nearest: only those the fewest imports away (#10065). */
export function mcpToolModules(f, above, toolModule, { nearest = false } = {}) {
  const found = new Set(), seen = new Set([f]);
  for (let level = [f]; level.length;) {
    const next = [];
    for (const g of level) for (const i of above[g] || []) {
      if (seen.has(i)) continue;
      seen.add(i);
      if (toolModule(i)) found.add(i); else next.push(i);
    }
    if (nearest && found.size) break;
    level = next;
  }
  return [...found].sort();
}

/** The tests named after a tool, or after the changed module, that a module over MCP_TOOL_TESTS selects at most (#10065):
 *  more, and none: a module that most tools import (core/project-open.js) has no closest ones. */
export const NAMED_TOOL_TESTS = 12;

/** Of the MCP tests of a changed module's tools (tests), those named after one of the tools (try_it: test/mcp-try-it.test.js,
 *  test/mcp-try-it-board.test.js), those of the tool modules nearest to it, or after the module itself (server/own-model.js: test/mcp-try-own-model.test.js), at most
 *  NAMED_TOOL_TESTS (#10065). */
export function namedToolTests(f, tools, tests) {
  const module = path.posix.basename(f).replace(/\.m?js$/, '').replace(/^mcp-/, '');
  const named = tests.filter(t => {
    const name = /^test\/mcp-(.+)\.test\.js$/.exec(t)?.[1];
    return name != null && (`-${name}-`.includes(`-${module}-`) || tools.some(n => `${name}-`.startsWith(`${n.replaceAll('_', '-')}-`)));
  });
  return named.length <= NAMED_TOOL_TESTS ? named : [];
}

/** The Spartan-3E's static timing and the post-place & route model with its SDF (#10211), which the examples' timed
 *  simulations reach through the flow only (core/flow-ide.js), no import of theirs. */
export const TIMED_MODEL = /^(?:core\/(?:sim-model|sdf)|packages\/silinx-fpga\/src\/fpga\/timing(?:-arcs|-checks|-clocks|-reach)?)\.js$/;

/** The timed simulations a change of TIMED_MODEL selects (#10211): the short one and vga-fpga's, in VHDL and in Verilog
 *  (35 s, 344 s and 386 s: PR 10137's timing broke vga's); the other examples' (sim-model-par-examples*, -micro80: 41
 *  minutes) are the nightly's. */
export const TIMED_MODEL_TESTS = ['test/sim-model-par.test.js', 'test/sim-model-par-vga.test.js', 'test/sim-model-par-vga-verilog.test.js'];

const LIBRARY = 'core/circuit-parts.js';

/** The modules whose lists the circuit parts' library spreads into PARTS (#10010), read from PARTS' own line:
 *  export const PARTS = Object.fromEntries([...OTHERS, ...ICS, ...MSI].map(…)), each name's import. */
export function libraryLists(text) {
  const line = /^export const PARTS = (.*)$/m.exec(String(text))?.[1] ?? '';
  const spread = new Set([...line.matchAll(/\.\.\.(\w+)/g)].map(m => m[1]));
  return [...String(text).matchAll(/^import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/gm)]
    .filter(m => m[1].split(',').some(n => spread.has(n.trim().split(/\s+as\s+/).pop())))
    .map(m => path.posix.join(path.posix.dirname(LIBRARY), m[2]));
}

/** Does a test read the whole library of circuit parts (#10010): its order, its list, or every value of PARTS? (one that
 *  looks a part up, PARTS['7447'], does not) */
function readsLibrary(text) {
  return /\/circuit-parts\.js['"]/.test(text) && /\bPART_ORDER\b|\bpartsList\b|\bObject\.(?:keys|values|entries)\(PARTS\)/.test(codeOf(text));
}

const FLOW = 'packages/silinx-fpga/src';
/** The toolchain's families (#9363): own, the modules that are a family's (its flow, its nextpnr's); targets, the lists of
 *  the boards the examples are built on (test/examples-lib.mjs, scripts/example-project.mjs); quick, the examples' test
 *  file a module shared with other families selects, one that builds on the family's boards; worker, the UI test that runs
 *  its flow in the browser's worker (#9808), of the families that have one. The examples' test files of
 *  each family are read from what they build (exampleFamilies), never from their names: the iCE40's are in
 *  test/examples-nexys3.test.js. */
export const FAMILY_FLOWS = {
  spartan3e: { own: /^(?:open-flow-nextpnr|fpga\/bitgen)\.js$/, targets: ['S3E_TARGETS', 'S3E_KIT_TARGETS'], quick: 'test/examples-nextpnr-s3e.test.js' },
  spartan6: { own: /^(?:open-flow-(?:s6|nextpnr-s6)|nextpnr-s6-node|fpga\/s6\/[^/]+)\.js$/, targets: ['S6_TARGETS'], quick: 'test/examples-mimas-v2.test.js' },
  ice40: { own: /^(?:open-flow-ice40|nextpnr-ice40-(?:io|node))\.js$/, targets: ['ICE40_TARGETS'], quick: 'test/examples-sv-lattice.test.js', worker: 'test/ui/flow-worker-ice40.test.js' },
  ecp5: { own: /^(?:open-flow-ecp5|nextpnr-ecp5-(?:io|node))\.js$/, targets: ['ECP5_TARGETS'], quick: 'test/examples-sv-lattice.test.js', worker: 'test/ui/flow-worker-ecp5.test.js' },
  machxo: { own: /^(?:open-flow-machxo2|nextpnr-machxo2-(?:io|node))\.js$/, targets: ['MACHXO_TARGETS'], quick: 'test/examples-sv-lattice.test.js', worker: 'test/ui/flow-worker-machxo2.test.js' },
  gatemate: { own: /^(?:open-flow-gatemate|nextpnr-gatemate-(?:io|node))\.js$/, targets: ['GATEMATE_TARGETS'], quick: 'test/examples-sv-lattice.test.js', worker: 'test/ui/flow-worker-gatemate.test.js' },
  nexus: { own: /^(?:open-flow-nexus|nextpnr-nexus-(?:io|node))\.js$/, targets: ['NEXUS_TARGETS'], quick: 'test/examples-nexus.test.js' },
  gowin: { own: /^(?:open-flow-gowin|nextpnr-gowin-(?:io|node))\.js$/, targets: ['GOWIN_TARGETS'], quick: 'test/examples-gowin-1k.test.js', worker: 'test/ui/flow-worker-gowin.test.js' },
  xc7: { own: /^(?:open-flow-xc7|nextpnr-xc7-node(?:-worker)?)\.js$/, targets: ['XC7_TARGETS', 'ZYNQ_TARGETS'], quick: 'test/open-flow-cmod-a7-server.test.js' },
  cyclone5: { own: /^(?:open-flow-mistral|nextpnr-mistral-(?:io|node))\.js$/, targets: ['MISTRAL_TARGETS'], quick: 'test/examples-sv-cyclone5.test.js' },
};

/** A source's code: no comment, no import. */
const codeOf = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1').replace(/^import\s[^;]*;/gm, '');

/** The arguments of each call of a function in a code, as written (its strings' parentheses not counted). */
function callArgs(code, name) {
  const out = [];
  for (const m of code.matchAll(new RegExp(`(?<!function\\s+)\\b${name}\\(`, 'g'))) {
    const from = m.index + m[0].length, token = /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|[()]/g;
    token.lastIndex = from;
    let depth = 1, t;
    while (depth && (t = token.exec(code))) depth += t[0] === '(' ? 1 : t[0] === ')' ? -1 : 0;
    out.push(code.slice(from, t ? t.index : code.length));
  }
  return out;
}

/** The families of each target list (X_TARGETS = [{ board: 'id' }, …]; a list of lists, TARGETS: its lists') and of each
 *  board in one, by its identifier: { lists: { name: Set }, boards: { id: Set } }. */
function targetBoards(files, families) {
  const lists = {}, boards = {};
  for (const [id, fam] of Object.entries(families)) for (const l of fam.targets) lists[l] = new Set([id]);
  const defs = Object.keys(files).filter(f => /^(?:test|scripts)\/[^/]+\.mjs$/.test(f)).flatMap(f => [...files[f].matchAll(/^export const (\w*TARGETS) = \[([\s\S]*?)\];/gm)]);
  for (const [, name, text] of defs) {
    if (!lists[name]) {
      const of = [...text.matchAll(/\.\.\.(\w+)/g)].flatMap(m => [...(lists[m[1]] ?? [])]);
      if (of.length) lists[name] = new Set(of);
    } else for (const m of text.matchAll(/\bboard: '([^']+)'/g)) for (const id of lists[name]) (boards[m[1]] ||= new Set()).add(id);
  }
  return { lists, boards };
}

/** The families whose boards each unit test file builds the examples on (#9363): { family: [test files] }, read from the
 *  code. A file builds when it runs the toolchain's flow on an example's project (silinxFlow, runOpenImplementation;
 *  exampleProject), or calls a function of a test helper that does (boardTests, svBoardTests, at any depth). Its boards:
 *  those of the call's arguments (boardTests(['nexys3']), svBoardTests(…, GOWIN_TARGETS, …), a constant of the file
 *  followed), else those the helper's function names (ice40BoardTests(): ICE40_TARGETS); in a file that runs the flow
 *  itself, those it names. A board is a target list's (FAMILY_FLOWS' targets) or its identifier in one, with its VGA connector
 *  too (tangnano9k-vga: tangnano9k's family). */
export function exampleFamilies(files, families = FAMILY_FLOWS) {
  const tests = Object.keys(files).filter(f => (UNIT_TESTS.test(f) || /^test\/[^/]+\.mjs$/.test(f)) && /\b(?:silinxFlow|runOpenImplementation|exampleProject|\w+-lib\.mjs)\b/.test(files[f]));
  const code = Object.fromEntries(tests.map(f => [f, codeOf(files[f])]));
  const { lists, boards } = targetBoards(files, families);
  // the families a piece of a file's code names: its board's identifiers, its target lists, the file's constants followed
  const named = (f, text, seen = new Set()) => {
    const out = new Set();
    for (const m of text.matchAll(/'([a-z0-9-]+)'/g)) for (const id of boards[m[1]] ?? boards[m[1].replace(/-vga$/, '')] ?? []) out.add(id);
    for (const [w] of text.matchAll(/\b[A-Z][A-Z0-9_]*\b/g)) {
      const own = new RegExp(`^(?:export )?const ${w} = ([\\s\\S]*?);\\n`, 'm').exec(code[f])?.[1];
      if (own != null && !seen.has(w)) { seen.add(w); for (const id of named(f, own, seen)) out.add(id); }
      else if (own == null) for (const id of lists[w] ?? []) out.add(id);
    }
    return out;
  };
  // the helpers' functions that build: { name: { file, body } }
  const functions = tests.filter(f => !UNIT_TESTS.test(f)).flatMap(f => [...code[f].matchAll(/^(?:export )?(?:async )?function (\w+)\([\s\S]*?^\}/gm)].map(m => ({ f, name: m[1], body: m[0] })));
  const runs = text => /\b(?:silinxFlow|runOpenImplementation)\(/.test(text);
  const builders = new Map(functions.filter(x => x.name !== 'silinxFlow' && runs(x.body)).map(x => [x.name, x]));
  for (let grew = true; grew;) {
    grew = false;
    for (const x of functions) if (x.name !== 'silinxFlow' && !builders.has(x.name) && [...builders].some(([n, b]) => x.body.includes(`${n}(`) && (b.f === x.f || files[x.f].includes(n)))) { builders.set(x.name, x); grew = true; }
  }
  const out = Object.fromEntries(Object.keys(families).map(id => [id, []]));
  for (const t of tests.filter(f => UNIT_TESTS.test(f))) {
    const its = new Set();
    if (runs(code[t]) && /\bexampleProject\w*\(/.test(code[t])) for (const id of named(t, code[t])) its.add(id);
    for (const [name, b] of builders) {
      if (!new RegExp(`^import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from`, 'm').test(files[t])) continue;
      for (const args of callArgs(code[t], name)) { const of = named(t, args); for (const id of of.size ? of : named(b.f, b.body)) its.add(id); }
    }
    for (const id of its) out[id].push(t);
  }
  return out;
}

// a flow's process run by an MCP test, any call but one that must be refused (fails(…), no(…), err(…)): ok('run_process',
// { project, process: 'bitstream' }), or a process of a variable
const RUNS_FLOW = /\b(?!(?:fails|no|err)\()\w+\(\s*'run_process',[^;]*?\bprocess\b(?:\s*[,}]|:\s*(?:'(?:synthesize|implement|bitstream|timing|power|pins|post_\w+_model)'|[A-Za-z_$]))/;

/** The MCP tests that run each family's flow on one of its boards (#9628: #9541's change of the Gowin's synthesis broke
 *  test/mcp-gowin.test.js and test/mcp-nextpnr-reports.test.js, which reach open-flow-gowin.js through the server, no import
 *  of theirs): { family: [test files] }, read from the code. A file's top-level statements are read one by one, each with
 *  the file's constants and functions it names (nextpnr-reports' table of boards): it is a family's when one of them both
 *  names a board of the family (targetBoards) and runs a process of the flow (RUNS_FLOW). A file that only names the board,
 *  or whose run on it is refused, is not. Not covered, the nightly's: the MCP tests that name no board, their project's the
 *  default Basys2 (the Spartan-3E's: 12 files, 16 minutes, on 2026-12-23), and a module every family shares
 *  (open-flow-core.js), which selects no MCP test (familyExamples). */
export function mcpFlowTests(files, families = FAMILY_FLOWS) {
  const { boards } = targetBoards(files, families), out = Object.fromEntries(Object.keys(families).map(id => [id, []]));
  for (const t of Object.keys(files).filter(f => /^test\/mcp[^/]*\.test\.js$/.test(f) && files[f].includes("'run_process'"))) {
    const parts = codeOf(files[t]).split(/\n(?=[A-Za-z])/), defs = new Map(), its = new Set();
    for (const p of parts) { const name = /^(?:const|let|(?:async )?function) (\w+)/.exec(p)?.[1]; if (name) defs.set(name, p); }
    for (const p of parts) {
      if (/^(?:const|let|(?:async )?function) /.test(p)) continue;
      const used = new Set([p]);
      for (const u of used) for (const [w] of u.matchAll(/\b[A-Za-z_]\w*\b/g)) if (defs.has(w)) used.add(defs.get(w));
      const text = [...used].join('\n');
      if (RUNS_FLOW.test(text)) for (const m of text.matchAll(/'([a-z0-9-]+)'/g)) for (const id of boards[m[1]] ?? []) its.add(id);
    }
    for (const id of its) out[id].push(t);
  }
  return out;
}

/** The examples' test files a changed module of the toolchain's flow selects (#9363: #9336's new warning, in a module a
 *  unit test imports, broke uart-fpga's builds on the Cyclone V, which reach it through the server's flow only). A
 *  family's own module, or one only that family's modules import (at any depth: qsf.js, mistral-constraints.js), selects
 *  every examples' file of the family. One that several families import (lpf.js, open-flow-steps.js), or that the flow
 *  imports for them all (open-flow-core.js, power.js), would select every build of every family, hours of them: it
 *  selects one file of each family that imports it, its quick one, so each family's flow is still run once; the rest are
 *  the nightly's. deps: each file's imports resolved; examples(): exampleFamilies, or with it any other tests of each
 *  family's flow (mcpFlowTests, #9628), selected as the examples' are. */
export function familyExamples(changed, deps, examples, families = FAMILY_FLOWS) {
  const inFlow = f => f.startsWith(`${FLOW}/`) && deps[f] != null;
  const flow = changed.filter(inFlow), out = new Set();
  if (!flow.length) return [];
  const reach = roots => {
    const seen = new Set(roots);
    for (const f of seen) for (const d of deps[f]) if (inFlow(d)) seen.add(d);
    return seen;
  };
  const all = Object.values(families), ids = Object.keys(families), built = examples();
  const owns = (fam, f) => fam.own.test(f.slice(FLOW.length + 1));
  const reached = all.map(fam => reach(Object.keys(deps).filter(f => inFlow(f) && owns(fam, f))));
  // the flow every family runs: what open-flow-core.js imports that is no family's, and what those import themselves
  const shared = new Set([...reach([`${FLOW}/open-flow-core.js`].filter(inFlow))].filter(f => !reached.some(r => r.has(f))));
  for (const f of shared) for (const d of deps[f]) if (inFlow(d) && !all.some(fam => owns(fam, d))) shared.add(d);
  for (const f of flow) {
    const its = shared.has(f) ? all : all.filter((fam, i) => reached[i].has(f));
    for (const fam of its)
      for (const t of owns(fam, f) || its.length === 1 ? built[ids[all.indexOf(fam)]] : [fam.quick]) if (deps[t] != null) out.add(t);
  }
  return [...out].sort();
}

/** The browser's flow worker, and the UI test of what every family shares in it (a family of its own, made up). */
const FLOW_WORKER = 'web/js/open-flow-worker.js', FLOW_WORKER_SHARED = 'test/ui/flow-worker-backend.test.js';

/** The UI tests that run the flow in the browser's worker, of a changed module of the toolchain the worker loads (#9808: PR
 *  9665's nextpnr-gowin-io.js chose none, no import of theirs): the test of its family, or of the two families that share it
 *  (lpf.js: the ECP5's and the MachXO's); of a module that more of them share, FLOW_WORKER_SHARED alone, the rest the
 *  nightly's. None for a module the worker does not load (the server's, nextpnr-gowin-node.js), nor for a family with no
 *  such test. deps: each file's imports resolved. */
export function flowWorkerTests(changed, deps, families = FAMILY_FLOWS) {
  const flow = changed.filter(f => f.startsWith(`${FLOW}/`)), out = new Set();
  if (!flow.length) return [];
  const loaded = new Set([FLOW_WORKER]);
  for (const f of loaded) for (const d of deps[f] || []) loaded.add(d);
  const worker = Object.fromEntries(Object.entries(families).map(([id, fam]) => [id, fam.worker ? [fam.worker] : []]));
  const quick = Object.fromEntries(Object.entries(families).map(([id, fam]) => [id, { ...fam, quick: fam.worker }]));
  for (const f of flow.filter(f => loaded.has(f))) {
    const its = familyExamples([f], deps, () => worker, quick);
    for (const t of its.length > 2 ? [FLOW_WORKER_SHARED] : its) if (deps[t] != null) out.add(t);
  }
  return [...out].sort();
}

/** The most UI tests that only begin as a page script's name does (web/js/merge-dialog.js: merge-contribution, merge-view)
 *  it selects: more (sch-…: 52) are too many for one script, and the nightly's. */
export const NEAR_UI_TESTS = 4;

/** The UI tests of a page script that has none of its own name (#9446: petri-pointer.js, split out of petri-editor.js,
 *  selected no test at all, its behaviour tested in test/ui/petri.test.js): its name's last words dropped one at a time,
 *  the first UI test of such a name (petri-pointer: petri; try-routine-ui: try-routine), else those that begin so,
 *  at most NEAR_UI_TESTS (coverage-ui: coverage-report). None for the labels (i18n-…), which test/web-i18n.test.js
 *  checks. A script whose name says nothing of its tests, or too much, selects none here. */
export function nearestUiTests(f, files) {
  const name = /^web\/js\/([^/]+)\.m?js$/.exec(f)?.[1];
  const test = n => `test/ui/${n}.test.js`;
  if (!name || name.startsWith('i18n-') || files[test(name)] != null) return [];
  const words = name.split('-'), shorter = words.map((w, k) => words.slice(0, words.length - k).join('-')).slice(1);
  const exact = shorter.find(n => files[test(n)] != null);
  if (exact) return [test(exact)];
  for (const n of shorter) {
    const begin = Object.keys(files).filter(t => t.startsWith(`test/ui/${n}-`) && t.endsWith('.test.js')).sort();
    if (begin.length) return begin.length <= NEAR_UI_TESTS ? begin : [];
  }
  return [];
}

// what `read` finds in a file's text, worked out once while the text is the same (#11478: test/related-tests.test.js asks for
// the tests of some hundred changes of the same repository, every file's imports read again for each)
const once = read => {
  const known = new Map();
  return (f, text) => {
    let k = known.get(f);
    if (k?.text !== text) known.set(f, k = { text, its: read(f, text) });
    return k.its;
  };
};

/** The names a test's text may call an MCP tool by: `quoted`, a whole word between quotes ('x', or '/x'), and `called`, a helper's
 *  first argument (call('x', …), ok('x', …), no(…), fails(…), err(…), tool(…), #8675). Read once a text: a pattern for
 *  each tool over each test was five sixths of the script's time (#11478). */
export function toolNames(text) {
  return {
    quoted: new Set([...text.matchAll(/['"`/](\w+)(?=['"`])/g)].map(m => m[1])),
    called: new Set([...text.matchAll(/\b(?:call|ok|no|fails|err|tool)\w*\(\s*['"`](\w+)['"`]/g)].map(m => m[1])),
  };
}

// (a page script's absolute import, as the server serves it: /core/… the repository's core/, /js/… web/js/, #2093)
const resolve = (from, spec) => (spec.startsWith('/') ? (spec.startsWith('/js/') ? `web${spec}` : spec.slice(1))
  : path.posix.normalize(path.posix.join(path.posix.dirname(from), spec)));
// a file's `starts` (the entry files it starts, a worker's or a child process's: their code runs as an import's, #6292), its
// `deps` (its imports resolved, a page script's absolute ones too, /core/… and /js/…, as the browser loads them, #2093, and its
// starts), the modules it re-exports names of (`again`) and whether it only re-exports (`only`)
const linksOf = once((f, t) => {
  const starts = entryFiles(f, t);
  return {
    starts, deps: [...[...imports(t), ...(f.startsWith('web/js/') ? pageImports(t) : [])].map(s => resolve(f, s)), ...starts],
    again: reexported(t).map(s => resolve(f, s)), only: reexportsOnly(t),
  };
});
const dataOf = once(dataPaths), toolsIn = once((f, t) => toolNames(t));

export function relatedTests(files, changed, { hubs = HUBS } = {}) {
  const hub = f => hubs.includes(f);
  const links = Object.fromEntries(Object.entries(files).map(([f, t]) => [f, linksOf(f, t)]));
  const each = key => Object.fromEntries(Object.entries(links).map(([f, l]) => [f, l[key]]));
  const starts = each('starts'), deps = each('deps'), again = each('again');
  const isUnit = f => UNIT_TESTS.test(f);
  const isUi = f => /^test\/ui\/[^/]+\.test\.js$/.test(f);
  // (a helper at any depth of the tests' folders but the UI tests': test/schematic-corpus/lib.mjs, #2058)
  const isHelper = f => /^(?:test|packages\/silinx-fpga\/test)\/.+\.m?js$/.test(f) && !f.startsWith('test/ui/') && !isUnit(f);
  const inTests = f => f.startsWith('test/') || f.startsWith('packages/silinx-fpga/test/');
  // a changed data file (#772): the sources that read it count as changed, and the modules that import one of them,
  // at any depth (what a module reads reaches its importers: the bit database, through bitdb-node.js, the open flow)
  const data = changed.filter(f => !/\.m?js$/.test(f));
  const reads = f => dataOf(f, files[f]).some(p => data.some(d => d === p || d.startsWith(`${p}/`)));
  const readers = new Set(data.length ? Object.keys(files).filter(reads) : []);
  for (let grew = readers.size > 0; grew;) {
    grew = false;
    for (const f of Object.keys(files)) if (!inTests(f) && !readers.has(f) && deps[f].some(d => readers.has(d))) { readers.add(f); grew = true; }
  }
  const ch = new Set([...changed, ...readers]);
  // a module that only re-exports a changed one (the toolchain package's entries, #1677, #1678), or that re-exports
  // names of it (a module split, its old module exporting what moved: core/schdoc.js of core/schdoc-symbols.js, #2093)
  // counts as changed
  for (let grew = true; grew;) {
    grew = false;
    for (const f of Object.keys(files)) if (!ch.has(f) && ((links[f].only && deps[f].some(d => ch.has(d))) || again[f].some(d => ch.has(d)))) { ch.add(f); grew = true; }
  }
  // a changed module no test imports (#3544: core/translate-to-verilog.js, imported by core/translate.js only): its
  // importers count as changed for their tests, followed up to the modules the tests import
  const reexports = (g, f) => again[g].includes(f) || (links[g].only && deps[g].includes(f));
  const touched = new Set([...ch, ...untestedReach(files, deps, ch, f => isUnit(f) || isHelper(f), inTests, reexports)]);
  // a page module that wraps a changed one's function counts as changed for the unit tests that import it (#9472:
  // web/js/constraints-format.js of core/constraints-check.js); not a hub
  for (const f of Object.keys(files)) if (f.startsWith('web/js/') && !hub(f) && deps[f].some(d => ch.has(d)) && wrapped(files[f]).some(s => ch.has(resolve(f, s)))) touched.add(f);
  // a helper of the tests that imports a changed file (or changed itself) counts as changed for its tests
  const base = new Set(touched);
  for (const f of Object.keys(files)) if (isHelper(f) && deps[f].some(d => base.has(d))) touched.add(f);
  const unit = new Set(), ui = new Set();
  for (const f of Object.keys(files)) {
    if (isUnit(f) && (ch.has(f) || deps[f].some(d => touched.has(d)))) unit.add(f);
    // (a UI test that imports a changed module, as its sheet's newDoc of core/schdoc.js, #2093)
    // (not a hub's, #4166: core/ is no hub)
    if (isUi(f) && (ch.has(f) || deps[f].some(d => ch.has(d) && !inTests(d) && !hub(d)))) ui.add(f);
  }
  // the tests that start a program of scripts/ that reaches a changed module (#9732)
  for (const t of scriptTests(files, deps, starts, ch, isUnit, isHelper)) unit.add(t);
  // a test that names a changed file it reads ('CLAUDE.md', '.github/workflows/ci.yml', 'ci.yml')
  const quoted = n => new RegExp(`['"\`/]${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`);
  // (a hub's name in a UI test is its import in the page, import('/js/i18n.js'): no UI test of it, #4166)
  // (a module's quoted name with a path names that module only, #7167: '../core/asm.js' is not packages/silinx-msp430/src/asm.js;
  // a bare name, 'asm.js', or a path that ends the module's, './src/index.js', '/js/git.js', names any module of that name; a
  // data file's name, 'README.md' in '/notes/README.md', a file served or read elsewhere, as before)
  const names = f => {
    const base = path.posix.basename(f), at = f.split('/');
    const re = new RegExp(`(['"\`]|[\\s(])([^'"\`\\s(]*?)${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`, 'g');
    const its = q => !/\.m?js$/.test(f) || q.split('/').filter(p => p && p !== '.' && p !== '..' && !/[${}:]/.test(p)).every((p, i, ps) => at[at.length - ps.length + i] === p);
    // (a quote's whole name, its path's ('../core/asm.js', `${url}/sw.js`, `${siteUrl}sw.js`), or a path in a message or a
    // comment, 'unreachable /sw.js', "(core/c-pragma.js's constArgs)")
    const begins = m => /[\s(]/.test(m[1]) ? /\/$/.test(m[2]) : /(^|[/}])$/.test(m[2]);
    return text => [...text.matchAll(re)].some(m => begins(m) && its(m[2] + base));
  };
  for (const f of changed) {
    const named = names(f);
    for (const [t, text] of Object.entries(files))
      if ((isUnit(t) || (isUi(t) && !hub(f))) && t !== f && named(text)) (isUnit(t) ? unit : ui).add(t);
  }
  // the UI tests that name a changed page script by its whole path anywhere, a comment too ("(web/js/task-hierarchy.js)", #11520:
  // test/ui/task-trees-bench.test.js says there what it tests, and #11282's change broke it on main); not a hub (#4166)
  for (const f of changed) {
    if (!/^web\/js\/.+\.m?js$/.test(f) || hub(f)) continue;
    const whole = new RegExp(`(?<![\\w./-])${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`);
    for (const [t, text] of Object.entries(files)) if (isUi(t) && whole.test(text)) ui.add(t);
  }
  // the MCP tests that call a changed module's tool by name (#5951: New Source's change broke five, which reach
  // server/mcp-new-source.js through server/mcp.js, no import of theirs); the other unit tests that call one, its name a
  // helper's first argument (ok('set_process_properties', …): #8617 broke test/system-example.test.js, #8675)
  const mcpTest = t => /^test\/mcp[^/]*\.test\.js$/.test(t);
  const callers = tools => Object.keys(files).filter(t => (mcpTest(t) || isUnit(t)) && tools.some(n => toolsIn(t, files[t])[mcpTest(t) ? 'quoted' : 'called'].has(n)));
  for (const f of changed) {
    if (!/^server\/mcp[^/]*\.js$/.test(f) || files[f] == null) continue;
    for (const t of callers(mcpTools(files[f]))) unit.add(t);
  }
  // the MCP tests that call a tool whose module imports a changed module, at any depth (#7918: PR 7916's format 5 broke
  // mcp-device-change, mcp-upduino, mcp-zynq-ps and the boards' new_project tests, which reach core/project-open.js
  // through server/mcp.js and a tool's module, no import of theirs): the server's tool modules above it (server/mcp*.js
  // that define tools), the walk stopping at each (server/mcp.js above them routes them all), their tools' tests as
  // #5951's; none for a module whose tools would select more than MCP_TOOL_TESTS tests (as a hub, #4166: the nightly's)
  const toolModule = f => /^server\/mcp[^/]*\.js$/.test(f) && files[f] != null && mcpTools(files[f]).length > 0;
  const above = {};
  for (const f of Object.keys(files)) if (/\.m?js$/.test(f) && !inTests(f) && !f.startsWith('web/')) for (const d of deps[f]) (above[d] ||= []).push(f);
  // (the tests of the tools of some modules, read once: many changed modules have the same ones above them)
  const read = new Map();
  const toolTests = mods => {
    const key = mods.join();
    if (!read.has(key)) read.set(key, callers(mods.flatMap(m => mcpTools(files[m]))));
    return read.get(key);
  };
  for (const f of ch) {
    if (!/\.m?js$/.test(f) || inTests(f) || f.startsWith('web/') || toolModule(f)) continue;
    const mods = mcpToolModules(f, above, toolModule);
    if (!mods.length) continue;
    const its = toolTests(mods);
    // (more: only those named after a tool of the nearest modules or after f, #10065: PR 10017's server/own-model.js broke
    // test/mcp-try-it.test.js)
    const near = () => mcpToolModules(f, above, toolModule, { nearest: true }).flatMap(m => mcpTools(files[m]));
    for (const t of its.length <= MCP_TOOL_TESTS ? its : namedToolTests(f, near(), its)) unit.add(t);
  }
  // the MCP tests that read the boards or the devices (#6905: a board added to core/boards-tangnano9k.js broke
  // test/mcp-tangprimer20k.test.js's list, which imports none of it): a changed board or device description (core/boards*.js,
  // core/devices*.js) selects those that list them all (list_devices) and the MCP test of each board or part it describes
  // (test/mcp-<id>.test.js)
  for (const f of changed) {
    if (!/^core\/(?:boards|devices)[^/]*\.js$/.test(f) || files[f] == null) continue;
    const own = [...files[f].matchAll(/\b(?:id|part): '([a-z0-9][a-z0-9-]*)'/g)].map(m => `test/mcp-${m[1]}.test.js`);
    for (const [t, text] of Object.entries(files)) if (/^test\/mcp[^/]*\.test\.js$/.test(t) && (quoted('list_devices').test(text) || own.includes(t))) unit.add(t);
  }
  // the unit tests that check every board, of a changed board description (#10962)
  if (changed.some(f => /^core\/boards[^/]*\.js$/.test(f))) for (const t of BOARD_TESTS) if (files[t] != null) unit.add(t);
  // the examples' timed simulations, of the static timing's or the post-place & route model's (#10211)
  if (changed.some(f => TIMED_MODEL.test(f))) for (const t of TIMED_MODEL_TESTS) if (files[t] != null) unit.add(t);
  // the tests that read the whole library of circuit parts, of a changed module whose list it spreads into PARTS
  // (#10010: an IC added to core/circuit-msi.js broke test/ui/circuit-parts.test.js's counts), and the UI tests of the lists
  // (test/ui/circuit-model-mux.test.js, …-memory: an IC's group in the Parts panel holds those of several)
  const lists = libraryLists(files[LIBRARY]);
  if (changed.some(f => lists.includes(f))) {
    for (const t of Object.keys(files)) if ((isUnit(t) || isUi(t)) && readsLibrary(files[t])) (isUnit(t) ? unit : ui).add(t);
    for (const l of lists) { const t = `test/ui/${path.posix.basename(l, '.js')}.test.js`; if (files[t] != null) ui.add(t); }
  }
  // the UI test of a changed core/ module's name (#10010), as a page script's below
  for (const f of changed) { const t = `test/ui/${/^core\/([^/]+)\.js$/.exec(f)?.[1]}.test.js`; if (files[t] != null) ui.add(t); }
  // the examples built on a family's boards (#9363) and the MCP tests that run its flow (#9628), of a changed module of it
  const flowTests = () => {
    const built = exampleFamilies(files), mcp = mcpFlowTests(files);
    return Object.fromEntries(Object.keys(built).map(id => [id, [...built[id], ...mcp[id]]]));
  };
  for (const t of familyExamples(changed, deps, flowTests)) unit.add(t);
  // and the UI tests that run it in the browser's worker (#9808)
  for (const t of flowWorkerTests(changed, deps)) ui.add(t);
  // the UI tests that draw the boards (#8382: a board's drawn parts changed in web/js/circuit-draw-board.js and the
  // emulators' drawings broke test/ui/circuit-board-look.test.js and test/ui/cmod-a7.test.js, which load them in the page,
  // no import of theirs): a changed board description or drawing (BOARD_LOOKS) selects those that draw every board
  // (BOARD_LOOK_TESTS), and a board's emulator drawing (web/js/emulator-cmod-a7.js) the UI test of that board
  // (test/ui/cmod-a7.test.js, test/ui/emu-realdigital.test.js)
  if (changed.some(f => BOARD_LOOKS.test(f)))
    for (const t of Object.keys(files)) if (BOARD_LOOK_TESTS.test(t)) ui.add(t);
  for (const f of changed) {
    const board = /^web\/js\/emulator-([^/]+)\.js$/.exec(f)?.[1];
    if (board) for (const t of [`test/ui/${board}.test.js`, `test/ui/emu-${board}.test.js`]) if (files[t] != null) ui.add(t);
  }
  // the size of every source (#405): a source changed may have grown past the limit
  if (files['test/code-size.test.js'] != null && changed.some(f => /^(core|packages\/silinx-(?:fpga|hdl|pic24)\/src|web\/js|server|scripts)\/.+\.m?js$/.test(f))) unit.add('test/code-size.test.js');
  // the imports of every source (#1678, #407): a source changed may import across the package's API or the research
  if (changed.some(f => /^(core|server|web|scripts|bin|packages\/silinx-(?:fpga|hdl|pic24)\/src)\/.+\.m?js$/.test(f)))
    for (const t of ['test/toolchain-boundary.test.js', 'test/hdl-boundary.test.js', 'test/layering.test.js']) if (files[t] != null) unit.add(t);
  for (const f of ch) {
    if (!/\.m?js$/.test(f) || inTests(f)) continue;
    const name = path.posix.basename(f).replace(/\.m?js$/, '');
    // (not a test of its name that imports another file of that name, #7167: test/asm.test.js is core/asm.js's, not the MSP430's)
    const other = t => deps[t].some(d => d !== f && path.posix.basename(d) === path.posix.basename(f)) && !deps[t].includes(f);
    for (const dir of UNIT_DIRS) if (files[`${dir}/${name}.test.js`] != null && !other(`${dir}/${name}.test.js`)) unit.add(`${dir}/${name}.test.js`);
    // (a hub's own UI test when it changed itself, not when it only re-exports a changed module, #4166)
    if (f.startsWith('web/js/') && files[`test/ui/${name}.test.js`] != null && (!hub(f) || changed.includes(f))) ui.add(`test/ui/${name}.test.js`);
  }
  // the UI test of a page script that imports a changed module (web/js/sch-props.js of core/schdoc.js: a symbol's new
  // parameter in its properties, #2093); not of a hub, which most page scripts import (#4166)
  for (const f of Object.keys(files)) {
    if (!/^web\/js\/[^/]+\.m?js$/.test(f) || !deps[f].some(d => ch.has(d) && !hub(d))) continue;
    const t = `test/ui/${path.posix.basename(f).replace(/\.m?js$/, '')}.test.js`;
    if (files[t] != null) ui.add(t);
  }
  // a changed page script with no UI test of its name: the nearest by name (#9446; a board's drawing has its tests above)
  for (const f of changed) if (files[f] != null && !hub(f) && !BOARD_LOOKS.test(f)) for (const t of nearestUiTests(f, files)) ui.add(t);
  return { unit: [...unit].sort(), ui: [...ui].sort() };
}

/** The repository's checks (#3461): the unit test files that scan the whole repository (its tracked files, a folder of
 *  it) rather than test a module, run on every pull request: a file none of them imports can break one (a new file
 *  holding the old name, a fragment, an address), and the break showed in the next pull request (#3365, #3434,
 *  #3447, #3457, #3454's, #5951). Each runs in seconds (measured with an empty HOME, 2026-11-11; #5951's 2026-11-27).
 *  A test that reads web/js, core/ or server/ by folder is one too, whatever else it tests: no change of a file it reads
 *  selects it (#9518: a sentence of web/js/i18n-build.js broke test/bench-name.test.js on main). Left out, by their time in
 *  CI: test/core-imports-alone.test.js (52 s) and test/release-features.test.js (4 s).
 *  Left out too: test/hdl-boundary.test.js, which reads only the front end's modules, each named in it (a change of one
 *  selects it); test/docs-drift.test.js, which imports the modules and names the files it checks (selected by them).
 *  The time of each, then what it scans: */
export const REPO_WIDE = [
  'test/asset-routes.test.js',          // 1.5 s: core/, web/js: every package's module that they import is served (#6341, #9232)
  'test/base64.test.js',                // 1 s: no module's own copy of base64 (#4772)
  'test/bench-name.test.js',            // 0.6 s: web/js, core/, server/: "assembly" only for the language (#6466, #9518)
  'test/board-emulator-leftovers.test.js', // 1 s: no text that names the Board Emulator (#8183)
  'test/boot-size.test.js',             // 1 s: the page's start-up, the static closure of web/js/app.js under its budget (#5093)
  'test/build-docs-site.test.js',       // 0.2 s: the user's guide, every page of docs/user (#4504)
  'test/c-check.test.js',               // 0.2 s: core/, web/js, docs/: the flow named Silinx HLS (#1613)
  'test/changelog-fragments.test.js',   // 1.3 s: changes/, the fragments' format
  'test/changelog.test.js',             // 1.1 s: CHANGELOG.md and the tags; the fragments of changes/ as a build's changes
  'test/check-pins.test.js',            // 0.3 s: every pin the tracked files declare (#5649)
  'test/circuit-coverage.test.js',      // 0.3 s: every circuit part checked against its datasheet, the tests' tables read (#4602)
  'test/circuit-hdl-lazy.test.js',      // 1.3 s: core/, web/js, server/, scripts/: no caller of the circuits' HDL generator without its load (#9987)
  'test/code-size.test.js',             // 2 s: the size of every source and function (#405, #3542)
  'test/collab-lines-pt.test.js',       // 0.4 s: web/js's git modules: every line of the Collaboration tab translated (#10710)
  'test/collab-log.test.js',            // 0.3 s: every collaboration module's messages by collabLog (#4632)
  'test/constraints-ext-lists.test.js', // 0.5 s: the sources' lists of the constraints formats, each naming them all (#6052, #9481)
  'test/docs-images.test.js',           // 0.2 s: docs/images, every picture a document shows (#4499)
  'test/docs.test.js',                  // 1.2 s: every Markdown file's links, paths and menus
  'test/drawing-kinds.test.js',         // 0.5 s: core/, web/js, server/, scripts/: no list of the drawings' kinds written by hand (#10703)
  'test/elk-lazy.test.js',              // 0.4 s: web/js: every user of ELK waits for its load (#9577)
  'test/errors-tab-entries.test.js',    // 0.2 s: web/js: a failed or stopped job's lines written in one place (#9493)
  'test/family-conditions.test.js',     // 0.2 s: web/js's conditions on a family's name
  'test/grade-text.test.js',            // 0.4 s: core/, server/: the grader's messages, each translated and still said (#9726)
  'test/helper-copies.test.js',         // 0.5 s: the tests: no new copy of their helpers, the MCP's tools and the console (#10944)
  'test/hex-colours.test.js',           // 0.2 s: web/js's hex colours, each file under its limit (#4763)
  'test/i18n-avr-warnings.test.js',     // 0.3 s: core/: every warning of the Arduino's engine translated (#10192)
  'test/i18n-engine-warnings.test.js',  // 0.6 s: the emulators' packages' src/, each warning translated (#10637)
  'test/i18n-fidelity.test.js',         // 0.7 s: core/: every fidelity note and left-out part's warning translated (#5499)
  'test/i18n-hdl-syntax.test.js',       // 0.3 s: packages/silinx-hdl/src: the parsers' errors translated (#9995)
  'test/i18n-hdl.test.js',              // 0.4 s: packages/silinx-hdl/src: the elaboration's and the simulator's messages translated (#9788)
  'test/i18n-synth.test.js',            // 1.4 s: packages/silinx-hdl/src/synth-*.js: the synthesis's errors translated (#9654, #11750)
  'test/i18n-templates.test.js',        // 0.2 s: web/js's template-literal labels translated (#4748)
  'test/ident-escape.test.js',          // 1 s: the identifier rules', XML and RegExp escapes' copies, none written again (#4772):
                                        // it imports no module it scans (#8392)
  'test/import-cycles.test.js',         // 0.6 s: core/, web/js, server/, the packages' src/: no import cycle larger, nor one more (#10853)
  'test/import-gate-coverage.test.js',  // 0.2 s: core/, server/ and web/js: every file input, drop, zip or upload through the
                                        // import gate or listed with its reason (#2830): a new importer imports nothing it checks (#6399)
  'test/import-urls.test.js',           // 0.3 s: tests' and scripts' import() of a path through a file URL (Windows, #8315)
  'test/imports-exist.test.js',         // 2 s: every module imported by its path exists, the page's too (#9578)
  'test/interface-ids.test.js',         // 1.4 s: the interfaces' ids of before nowhere (#2451)
  'test/kind-conditions.test.js',       // 0.4 s: no architecture nor node kind tested by its name (#6051)
  'test/latest-release.test.js',        // 0.3 s: every workflow that makes a release: the latest is Silinx's (#11882)
  'test/layering.test.js',              // 0.7 s: every source's imports (the research)
  'test/mcp-tools-size.test.js',        // 0.2 s: every MCP tool's descriptions, of server/mcp.js's TOOLS (#4752): a tool's module
                                        // changed (server/mcp-board.js) selects it through no import (#5096)
  'test/mcp-tools-specified.test.js',   // 0.5 s: every MCP tool named in a document of the specification (#11350), as above
  'test/messages.test.js',              // 0.3 s: web/js, core/: every process's header with its source (#4729)
  'test/old-name.test.js',              // 0.5 s: the tracked files, the old name (#2624)
  'test/private-data.test.js',          // 17 s: the tracked files, no private data, secrets or Xilinx files
  'test/proto-names.test.js',           // 0.6 s: no built-ins' table with Object.prototype's names (#3560)
  'test/release-switches.test.js',      // 0.2 s: core/, web/, server/, scripts/, bin/: no build's channel nor release switch (#9159, #9527)
  'test/repo-files.test.js',            // 0.2 s: no copy of a file, no symbolic link tracked (#1645, #1792)
  'test/safe-output.test.js',           // 0.4 s: web/js, the pages, core/ and server/: markup from a value
  'test/silinx-cortexa-package.test.js', // 0.1 s: its src/ imports nothing of the IDE (#4690)
  'test/silinx-cortexm-package.test.js', // 0.1 s: as above
  'test/silinx-hdl-package.test.js',    // 0.3 s: core/'s old paths of the HDL package's modules (#1710)
  'test/silinx-pic24-package.test.js',  // 0.2 s: as above
  'test/silinx-riscv-package.test.js',  // 0.1 s: as above
  'test/silinx.test.js',                // 0.3 s: web/js, web/css: the colours written in the scripts, no ISE style rule (#6333)
  'test/success-patterns.test.js',     // 0.2 s: the tests' patterns of a run's success, none that a run with warnings passes (#6288)
  'test/texts-device.test.js',          // 0.6 s: core/, server/, web/js, docs/: the texts a user reads say device, not node (#10939)
  'test/tool-reasons.test.js',          // 1.3 s: server/, web/js, core/: why a tool cannot be used, each message translated (#9542, #11022)
  'test/toolchain-boundary.test.js',    // 0.3 s: every source's imports (the package's API, #1678)
  'test/top-type-removed.test.js',      // 0.8 s: no code names the Top-Level Source Type (#5786)
  'test/trusted-types.test.js',         // 0.4 s: web/, core/: every script's address through the policy (#7168)
  'test/unused-exports.test.js',        // 0.6 s: every module's exports used elsewhere, a dynamic import's names (#3734)
  'test/url-pathname.test.js',          // 1 s: the tests', research's and code's paths, no file URL's pathname (#3732, #6794)
  'test/util.test.js',                  // 0.2 s: core/, web/js: no copy of a shared helper (#1406)
  'test/web-demo-pages.test.js',        // 0.1 s: web/'s pages, each value escaped (#484)
  'test/web-dom.test.js',               // 0.2 s: web/: no copy of the HTML helpers (#489)
  'test/web-i18n-made.test.js',         // 2.5 s: web/js's messages made from pieces, the wizards' summaries translated (#9399)
  'test/web-i18n-templates.test.js',    // 0.7 s: web/js's template messages translated (#8959)
  'test/web-i18n.test.js',              // 1.3 s: web/js's labels translated
  'test/web-markup-interpolations.test.js', // 0.2 s: web/js's markup templates, each value escaped (#3728)
  'test/web-prefs.test.js',             // 0.3 s: web/js's localStorage keys, each made by prefKey (#1243): a module's new key (#6468)
  'test/web-sch-messages.test.js',      // 0.2 s: no message box in the Schematic editor's modules (#8599)
  'test/web-state.test.js',             // 0.6 s: web/js: every field of the page's state declared (#4767)
  'test/web-toasts.test.js',            // 0.3 s: web/js's toasts: a style each, none an error (#3540)
  'test/workflows-permissions.test.js', // 0.2 s: every workflow's token and install (#479)
  'test/workflows.test.js',             // 0.2 s: every workflow's hardening
  'test/zip-trim.test.js',              // 1 s: the tracked files: no page nor code of the zip names a folder left out of it (#10422)
];

/** The tests of a change and the repository's checks (REPO_WIDE, those of the repository's files). */
export function withRepoWide({ unit, ui }, files) {
  return { unit: [...new Set([...unit, ...REPO_WIDE.filter(f => files[f] != null)])].sort(), ui };
}

/** The repository's JavaScript the tests and their modules are made of: { path: text }. */
export function sources(root = ROOT) {
  const out = {};
  const walk = dir => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (!/^(node_modules|\.|fixtures$)/.test(e.name)) walk(p); }
      else if (/\.m?js$/.test(e.name)) out[p] = fs.readFileSync(path.join(root, p), 'utf8');
    }
  };
  for (const d of SOURCE_DIRS) if (fs.existsSync(path.join(root, d))) walk(d);
  return out;
}

/** The files changed from the merge base of base and head to head, a renamed file's old name too (--no-renames: a test may
 *  still import or name it, #9445); null when base is unknown. */
export function changedFiles(base, head, cwd = ROOT) {
  try { return execFileSync('git', ['diff', '--name-only', '--no-renames', `${base}...${head}`], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); }
  catch { return null; }
}

/** Part i of n of the tests: the unit tests and the UI tests each balanced by their measured times, the
 *  heaviest part of the UI tests with the lightest of the unit tests (all of them in part 1 passed its time, #1032). */
export function shardOf({ unit, ui }, { i, n }, timings = {}) {
  const parts = balance(unit, weights(unit, timings), n);
  const uiParts = balance(ui, weights(ui, timings), n).sort((a, b) => b.time - a.time);
  const byUnit = parts.map((p, k) => k).sort((a, b) => parts[a].time - parts[b].time || a - b);
  return { unit: parts[i - 1].files, ui: uiParts[byUnit.indexOf(i - 1)].files };
}

/** A part's planned time (#1982): the PR tests' job stops at 60 minutes, and a part of the whole suite took 35 minutes
 *  for its unit tests at three parts (#1979's). The unit tests run at once on GitHub's runner (node --test's three, two
 *  in effect: #3311's parts of 80 minutes measured took 40 and 46), the UI tests one at a time. At most 40 parts (16
 *  until #5314: the whole suite's 539 minutes measured by 15.30.0 made parts of 34, past half the job's limit; 20 until
 *  #5961: its 638 minutes measured on 2026-11-27 made parts of 32; 24 until #9257: its 879 minutes measured by 16.0.3
 *  made parts of 37; 32 until #9262: its 963 minutes measured on 2026-12-23 made parts of 30; 36 until #11452: its 1082
 *  minutes measured on 2026-12-29 made parts of 30 again; 12 of them at once, max-parallel, #5952). */
export const PART_MINUTES = 20, PART_CONCURRENCY = 2, MAX_PARTS = 40;

/** The parts the tests need: their estimated minutes (each file's measured time, test/timings.json, an unmeasured
 *  one the median of the others: weights()), in parts of about `minutes` each, from 1 (a small change: one part)
 *  to `max` and no more than the files; 0 when there is no test. */
export function planShards({ unit, ui }, timings = {}, { minutes = PART_MINUTES, concurrency = PART_CONCURRENCY, max = MAX_PARTS } = {}) {
  const sum = (files) => Object.values(weights(files, timings)).reduce((a, b) => a + b, 0);
  const estimate = (sum(unit) / concurrency + sum(ui)) / 60;
  const files = unit.length + ui.length;
  return { n: files ? Math.min(max, files, Math.max(1, Math.ceil(estimate / minutes))) : 0, minutes: estimate };
}

function main() {
  const [base, head, ...args] = process.argv.slice(2);
  const at = args.indexOf('--shard');
  let shard = null;
  if (at >= 0) { try { shard = parseShard(args[at + 1]); } catch (e) { console.error(e.message); process.exit(2); } args.splice(at, 2); }
  const rest = args;
  if (!base || !head) { console.error('usage: node scripts/related-tests.mjs <base> <head> [--shard i/n] [--list | --plan] [node --test options …]'); process.exit(2); }
  const changed = changedFiles(base, head);
  if (changed == null) { console.error(`the files changed from ${base} to ${head} are not known (is ${base} fetched?)`); process.exit(2); }
  const files = sources();
  const all = withRepoWide(relatedTests(files, changed), files);
  if (rest.includes('--plan')) {
    const { n, minutes } = planShards(all, readTimings());
    console.error(`${changed.length} file(s) changed; the tests of their modules and the repository-wide tests: ${all.unit.length} unit, ${all.ui.length} UI, ~${Math.round(minutes)} min: ${n} part(s)`);
    console.log(`parts=${n}\nshards=${JSON.stringify(Array.from({ length: n }, (_, k) => k + 1))}`);
    return;
  }
  const { unit, ui } = shard ? shardOf(all, shard, readTimings()) : all;
  console.log(`${changed.length} file(s) changed; the tests of their modules and the repository-wide tests: ${all.unit.length} unit, ${all.ui.length} UI${shard ? `; part ${shard.i}/${shard.n}: ${unit.length} unit, ${ui.length} UI` : ''}`);
  for (const f of [...unit, ...ui]) console.log(`  ${f}`);
  if (rest.includes('--list')) return;
  const unitArgs = rest.filter(a => a !== '--list');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;   // (when run from a test: its own runner, not the parent's)
  let status = 0;
  for (const [files, extra] of [[unit, unitArgs], [ui, ['--test-concurrency=1']]]) {
    if (!files.length) continue;
    const r = spawnSync(process.execPath, ['--test', ...extra, ...files], { cwd: ROOT, stdio: 'inherit', env });
    status ||= r.status ?? 1;
  }
  process.exit(status);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
