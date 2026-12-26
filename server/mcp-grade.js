// The MCP server's tool of automatic grading (#3192, server/mcp.js, #2674), as `silinx grade` and the interface's
// Exercise document: an exercise (a *.exercise.json of a project) run on the project itself (a student's run, the
// visible tests) or on submissions of the exchange folder (a teacher's: folders, zips or a folder of them, the
// results as a CSV there), its problems checked, its ports taken from the project's top (as the document's "Ports
// from the Top"), its reference made of the project's design and a vectors test's outputs filled from it (Reference
// from the Project, Expected from the Reference, #3831), the student's copy written (no hidden test, no reference),
// and the GitHub Classroom template written to a new folder of the exchange folder (#3841, as Classroom Template…).
// The class's results of a teacher's run read back (#3864, as the Results document: core/grade-class.js),
// the submissions' similarity with them (#9244, core/similarity.js), as `silinx grade --similarity`: the teacher's only. The grading is
// server/grade.js's: each submission in a process of its own, within the exercise's limits.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT, projectText, projectPath, elaborateView } from './mcp-util.js';
import { exchangePath, writeExchange } from './mcp-transfer.js';
import { isExerciseFile, exerciseProblems, visibleCopy, localize, isBench, isModule, newBenchExercise, newExercise, newProgramExercise, exerciseFileOf, withFileTexts } from '../core/grade-format.js';
import { loadCircuitHdl, needsCircuitHdl } from '../core/circuit-hdl-lazy.js';   // (#9987)
import { noModule, entryLines, programProblems, projectProgram } from '../core/grade-program-format.js';
import { NO_BENCH, benchProblems, devicesText, projectBench } from '../core/grade-bench-format.js';
import { projectReference } from '../core/grade-author.js';
import { starterProject, starterText, templateFiles, STARTER_LANGUAGES } from '../core/grade-package.js';
import { parseResults, classSummary, classCsv, classText } from '../core/grade-class.js';
import { similarityCsv, similarityFile, similarityText } from '../core/similarity.js';
import { textReport, csvReport } from '../core/grade-report.js';
import { wordsOf } from '../core/grade-text.js';
import { markMadeByMcp } from '../core/trust.js';

import { hdlLanguageOf } from '../core/preferred-language.js';
const ACTIONS = ['run', 'check', 'ports', 'reference', 'expected', 'student_copy', 'template', 'results', 'new'];

// the exercise of the project the tool names: its file (by default the project's only *.exercise.json)
async function exerciseFile(name, given) {
  if (given) {
    if (!isExerciseFile(given)) throw toolError(`exercise: '${given}' is not a .exercise.json`);
    return given;
  }
  const all = (await P.fileTree(name)).filter(isExerciseFile);
  if (all.length !== 1) throw toolError(all.length ? `exercise: the project '${name}' has ${all.length} exercises (${all.join(', ')}): give one` : `the project '${name}' has no exercise (a .exercise.json)`);
  return all[0];
}

// the exercise's JSON as it is written (its files beside it not read)
async function rawExercise(name, rel) {
  try { return JSON.parse(await projectText(name, rel, `the project '${name}' has no file ${rel}`)); } catch (e) { throw e.toolError ? e : toolError(`${rel}: not JSON (${e.message})`); }
}
const dirOf = rel => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '');
const writeJson = (name, rel, ex) => P.writeFile(name, rel, `${JSON.stringify(ex, null, 2)}\n`);

// Expected from the Reference (#3831): the vectors test `id` (by default the exercise's only one) filled from the
// reference in a grading process, written where its text is (its file beside the exercise, or the exercise)
async function fillExpected(name, rel, id) {
  const raw = await rawExercise(name, rel);
  if (!isModule(raw)) return fillProgram(name, rel, raw, id);
  const vectors = (Array.isArray(raw.tests) ? raw.tests : []).filter(t => t?.kind === 'vectors');
  const test = id ? vectors.find(t => t.id === id) : vectors.length === 1 ? vectors[0] : null;
  if (!test) throw toolError(id ? `test: '${id}' is not a vectors test of ${rel} (${vectors.map(t => t.id).join(', ') || 'none'})` : `test: ${rel} has ${vectors.length} vectors tests${vectors.length ? ` (${vectors.map(t => t.id).join(', ')})` : ''}: give one`);
  const dir = dirOf(rel);
  const read = await withFileTexts(raw, p => projectText(name, p, `no file ${p}`), dir);
  if (read.problems.length) throw toolError(read.problems.map(m => `${rel}: ${m}`).join('\n'));
  const { expectedOf } = await import('./grade.js');
  const r = await expectedOf(read.exercise, read.exercise.tests[raw.tests.indexOf(test)]);
  if (r.problems.length) throw toolError(r.problems.map(m => `test ${test.id}: ${m}`).join('\n'));
  let where = rel;
  if (typeof test.vectors !== 'string' && typeof test.file === 'string') { where = dir ? `${dir}/${test.file}` : test.file; await P.writeFile(name, where, r.text); } else { test.vectors = r.text; await writeJson(name, rel, raw); }
  return { text: `${where}: test ${test.id}, the expected outputs of its ${r.rows} row(s) from the reference\n${r.text}`, data: { project: name, exercise: rel, test: test.id, file: where, rows: r.rows, vectors: r.text } };
}

