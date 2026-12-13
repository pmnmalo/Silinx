// A drawing opened with its Try it on (#2869, #4119; out of web/js/link-open.js for the bench's node Try it, #6651): a
// schematic or a circuit opened, its live simulation started; a state diagram or a Petri net opened, its Simulate panel
// shown; an ASM chart's simulation, once its editor has one (`note(path)` says so when it has not). Used by a link's
// view=try and by a bench node's Try it (web/js/device-try-ui.js).
import { app } from './app.js';

/** The drawing `path` opened, its Try it started. */
export async function openTryDrawing(path, note = () => {}) {
  if (/\.fsm\.json$/i.test(path)) { await app.openFsm(path); return app.findDoc(`fsm:${path}`)?.fsmEditor?.showPanel('sim'); }
  if (/\.pn\.json$/i.test(path)) { await app.openPetri(path); return app.findDoc(`pn:${path}`)?.petriEditor?.showPanel('sim'); }
  // a circuit's Try it (#4119): its live simulation started, as its toolbar's Try it does
  if (/\.circ\.json$/i.test(path)) {
    await (await import('./drawings.js')).openCircuit(path);
    const ed = app.findDoc(`circ:${path}`)?.circuitEditor;
    return ed && !ed.simulating() ? ed.toggleSim() : undefined;
  }
  // an ASM chart's simulation (#2881): its editor's, once it has one; until then the chart, said
  if (/\.asm\.json$/i.test(path)) {
    await app.openAsm(path);
    const ed = app.findDoc(`asm:${path}`)?.asmEditor;
    if (typeof ed?.showPanel === 'function') return ed.showPanel('sim');
    return note(path);
  }
  await app.openSch(path);
  await app.findDoc(`sch:${path}`)?.schEditor?.simulate();
}
