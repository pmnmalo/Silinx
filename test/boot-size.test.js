// What the page loads at start-up (#5093, the architecture audit's 9.1): the static import closure of web/js/app.js and
// the eager part of its bundle (scripts/boot-size.mjs) held under a budget, so start-up does not grow back; the heavy
// modules the page loads on first use (the toolchain's flows) out of it. A change that takes start-up past the budget
// loads what it adds through a dynamic import() where it is first used; one that cuts it lowers the budget.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bootSize, eagerSize, pageScripts, why } from '../scripts/boot-size.mjs';

// on 2026-11-28, after the toolchain's step lists left its index (#6056), the System's code (#6059), the HDL editor (#6063)
// and the Explorer 16/32's pins their own data module (#6117): 706 modules, 3,752 KiB minified (main had 940 and 4,933)
// (713: app.js's Files and Libraries pages a module of their own, #6281, a split under code-size's 1000 lines: one module
// more, the same code); on 2026-11-29, the shipped labs out (loaded by the first list of labs: 23 KiB) and the MachXO2's
// and MachXO3's parts and boards in (#6184, 11 KiB): 702 modules, 3,773 KiB; then Print's modules (print-doc.js,
// print-view.js, print.js, highlight.js) loaded on the first print (found while checking #6389; npm ci's node_modules):
// 701 → 697 modules, 3,775 → 3,760 KiB; on 2026-12-03, the primitives' simulation libraries (UNISIM's, the Gowin's, the
// Lattice's, the GateMate's) loaded on first use (#7107, core/unisim-lazy.js): 700 → 679 modules, 3,800 → 3,608 KiB
// then 682 modules, 3,644 KiB on 2026-12-07 (the budget's last module taken); the Collaboration tab's module (git's and
// live sharing's pages, collab-tab.js) loaded as the app starts, not statically (#7728): 682 → 664 modules, 3,644 →
// 3,594 KiB, the budget kept as it was; on 2026-12-14 main at 3,651 KiB, the shared project's path checks out of
// core/collab-doc.js (#8432): 3,644 KiB; on 2026-12-16 main at 3,650 KiB (21 bytes under), the Test Bench Wizard
// (tbwizard.js) loaded on first use, its helper designSources a module of its own (#8698): 682 → 681 modules, 3,650 →
// 3,635 KiB, the budget kept as it was; then main at 3,644 KiB, the measure made the same on every build (#8443: the
// static closure in one bundle, its dynamic imports out, not tree-shaken, rather than the split bundle's eager chunks,
// whose names esbuild renamed in a race, 3,650 or 3,651 KiB on one commit): 3,736 KiB, the budget its 6 KiB above as before;
// on 2026-12-17 Yjs off the start-up (#8442: a drawing's editor and its view settings read without the live binding,
// collab-editor.js and core/drawing-kinds.js): 682 → 645 modules, 3,736 → 3,623 KiB, the budget lowered with the same
// headroom; then main at 3,626 KiB, the diagnostics' help (core/hints.js) loaded after start-up (#8785): 643 modules,
// 3,570 KiB, the budget kept as it was, for the HDL front end's SystemVerilog test benches (#8664) and PSL (#8774);
// then main at 646 modules and 3,627 KiB, the About dialog and the components' list (web/js/about-dialog.js,
// core/third-party.js) loaded on first use (#8890): 645 modules, 3,607 KiB, the budget kept as it was, for UVM (#8665)
// then main at 3,631 KiB (#8931's FPGA boards' I/O points table in core/circuit-boards.js), the table loaded after
// start-up (#8992, core/board-io-table.js): 3,619 KiB, the budget kept as it was; on 2026-12-21 main at 3,620 KiB, the
// Lattice Nexus's family in (#9212: its parts and its board folded into core/devices-machxo2.js and core/boards-machxo.js, its
// PDC reader and writer, its flow's descriptors, 12 KiB): 646 modules, 3,632 KiB, the budget raised to 3,636 KiB (the
// maintainer's choice, 2026-12-21, rather than moving another module out)
// on 2026-12-23 main at 642 modules, 3,591 KiB, the VHDL to Verilog translator loaded on first use (#10009,
// core/translate-lazy.js): 641 modules, 3,555 KiB, the budget kept as it was, for the types of VHDL's expressions (#9759)
// then main at 646 modules, 3,629 KiB, the circuits' HDL generator loaded on first use (#9987, core/circuit-hdl-lazy.js):
// 632 modules, 3,532 KiB, the modules' budget lowered from 646 to 636, four above what loads, not at it (a limit with no
// room fails any change that adds one start-up module, and two that pass alone go over it together on main); the KiB's kept
// at 3,636 for now, for the boards and the HLS estimate already on their way, whose table rows add KiB and no module
// then View C Model (web/js/c-model.js, core/c-model.js) loaded on first use (#10264, for an entity's architectures and
// VHDL's configurations, the parser's): 632 modules, 3,536 KiB, the budget kept as it was
// on 2026-12-25 main at 636 modules, its limit, and 3,594 KiB: Rename Symbol (web/js/refactor.js, core/rename.js) loaded
// with the HDL editor (#10526): 630 modules, 3,567 KiB, the budget kept as it was, for the changes on their way
// then main at 637: programming a bench's boards (core/bench-program.js, core/bench-usb.js and the USB programmers) loaded
// with the first Program (#10741): nine modules fewer, the budget kept as it was, for the changes on their way
const BUDGET = { modules: 636, eagerKiB: 3636 };