// the same of a program's exercise (#7894), or a bench's: the run test `id` (by default its only one), its pins' levels
// those of the project's own program, or bench
async function fillProgram(name, rel, raw, id) {
  const bad = isBench(raw) ? benchProblems(raw.bench) : programProblems(raw.program);
  if (bad.length) throw toolError(bad.map(m => `${rel}: ${m}`).join('\n'));
  const runs = (Array.isArray(raw.tests) ? raw.tests : []).filter(t => t?.kind === 'run'), ids = runs.map(t => t.id).join(', ');
  const test = id ? runs.find(t => t.id === id) : runs.length === 1 ? runs[0] : null;
  if (!test) throw toolError(id ? `test: '${id}' is not a run test of ${rel} (${ids || 'none'})` : `test: ${rel} has ${runs.length} run tests${runs.length ? ` (${ids}): give one` : ''}`);
  const { expectedOf, readSubmission } = await import('./grade.js');
  const sub = await readSubmission(P.projectDir(name));
  if (sub.error) throw toolError(sub.error);
  const r = await expectedOf(raw, test, sub);
  if (r.problems.length) throw toolError(r.problems.map(m => `test ${test.id}: ${m}`).join('\n'));
  test.expect = r.expect;
  await writeJson(name, rel, raw);
  return { text: [`${rel}: test ${test.id}, the expected levels of its ${r.pins} pin check(s) from the project's ${isBench(raw) ? 'bench' : 'program'}`, ...r.unmet.map(m => `WARNING: test ${test.id}: the project's ${isBench(raw) ? 'bench' : 'program'}: ${m}`), entryLines(r.expect)].join('\n'),
    data: { project: name, exercise: rel, test: test.id, file: rel, pins: r.pins, expect: r.expect, unmet: r.unmet } };
}

// Classroom Template… (#3841): the template repository, its starter project made from the statement in the project's
// language, board and device, written to a new (or empty) folder of the exchange folder
async function writeTemplate(name, rel, ex, folder, lang) {
  if (!folder) throw toolError('folder: the new folder of the exchange folder for the template');
  const pj = await P.readProject(name);
  const language = lang || hdlLanguageOf(pj);
  if (!STARTER_LANGUAGES.includes(language)) throw toolError(`starter_language: ${STARTER_LANGUAGES.join(' or ')}`);
  const dir = await exchangePath(folder, 'folder');
  if (fs.existsSync(dir) && (!fs.statSync(dir).isDirectory() || fs.readdirSync(dir).length)) throw toolError(`'${folder}' is not a new folder: give another`);
  const raw = await rawExercise(name, rel);
  const at = dirOf(rel);
  const besides = new Map();
  for (const t of raw.tests || []) for (const f of [t?.file, ...(Array.isArray(t?.files) ? t.files.map(x => x?.file) : [])]) if (t?.visible && typeof f === 'string') besides.set(f, await projectText(name, at ? `${at}/${f}` : f, `no file ${f} beside ${rel}`));
  // (its project made through the MCP server, from what an assistant wrote: untrusted, as new_project's, #2981)
  const starter = starterProject(ex, { lang: language, board: pj.board, device: pj.device });
  starter.set('silinx.json', `${JSON.stringify(markMadeByMcp(JSON.parse(starter.get('silinx.json'))), null, 2)}\n`);
  let files;
  try { files = templateFiles(ex, raw, { starter, beside: f => besides.get(f) }); } catch (e) { throw toolError(e.message); }
  for (const [p, text] of files) { const f = path.join(dir, p); await fsp.mkdir(path.dirname(f), { recursive: true }); await writeExchange(f, text, { taken: `'${f}' exists: the template's files are new ones` }); }
  return { text: `${dir}: the template of ${ex.id}.exercise.json (${files.size} files: the starter project ${starterText(ex, language)}, the visible tests, README.md, the workflow)`,
    data: { project: name, exercise: rel, folder: dir, files: [...files.keys()] } };
}

