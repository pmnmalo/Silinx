// Silinx - check_syntax of one C or C++ source (#6130), as the interface's Check Syntax of that file (its editor's
// button, web/js/processes.js checkFileSyntax): a processor's C, C++ or sketch (a PIC24's, an Arduino's, a Zynq PS
// program's) by its own checks (core/cpu-c.js, #6127), an FPGA's by Silinx HLS's (core/c-check.js, with the RTL
// blackboxes it calls); an AVR's or a PIC24's assembly program by the assembler Compile Firmware uses (core/asm-check.js,
// #6465); a JSON or TOML file by core/data-check.js (#6475); a Python program by MicroPython's compiler (core/py-check.js,
// #6479). Its lines and messages as the Console's.
import { benchFileOf } from '../core/bench-doc.js';
import * as P from './projects.js';
import { toolError, readProject, projectText, diagLine, diagJson, diagMessage } from './mcp-util.js';
import { makeMessage, messageData } from '../core/message.js';
import { cContext } from './mcp-hls.js';

const IS_C = /\.(c|cpp|cc|cxx)$/i;
// a failed check's lines quote the source's names (#3681)
const FAILED = 'the checker\'s messages, which quote the source\'s names';

/** check_syntax's result for the file `rel` of the project `name`. */
export async function checkFile(name, rel) {
  const pj = await readProject(name);
  const { cpuOfSources, mcuOfSources, cpuC, checkCpuC, isCpuSource } = await import('../core/cpu-c.js');
  const tree = await P.fileTree(name);
  const texts = {};
  for (const f of [benchFileOf(tree)].filter(Boolean)) { try { texts[f] = await P.readFile(name, f); } catch { /* unreadable */ } }
  const cpu = isCpuSource(rel) ? cpuOfSources(pj, { files: tree, texts })(rel) : null;
  const { asmOf, asmName, checkAsm } = await import('../core/asm-check.js');
  const { dataOf, dataName, checkData } = await import('../core/data-check.js');
  const asm = asmOf(rel, cpuOfSources(pj, { files: tree, texts })(rel)), data = dataOf(rel), py = /\.py$/i.test(String(rel));
  if (!cpu && !asm && !data && !py && !IS_C.test(String(rel))) throw toolError(`file: a C or C++ source (an FPGA's: Silinx HLS's; a processor's: its C, C++ or sketch) an AVR's or a PIC24's assembly program, a Python program, or a JSON or TOML file, not '${rel}'; the HDL is checked with its design (check_syntax with no file)`);
  const text = await projectText(name, rel, `no file '${rel}' in the project '${name}'`);
  const lines = [], info = [];
  let diags, checker = cpu ? cpuC(cpu).name : 'Silinx HLS';
  if (py) {
    checker = 'Python';
    lines.push(`Analyzing ${checker} file "${rel}"`);
    const { checkPython } = await import('../core/py-check.js');
    diags = await checkPython(text, rel);
    if (!diags) throw toolError('MicroPython\'s compiler could not be loaded here: the Python program is not checked');
  } else if (asm || data) {
    checker = asm ? asmName(asm) : dataName(data);
    lines.push(`Analyzing ${checker} file "${rel}"`);
    diags = asm ? checkAsm(text, rel, asm, mcuOfSources(pj, { files: tree, texts })(rel)) : checkData(text, rel, data);
  } else if (cpu) {
    lines.push(`Analyzing ${cpuC(cpu).name} file "${rel}"`);
    diags = checkCpuC(text, rel, cpu, { files: tree }).diagnostics;
  } else {
    // (an FPGA's C, as the interface's: Silinx HLS's checks and its HDL's errors, or the simulation's C, the DPI's, #8865)
    const c = await cContext(name, rel);
    const { checkCFile } = await import('../core/c-syntax.js');
    const { roleIn } = await import('../core/view-hdl.js');
    const r = checkCFile(rel, text, { role: roleIn(pj, rel), hls: c.hls, lang: c.lang, clock: c.clock, family: c.family, mults: c.mults, luts: c.luts, room: c.room });
    checker = r.checker;
    lines.push(`Analyzing ${checker} file "${rel}"`);
    if (r.top) info.push(`Top function: ${r.top}`);
    diags = r.diagnostics;
  }
  diags = diags.map(d => ({ ...d, tool: py ? 'MicroPython' : asm ? 'SilinxAsm' : data ? 'SilinxData' : 'SilinxC' }));
  const errors = diags.filter(d => d.severity === 'error'), warnings = diags.filter(d => d.severity !== 'error');
  const ok = !errors.length;
  const end = ok ? `Process "Check Syntax" of ${rel} completed successfully${warnings.length ? ` with ${warnings.length} warning(s)` : ''}`
    : `Process "Check Syntax" of ${rel} failed (${errors.length} error(s), ${warnings.length} warning(s))`;
  lines.push(...info, ...diags.map(diagLine), end);
  const messages = [...diags.map(d => diagMessage(d, { process: 'Check Syntax' })), messageData(makeMessage({ text: end, severity: ok ? 'ok' : 'error', source: 'check', process: 'Check Syntax' }))];
  return { untrusted: diags.length ? FAILED : undefined, text: lines.join('\n'), data: { project: name, file: rel, checker, ok, errors: errors.map(diagJson), warnings: warnings.map(diagJson), messages }, isError: false };
}

/** check_syntax with no file and no top in a project with no top module (#8605): a single processor board's program, each
 *  of its sources checked as its editor's Check Syntax (checkFile), their lines one after another; null when the project
 *  has a top module (its design checked); refused (core/device-check.js) on a bench of chips alone or of several devices. */
export async function checkProgram(name) {
  const pj = await readProject(name);
  if (pj.top) return null;
  const tree = await P.fileTree(name), bench = benchFileOf(tree);
  const { readBenchModel } = await import('../core/bench-doc.js');
  const r0 = bench ? readBenchModel(await P.readFile(name, bench), { path: bench, project: name }) : null;
  if (r0?.error) throw toolError(`${bench}: ${r0.error}`);
  const { checkTarget } = await import('../core/device-check.js');
  const t = checkTarget(r0?.system?.nodes, tree, name);
  if (t.error) throw toolError(t.error);
  const runs = [];
  for (const f of t.sources) runs.push(await checkFile(name, f));
  const all = k => runs.flatMap(r => r.data[k]);
  const ok = runs.every(r => r.data.ok);
  return { untrusted: runs.some(r => r.untrusted) ? FAILED : undefined, text: runs.map(r => r.text).join('\n'),
    data: { project: name, node: t.node, files: t.sources, ok, errors: all('errors'), warnings: all('warnings'), messages: all('messages') }, isError: false };
}
