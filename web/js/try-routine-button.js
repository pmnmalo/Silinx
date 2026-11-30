// The code editor's Try it button of a processor's assembly program (#6577: web/js/try-routine-ui.js its panel, loaded on
// its first click). Loaded with the editor (web/js/editor.js): it imports nothing of the application's (app.js), so the
// editor's module stays one a test imports alone.
import { h } from './ui.js';

/** The Try it button of the editor document `d` (its element `el`, its file `path`): its panel opened or closed. */
export const tryButton = (d, el, path) => h('button', { class: 'btn try-routine-btn', style: { minWidth: '0' }, title: 'Try it: call a routine of this program with its input registers, see what it did',
  onclick: e => { const b = e.currentTarget; import('./try-routine-ui.js').then(m => m.toggleTryRoutine(d, el, path, b)); } }, 'Try it');