// the class's results (#3864): a results file of the exchange folder summed up per test and per student, the tests in
// the order of the project's exercise when it has the results' one; the CSV written to a new file of the exchange folder
async function classResults(name, given, file, csv, lang) {
  if (!file) throw toolError('file: a results file of the exchange folder (silinx grade --json, silinx classroom grade --json)');
  const full = await exchangePath(file, 'file');
  let text;
  try { text = await fsp.readFile(full, 'utf8'); } catch { throw toolError(`file: no file '${file}' in the exchange folder`); }
  const r = parseResults(text, file);
  if (r.problems.length) throw toolError(r.problems.join('\n'));
  let ex = null;
  const all = given ? [given] : (await P.fileTree(name)).filter(isExerciseFile);
  for (const rel of all) {
    try { const x = JSON.parse(await projectText(name, rel, rel)); if (x?.id === r.exercise && Array.isArray(x.tests)) { ex = x; break; } } catch { /* not that exercise */ }
  }
  const s = classSummary(r.results, ex);
  const out = csv ? await writeNew(csv, classCsv(r.results, s), 'csv') : null, sim = r.similarity;
  const simOut = csv && sim ? await writeNew(similarityFile(csv), similarityCsv(sim), 'csv') : null;
  return { text: `${classText(s, ex ? localize(ex.title, lang) : r.exercise || '', { lang, ex })}${sim ? similarityText(sim, lang) : ''}${out ? `CSV: ${out}\n` : ''}${simOut ? `CSV: ${simOut}\n` : ''}`, data: { project: name, exercise: r.exercise, summary: s, ...(sim && { similarity: sim }), ...(out && { csv: out }), ...(simOut && { similarity_csv: simOut }) },
    untrusted: 'the results file\'s students\' names and tests' };
}

