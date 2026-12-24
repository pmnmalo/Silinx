// An exercise packaged for its students (#3191, #3841): the project a student starts from, made from the statement (the
// top module with the statement's ports and an empty body, in VHDL or Verilog), and the GitHub Classroom assignment's
// template repository, file by file: the starter project, the student's copy of the exercise (visibleCopy: no hidden
// test, no reference) with the files its visible tests read, the students' README and the workflow
// (core/classroom-template.js). Isomorphic: server/classroom.js makeTemplate writes these files to a folder, the
// Exercise document zips them in the page, the MCP server's `grade template` writes them to its exchange folder.
import { visibleCopy, isBench, isProgram } from './grade-format.js';
import { workflowYaml, readmeText, WORKFLOW } from './classroom-template.js';
import { VERSION } from './version.js';
import { foldsToProjectFile } from './fold-name.js';
import { AVR_FQBN } from './avr-compile.js';
import { processorProject, starterFiles } from './processor-board.js';
import { psAlone } from './project-devices.js';
import { emptyPsProgram, runsPs, withoutPs } from './grade-zynq.js';
import { programLanguages, withArticle } from './grade-program-format.js';
import { benchDevices, deviceBoard, exerciseBench, visibleBench } from './grade-bench-format.js';
import { BENCH_PATH, mcuBoard } from './bench-doc.js';
import { isFpga } from './bench-constraints.js';
import { withBenchDevices } from './bench-shape.js';
import { builtFirmwarePath } from './bench-layout.js';
import { vhdlEntity, vhdlType, vlogModule } from './hdl-emit.js';

