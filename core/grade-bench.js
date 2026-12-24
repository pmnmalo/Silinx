// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Automatic grading of a bench of several devices (#7894, core/grade-bench-format.js): each device of the exercise's bench
// taken from the submission's, by its name: a processor's program built (core/grade-program.js prepareProgram), an FPGA's
// design compiled (core/grade-design.js prepareDesign) and its pins read from its constraints file; then run whole for
// each `run` test (core/grade-bench-run.js, the page's in its bench's worker), as Simulate Bench runs it, on the exercise's bench, its wiring the
// exercise's, or on the submission's own when the exercise grades the wiring. The controls and the texts are the grader's,
// and what a pin shows or a terminal has received is what is graded. The verdicts are a program's. Isomorphic.
import { benchFileOf } from './bench-doc.js';
import { relInNode, inLibrary } from './bench-layout.js';
import { nodeProject } from './bench-fpga-project.js';
import { psAlone } from './project-devices.js';
import { isFpga, nodeConstraintsIn, withNodePins } from './bench-constraints.js';
import { ucfPort } from './board-constraints.js';
import { netlistOf } from './compiled-sim.js';
import { benchDevices, benchRunProblems, deviceBoard, exerciseBench, gradesWiring, readBench } from './grade-bench-format.js';
import { gradedChipError } from './grade-program-format.js';
import { runBenchTest } from './grade-bench-run.js';
import { noModule, prepareFunction, prepareZynq, withoutPs } from './grade-zynq.js';
import { prepareProgram } from './grade-program.js';
import { prepareDesign } from './grade-design.js';
import { loadCircuitHdl, needsCircuitHdl } from './circuit-hdl-lazy.js';   // (#9987)


// the submission's bench's devices against the exercise's: the messages of what is not the same
function deviceProblems(want, have) {
  const out = [];
  for (const w of want) {
    const h = have.find(n => n.id === w.id);
    if (!h) out.push(`the submission's bench has no device ${w.id} (${deviceBoard(w)})`);
    else if (h.board !== w.board) out.push(`the submission's device ${w.id} is on the ${deviceBoard(h)}: this exercise's is on the ${deviceBoard(w)}`);
    else if (gradedChipError(h)) out.push(gradedChipError(h));
  }
  for (const h of have) if (!want.some(w => w.id === h.id)) out.push(`the submission's bench has a device the exercise has not: ${h.id} (${deviceBoard(h)})`);
  return out;
}

// an FPGA device's design: the submission's files of its folder and of the Library compiled, its top its module (a Zynq's
// register map is no drawing of it: the run has its registers between the program and the module, #9996). None of a Zynq's
// complete with no module (psAlone, #10358: its program and its EMIO lines), whether or not the exercise's device `want` has one (#10419)
function deviceDesign(ex, submission, files, node, want) {
  if (psAlone(node)) return { verdict: null, messages: [], warnings: [], design: null };
  if (!node.module) return { verdict: 'CE', messages: [noModule(node, want)], warnings: [] };
  const mine = p => relInNode(p, node.id) != null || inLibrary(p), pj = submission.project || {};
  const project = nodeProject(pj, node, nodeConstraintsIn(node, [...files.keys()]), (pj.files || []).map(f => f.path).filter(inLibrary));
  return prepareDesign({ top: node.module, allow: ex.allow }, { project, files: new Map([...files].filter(([p]) => mine(p) && p !== node.psMap)) }, { device: node.id });
}

/**
 * A submission's bench made ready for its tests, as prepareProgram a program: { verdict: null | 'CE' | 'IE' | 'GE',
 * messages, warnings, sources: [], bench: { system, text (its circuit's), files (its programs'), ports and netlists (each FPGA's, by its id), plFns (each Zynq's function in the PL, prepareFunction's) } }.
 * `tools`: the processors' compilers; `yosys`: Yosys's run, for the FPGAs' netlists.
 */
