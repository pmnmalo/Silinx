// Try it in the code editor of a processor's program (#6577, #6592, #6541's phase 3): its editor's Try it opening the green
// Try it panel under the code (as the drawings' Try it). An assembly program's (.asm, .s): a routine chosen among its code
// labels, its input registers typed (r24=200, r22=100; a PIC24's W0=5), Call: the routine called on the emulated CPU
// (core/try-routine.js tryRoutine). An Arduino's sketch's (.ino, .c, .cpp): a function chosen among its file's, its
// arguments typed (3, 200), Call: the sketch built with a caller by Silinx's avr-gcc in the page's worker
// (web/js/avr-gcc-browser.js buildTry) and run (core/try-c.js tryCFunction); a PIC24's C (#6652) built by XC16 on the
// local server and run there (POST /projects/:p/try-c, server/xc16-try.js), in the browser edition by Silinx's XC16 in the
// page's worker and run in the page (#7897: core/xc16-open-build.js buildPic24Try, web/js/xc16-browser.js); an STM32's C (#7081) built by clang in the
// page's worker, as its Build (core/try-c-stm32.js tryStm32Function), and its assembly (#7288, core/try-asm-stm32.js); a Raspberry Pi Pico's C (#9231) the same way (core/try-c-rp2040.js); an MSP430's C or assembly (#7082) by msp430-elf-gcc
// in the page's worker (core/try-c-msp430.js, core/try-asm-msp430.js); a PIC32's C (#11103) by mipsel-elf-gcc there (core/try-c-pic32.js). A Pico's, an ESP32's or a micro:bit's MicroPython
// (.py, #6603, #6576): a function of the file, its arguments typed as Python's (3, [1, 2]), Call: run on its node alone in the page's
// System worker (core/try-python.js tryPythonFunction, web/js/bench-remote.js). The MCP's try_it does the same; what
// it did shown in the panel, its line said in the console.
import { mountTryDock, tryBtn, tryPanel } from './try-panel.js';
import { h } from './ui.js';
import { api } from './api.js';
import { S } from './app.js';
import { logError, uiLog } from './console.js';
import { shownSystem } from './design-bench.js';
import { filesState } from './state-files.js';
import { relInNode } from '/core/bench-layout.js';
import { mcuBoard } from '/core/bench-doc.js';
import { nodeSketch } from '/core/avr-compile.js';   // (the page's start's already: a dynamic import would make it a namespace there)
import { isXc16 } from '/core/xc16-compile.js';
import { parseRegisters, routinesOf, tryRoutine } from '/core/try-routine.js';

// the processor node of the file `path` (its folder's), or null
const nodeOf = path => shownSystem()?.system?.nodes.find(n => mcuBoard(n.board) && relInNode(path, n.id) != null) ?? null;

// an assembly program's: its routines, its registers, a routine called
const ASM = {
  title: ['The routine called: one of the program\'s labels', 'Its input registers, as name=value', 'Call the routine with these registers, until it returns'],
  async list(d, node, path) { const r = await routinesOf(node.board, d.editor.getValue(), path); return r.error ? r : { names: r.routines, example: () => r.example }; },
  async call(d, node, path, name, text) {
    const p = parseRegisters(text);
    return p.error ? p : tryRoutine({ board: node.board, source: d.editor.getValue(), file: path, label: name, regs: p.regs });
  },
};

