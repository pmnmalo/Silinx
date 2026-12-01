// A processor's assembly program's breakpoints in the code editor (#6565, #6541's phase 2d; an Arduino sketch's .ino, .c
// and .cpp too, #6618: web/js/c-source.js debuggable): a gutter left of the line
// numbers, a click there sets or clears the line's (a red dot); kept in the project's Simulation Properties (silinx.json's
// system.simulate.breakpoints, [{ file, line }]: core/system-alone.js), where Simulate Node and Simulate System read them
// when their run is made (core/system-breaks.js). Loaded by the editor of such a file (web/js/editor.js), on first use.
import { gutter, GutterMarker } from '@codemirror/view';
import { StateEffect } from '@codemirror/state';
import { S } from './app.js';
import { t } from './i18n.js';
import { logError } from './console.js';
import { saveProjectJson } from './design.js';
import { shownSystem } from './design-system.js';
import { simulateSettingsOf, withSimulateSettings } from '/core/system-alone.js';

const redraw = StateEffect.define();

class Dot extends GutterMarker {
  toDOM() { const e = document.createElement('span'); e.className = 'cm-bp-dot'; e.title = t('Breakpoint (a click clears it)'); return e; }
}
const DOT = new Dot();

// the file `path`'s breakpoints' lines (the project's Simulation Properties')
function breakpointLines(path) {
  const sys = shownSystem()?.system ?? { nodes: [] };
  return simulateSettingsOf(S.project, sys).breakpoints.filter(b => b.file === path).map(b => b.line);
}

// the line `line` of `path` given a breakpoint, or its taken away; the project saved
async function toggleBreakpoint(path, line) {
  const sys = shownSystem()?.system ?? { nodes: [] };
  const now = simulateSettingsOf(S.project, sys).breakpoints;
  const has = now.some(b => b.file === path && b.line === line);
  const pj = withSimulateSettings(S.project, sys, { breakpoints: has ? now.filter(b => !(b.file === path && b.line === line)) : [...now, { file: path, line }] });
  if (pj.error) { logError(`Breakpoint: ${pj.error}`); return; }
  S.project = pj;
  await saveProjectJson();
}

/** The editor's gutter of the file `path`'s breakpoints. */
export function breakpointGutter(path) {
  return gutter({
    class: 'cm-bp-gutter',
    lineMarker: (view, block) => (breakpointLines(path).includes(view.state.doc.lineAt(block.from).number) ? DOT : null),
    lineMarkerChange: u => u.transactions.some(tr => tr.effects.some(e => e.is(redraw))),
    initialSpacer: () => DOT,
    domEventHandlers: {
      mousedown(view, block) {
        toggleBreakpoint(path, view.state.doc.lineAt(block.from).number).then(() => view.dispatch({ effects: redraw.of(null) }));
        return true;
      },
    },
  });
}