// the project's drawings of circuits by path, its bench among them (projectProgram's)
async function benchTexts(name) {
  const files = (await P.fileTree(name)).filter(p => /\.circ\.json$/i.test(p) && !/^build\//.test(p));
  return new Map(await Promise.all(files.map(async p => [p, await projectText(name, p, `no file ${p}`)])));
}

/** The ports of the project's top as an exercise states them: [{ name, dir, width }] (the reference's top). */
async function topPorts(name) {
  const v = await elaborateView(name, {});
  const errs = v.diags.filter(d => d.severity === 'error');
  if (errs.length || !v.design?.top) throw toolError(`the top ${v.top} does not compile: ${errs[0] ? `"${errs[0].file}" Line ${errs[0].line}: ${errs[0].message}` : 'no such module'}`);
  return { top: v.top, ports: v.design.top.ports.map(p => ({ name: p.name, dir: p.dir, width: p.sig?.t?.w ?? p.t?.w ?? 1 })) };
}

// a new file of the exchange folder (a CSV, a student's copy): never one that exists, of its kind's extension only
const NEW_FILES = { csv: ['.csv', 'a .csv'], file: ['.json', 'a .json (the student\'s .exercise.json)'] };
async function writeNew(p, text, what) {
  const file = await exchangePath(p, what);
  const [ext, kind] = NEW_FILES[what];
  if (!file.toLowerCase().endsWith(ext)) throw toolError(`${what}: '${p}' is not ${kind}`);
  try { await fsp.writeFile(file, text, { flag: 'wx' }); } catch (e) { throw toolError(e.code === 'EEXIST' ? `'${p}' exists: give another file` : e.message); }
  return file;
}

export const GRADE_TOOLS = [
  {
    name: 'grade', title: 'Grade an exercise',
    description: 'Automatic grading, as `silinx grade` and the Exercise document (Project ▸ Exercise…): run (its tests on the project, or on submissions of the exchange folder: each one\'s verdict and points), check (its problems), ports ("Ports from the Top"), reference ("Reference from the Project"), expected ("Expected from the Reference"), student_copy (no hidden tests nor reference), template (a GitHub Classroom template repository), results (a class\'s results file, as the Results document), new (New Exercise of the top, of a processor board\'s program: "program", its run tests drive and read its pins and serial port, or of a bench: "bench", each entry with its "node" (a device) or "terminal").',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, action: { type: 'string', enum: ACTIONS, description: 'run (default), check, ports, reference, expected, student_copy, template, results or new.' },
      exercise: STR('The exercise: a .exercise.json of the project (default: its only one).'),
      submissions: { type: 'array', items: { type: 'string' }, description: 'run: submissions in the exchange folder (project folders, zips, or folders of them); none: the project itself.' },
      visible: { type: 'boolean', description: 'run: the visible tests only (a student\'s run).' },
      similarity: { type: 'boolean', description: 'run: the submissions compared with each other too: the similar pairs, a hint for the teacher, never a verdict (not with visible).' },
      starter: STR('run, similarity: the project the students started from, in the exchange folder (its lines do not count).'),
      csv: STR('run, results: a new file of the exchange folder for the results as a CSV.'),
      file: STR('student_copy: the new file of the exchange folder it is written to; results: the results file of the exchange folder.'),
      folder: STR('template: the new folder of the exchange folder it is written to.'),
      starter_language: { type: 'string', enum: STARTER_LANGUAGES, description: 'template: the starter project\'s language (default: the project\'s).' },
      test: STR('expected: the vectors test, or a program\'s run test, to fill (its id; default: the only one).'),
      language: { type: 'string', enum: ['en', 'pt'], description: 'The texts\' language (default en).' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },   // (ports: the exercise's top and ports replaced)
    async run({ project: name, action = 'run', exercise, submissions, visible = false, similarity = false, starter, csv, file, test, folder, starter_language: starterLanguage, language: lang = 'en' }) {
      await readProject(name);
      if (!ACTIONS.includes(action)) throw toolError(`action: one of ${ACTIONS.join(', ')}`);
      if (action === 'new') {
        const texts = await benchTexts(name), bench = projectBench(texts);
        if (bench?.error) throw toolError(`no exercise made: ${bench.error}`);
        if (bench) {
          const out = exerciseFileOf('bench', await P.fileTree(name));
          await P.writeFile(name, out, `${JSON.stringify(newBenchExercise(name, bench), null, 2)}\n`);
          return { text: `${out}: a new exercise of the project's bench (${devicesText(bench.devices)}), a first visible test to fill in.`, data: { project: name, exercise: out, bench: { devices: bench.devices.map(n => ({ id: n.id, board: n.board })) } } };
        }
        const pg = projectProgram(texts);
        if (pg?.error) throw toolError(`no exercise made: ${pg.error}`);
        if (pg) {
          const out = exerciseFileOf(pg.node, await P.fileTree(name));
          await P.writeFile(name, out, `${JSON.stringify(newProgramExercise(pg), null, 2)}\n`);
          return { text: `${out}: a new exercise of ${pg.node}'s program (${pg.board}), a first visible test to fill in.`, data: { project: name, exercise: out, program: { board: pg.board, ...(pg.runtime && { runtime: pg.runtime }) } } };
        }
        const tp = await topPorts(name);
        const out = exerciseFileOf(tp.top, await P.fileTree(name));
        await P.writeFile(name, out, `${JSON.stringify(newExercise(tp), null, 2)}\n`);
        return { text: `${out}: a new exercise of ${tp.top}, its ports from the top and a first visible test.`, data: { project: name, exercise: out, top: tp.top, ports: tp.ports } };
      }
      if (action === 'results') return classResults(name, exercise, file, csv, lang);
      const rel = await exerciseFile(name, exercise);
      const full = await projectPath(name, rel);
      const { loadExercise, gradeAll, gradeSubmission, readSubmission, referenceVectorsOf } = await import('./grade.js');
      if (action === 'ports') {
        const ex = await rawExercise(name, rel);
        // (a bench's exercise: its bench the project's, as it is now)
        if (isBench(ex)) {
          const bench = projectBench(await benchTexts(name));
          if (!bench || bench.error) throw toolError(`no bench taken: ${bench?.error ?? NO_BENCH}`);
          await writeJson(name, rel, { ...ex, bench: { ...ex.bench, circuit: bench.circuit } });
          return { text: `${rel}: the bench of the project, ${devicesText(bench.devices)}`, data: { project: name, exercise: rel, bench: { devices: bench.devices.map(n => ({ id: n.id, board: n.board })) } } };
        }
        if (!isModule(ex)) throw toolError(noModule(ex));
        const { top, ports } = await topPorts(name);
        await writeJson(name, rel, { ...ex, top, ports });
        return { text: `${rel}: the top ${top}, ${ports.map(p => `${p.name} (${p.dir}, ${p.width})`).join(', ')}`, data: { project: name, exercise: rel, top, ports } };
      }
      if (action === 'reference') {
        const ex = await rawExercise(name, rel);
        if (!isModule(ex)) throw toolError(noModule(ex));
        const sub = await readSubmission(P.projectDir(name));
        if (sub.error) throw toolError(sub.error);
        if (needsCircuitHdl([...sub.files.keys()])) await loadCircuitHdl();
        const { reference, problems } = projectReference(sub, dirOf(rel));
        if (problems.length) throw toolError(`no reference made: ${problems.join('\n')}`);
        await writeJson(name, rel, { ...ex, reference });
        return { text: `${rel}: the reference, the project's design: ${reference.files.map(f => f.path).join(', ')}`, data: { project: name, exercise: rel, reference: reference.files.map(f => ({ path: f.path, inline: typeof f.text === 'string' })) } };
      }
      if (action === 'expected') return fillExpected(name, rel, test);
      const { exercise: ex, problems } = loadExercise(full);
      if (action === 'check') {
        let raw = null;
        try { raw = JSON.parse(await fsp.readFile(full, 'utf8')); } catch { /* the problems say it */ }
        const all = problems.length ? problems : exerciseProblems(raw, rel);
        return { text: all.length ? all.join('\n') : `${rel}: no problem (${ex.tests.length} test(s), ${ex.tests.filter(t => t.visible).length} visible)`, data: { project: name, exercise: rel, problems: all } };
      }
      if (!ex) throw toolError(problems.join('\n'));
      if (action === 'student_copy') {
        if (!file) throw toolError('file: the new file of the exchange folder for the student\'s copy');
        const copy = visibleCopy(ex);
        const out = await writeNew(file, `${JSON.stringify(copy, null, 2)}\n`, 'file');
        return { text: `${out}: ${ex.id} with its ${copy.tests.length} visible test(s), no hidden test and no reference`, data: { project: name, file: out, tests: copy.tests.map(t => t.id) } };
      }
      if (action === 'template') return writeTemplate(name, rel, ex, folder, starterLanguage);
      let results, sim = null;
      if (starter && !similarity) throw toolError('starter: goes with similarity');
      if (similarity && !submissions?.length) throw toolError('similarity: give the submissions to compare');
      if (submissions?.length) {
        const paths = await Promise.all(submissions.map(s => exchangePath(s, 'submissions')));
        const r = await gradeAll(full, paths, { visible, similar: similarity ? { starter: starter ? await exchangePath(starter, 'starter') : null } : null });
        if (r.problems.length) throw toolError(r.problems.join('\n'));
        results = r.results; sim = r.similarity ?? null;
      } else {
        const sub = await readSubmission(P.projectDir(name));
        const run = { ...ex, tests: ex.tests.filter(t => !visible || t.visible) };
        const vectors = await referenceVectorsOf(run);
        const bad = Object.entries(vectors).flatMap(([id, v]) => (v.problems || []).map(m => `test ${id}: ${m}`));
        if (bad.length) throw toolError(bad.join('\n'));
        const { exerciseUnitNames } = await import('../core/grade-design.js');
        results = [await gradeSubmission(ex, { ...sub, name }, { visible, vectors, exerciseUnits: [...exerciseUnitNames(ex)] })];
      }
      const out = csv ? await writeNew(csv, csvReport(results, ex), 'csv') : null, simOut = csv && sim ? await writeNew(similarityFile(csv), similarityCsv(sim), 'csv') : null;
      const text = [`${localize(ex.title, lang)}${visible ? ` (${wordsOf(lang).visible})` : ''}`, ...results.map(r => textReport(r, { teacher: true, lang, ex })), ...(sim ? [similarityText(sim, lang)] : []), ...(out ? [`CSV: ${out}`] : []), ...(simOut ? [`CSV: ${simOut}`] : [])].join('\n');
      return { text, data: { project: name, exercise: rel, visible, results, ...(sim && { similarity: sim }), ...(out && { csv: out }), ...(simOut && { similarity_csv: simOut }) },
        untrusted: 'the exercise\'s tests and the submissions\' names and results' };
    },
  },
];