// a sketch's C or C++: its file's functions, their arguments, one called (its program built in the page's worker)
const C = {
  title: ['The function called: one of this file\'s', 'Its arguments, separated by commas', 'Build the sketch with a caller and call the function'],
  async list(d, node, path) {
    const { cFunctions } = await import('/core/try-c.js');
    const fns = cFunctions(d.editor.getValue(), path);
    return { names: fns.map(f => f.name), example: n => fns.find(f => f.name === n)?.params.map(p => p.name).join(', ') ?? '' };
  },
  async call(d, node, path, name, text) {
    const { parseArguments, tryCFunction } = await import('/core/try-c.js');
    const { browserAvrGcc } = await import('./avr-gcc-browser.js');
    const a = parseArguments(text);
    if (a.error) return a;
    const sketch = nodeSketch(node, filesState.diskTree || filesState.fileTree || []);
    if (sketch.error) return sketch;
    // (its files as the editors have them: this one's text, the others' saved)
    const files = {};
    for (const f of sketch.sources) files[relInNode(f, node.id)] = f === path ? d.editor.getValue() : await api.readFile(S.project.name, f);
    const gcc = browserAvrGcc({ log: l => uiLog(l) });
    return tryCFunction({ build: o => gcc.buildTry(o), board: node.board, files, main: relInNode(sketch.main, node.id), file: relInNode(path, node.id), fn: name, args: a.args });
  },
};

// a PIC24's C (#6652): its file's functions, their arguments, one called (its program built by XC16 on the local server:
// server/xc16-try.js; in the browser edition, #7897, by Silinx's XC16 in the page's worker, as its Build, and run here)
const PIC24_C = {
  title: [C.title[0], C.title[1], 'Build the program with a caller by XC16 and call the function'],
  list: C.list,
  async call(d, node, path, name, text) {
    const { parseArguments } = await import('/core/try-c.js');
    const a = parseArguments(text);
    if (a.error) return a;
    if (api.standalone) return pic24InPage(d, node, path, name, a.args);
    uiLog(`Try it ${path}: ${name} built by XC16 on the local server…`);
    return api.tryC(S.project.name, { file: path, fn: name, args: a.args, text: d.editor.getValue() });
  },
};

// a PIC24's C function tried in the page (#7897): its node's sources as the editors have them (this one's text, the others'
// saved), built with the caller by Silinx's XC16 in the page's worker, called on the emulated PIC24 (core/try-c-pic24.js)
async function pic24InPage(d, node, path, name, args) {
  const { nodeProgram } = await import('/core/xc16-compile.js');
  const { tryPic24Function } = await import('/core/try-c-pic24.js');
  const { buildPic24Try } = await import('/core/xc16-open-build.js');
  const { browserXc16 } = await import('./xc16-browser.js');
  const prog = nodeProgram(node, filesState.diskTree || filesState.fileTree || []);
  if (prog.error) return prog;
  const read = f => (f === path ? d.editor.getValue() : api.readFile(S.project.name, f));
  const run = browserXc16({ log: l => uiLog(l) });
  uiLog(`Try it ${path}: ${name} built by Silinx's XC16 in this page…`);
  return tryPic24Function({ build: o => buildPic24Try(run, node, prog, read, o.harness), board: node.board, files: { [relInNode(path, node.id)]: d.editor.getValue() }, file: relInNode(path, node.id), fn: name, args });
}

// an STM32's program (#7081, #7288) or a Raspberry Pi Pico's (#9231) or an ESP32-C3's (#9232, by clang-riscv: `pkg`; `programOf` its nodeArm, an Arduino Uno R4's too, #10124, nodeRp2040 or nodeEsp32c3): its node's sources as the editors have them (this one's text, the others' saved), clang
// run in the page's worker, as its Build runs it (web/js/open-flow-browser.js runBrowserClang)
async function clangProgram(d, node, path, programOf = 'nodeArm', pkg = 'clang-arm') {
  const plan = await import('/core/bench-plan.js');
  const { runBrowserClang } = await import('./open-flow-browser.js');
  const prog = plan[programOf](node, filesState.diskTree || filesState.fileTree || []);
  if (prog.error) return prog;
  const read = f => (f === path ? d.editor.getValue() : api.readFile(S.project.name, f));
  const run = async (tool, args, tree) => {
    const r = await runBrowserClang({ tool, args, tree, onLine: () => {}, pkg });
    return r.ok ? { ok: r.code === 0, output: r.text, tree: r.files } : { ok: false, output: r.error };
  };
  return { prog, read, run };
}