export async function prepareBench(ex, submission, { tools = {}, yosys = null } = {}) {
  const res = { verdict: null, messages: [], warnings: [], sources: [], bench: null };
  const fail = (verdict, messages) => Object.assign(res, { verdict, messages });
  const files = new Map(submission.files instanceof Map ? submission.files : Object.entries(submission.files || {}));
  if (needsCircuitHdl([...files.keys()])) await loadCircuitHdl();
  const path = benchFileOf([...files.keys()]);
  if (!path) return fail('IE', ['the submission has no bench']);
  const own = readBench(files.get(path), path, files);
  if (own.error) return fail('CE', [own.error]);
  const given = exerciseBench(ex.bench);
  if (given.error) return fail('GE', [`the exercise: ${given.error}`]);
  const chip = benchDevices(given.system).map(gradedChipError).find(Boolean);
  if (chip) return fail('GE', [`the exercise: ${chip}`]);
  const want = benchDevices(given.system), have = benchDevices(own.system), wrong = deviceProblems(want, have);
  if (wrong.length) return fail('IE', wrong);
  // (its FPGAs' pins those of their constraints files)
  const onPins = withNodePins(own.system, Object.fromEntries(files)).system.nodes;
  const ports = {}, netlists = {}, plFns = {}, programs = new Map(), made = {};
  // (every device's errors said, the first verdict the submission's)
  for (const { id } of want) {
    const node = own.system.nodes.find(n => n.id === id), asked = want.find(n => n.id === id);
    const prep = isFpga(node) ? deviceDesign(ex, submission, files, node, asked) : await prepareProgram(ex, submission, { tools, device: node, want: asked });
    res.warnings.push(...prep.warnings);
    if (prep.verdict) { fail(res.verdict ?? prep.verdict, [...res.messages, ...prep.messages]); continue; }
    if (isFpga(node)) {
      const zynq = prepareZynq(onPins.find(n => n.id === id), asked, files, ex.allow?.languages);
      res.warnings.push(...zynq.warnings);
      if (zynq.verdict) { fail(res.verdict ?? zynq.verdict, [...res.messages, ...zynq.messages]); continue; }
      for (const [p, text] of zynq.files) programs.set(p, text);
      if (prep.design) ports[id] = prep.design.top.ports.map(ucfPort).map(p => ({ name: p.name, dir: p.dir, width: p.width }));   // (by its device: two devices' tops may have one name, #10308)
      made[id] = { design: prep.design, zynq: zynq.fields, node: onPins.find(n => n.id === id) };
    } else {
      const { firmware, python, files: texts } = prep.program, name = python ? firmware : `${id}/build/${id}.hex`;
      for (const [p, text] of texts) programs.set(python ? p : name, text);
      made[id] = { firmware: name, python };
    }
  }
  if (res.verdict) return res;
  for (const [id, m] of Object.entries(made)) {
    const source = m.zynq?.psFn;   // (its program's function in the PL, #9996, beside its design)
    if (!m.design && !source) continue;
    if (!yosys) return fail('GE', ['the FPGAs of a bench run where Yosys is']);
    if (m.design) try { netlists[id] = await netlistOf(m.design, { run: yosys }); } catch (e) { return fail('CE', [`${id}: its module does not compile for the simulation: ${e.message}`]); }
    if (!source) continue;
    const f = await prepareFunction(m.node, files.get(source), yosys);
    if (f.error) return fail('CE', [f.error]);
    plFns[id] = f;
  }
  // (the exercise's bench with the submission's devices on it, or the submission's own; an FPGA's pins its constraints file's)
  const base = gradesWiring(ex) ? own : given;
  const nodes = base.system.nodes.map((n) => {
    if (!made[n.id]) return n;
    const { lang, runtime, module, modules, constraints, vhdlStandard, verilogStandard } = own.system.nodes.find(x => x.id === n.id);
    const mine = Object.fromEntries(Object.entries({ lang, runtime, module, modules, vhdlStandard, verilogStandard }).filter(([, v]) => v !== undefined));
    const { pins, runtime: _, module: __, ...board } = withoutPs(n);   // eslint-disable-line no-unused-vars
    return { ...board, ...mine, ...(isFpga(n) ? { ...made[n.id].zynq, constraints: nodeConstraintsIn({ ...n, module, constraints }, [...files.keys()]) } : { firmware: made[n.id].firmware }) };
  });
  // (a device with no module has no port on a pin: a constraints file left of one it had not read, as its build does, #10358)
  const unread = nodes.filter(psAlone).map(n => [n.constraints, '']);
  const pinned = withNodePins({ ...base.system, nodes }, Object.fromEntries([...files, ...unread]));
  const lacks = pinned.problems.map(p => p.message);
  res.warnings.push(...lacks);
  res.bench = { system: pinned.system, text: JSON.stringify(base.circuit), files: programs, ports, netlists, plFns, lacks };
  return res;
}

/** A run test on the submission's bench (prepareBench's): { verdict, messages, detail? }, as runProgram's (`matches`: its texts'
 *  patterns tried). `runs`: what runs it, core/grade-bench-run.js's here, the page's in its bench's worker. */
export async function runBench(ex, test, prep, { seconds, matches, runs = runBenchTest }) {
  if (test.warnings === false && prep.warnings.length) return { verdict: 'CE', messages: ['this exercise allows no warning', ...prep.warnings].slice(0, 6) };
  const { refused, wrong, warnings } = await runs({ test, bench: prep.bench, graded: gradesWiring(ex), seconds }, { matches });
  if (refused) return refused;
  return wrong ? { verdict: 'WA', messages: [wrong.message, ...warnings], detail: wrong.detail } : { verdict: 'AC', messages: warnings };
}

/** A run test's expectations filled from a reference bench, the teacher's project (`submission`), as programExpected from a
 *  program: { expect, pins, unmet, problems } (`matches`, `runs`: runBench's). */
export async function benchExpected(ex, test, submission, { tools = {}, yosys = null, seconds, matches, runs = runBenchTest }) {
  const fail = problems => ({ expect: null, pins: 0, unmet: [], problems });
  if (test?.kind !== 'run') return fail(['Expected from the Reference fills a run test of a bench']);
  const blank = { ...test, expect: Array.isArray(test.expect) ? test.expect.map(e => (e?.pin !== undefined ? { ...e, value: 0 } : e)) : test.expect };
  const bad = benchRunProblems(blank, ex.bench);
  if (bad.length) return fail(bad);
  const prep = await prepareBench(ex, submission, { tools, yosys });
  if (prep.verdict) return fail(prep.messages);
  const { refused, levels, unmet } = await runs({ test: blank, bench: prep.bench, graded: gradesWiring(ex), seconds, fill: true }, { matches });
  if (refused) return fail(refused.messages);
  return { expect: blank.expect.map((e, k) => (levels[k] === null ? e : { ...e, value: levels[k] })), pins: levels.filter(l => l !== null).length, unmet, problems: [] };
}
