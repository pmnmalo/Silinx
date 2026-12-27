// Usability tests (#9253, area B): a processor board's project as a person works on it (docs/user/en/processor-boards.md):
// its program edited in the code editor (a text replaced: the cursor put after it, Backspace, the new text typed), its
// device's row's Build (the Processes panel), its row's Try it, and its bench's shield read and used while it runs: the
// LCD 16x2's two rows (LCD1), the LEDs LD7..LD0, the switches SW0..SW3 clicked; and the reference the blinky examples'
// program is (their every family's the same: a knight rider, the steps counted, the binary counter, SW0 reset, SW2 pause,
// SW3 inverted).
import { tr } from './hdl-actions.js';
import { same } from './project-session.js';
import { AVR_GCC } from '../../../core/avr-gcc-pin.js';
import { MSP430_GCC } from '../../../core/msp430-gcc-pin.js';
import { avrGccDir, avrGccPresent } from '../../../server/avr-gcc.js';
import { msp430GccDir, msp430GccPresent } from '../../../server/msp430-gcc.js';

const ED = '.doc:not([hidden]) .circuit-editor';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const count = (page) => page.eval(() => document.querySelectorAll('#console-log .ln').length);
const linesFrom = (page, n) => page.eval((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).map((l) => l.textContent).filter((t) => t.trim()), n);

/** The compilers a Build downloads the first time on a computer: the two lines it says then, after its header. */
const COMPILERS = [['avr-gcc', AVR_GCC, avrGccPresent, avrGccDir, "Arduino's compiler for the sketches"],
  ['msp430-gcc', MSP430_GCC, msp430GccPresent, msp430GccDir, "TI's compiler for the LaunchPads' C programs"]].map(([tool, pin, present, dir, what]) => ({
  present, lines: () => [`${tool}: downloading ${pin.package} ${pin.version} (about ${pin.mb} MB, once: ${what}) from npm's registry…`, `${tool}: ${pin.package} ${pin.version} kept in ${dir()}.`],
}));

/** The emulation slowed down to keep up (core/emulation-load.js slowWarning): this computer's speed, not the program's
 *  (test/ui/bench-firmware-trust.test.js's SLOW); its console's line and its Warnings tab's, in English and Portuguese. */
export const SLOW = /^(WARNING|AVISO)(:Silinx - |: )(Try it|Experimentar): [\w$]+: (the emulation runs at [\d.]+× real time \(\d+ devices?\), slowed down to keep up|a emulação corre a [\d.]+× o tempo real \(\d+ dispositivos?\), abrandada para acompanhar)/;

/** Try it paused on a processor's board: the time, where its program stopped (a source's line, or its PC between two) and its call stack (any: the moment's), in
 *  English or Portuguese. */
const BENCH = '(Try it: [\\w$]+|Experimentar: [\\w$]+)';   // (the bench's, or a device's own Try it's, #10766)
export const PAUSED = [new RegExp(`^${BENCH}: (paused at|em pausa a) [\\d.]+ m?s\\.$`), new RegExp(`^${BENCH}: (\\S+) (stopped at|parado em) (\\S+:\\d+|PC 0x[0-9a-f]+), (at|aos) [\\d.]+ m?s\\.$`),
  new RegExp(`^${BENCH}: (Call stack|Pilha de chamadas): .+\\.$`)];

/** The blinky examples' program (examples/blinky-*): the knight's LED after `n` steps (0 to 7, to and fro). */
export const knightAt = (n) => { const m = n % 14; return m <= 7 ? m : 14 - m; };
/** Its LEDs, LD7..LD0 ('1' lit), after `n` steps: the knight's, or (SW1) the steps in binary; SW3 inverts them. */
export function blinkyLeds(n, { binary = false, inverted = false } = {}) {
  const v = (binary ? n & 0xff : 1 << knightAt(n)) ^ (inverted ? 0xff : 0);
  return v.toString(2).padStart(8, '0');
}
/** Its LCD's rows: the mode, then the steps and the speed. */
export const blinkyLcd = (n, { title = 'Knight rider', binary = false, speed = 5 } = {}) => [binary ? 'Binary counter' : title, `Steps ${String(n).padStart(4, '0')}  sp ${speed}`];