// an STM32's C (#7081) or a Raspberry Pi Pico's (#9231): its file's functions, their arguments, one called (its program
// built with a caller); `load()` its { build, tryFunction }
const clangC = (programOf, load, pkg) => ({
  title: [C.title[0], C.title[1], 'Build the program with a caller by clang and call the function'],
  list: C.list,
  async call(d, node, path, name, text) {
    const { parseArguments } = await import('/core/try-c.js');
    const { build, tryFunction } = await load();
    const a = parseArguments(text);
    if (a.error) return a;
    const p = await clangProgram(d, node, path, programOf, pkg);
    if (p.error) return p;
    uiLog(`Try it ${path}: ${name} built by clang…`);
    return tryFunction({ build: o => build(node, p.prog, p.read, p.run, o.harness), board: node.board, files: { [relInNode(path, node.id)]: d.editor.getValue() }, file: relInNode(path, node.id), fn: name, args: a.args });
  },
});
const STM32_C = clangC('nodeArm', async () => { const m = await import('/core/try-c-stm32.js'); return { build: m.buildStm32Try, tryFunction: m.tryStm32Function }; });
const RP2040_C = clangC('nodeRp2040', async () => { const m = await import('/core/try-c-rp2040.js'); return { build: m.buildRp2040Try, tryFunction: m.tryRp2040Function }; });
const ESP32C3_C = clangC('nodeEsp32c3', async () => { const m = await import('/core/try-c-esp32c3.js'); return { build: m.buildEsp32c3Try, tryFunction: m.tryEsp32c3Function }; }, 'clang-riscv');

// an STM32's assembly (#7288): its routines (its code's labels), its registers r0..r12, one called (its program built as
// its Build)
const STM32_ASM = {
  title: ASM.title,
  list: ASM.list,
  async call(d, node, path, name, text) {
    const { buildStm32Asm } = await import('/core/try-asm-stm32.js');
    const r = parseRegisters(text);
    if (r.error) return r;
    const p = await clangProgram(d, node, path);
    if (p.error) return p;
    uiLog(`Try it ${path}: ${name} built by clang…`);
    return tryRoutine({ board: node.board, source: d.editor.getValue(), file: path, label: name, regs: r.regs, build: () => buildStm32Asm(node, p.prog, p.read, p.run) });
  },
};

// an MSP430's (#7082): its node's sources as the editors have them (this one's text, the others' saved), its program built
// by msp430-elf-gcc in the page's worker (web/js/msp430-gcc-browser.js), as its Build builds it
async function msp430Program(d, node, path) {
  const { nodeMsp430 } = await import('/core/bench-plan.js');
  const prog = nodeMsp430(node, filesState.diskTree || filesState.fileTree || []);
  if (prog.error) return prog;
  const files = {};
  for (const f of prog.sources) files[relInNode(f, node.id)] = f === path ? d.editor.getValue() : await api.readFile(S.project.name, f);
  const { browserMsp430Gcc } = await import('./msp430-gcc-browser.js');
  return { prog, files, gcc: browserMsp430Gcc({ log: l => uiLog(l) }) };
}

// an MSP430's C: its file's functions, their arguments, one called
const MSP430_C = {
  title: [C.title[0], C.title[1], 'Build the program with a caller by msp430-elf-gcc and call the function'],
  list: C.list,
  async call(d, node, path, name, text) {
    const { parseArguments } = await import('/core/try-c.js');
    const { buildMsp430Try, tryMsp430Function } = await import('/core/try-c-msp430.js');
    const a = parseArguments(text);
    if (a.error) return a;
    const p = await msp430Program(d, node, path);
    if (p.error) return p;
    uiLog(`Try it ${path}: ${name} built by msp430-elf-gcc…`);
    return tryMsp430Function({ build: o => buildMsp430Try(p.gcc, { files: p.files, device: p.prog.device, harness: o.harness }), device: p.prog.device, files: p.files, file: relInNode(path, node.id), fn: name, args: a.args, dir: `${node.id}/` });
  },
};