export const STARTER_LANGUAGES = ['vhdl', 'verilog'];
const DEVICE = Object.freeze({ family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' });

function vhdlTop(ex) {
  const ports = ex.ports.map(p => ({ name: p.name, dir: p.dir, type: vhdlType(p.width) }));
  return ['library ieee;', 'use ieee.std_logic_1164.all;', '',
    `-- ${ex.top}: the exercise's top module, with the statement's ports. Its design is yours to write.`,
    ...vhdlEntity(ex.top, { ports, end: 'bare' }), '',
    `architecture rtl of ${ex.top} is`, 'begin', 'end architecture;', ''].join('\n');
}

function verilogTop(ex) {
  const ports = ex.ports.map(p => ({ name: p.name, dir: p.dir === 'inout' ? 'inout' : p.dir === 'in' ? 'in' : 'out', width: p.width }));
  return [`// ${ex.top}: the exercise's top module, with the statement's ports. Its design is yours to write.`,
    ...vlogModule(ex.top, { ports, kind: 'wire' }), 'endmodule', ''].join('\n');
}

// a program that does nothing, by its language: its text of `own` (what it is, said in a comment), `head` (a C program's
// includes and configuration, the board's) and `setup` (what it must do first)
const EMPTY = {
  ino: ({ own, file }) => `// ${file}: ${own}\nvoid setup() {\n}\n\nvoid loop() {\n}\n`,
  asm: ({ own, file }) => `; ${file}: ${own}\nloop:\n    rjmp loop\n`,
  s: ({ own, file }) => `; ${file}: ${own}\n    config __FWDT, FWDTEN_OFF   ; the watchdog off\n    config __FICD, JTAGEN_OFF   ; the JTAG port off: RA0 free\n    .global __reset\n    .text\n__reset:\n    bra __reset\n`,
  c: ({ own, file, head, setup }) => `/* ${file}: ${own} */\n${head}\n\nint main(void) {\n${setup.map(l => `    ${l}\n`).join('')}    for (;;) {\n    }\n}\n`,
  py: ({ own, file }) => `# ${file}: ${own}\n`,
};
// (an MSP430's watchdog runs from its reset, and an FR2433's pins are held until LOCKLPM5 is cleared)
const SETUP = { msp430g2553: ['WDTCTL = WDTPW | WDTHOLD;   /* the watchdog off */'], msp430fr2433: ['WDTCTL = WDTPW | WDTHOLD;   /* the watchdog off */', 'PM5CTL0 &= ~LOCKLPM5;       /* the pins driven as set */'] };

// a board's starter (#7894): the single device project New Project makes for it, in the first language allowed, its program
// an empty one in place of the board's blinking LED: { r (processorProject's), path, text, firmware }, its folder `id`
function emptyProgram(ex, { board, runtime = null }, id = null) {
  const b = mcuBoard(board), sketch = !!AVR_FQBN[board], own = programLanguages({ board, runtime }), lang = (ex.allow?.languages ?? own).find(l => own.includes(l)) ?? own[0];
  const r = processorProject({ name: ex.id, version: 2, profile: 'embedded', device: DEVICE, files: [] }, board, { runtime: runtime === 'circuitpython' ? runtime : null, languages: { python: lang === 'c' ? 'c' : 'micropython' } });
  if (r.error) throw new Error(r.error);
  // (the board's own ending of each: an Arduino's sketch, a PIC24's assembly; main.c and main.py of the others, a CircuitPython's code.py)
  const ext = lang === 'micropython' ? 'py' : lang === 'asm' ? (sketch ? 'asm' : 's') : sketch ? 'ino' : 'c';
  const node = id ?? r.node, name = ext === 'py' && runtime === 'circuitpython' ? 'code' : ext === 'c' || ext === 'py' ? 'main' : node;
  const head = ext !== 'c' ? '' : starterFiles(board, r.node, null, 'c').files[0].text.split('\n').filter(l => /^#(include|pragma|define FCY)\b/.test(l)).join('\n');
  const text = EMPTY[ext]({ own: `the exercise's program, on ${withArticle(b.name)}. It is yours to write.`, file: `${name}.${ext}`, head, setup: SETUP[b.chip] ?? [] });
  return { r, path: `${node}/${name}.${ext}`, text, firmware: ext === 'py' ? `${node}/${name}.py` : builtFirmwarePath(node, node) };
}
function programStarter(ex) {
  const { r, path, text, firmware } = emptyProgram(ex, ex.program), bench = r.writes.find(w => w.path === BENCH_PATH);
  return new Map([['silinx.json', `${JSON.stringify(r.project, null, 2)}\n`], [bench.path, bench.text.replaceAll(r.firmware, firmware)], [path, text]]);
}

const psOwn = n => `the program of ${n.id}'s processors, on the ${deviceBoard(n)}. It is yours to write.`;
// a bench's exercise's starter (#7894): its bench as the student's copy has it (its wiring the exercise's, or none when it is
// graded), each processor's program an empty one, each FPGA's top module without ports: they are the student's, as the
// constraints file that puts them on the board's pins
function benchStarter(ex, lang, device) {
  const { circuit } = visibleBench(ex.bench), nodes = benchDevices(exerciseBench(ex.bench).system), files = [], texts = new Map();
  const hdl = STARTER_LANGUAGES.filter(l => ex.allow?.languages?.includes(l) ?? true), fpgaLang = hdl.includes(lang) ? lang : hdl[0] ?? lang;
  const parts = circuit.parts.map((p) => {
    const n = nodes.find(x => x.id === (p.label || p.id));
    if (!n) return p;
    if (!isFpga(n)) {
      const { r, path, text, firmware } = emptyProgram(ex, n, n.id), made = JSON.parse(r.writes.find(w => w.path === BENCH_PATH).text).parts[0];
      texts.set(path, text);
      const { lang: _, runtime: __, ...rest } = p;   // eslint-disable-line no-unused-vars
      return { ...rest, firmware, ...(made.lang && { lang: made.lang }), ...(made.runtime && { runtime: made.runtime }) };
    }
    // (a Zynq with no module of its own, #10358: its program an empty one, its EMIO lines the exercise's, with which it needs none)
    if (psAlone(n)) {
      texts.set(n.ps, emptyPsProgram(n.ps, psOwn(n)));
      const { constraints: _, pins: __, ...rest } = withoutPs(p);   // eslint-disable-line no-unused-vars
      return { ...rest, ps: n.ps, psEmio: n.psEmio, lang: fpgaLang };
    }
    const top = n.module || n.id, path = `${n.id}/${top}.${fpgaLang === 'vhdl' ? 'vhd' : 'v'}`, own = `the top module of ${n.id}, on the ${deviceBoard(n)}. Its ports and its design are yours to write.`;
    texts.set(path, fpgaLang === 'vhdl' ? ['library ieee;', 'use ieee.std_logic_1164.all;', '', `-- ${top}: ${own}`, ...vhdlEntity(top, { end: 'bare' }), '', `architecture rtl of ${top} is`, 'begin', 'end architecture;', ''].join('\n')
      : [`// ${top}: ${own}`, ...vlogModule(top, { inline: true }), 'endmodule', ''].join('\n'));
    files.push({ path, lang: fpgaLang, role: 'design' });
    if (n.constraints) texts.set(n.constraints, `${/\.cst$/i.test(n.constraints) ? '//' : '#'} The pins of ${top}'s ports: yours to write.\n`);
    // (a Zynq's program an empty one; its register map and its EMIO lines the student's, as its ports are, #9996)
    if (!runsPs(n)) return { ...p, module: top, lang: fpgaLang };
    texts.set(n.ps, emptyPsProgram(n.ps, psOwn(n)));
    return { ...withoutPs(p), ps: n.ps, module: top, lang: fpgaLang };
  });
  const bench = `${JSON.stringify({ ...circuit, parts }, null, 2)}\n`;
  const pj = withBenchDevices({ name: ex.id, version: 2, device, board: null, constraints: null, top: '', preferredLanguage: fpgaLang, files }, bench);
  return new Map([['silinx.json', `${JSON.stringify(pj, null, 2)}\n`], [BENCH_PATH, bench], ...texts]);
}

/** What a starter project is in, said: its HDL, its board's program, or its bench. */
export const starterText = (ex, lang) => (isBench(ex) ? `for the bench of ${benchDevices(exerciseBench(ex.bench).system).map(n => n.id).join(', ')}` : isProgram(ex) ? `for the ${mcuBoard(ex.program.board).name}` : `in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}`);

/** Does the starter's HDL language matter: a module's, a bench's with an FPGA that has one? */
export const starterHasHdl = ex => (isBench(ex) ? benchDevices(exerciseBench(ex.bench).system).some(n => isFpga(n) && !psAlone(n)) : !isProgram(ex));

/**
 * The starter project of an exercise: Map path -> text (its silinx.json and src/<top>.vhd or .v). `lang`: vhdl or
 * verilog; `board`, `device`: the teacher's project's (the Basys2's XC3S250E by default); a program's: its board's, its sketch empty; a bench's:
 * its devices, each one's program or top module empty.
 */
export function starterProject(ex, { lang = 'vhdl', board = 'basys2', device = DEVICE } = {}) {
  if (isProgram(ex)) return programStarter(ex);
  if (!STARTER_LANGUAGES.includes(lang)) throw new Error(`the starter's language: ${STARTER_LANGUAGES.join(' or ')} (${lang})`);
  if (isBench(ex)) return benchStarter(ex, lang, device ?? DEVICE);
  const file = `src/${ex.top}.${lang === 'vhdl' ? 'vhd' : 'v'}`;
  const pj = { name: ex.id, version: 1, device, ...(board && { board }), top: ex.top, preferredLanguage: lang, files: [{ path: file, lang, role: 'design' }] };
  return new Map([['silinx.json', `${JSON.stringify(pj, null, 2)}\n`], [file, lang === 'vhdl' ? vhdlTop(ex) : verilogTop(ex)]]);
}

/** The files the student's copy's visible tests read beside it (their `file`s), by their paths from the exercise's folder. */
export function besideFiles(copy) {
  return copy.tests.flatMap(t => [...(typeof t.file === 'string' ? [t.file] : []), ...(t.files || []).filter(f => typeof f?.file === 'string').map(f => f.file)]);
}

/**
 * The template repository of an exercise: Map path -> text, in the order makeTemplate writes them. `ex`: the exercise
 * read (its texts); `raw`: as its file writes it (the copy keeps its files beside it); `starter`: Map path -> text (a
 * project's files: its exercises, hidden files and build/ left out); `beside(rel)`: a file's text beside the exercise.
 */
export function templateFiles(ex, raw, { starter, beside, version = VERSION }) {
  const name = `${ex.id}.exercise.json`;
  const workflow = workflowYaml(name, { version, ex });
  if (!starter.has('silinx.json')) throw new Error('the starter project has no silinx.json');
  const copy = visibleCopy(raw);
  const out = new Map();
  const hidden = rel => rel.split('/').some(s => s.startsWith('.')) || /^build(\/|$)/.test(rel) || /\.exercise\.json$/i.test(rel);
  for (const [rel, text] of starter) if (!hidden(rel)) out.set(rel, text);
  // (a visible test's file is one of its own: never the starter project's, its description, a hidden one or build/'s)
  for (const rel of besideFiles(copy)) {
    if (out.has(rel) || hidden(rel) || foldsToProjectFile(rel.split('/').pop())) throw new Error(`a visible test's file, ${rel}, is not one a template takes (the starter project's, a hidden one or build/'s): give it another name`);
    out.set(rel, beside(rel));
  }
  out.set(name, `${JSON.stringify(copy, null, 2)}\n`);
  out.set('README.md', readmeText(ex, name));
  out.set('.gitignore', 'build/\n');
  out.set(WORKFLOW, workflow);
  return out;
}
