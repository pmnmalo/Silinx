// Silinx - what a Check Syntax with nothing named checks in a project with no top module (#8605): a single processor
// board's program (its folder's sources, each as its editor's Check Syntax checks it: server/mcp-check-file.js), never
// "no top module"; a bench of chips alone, or of several devices, refused naming what checks it.
import { relInNode, nodeLangs } from './bench-layout.js';
import { BENCH_PATH } from './bench-doc.js';
import { PLAN_KINDS } from './bench-plan.js';

// a program's sources, each checked by its own checker: a processor's C, C++ or sketch, an AVR's or a PIC24's assembly
// (.s, .asm; an Arduino's .S is gcc's, preprocessed, not checked alone), a Python program; its headers checked with them
const PROGRAM_SOURCE = /\.(ino|c|cc|cpp|cxx|s|asm|py)$/;
// (no node kind named, #8652: the devices are the kinds a build plan builds, an FPGA's and a processor's; a processor's
// kind the one whose sources are C, test/kind-conditions.test.js)
const isDevice = (n) => PLAN_KINDS.includes(n.kind), isProcessor = (n) => nodeLangs(n.kind).includes('c');

/** The processor node `node`'s program sources: the project's paths (`files`) in its folder, its build folder's left out,
 *  sorted. */
export const programSources = (node, files) => files.filter((f) => {
  const r = relInNode(f, node.id);
  return r != null && !/^build\//.test(r) && PROGRAM_SOURCE.test(f);
}).sort();

/**
 * What check_syntax with no file and no top checks in a project with no top module, its bench's nodes `nodes`: { node,
 * sources } (a single processor board: its program's sources, `files` the project's paths), or { error } (none: a bench of
 * chips alone; several devices; a processor's folder with no program).
 */
export function checkTarget(nodes, files, name) {
  const devices = (nodes ?? []).filter(isDevice);
  if (!devices.length) return { error: `the project '${name}' has no device and no top module: its bench is checked by check_drawing file ${BENCH_PATH} (Check Circuit), a module by check_syntax top` };
  if (devices.length > 1) return { error: `the project '${name}' has ${devices.length} devices (${devices.map((n) => n.id).join(', ')}): give top (an FPGA's module) or file (a processor's program), or check the bench by check_drawing file ${BENCH_PATH} (Check Bench)` };
  const [n] = devices;
  if (!isProcessor(n)) return { error: `the project '${name}' has no top module: give top (set_top sets ${n.id}'s)` };
  const sources = programSources(n, files);
  if (!sources.length) return { error: `${n.id} has no program in its folder ${n.id}/ (a C or C++ source, a sketch, an assembly program or a Python program: write one)` };
  return { node: n.id, sources };
}