const size = bootSize();

test('#5093 start-up within its budget: the static closure of app.js and the eager bundle', async () => {
  const r = await size;
  // (index.html's own scripts too, #9577: they load with every start as the modules do)
  const kib = Math.round((r.eagerBytes + r.scripts.reduce((n, s) => n + s.bytes, 0)) / 1024);
  assert.ok(r.modules <= BUDGET.modules, `app.js's static closure: ${r.modules} modules, over the budget of ${BUDGET.modules} (node scripts/boot-size.mjs --top 30)`);
  assert.ok(kib <= BUDGET.eagerKiB, `the eager bundle: ${kib} KiB, over the budget of ${BUDGET.eagerKiB} KiB (node scripts/boot-size.mjs --top 30)`);
  // (the measure itself: the eager part a share of the whole, gzipped smaller, the chunks counted)
  assert.ok(r.modules > 100 && r.eagerBytes < r.totalBytes && r.eagerGzip < r.eagerBytes / 2);
  assert.ok(r.eagerChunks >= 1 && r.eagerChunks < r.chunks);
});

test('#9577 ELK, 1.6 MB, loads at its first use, not at start-up: no script of index.html\'s own but the app\'s module, and one put back is counted', async (t) => {
  const r = await size;
  assert.deepEqual(r.scripts, []);
  assert.equal(why(r.graph, 'web/js/elk.js'), null, `web/js/elk.js loads at start-up: ${why(r.graph, 'web/js/elk.js')?.join(' → ')}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'boot-scripts-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.writeFileSync(path.join(tmp, rel), text); };
  write('node_modules/elkjs/lib/elk.bundled.js', 'x'.repeat(5000)); write('web/js/own.js', 'own');
  write('web/index.html', '<!-- <script src="/js/gone.js"></script> -->\n<script src="/vendor/elk/elk.bundled.js"></script>\n<script defer src=\'/js/own.js\'></script>\n<script>1</script>\n<script type="module" src="/js/app.js"></script>');
  assert.deepEqual(pageScripts({ root: tmp }), [{ src: '/vendor/elk/elk.bundled.js', bytes: 5000 }, { src: '/js/own.js', bytes: 3 }]);
});

// (#8443) the split bundle's eager chunks measured 3,731,786 or 3,731,800 bytes on one commit, one build in three the
// latter: esbuild's chunks rename a clashing name (lib0's `from`, `from2`) in a race
test('#8443 the eager part measures the same on every build', async () => {
  const r = await size;
  const again = [];
  for (let i = 0; i < 5; i++) again.push((await eagerSize()).eagerBytes);
  assert.deepEqual(again, Array(5).fill(r.eagerBytes));
  // (every module of the static closure's in it but those that leave nothing in it)
  const none = [...r.graph.keys()].filter((f) => !r.perModule.has(f));
  assert.ok(none.length < 10 && none.every((f) => r.metafile.inputs[f].bytes < 32 * 1024), none.join(', '));
});

test('#5093 the toolchain\'s flows load on first use, not at start-up', async () => {
  const r = await size;
  for (const heavy of ['packages/silinx-fpga/src/index.js', 'packages/silinx-fpga/src/synth-open.js', 'packages/silinx-fpga/src/open-flow-ice40.js']) {
    assert.equal(why(r.graph, heavy), null, `${heavy} loads at start-up: ${why(r.graph, heavy)?.join(' → ')}`);
  }
  // (its light entry does, for the page's family profiles: the step lists' data)
  assert.deepEqual(why(r.graph, 'packages/silinx-fpga/src/open-flow-steps.js')?.slice(-2), ['packages/silinx-fpga/src/parts.js', 'packages/silinx-fpga/src/open-flow-steps.js']);
});

test('#5093 the System\'s editor, its simulators and the PIC24 emulator load on first use (#6059)', async () => {
  const r = await size;
  for (const heavy of ['web/js/bench-open.js', 'core/bench-run.js', 'core/bench-emu.js', 'packages/silinx-pic24/src/index.js']) {
    assert.equal(why(r.graph, heavy), null, `${heavy} loads at start-up: ${why(r.graph, heavy)?.join(' → ')}`);
  }
});

test('#8785 the diagnostics\' help, core/hints.js, loads after start-up (web/js/diaghelp.js imports it when the page starts)', async () => {
  const r = await size;
  assert.equal(why(r.graph, 'core/hints.js'), null, `core/hints.js loads at start-up: ${why(r.graph, 'core/hints.js')?.join(' → ')}`);
});

test('#5093 the HDL editor, CodeMirror, loads when a text file is first opened (#6063)', async () => {
  const r = await size;
  for (const heavy of ['web/js/editor.js', 'node_modules/@codemirror/view/dist/index.js', 'node_modules/@codemirror/state/dist/index.js']) {
    assert.equal(why(r.graph, heavy), null, `${heavy} loads at start-up: ${why(r.graph, heavy)?.join(' → ')}`);
  }
  // (its Language Templates do, for the menus)
  assert.ok(why(r.graph, 'web/js/editor-templates.js'));
});

test('#5093 the shipped labs\' texts load with the first list of labs, not at start-up (#6184)', async () => {
  const r = await size;
  assert.equal(why(r.graph, 'core/labs-shipped.js'), null, `core/labs-shipped.js loads at start-up: ${why(r.graph, 'core/labs-shipped.js')?.join(' → ')}`);
  // (the labs' module does, for the project's tree: isLabFile)
  assert.ok(why(r.graph, 'core/labs.js'));
});

test('#6389 Print\'s modules load on the first print, not at start-up', async () => {
  const r = await size;
  for (const heavy of ['web/js/print-doc.js', 'web/js/print-view.js', 'web/js/print.js', 'web/js/highlight.js']) {
    assert.equal(why(r.graph, heavy), null, `${heavy} loads at start-up: ${why(r.graph, heavy)?.join(' → ')}`);
  }
});

test('#9988 a bench\'s run settings and its cables load with a run or its properties, not at start-up', async () => {
  const r = await size;
  for (const late of ['core/bench-alone.js', 'core/bench-trigger-list.js', 'core/circuit-cables.js']) assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  // (the Simulate task's tree does, and what it reads, which bench-alone.js still exports, the same)
  assert.ok(why(r.graph, 'web/js/bench-simulate-ui.js'));
  const [alone, doc] = await Promise.all([import('../core/bench-alone.js'), import('../core/bench-doc.js')]);
  for (const k of ['RUN_KINDS', 'runnableNodes']) assert.equal(alone[k], doc[k], k);
  // (loaded after the view is open: a real board's serial port is asked for on the user's click, #9248)
  assert.match(fs.readFileSync(new URL('../web/js/bench-simulate-ui.js', import.meta.url), 'utf8'), /^async function simulate\(file, nodes\) \{\n  const view = await \(await import\('\.\/bench-sim-open\.js'\)\)\.openSystemSimulation\([^\n]*\n(?:  \/\/[^\n]*\n)*  const \{ simulateSettingsOf \} = await benchAlone\(\);\n/m);
  // (its row's mark, #11307, loads its modules after the ports are asked for)
  assert.match(fs.readFileSync(new URL('../web/js/bench-sim-open.js', import.meta.url), 'utf8'), /^export async function openSystemSimulation\([^\n]*\n(?:  \/\/[^\n]*\n)*  const real = await realPorts\(nodes\);\n  if \(!real\) return null;\n(?:  \/\/[^\n]*\n)*  const run = await mark\?\.\(\);\n/m);
});

test('#8992 the FPGA boards\' I/O points table loads after start-up, not with the boards', async () => {
  const r = await size;
  assert.equal(why(r.graph, 'core/board-io-table.js'), null, `core/board-io-table.js loads at start-up: ${why(r.graph, 'core/board-io-table.js')?.join(' → ')}`);
});

test('#6117 the Explorer 16/32 drawn from its pins\' data, not the PIC24 emulator', async () => {
  const r = await size;
  assert.deepEqual(why(r.graph, 'packages/silinx-pic24/src/explorer1632-pins.js')?.slice(-2), ['core/explorer-boards.js', 'packages/silinx-pic24/src/explorer1632-pins.js']);
  for (const heavy of ['packages/silinx-pic24/src/explorer1632.js', 'packages/silinx-pic24/src/cpu.js']) assert.equal(why(r.graph, heavy), null, heavy);
});

test('#6302 a PIC24 node\'s assembly program found at start-up (the build plan, Compile Firmware\'s menu), its assembler loaded on first use', async () => {
  const r = await size;
  assert.ok(why(r.graph, 'core/pic24-asm-program.js'));
  for (const heavy of ['core/pic24-asm-device.js', 'packages/silinx-pic24/src/asm.js']) {
    assert.equal(why(r.graph, heavy), null, `${heavy} loads at start-up: ${why(r.graph, heavy)?.join(' → ')}`);
  }
});

test('#8432 the follower\'s state checks its paths without the shared document\'s module (Yjs, the import gate)', async () => {
  const r = await size;
  assert.ok(why(r.graph, 'core/collab-shared-paths.js'));
  assert.equal(why(r.graph, 'core/collab-doc.js'), null, `core/collab-doc.js loads at start-up: ${why(r.graph, 'core/collab-doc.js')?.join(' → ')}`);
});

test('#5093 why: the static chain from app.js to a module', () => {
  const graph = new Map([['core/b.js', 'web/js/app.js'], ['core/c.js', 'core/b.js'], ['core/x.js', 'core/y.js']]);
  assert.deepEqual(why(graph, 'core/c.js'), ['web/js/app.js', 'core/b.js', 'core/c.js']);
  assert.deepEqual(why(graph, 'web/js/app.js'), ['web/js/app.js']);
  assert.equal(why(graph, 'core/x.js'), null);   // (reached from no chain of the entry's)
  assert.equal(why(graph, 'core/none.js'), null);
});

test('#8890 the About dialog and the open-source components\' list load on first use, not at start-up', async () => {
  const r = await size;
  for (const late of ['web/js/about-dialog.js', 'core/third-party.js']) assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  // (wizards.js still exports aboutDialog, which imports it)
  assert.match(fs.readFileSync(new URL('../web/js/wizards.js', import.meta.url), 'utf8'), /^export const aboutDialog = \(\.\.\.a\) => import\('\.\/about-dialog\.js'\)/m);
});

test('#8698 the Test Bench Wizard loads on first use, not at start-up: the truth table\'s design sources a module of their own', async () => {
  const r = await size;
  for (const late of ['web/js/tbwizard.js', 'web/js/tbwizard-vectors.js']) assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  assert.ok(why(r.graph, 'web/js/design-sources.js'), 'design-sources.js: the truth table\'s, at start-up');
  // (the wizard's module still exports it, as before: its re-export)
  assert.match(fs.readFileSync(new URL('../web/js/tbwizard.js', import.meta.url), 'utf8'), /^export \{ designSources \};/m);
});

test('#8442 Yjs loads with a shared or followed project, not at start-up: the live binding of the drawings off the chain', async () => {
  const r = await size;
  for (const late of ['node_modules/yjs/dist/yjs.mjs', 'web/js/collab-drawing.js', 'core/collab-model.js']) assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  assert.ok(why(r.graph, 'web/js/collab-editor.js'), 'collab-editor.js: project-watch.js\'s, at start-up');
  // (the modules they moved out of still export them, the same functions)
  const [model, kinds] = await Promise.all([import('../core/collab-model.js'), import('../core/drawing-kinds.js')]);
  for (const k of ['viewFields', 'withoutView', 'withView']) assert.equal(model[k], kinds[k], k);
  assert.deepEqual([kinds.viewFields('a.sch.json'), kinds.viewFields('b.circ.json'), kinds.viewFields('c.fsm.json'), kinds.viewFields('d.vhd')], [['wireStyle'], ['wireStyle'], [], []]);
  assert.deepEqual(kinds.withView('a.sch.json', { wires: [], wireStyle: 'curved' }, '{"wireStyle":"direct"}'), { wires: [], wireStyle: 'direct' });
  assert.match(fs.readFileSync(new URL('../web/js/collab-drawing.js', import.meta.url), 'utf8'), /^export \{ editorOf, modelOf \};/m);
});

test('#7728 the Collaboration tab\'s module loads as the app starts, not statically: its page\'s modules (git\'s, live sharing\'s, the relay\'s) none of the first paint\'s', async () => {
  const r = await size;
  for (const late of ['web/js/collab-tab.js', 'web/js/relay-setup.js', 'core/relay-setup.js', 'web/js/git-changes.js']) {
    assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  }
});

test('#6347 the window\'s skin loads after start-up: View ▸ Skin\'s module and the skins\' layer, none at first paint', async () => {
  const r = await size;
  for (const late of ['web/js/skin-pref.js', 'web/js/skins.js', 'web/js/skins-user.js', 'core/skins.js', 'core/skin-check.js', 'core/skin-svg.js']) {
    assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  }
});

// a node_modules that is a symlink (another checkout's install, #6396): each module counted once, by its real path. A
// tree of its own: the page maps `dep` and `lib/x`; dep imports `lib/y` by its bare name (esbuild's own resolution, the
// real path), which imports ./x.js: x reached both ways, one module
test('#6396 the same measure with node_modules a real directory or a symlink to one', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'boot-size-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const write = (root, rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
  const page = (root) => {
    write(root, 'web/index.html', '<script type="importmap">{"imports":{"dep":"/vendor/npm/dep/index.js","lib/x":"/vendor/npm/lib/x.js"}}</script>');
    write(root, 'web/js/app.js', "import { d } from 'dep';\nimport { x } from 'lib/x';\nexport const app = d + x;\n");
  };
  const real = path.join(tmp, 'real'), linked = path.join(tmp, 'linked');
  page(real); page(linked);
  write(real, 'node_modules/dep/index.js', "import { y } from 'lib/y';\nexport const d = y + 1;\n");
  write(real, 'node_modules/lib/package.json', '{"name":"lib","version":"1.0.0"}');
  write(real, 'node_modules/lib/x.js', 'export const x = 2;\n');
  write(real, 'node_modules/lib/y.js', "import { x } from './x.js';\nexport const y = x * 3;\n");
  fs.symlinkSync(path.join(real, 'node_modules'), path.join(linked, 'node_modules'), 'junction');
  const a = await bootSize({ root: real }), b = await bootSize({ root: linked });
  assert.equal(a.modules, 4, [...a.graph.keys()].join(', '));   // (app.js, dep/index.js, lib/x.js, lib/y.js)
  assert.deepEqual([b.modules, b.eagerBytes], [a.modules, a.eagerBytes], [...b.graph.keys()].join(', '));
});

test('#8258 Set / Unset as Top Module, Share Project… the netlist models and the quick fixes (#9683) load on first use', async () => {
  const r = await size;
  for (const late of ['web/js/project-top-ui.js', 'web/js/bench-top-ui.js', 'web/js/share-how.js', 'web/js/netlist-sources.js', 'core/quickfix.js']) {
    assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  }
});

test('#9987 the circuits\' HDL generator and what only it needs load with the first circuit whose HDL is made, not at start-up: its loader only', async () => {
  const r = await size, closure = [...r.graph.keys()];
  // (circuit-kicad-hdl.js: the KiCad parts' models, the parts' and the check's)
  assert.deepEqual(closure.filter((f) => /^core\/circuit-(hdl|digital)/.test(f)), ['core/circuit-hdl-lazy.js']);
});

test('#10526 Rename Symbol loads with the HDL editor, before F2 can be pressed, not at start-up', async () => {
  const r = await size;
  for (const late of ['web/js/refactor.js', 'core/rename.js', 'core/scopes.js', 'core/scopes-vhdl.js']) {
    assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  }
  // (what starts it does, and the page loads it as it loads the editor: its import() then waits for no download)
  assert.ok(why(r.graph, 'web/js/rename.js'));
  const of = (f, kind) => r.metafile.inputs[f].imports.filter((i) => i.kind === kind).map((i) => i.path);
  assert.ok(of('web/js/text-doc.js', 'dynamic-import').includes('web/js/refactor.js'));
  assert.match(fs.readFileSync(new URL('../web/js/text-doc.js', import.meta.url), 'utf8'), /await Promise\.all\(\[import\('\.\/editor\.js'\), import\('\.\/refactor\.js'\)\]\)/);
  assert.ok(of('web/js/rename.js', 'dynamic-import').includes('web/js/refactor.js'));
});

test('#10741 programming a bench\'s boards loads with the first Program, not at start-up; why a device is not programmed does', async () => {
  const r = await size;
  for (const late of ['core/bench-program.js', 'core/bench-usb.js', 'core/usb-program.js', 'core/adept.js']) {
    assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  }
  assert.ok(why(r.graph, 'core/bench-plan.js'));
  assert.equal((await import('../core/bench-program.js')).programRefusal, (await import('../core/bench-plan.js')).programRefusal);
});

test('#9844 the circuits\' live models load as a circuit is opened, not at start-up', async () => {
  const r = await size;
  for (const late of ['core/circuit-live-model.js', 'core/sch-chip.js', 'core/schlive.js']) {
    assert.equal(why(r.graph, late), null, `${late} loads at start-up: ${why(r.graph, late)?.join(' → ')}`);
  }
});

test('#10589 the pass of a Zynq program\'s delays loads with its engine, not with the C interpreter at start-up', async () => {
  const r = await size;
  assert.equal(why(r.graph, 'core/c-interp-count.js'), null);
  assert.ok(why(r.graph, 'core/c-interp.js'), 'the interpreter does: the HLS\'s tables, in the HDL views');
});
