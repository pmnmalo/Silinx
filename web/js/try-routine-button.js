// The code editor's Try it button of a processor's assembly program (#6577), sketch (#6592) or MicroPython file (#6603: web/js/try-routine-ui.js its panel, loaded on
// its first click). Loaded with the editor (web/js/editor.js): it imports nothing of the application's (app.js), so the
// editor's module stays one a test imports alone.
import { h } from './ui.js';

/** The Try it button of the editor document `d` (its element `el`, its file `path`, a processor's), its panel opened or
 *  closed; none but for an assembly program, a sketch's C or C++ or a MicroPython file (not a .S, a GNU assembler's
 *  preprocessed file: an Arduino's is avr-gcc's, which Silinx's assemblers do not read, #6769). */
export const tryButton = (d, el, path) => (!/\.(asm|s|ino|c|cpp|py)$/i.test(path) || /\.S$/.test(path) ? null : h('button', { class: 'btn try-routine-btn', style: { minWidth: '0' }, title: 'Try it: call a routine or a function of this program, see what it did',
  onclick: e => { const b = e.currentTarget; import('./try-routine-ui.js').then(m => m.toggleTryRoutine(d, el, path, b)); } }, 'Try it'));
