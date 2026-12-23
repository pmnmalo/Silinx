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
import { boardLanguages, withArticle } from './grade-program-format.js';
import { BENCH_PATH, mcuBoard } from './bench-doc.js';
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

// a program's exercise's starter (#7894): the single device project New Project makes for its board, in the first language
// allowed, its program an empty one in place of the board's blinking LED
function programStarter(ex) {
  const { board } = ex.program, b = mcuBoard(board), sketch = !!AVR_FQBN[board], lang = (ex.allow?.languages?.length ? ex.allow.languages : boardLanguages(board))[0];
  const r = processorProject({ name: ex.id, version: 2, profile: 'embedded', device: DEVICE, files: [] }, board, { languages: { python: lang === 'c' ? 'c' : 'micropython' } });
  if (r.error) throw new Error(r.error);
  // (the board's own ending of each: an Arduino's sketch, a PIC24's assembly; main.c and main.py of the others)
  const ext = lang === 'micropython' ? 'py' : lang === 'asm' ? (sketch ? 'asm' : 's') : sketch ? 'ino' : 'c';
  const name = ext === 'c' || ext === 'py' ? 'main' : r.node, bench = r.writes.find(w => w.path === BENCH_PATH);
  const head = ext !== 'c' ? '' : starterFiles(board, r.node, null, 'c').files[0].text.split('\n').filter(l => /^#(include|pragma|define FCY)\b/.test(l)).join('\n');
  const text = EMPTY[ext]({ own: `the exercise's program, on ${withArticle(b.name)}. It is yours to write.`, file: `${name}.${ext}`, head, setup: SETUP[b.chip] ?? [] });
  return new Map([['silinx.json', `${JSON.stringify(r.project, null, 2)}\n`], [bench.path, ext === 'py' ? bench.text : bench.text.replaceAll(r.firmware, builtFirmwarePath(r.node, r.node))],
    [`${r.node}/${name}.${ext}`, text]]);
}

/** What a starter project is in, said: its HDL, or its board's program. */
export const starterText = (ex, lang) => (isProgram(ex) ? `for the ${mcuBoard(ex.program.board).name}` : `in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}`);

/** What a bench's exercise is told (#7894). */
export const NO_BENCH_TEMPLATE = 'the exercise grades a bench: it has no starter project nor Classroom template yet';
/**
 * The starter project of an exercise: Map path -> text (its silinx.json and src/<top>.vhd or .v). `lang`: vhdl or
 * verilog; `board`, `device`: the teacher's project's (the Basys2's XC3S250E by default); a program's: its board's, its sketch empty.
 */
export function starterProject(ex, { lang = 'vhdl', board = 'basys2', device = DEVICE } = {}) {
  if (isBench(ex)) throw new Error(NO_BENCH_TEMPLATE);
  if (isProgram(ex)) return programStarter(ex);
  if (!STARTER_LANGUAGES.includes(lang)) throw new Error(`the starter's language: ${STARTER_LANGUAGES.join(' or ')} (${lang})`);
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