// a PIC32's C (#11103): its node's sources as the editors have them, built by mipsel-elf-gcc in the page's worker
// (web/js/mips-gcc-browser.js), as its Build builds it; its file's functions, their arguments, one called
const PIC32_C = {
  title: [C.title[0], C.title[1], 'Build the program with a caller by mipsel-elf-gcc and call the function'],
  list: C.list,
  async call(d, node, path, name, text) {
    const { parseArguments } = await import('/core/try-c.js');
    const { buildPic32Try, tryPic32Function } = await import('/core/try-c-pic32.js');
    const { nodePic32 } = await import('/core/bench-plan.js');
    const a = parseArguments(text);
    if (a.error) return a;
    const prog = nodePic32(node, filesState.diskTree || filesState.fileTree || []);
    if (prog.error) return prog;
    const files = {};
    for (const f of prog.sources) files[relInNode(f, node.id)] = f === path ? d.editor.getValue() : await api.readFile(S.project.name, f);
    const { browserMipsGcc } = await import('./mips-gcc-browser.js'), gcc = browserMipsGcc({ log: l => uiLog(l) });
    uiLog(`Try it ${path}: ${name} built by mipsel-elf-gcc…`);
    return tryPic32Function({ build: o => buildPic32Try(gcc, { files, device: prog.device, harness: o.harness, dir: `${node.id}/` }), files, file: relInNode(path, node.id), fn: name, args: a.args });
  },
};

// an MSP430's assembly: its routines (its code's labels), its registers, one called (its program built as its Build)
const MSP430_ASM = {
  title: ASM.title,
  list: ASM.list,
  async call(d, node, path, name, text) {
    const p = parseRegisters(text);
    if (p.error) return p;
    const m = await msp430Program(d, node, path);
    if (m.error) return m;
    uiLog(`Try it ${path}: ${name} built by msp430-elf-gcc…`);
    return tryRoutine({ board: node.board, source: d.editor.getValue(), file: path, label: name, regs: p.regs, build: () => m.gcc.build({ files: m.files, device: m.prog.device, debug: true }) });
  },
};

// a MicroPython file's: its functions, their arguments (Python's), one called on its node as Simulate runs it
const PY = {
  title: ['The function called: one of this file\'s', 'Its arguments, as Python\'s, separated by commas', 'Call the function on its device, as Simulate runs it'],
  async list(d) {
    const { pyFunctions } = await import('/core/try-python.js');
    const fns = pyFunctions(d.editor.getValue());
    return { names: fns.map(f => f.name), example: n => fns.find(f => f.name === n)?.params.map(p => (p.default == null ? p.name : `${p.name}=${p.default}`)).join(', ') ?? '' };
  },
  async call(d, node, path, name, text) {
    const { parsePyArguments, tryPythonFunction, runInWorker } = await import('/core/try-python.js');
    const { startSystemRun } = await import('./bench-remote.js');
    const a = parsePyArguments(text);
    if (a.error) return a;
    // (its node's folder's files as the editors have them: this one's text, the others' saved)
    const files = {};
    for (const f of (filesState.diskTree || filesState.fileTree || []).filter(x => relInNode(x, node.id) != null && !/\/$/.test(x))) files[f] = f === path ? d.editor.getValue() : await api.readFile(S.project.name, f);
    files[path] = d.editor.getValue();
    return tryPythonFunction({ run: o => runInWorker(startSystemRun, o), sys: shownSystem().system, node, files, file: path, fn: name, args: a.args });
  },
};

/** The Try it panel of the editor document `d` (its element `el`, its file `path`) opened, or closed when it is; `btn` its
 *  button (web/js/try-routine-button.js). */
