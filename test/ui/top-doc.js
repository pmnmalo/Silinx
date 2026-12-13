// Test helper (not a test file): a project's top drawing written as New Source writes a new one (the Top-Level Source
// Type that New Project offered is gone, #5786: a project starts empty, its top added as any module). A schematic or a
// state diagram named 'top' of a Circuit project's bench, which has no HDL file (#8219), written through the server's API,
// then the top set.
//   await addTopDrawing(env, page, 'Drawn', 'sch');   // src/top.sch.json; the project's top 'top'
import { newDoc } from '../../core/schdoc.js';
import { newFsm } from '../../core/fsm.js';

/** Once the page's openings and closings of projects are done (#7074: the wizard's, which a test does not await). */
export const projectSettled = page => page.eval(async () => { await (await import('/js/project.js')).projectSettled(); });

/** The top drawing of the type `type` (sch, fsm) written into the project `name` and made its top, once the page's
 *  opening of it is done (#7074: its drawings' check would see the drawing and its HDL file before the project lists it,
 *  "Not made: its module was removed from the project"). */
export async function addTopDrawing(env, page, name, type, lang = 'vhdl') {
  await projectSettled(page);
  const file = `src/top.${type}.json`;
  const doc = type === 'sch' ? newDoc('top', lang) : newFsm('top', lang);
  const api = env.server.api, enc = encodeURIComponent;
  await api('PUT', `/api/projects/${enc(name)}/file?path=${enc(file)}`, JSON.stringify(doc, null, type === 'sch' ? 1 : 2));
  const pj = await api('GET', `/api/projects/${enc(name)}`);
  delete pj.fileTree;
  pj.top = 'top';
  await api('PUT', `/api/projects/${enc(name)}`, pj);
  return file;
}