/** A processor project's actions on `page` (`a`: lib/bench-project.js's). */
export function mcuActions(page, a) {
  const r = {
    /** `file` opened in the code editor (its row's double-click in the Design pane), `old` replaced by `neu` as a
     *  person types it: the cursor after it, Backspace over it, the new text typed. */
    async replace(file, old, neu) {
      await page.eval((p) => window.SilinxApp.openFile(p), file);
      await page.waitFor((p) => window.Silinx.active?.id === `file:${p}` && window.Silinx.active.editor?.view, [file], { what: `${file} in its editor` });
      const at = await page.eval((o) => {
        const e = window.Silinx.active.editor, text = e.getValue(), k = text.indexOf(o);
        if (k < 0 || text.indexOf(o, k + 1) >= 0) return null;
        const before = text.slice(0, k + o.length).split('\n');
        return { line: before.length - 1, ch: before.at(-1).length };
      }, old);
      if (!at) throw new Error(`'${old}' not once in ${file}`);
      await page.eval((c) => { const e = window.Silinx.active.editor; e.focus(); e.setCursor(c); }, at);
      for (let k = 0; k < old.length; k++) await page.key('Backspace');
      for (const ch of neu) await page.type(ch);
      await page.waitFor((o, n) => { const t = window.Silinx.active.editor.getValue(); return t.includes(n) && !t.includes(o); }, [old, neu], { what: 'the text typed' });
    },
    /** `file` opened in the code editor, `text` typed after `after` (the cursor put there): brackets typed as a person
     *  types them, the editor closing each one opened and stepping over it when it is typed. */
    async typeAfter(file, after, text) {
      await page.eval((p) => window.SilinxApp.openFile(p), file);
      await page.waitFor((p) => window.Silinx.active?.id === `file:${p}` && window.Silinx.active.editor?.view, [file], { what: `${file} in its editor` });
      const at = await page.eval((o) => {
        const e = window.Silinx.active.editor, t = e.getValue(), k = t.indexOf(o);
        if (k < 0 || t.indexOf(o, k + 1) >= 0) return null;
        const before = t.slice(0, k + o.length).split('\n');
        return { line: before.length - 1, ch: before.at(-1).length };
      }, after);
      if (!at) throw new Error(`'${after}' not once in ${file}`);
      await page.eval((c) => { const e = window.Silinx.active.editor; e.focus(); e.setCursor(c); }, at);
      for (const ch of text) await page.type(ch);
      await page.waitFor((x) => window.Silinx.active.editor.getValue().includes(x), [after + text], { what: 'the text typed' });
    },
    /** The code editor's text (the document in front's). */
    text: () => page.eval(() => window.Silinx.active?.editor?.getValue() ?? null),
    /** Settings ▸ Device Languages…: each kind's language chosen (`kinds`: { python, c, fpga }), OK. */
    async deviceLanguages(kinds) {
      const [itemL, okL] = await tr(page, ['Device Languages…', 'OK']);
      await page.click('#settings-btn');
      await page.waitFor(() => !!document.querySelector('body > .menu-popup .mi'), [], { what: 'the Settings menu' });
      await page.click('body > .menu-popup .mi', { text: itemL });
      await page.waitFor(() => !!document.querySelector('.device-languages-dialog select[data-kind=c]'), [], { what: 'Device Languages' });
      for (const [k, v] of Object.entries(kinds)) await page.fill(`.device-languages-dialog select[data-kind=${k}]`, v);
      await page.dialogButton(okL);
      await page.waitNoDialog();
    },
    /** A part's button held (the pointer down on its cap) or let go, in Try it. */
    async hold(id, down) {
      const b = await page.eval((ed, i) => { const r = document.querySelector(`${ed} [data-id=${i}] .circ-btn-cap`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ED, id);
      await page.mouse('mouseMoved', b.x, b.y);
      await page.mouse(down ? 'mousePressed' : 'mouseReleased', b.x, b.y);
    },
    /** Whether the LED `id` of the bench is lit. */
    lit: (id) => page.eval((ed, i) => !!document.querySelector(`${ed} [data-id=${i}] .circ-led.lit`), ED, id),
    /** The device's row's Build (its Processes): the console's lines it wrote, once it ended. */
    async build(device) {
      const [buildL, ok, failed] = await tr(page, ['Build', `Process "Build (${device})" completed successfully`, `Process "Build (${device})" failed`]);
      await page.leftTab('design');
      await page.treeRow('#hier', device, { exact: true });
      const n = await count(page), absent = COMPILERS.filter((c) => !c.present());
      await page.treeRow('#procs', buildL, { exact: true, dbl: true });
      await page.waitFor((k, e) => [...document.querySelectorAll('#console-log .ln')].slice(k).some((x) => e.some((l) => x.textContent.startsWith(l))), [n, [ok, failed]], { what: 'its Build done', timeout: 300000 });
      const lines = await linesFrom(page, n);
      // (its compiler downloaded by this Build, a computer's first: its two lines exactly, then the Build's as any other's)
      for (const c of absent.filter((x) => x.present())) same(lines.splice(1, 2), await tr(page, c.lines()), 'the compiler\'s download');
      return lines;
    },
    /** The device's row's Try it: the bench running (its time on). */
    async tryIt(device) {
      await a.rowMenu(device, 'Try it');
      await page.waitFor(() => window.Silinx.active?.circuitEditor?.simulating?.() && window.Silinx.active.circuitEditor.sim()?.time > 0, [], { what: 'its Try it running', timeout: 180000 });
    },
    /** Try it ended (its bar's ✕). */
    async stopTry() {
      await page.click(`${ED} .circ-simbar .try-close`);
      await page.waitFor(() => !window.Silinx.active?.circuitEditor?.simulating?.(), [], { what: 'Try it ended' });
    },
    /** The shield's LCD's rows (LCD1: its characters by their row and column, a blank where none; trailing blanks cut). */
    lcd: () => page.eval((ed) => {
      const rows = [[], []];
      for (const c of document.querySelectorAll(`${ed} [data-id=LCD1] .circ-lcd-char`)) rows[+c.dataset.row][+c.dataset.col] = c.textContent;
      return rows.map((r) => Array.from({ length: 16 }, (_, k) => r[k] ?? ' ').join('').trimEnd());
    }, ED),
    /** The shield's LEDs LD7..LD0 as they are drawn ('1' lit: its body `lit`). */
    leds: () => page.eval((ed) => [7, 6, 5, 4, 3, 2, 1, 0].map((k) => (document.querySelector(`${ed} [data-id=LD${k}] .circ-led.lit`) ? '1' : '0')).join(''), ED),
    /** The switch SWk clicked where it is drawn, until it shows `on`. */
    async switch(k, on) {
      const at = await page.eval((ed, i) => { const b = document.querySelector(`${ed} [data-id=SW${i}] .circ-sw-body`).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, ED, k);
      await page.click(at);
      await page.waitFor((ed, i, v) => document.querySelector(`${ed} [data-id=SW${i}] .circ-sw-knob`).classList.contains('on') === v, [ED, k, on], { what: `SW${k} ${on ? 'on' : 'off'}` });
    },
    /** Until the shield shows the same for `ms` (the program paused by SW2, its last LCD write done): its LCD and LEDs. */
    async still(ms = 1200, timeout = 30000) {
      let last = null, since = Date.now();
      for (const t0 = Date.now(); Date.now() - since < ms; await sleep(150)) {
        if (Date.now() - t0 > timeout) throw new Error(`the shield never still: ${JSON.stringify(last)}`);
        const now = { lcd: await r.lcd(), leds: await r.leds() };
        if (JSON.stringify(now) !== JSON.stringify(last)) { last = now; since = Date.now(); }
      }
      return last;
    },
    /** Until the program has counted `n` steps: the LCD's second row's count (`leds`: with no LCD, the knight's LED at
     *  LD`n` or past it, its 1 << pos). */
    async untilSteps(n, leds = false, timeout = 60000) {
      for (const t0 = Date.now(); ; await sleep(200)) {
        if (leds ? parseInt(await r.leds(), 2) >= 1 << n : Number(/Steps (\d{4})/.exec((await r.lcd())[1] ?? '')?.[1] ?? -1) >= n) return;
        if (Date.now() - t0 > timeout) throw new Error(`the program's ${n} steps not counted: ${JSON.stringify({ lcd: await r.lcd(), leds: await r.leds() })}`);
      }
    },
    /** A board's own LCD and LEDs (the Explorer 16/32's: no shield), as its run shows them on its drawing: the LCD's rows
     *  (trailing blanks cut), the LEDs `names` ('1' lit, the first the highest: D10..D3). */
    board: (part, names) => page.eval((p, ns) => {
      const b = window.Silinx.active.circuitEditor.sim().boards()[p];
      return { lcd: (b?.lcd ?? []).map((r) => r.trimEnd()), leds: ns.map((n) => (b?.leds?.[n] ? '1' : '0')).join('') };
    }, part, names),
    /** Try it's ⏸ Pause or ▶ Run (its bar's button). */
    async tryButton(label) { const [l] = await tr(page, [label]); await page.click(`${ED} .circ-simbar .sysemu-run`, { text: l }); await sleep(400); },
    /** Until the LCD's first row is `text`. */
    untilTitle: (text, timeout = 60000) => page.waitFor((ed, t) => {
      const cs = [...document.querySelectorAll(`${ed} [data-id=LCD1] .circ-lcd-char[data-row="0"]`)].sort((x, y) => x.dataset.col - y.dataset.col);
      const row = []; for (const c of cs) row[+c.dataset.col] = c.textContent;
      return Array.from({ length: 16 }, (_, k) => row[k] ?? ' ').join('').trimEnd() === t;
    }, [ED, text], { what: `'${text}' on the LCD`, timeout }),
  };
  return r;
}
