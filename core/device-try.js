// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a node from the bench (#6651, #6541's "On the bench"): the file a node's Try it opens, as the step "does this
// piece do what I think?" is the node's own. A processor's: its program (its MicroPython file, its assembly program, its
// sketch's main .ino, a PIC24's C), whose Try it calls a routine or a function (core/try-routine.js, core/try-c.js,
// core/try-python.js); an FPGA node's (or a design node's): its top module's drawing (a schematic, a state diagram, a
// Petri net, an ASM chart, a circuit), whose Try it is its live simulation; a circuit node's: its circuit's. The Design
// pane's node row and the Simulation tab's Try it row opened it before #8966 (no process tree has a Try it row, #8444); the
// row's menu's Open reads it (web/js/device-menu.js), a device's Try it its board's (web/js/device-try.js, the MCP's try_it device).
//
//   nodeTry(node, files, texts) -> { file, how: 'program' | 'drawing' } | { error }
//
// Isomorphic ES module, no DOM.
import { mcuBoard } from './bench-doc.js';
import { missingProgram, relInNode } from './bench-layout.js';
import { nodeAssembly, nodeSketch } from './avr-compile.js';
import { nodeProgram, isXc16 } from './xc16-compile.js';
import { nodePic24Assembly } from './pic24-asm-program.js';
import { isRa4m1, isStm32, nodeArm, isMsp430, nodeMsp430, isRp2040C, nodeRp2040, isEsp32c3C, nodeEsp32c3, isPic32, nodePic32 } from './bench-plan.js';
import { isPythonNode } from './python-build.js';
import { TRY_DRAWING, tryDrawing } from './design-link.js';

// a node's own files (its folder's, its build's left out)
const mine = (files, id) => files.filter(f => relInNode(f, id) != null && !/^build\//.test(relInNode(f, id)) && !/\/$/.test(f)).sort();

// a processor's program: its MicroPython's (its firmware's .py, else main.py, code.py, the first), its assembly's, its
// sketch's, a PIC24's C or assembly, an STM32's or an Arduino Uno R4's C (its main.c, else its first, #7081, #10124), an MSP430's, a PIC32's, a Pico's or an ESP32-C3's C (its main.c, else its
// first) or else its assembly (#7082, #9231, #9232)
function program(n, files) {
  const b = mcuBoard(n.board);
  if (!b) return { error: `${n.id}: no microcontroller board '${n.board ?? ''}'` };
  const own = mine(files, n.id);
  // (a Python board's, its board's languages': core/bench-doc.js MCU_BOARDS; a Pico's in C its C's, below, #9231)
  if (isPythonNode(n)) {
    const py = own.filter(f => /\.py$/i.test(f)), missing = missingProgram(n, py);
    if (missing) return { error: missing };
    const f = py.find(x => x === n.firmware) || py.find(x => /\/main\.py$/i.test(x)) || py.find(x => /\/code\.py$/i.test(x)) || py[0];
    return f ? { file: f } : { error: `${n.id}: no .py in its folder ${n.id}/ to try` };
  }
  if (isXc16(n)) {
    const asm = nodePic24Assembly(n, files);
    if (asm?.error) return asm;
    if (asm) return { file: asm.main };
    const prog = nodeProgram(n, files);
    if (prog.error) return prog;
    return { file: prog.units.find(f => /\.c$/i.test(f)) || prog.units[0] };
  }
  if (isStm32(n) || isRa4m1(n)) {
    const prog = nodeArm(n, files);
    if (prog.error) return prog;
    const c = prog.sources.filter(f => /\.c$/i.test(f));
    return c.length ? { file: c.find(f => /\/main\.c$/i.test(f)) || c[0] } : { error: `${n.id}: no .c in its folder ${n.id}/ to try` };
  }
  if (isMsp430(n) || isRp2040C(n) || isEsp32c3C(n) || isPic32(n)) {
    const prog = (isMsp430(n) ? nodeMsp430 : isPic32(n) ? nodePic32 : isEsp32c3C(n) ? nodeEsp32c3 : nodeRp2040)(n, files);
    if (prog.error) return prog;
    const c = prog.sources.filter(f => /\.c$/i.test(f)), s = prog.sources.filter(f => /\.s$/i.test(f));
    return { file: c.find(f => /\/main\.c$/i.test(f)) || c[0] || s[0] };
  }
  const asm = nodeAssembly(n, files);
  if (asm?.error) return asm;
  if (asm) return { file: asm.main };
  const sketch = nodeSketch(n, files);
  return sketch.error ? sketch : { file: sketch.main };
}

// an FPGA or design node's: its top module's drawing among its folder's (`texts`)
function drawing(n, files, texts) {
  if (!n.module) return { error: `${n.id}: no top module to try (its Top module, in its Properties)` };
  const own = Object.fromEntries(Object.entries(texts).filter(([p]) => relInNode(p, n.id) != null && TRY_DRAWING.test(p)));
  const file = tryDrawing(own, n.module);
  return file ? { file } : { error: `${n.id}: its top module ${n.module} is no drawing (a schematic, a state diagram, a Petri net, an ASM chart or a circuit): Simulate Device runs it` };
}

// each node kind's Try it (#6051: by a table, not by its kind's name): what it opens, how it finds it, whether it reads
// its folder's drawings
const KIND_TRY = {
  mcu: { how: 'program', find: (n, files) => program(n, files) },
  fpga: { how: 'drawing', find: drawing, drawings: true },
  design: { how: 'drawing', find: drawing, drawings: true },
  circuit: { how: 'drawing', find: n => (n.circuit ? { file: n.circuit } : { error: `${n.id}: no circuit to try` }) },
};

/** The file a node's Try it opens (`files`: the project's paths; `texts`: { path: text } of its folder's drawings,
 *  tryDrawingFiles's, an FPGA node's top module's drawing found among them): { file, how ('program': a routine or a
 *  function called; 'drawing': its live simulation) } or { error }. A terminal or a broker has none. */
export function nodeTry(n, files = [], texts = {}) {
  const k = KIND_TRY[n.kind];
  if (!k) return { error: `${n.id}: a ${n.kind} has no Try it` };
  const r = k.find(n, files, texts);
  return r.error ? r : { ...r, how: k.how };
}

/** The drawings of the node `n`'s folder whose texts nodeTry reads (an FPGA or design node's top module's found among
 *  them; none for another kind). */
export const tryDrawingFiles = (files, n) => (KIND_TRY[n.kind]?.drawings ? mine(files, n.id).filter(f => TRY_DRAWING.test(f)) : []);