export async function toggleTryRoutine(d, el, path, btn) {
  if (d.tryPanel) { d.tryPanel.remove(); d.tryPanel = null; d.tryDock?.destroy(); d.tryDock = null; el.querySelector('.try-routine-host > .dock-preview')?.remove(); btn?.classList.remove('active'); return; }
  const node = nodeOf(path);
  if (!node) { logError(`Try it: ${path} is in no processor's folder`); return; }
  const build = mcuBoard(node.board)?.build;
  const kind = /\.(asm|s)$/i.test(path) ? (build === 'msp430' ? MSP430_ASM : build === 'stm32' || build === 'ra4m1' ? STM32_ASM : ASM) : /\.py$/i.test(path) ? PY : isXc16(node) ? PIC24_C : build === 'stm32' || build === 'ra4m1' ? STM32_C : build === 'rp2040' ? RP2040_C : build === 'esp32c3' ? ESP32C3_C : build === 'msp430' ? MSP430_C : build === 'pic32' ? PIC32_C : C;
  const pick = h('select', { class: 'try-routine-pick', title: kind.title[0], 'data-no-i18n': true });
  const regs = h('input', { type: 'text', class: 'try-routine-regs', spellcheck: 'false', title: kind.title[1] });
  const out = h('div', { class: 'try-routine-out' });
  const call = tryBtn('Call', kind.title[2], null, 'asm-small try-routine-call');
  // (Try it's panel, every editor's: web/js/try-panel.js, #8138; its body the call's results)
  const { panel, bar } = tryPanel({ close: () => toggleTryRoutine(d, el, path, btn), cls: 'try-routine', closeCls: 'try-routine-close', closeTitle: 'Close Try it', tools: [pick, regs, call], body: [out] });
  // (the program's routines or functions as its text is now, again at each Call)
  let example = () => '';
  const refresh = async () => {
    const r = await kind.list(d, node, path);
    if (r.error) { pick.replaceChildren(); return r; }
    const was = pick.value;
    pick.replaceChildren(...r.names.map(n => h('option', { value: n }, n)));
    if (r.names.includes(was)) pick.value = was;
    example = r.example;
    regs.placeholder = example(pick.value);
    return r;
  };
  pick.addEventListener('change', () => { regs.placeholder = example(pick.value); });
  call.onclick = async () => {
    const r = await refresh();
    if (r.error) { logError(`Try it: ${r.error}`); return; }
    call.disabled = true;
    try {
      const t = await kind.call(d, node, path, pick.value, regs.value);
      if (t.error) { logError(`Try it: ${t.error}`); return; }
      out.replaceChildren(...t.lines.map(l => h('div', { class: 'try-routine-line' }, l)));
      uiLog(`Try it ${path}: ${t.lines[0]}`);   // (in the interface's language, #6274)
      for (const w of t.warnings ?? []) uiLog(w, 'warn');   // (XC16's on a PIC24's program, #6652; clang's on an STM32's; msp430-elf-gcc's)
    } catch (e) { logError(`Try it: ${e.message}`); } finally { call.disabled = false; }
  };
  regs.addEventListener('keydown', e => { if (e.key === 'Enter') call.click(); });
  const r = await refresh();
  if (r.error) logError(`Try it: ${r.error}`);
  d.tryPanel = panel;
  // (below the code, between it and the status line, the document's last: docs/UI-GUIDELINES.md; ⇆ on its left, #8138)
  const host = el.querySelector(':scope > .editor-host') ?? el.querySelector(':scope > .try-routine-host > .editor-host');
  let main = host?.parentElement?.classList.contains('try-routine-host') ? host.parentElement : null;
  if (host && !main) { main = h('div', { class: 'try-routine-host' }); host.before(main); main.append(host); }
  if (main) { main.append(panel); d.tryDock = mountTryDock({ main, panel, bar, kind: 'routine', size: 0.3 }); } else el.append(panel);
  panel.hidden = false;
  btn?.classList.add('active');
  pick.focus();
}
