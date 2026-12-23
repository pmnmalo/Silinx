// The Teaching page's class tools (#10119, web/js/teaching-page.js): Export Student Copy, Classroom Template… and Class
// Results… of the project's exercise, by the functions of the exercise document's ⋮ menu (web/js/exercise-view.js). The
// exercise is the project's one, or the one picked from the list; with none, Exercise…'s dialog, which makes one.
import { h, dialog } from './ui.js';
import { S } from './app.js';
import { api } from './api.js';
import { uiLog } from './console.js';
import { saveAll } from './processes.js';
import { isExerciseFile } from '/core/grade-format.js';

const exerciseFiles = async name => ((await api.project(name)).fileTree || []).filter(isExerciseFile).sort();

/** The exercise file of the project `name` to use: its one, the one picked, or null (none: Exercise…'s dialog shown). */
async function pickExercise(name, title) {
  const all = await exerciseFiles(name);
  if (S.project?.name !== name) return null;
  if (!all.length) { await (await import('./exercise-view.js')).exerciseDialog(); return null; }
  if (all.length === 1) return all[0];
  let close;
  const body = h('div', { class: 'ex-list' }, ...all.map(p => h('button', { type: 'button', class: 'ex-pick', 'data-file': p, 'data-no-i18n': '', onclick: () => close(p) }, p)));
  return dialog({ title, body, width: 460, onOpen: d => { close = d.close; }, buttons: [{ label: 'Cancel', value: null }] });
}

/** The exercise `path` as saved: its JSON, or null, said in the console. */
async function readJson(name, path) {
  let text;
  try { text = await api.readFile(name, path); } catch (e) { uiLog(`ERROR: ${path} cannot be read: ${e.message}`, 'err'); return null; }
  try { return JSON.parse(text); } catch (e) { uiLog(`ERROR: ${path} is not JSON (${e.message}): open it as a text file.`, 'err'); return null; }
}

/** A command of an exercise's package (web/js/exercise-package.js) on the project's exercise, its open document saved first. */
async function onExercise(title, command) {
  const name = S.project?.name;
  if (!name) return;
  const path = await pickExercise(name, title);
  if (!path || !await saveAll()) return;
  const ex = await readJson(name, path);
  if (!ex || S.project?.name !== name) return;   // (another project opened meanwhile, #4764)
  await command(await import('./exercise-package.js'), { name, path, exercise: () => ex });
}

export const studentCopy = () => onExercise('Export Student Copy', (m, pack) => m.exportStudentCopy(pack));
export const classroomTemplate = () => onExercise('Classroom Template', (m, pack) => m.classroomTemplateDialog(pack));

/** Class Results…: with the project's exercise when it has one alone (its tests' titles and points), as its document's. */
export async function classResults() {
  const name = S.project?.name;
  if (!name) return;
  const all = await exerciseFiles(name);
  const ex = all.length === 1 ? await readJson(name, all[0]) : null;
  if (S.project?.name === name) await (await import('./grade-results-view.js')).classResultsDialog(ex || undefined);
}
