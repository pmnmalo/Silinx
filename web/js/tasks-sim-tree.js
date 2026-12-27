// The Simulation hierarchy's commands in the Tasks interface (#1385), as Design's: New Test Bench… and Import Test
// Bench… (#1501) above it (nothing under it); a test bench's right-click menu, and the hierarchy's empty space's. Simulate's side
// panel (web/js/tasks-sim-panel.js) and SSim's tree (web/js/viewers.js) have them.

import { newBench, simulate } from './tasks-sim.js';
import { removeItems } from './ui.js';   // (its one Remove, #7625; ui.js's, Node loads it, #7451)

const wizards = () => import('./wizards.js');
/** Import Test Bench…: Import Source…, its association Simulation only (#1501). */
const addCopy = () => wizards().then(w => w.addSourceDialog({ role: 'sim', title: 'Import Test Bench' }));
const check = (mod, device) => mod && import('./processes.js').then(p => p.checkSyntax(mod, true, { device }));

/** A test bench's menu: { label, action } and '-'. `own` { file, device }: the one simulated, its place another having one of its
 *  name (web/js/viewers.js, #11301). */
export function benchItems(app, name, own = null) {
  const info = () => app.S.modules.find(m => m.name === name);
  const file = () => own?.file ?? info()?.file, device = own?.device ?? null;
  return [
    // (what a click on its row does, named, #9164: the test bench made the simulation's top, then Simulate Behavioral Model)
    { label: 'Simulate', action: () => app.setTop(name, true).then(() => (device == null ? simulate(app) : app.runSimulation(name, undefined, { device }))) },
    { label: 'Open', action: () => { const i = info(); if (i) app.openFile(file(), device == null ? i.line : undefined); } },
    { label: 'Rename…', action: () => import('./rename.js').then(r => r.renameDialog(file(), name)) },
    { label: 'Check Syntax', action: () => check(name, device) },
    // (no Share Module… since #5897, as the Design pane's: Share Project… chooses the test bench in its window, #2883)
    '-',
    { label: 'New Test Bench…', action: () => newBench(app) },
    { label: 'Import Test Bench…', action: addCopy },
    ...removeItems((how) => import('./design.js').then(d => d.removeModule(file(), how))),   // (as the Design pane's, #5897, #5992)
    '-', { label: 'Source Properties…', action: () => wizards().then(w => w.sourceProperties(file())) },
    simPropsItem,
    '-', ...planItems,
    // (the bench judged by the bugs it catches, #8707: web/js/mutation-run.js, loaded when chosen)
    { label: 'Mutation Check…', action: () => import('./mutation-run.js').then(m => m.mutationDialog(name)) },
  ].filter(Boolean);
}
/** The hierarchy's empty space's menu. */
export function treeItems(app) {
  return [
    { label: 'New Test Bench…', action: () => newBench(app) },
    { label: 'Import Test Bench…', action: addCopy },
    '-', simPropsItem,
    '-', ...planItems,
  ].filter(Boolean);
}
// (Simulate's run's seed, #8695: web/js/sim-properties.js, loaded when chosen)
const simPropsItem = { label: 'Simulation Properties…', action: () => import('./sim-properties.js').then(m => m.simProperties()) };
// (the verification plan and its regression, #8704: web/js/verification-plan-ui.js, web/js/regression-run.js, loaded when chosen)
const planItems = [
  { label: 'Verification Plan…', action: () => import('./verification-plan-ui.js').then(m => m.verificationPlan()) },
  { label: 'Run Regression', action: () => import('./regression-run.js').then(m => m.regressionProcess()) },
];
/** The app's menu items in SSim's (its separators { sep: true }). */
export const asSsim = items => items.map(x => (x === '-' ? { sep: true } : x));
