// The code editor's Try it button of a processor's assembly program (#6577), sketch (#6592) or MicroPython file (#6603: web/js/try-routine-ui.js its panel, loaded on
// its first click). Loaded with the editor (web/js/editor.js): it imports nothing of the application's (app.js), so the
// editor's module stays one a test imports alone.
import { h } from './ui.js';

/** The Try it button of the editor document `d` (its element `el`, its file `path`, a processor's: `cpu`, core/cpu-c.js
 *  cpuOfSources'), its panel opened or closed; none but for an assembly program, a sketch's C or C++ or a MicroPython file
 *  (a .S, a GNU assembler's preprocessed file, an MSP430's, an STM32's, an Arduino Uno R4's and a PIC32's alone: its GCC or clang builds it, #7432, #12186,
 *  #7288; of a Raspberry Pi Pico's program its C alone, not its assembly yet, #9231, an ESP32-C3's the same, #9232; an Arduino's is avr-gcc's, which Silinx's assemblers do not read, #6769). */
export const tryButton = (d, el, path, cpu) => (!/\.(asm|s|ino|c|cpp|py)$/i.test(path) || ((cpu === 'rp2040' || cpu === 'esp32c3') && !/\.(c|py)$/i.test(path)) || (/\.S$/.test(path) && !['msp430', 'stm32', 'ra4m1', 'pic32'].includes(cpu)) ? null : h('button', { class: 'btn try-routine-btn', style: { minWidth: '0' }, title: 'Try it: call a routine or a function of this program, see what it did',
  onclick: e => { const b = e.currentTarget; import('./try-routine-ui.js').then(m => m.toggleTryRoutine(d, el, path, b)); } }, 'Try it'));

/** The Try it button of an HDL source's editor (#9243; `line()`: its cursor's line): its module's RTL schematic opened with
 *  Try it on (web/js/try-hdl.js, loaded on its first click). */
export const tryHdlButton = (path, line) => h('button', { class: 'btn try-hdl-btn', style: { minWidth: '0' }, title: 'Try it: open the RTL schematic of the module at the cursor and try it, its inputs set by hand',
  onclick: () => import('./try-hdl.js').then(m => m.tryHdl(path, line())) }, 'Try it');
