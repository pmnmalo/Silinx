// Usability tests (#5206, phase 5): Try it of the project's own device as a person uses it (the Board Emulator's until
// #8051 phase 6: web/js/try-it.js tryIt, as the toolbar's Try it does; ⏸ Pause and ▶ Run; a switch clicked; a button clicked, or Shift+clicked to keep it pressed and Shift+clicked again to let it go;
// a line typed in the Serial terminal and Enter; BTN0…) and what they read off it: the LEDs lit, the 7-segment
// display's segments, the Serial terminal's text, the VGA monitor's picture and the line under it, the board's time.
// The board's time of what the person did (the cycle an input changed) is read from Try it itself (its state's time:
// what its status line writes), for the reference (lib/board-ref.js) to be given the same inputs.
import { tr } from './hdl-actions.js';
import { tryOwnOnBench, boardArtOf, aimAtPart, clickOnBoard } from '../../ui/try-device.js';

// (Try it on the bench's drawing, #8503: its run's controls and its FPGA's box in its Try it panel, the board drawn on it;
// the System Emulator's view's before)
const DOC = '.doc:not([hidden]) .circuit-editor';
const BAR = `${DOC} .circ-simbar`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The digits a segment pattern ('abcdefg', '1' lit) shows: 0-9, A-F as the examples draw them, ' ' none. */
const GLYPHS = { '0000000': ' ', '1111110': '0', '0110000': '1', '1101101': '2', '1111001': '3', '0110011': '4', '1011011': '5', '1011111': '6',
  '1110000': '7', '1111111': '8', '1111011': '9', '1110111': 'A', '0011111': 'b', '1001110': 'C', '0111101': 'd', '1001111': 'E', '1000111': 'F' };
/** A display's digits ([an<0>… an<3>], displayOf's) as a person reads them, left to right, the points after their
 *  digit: ' 3.97' (a dark digit a space). */
export const displayText = (digits) => [...digits].reverse().map((d) => (d ? `${GLYPHS[d.seg] ?? '?'}${d.dp === '1' ? '.' : ''}` : ' ')).join('');

/** The earliest number a display's digits can show, its point left out ('0.83' read as 83). A digit that changed in the frame
 *  shows the numbers it had blended, each segment at the share of the time it was lit (docs/SPECIFICATION.md, What an FPGA
 *  board shows in a frame): a 3 and a 4 together look a 9 (#10928). Each digit is the least one that has every segment lit
 *  all the time (`all`) and none that was never lit (`any`), so what this gives is never past what the design counts. */
export const earliestNumber = (digits) => Number([...digits].reverse().map((d) => {
  if (!d) return 0;
  const can = Object.entries(GLYPHS).filter(([seg, g]) => /\d/.test(g) && [...seg].every((s, i) => (s === '1' ? d.any[i] === '1' : d.all[i] === '0'))).map(([, g]) => Number(g));
  return can.length ? Math.min(...can) : 0;
}).join(''));

/** `drawn`: the board's drawing's selector (boardArtOf's) when Try it was opened by the test itself, not by open(). */
export function emuActions(page, drawn = null) {
  const view = (fn, ...a) => page.eval(fn, ...a);
  let art = drawn, period = 20;   // (the board's drawing; its clock's period, ns, as the console says it, #8496)
  const now = () => view(() => window.Silinx.active.circuitEditor.sim()?.time ?? -1);
  const a = {
    /** Try it (Tools ▸ Board Emulator's before #8051): on the bench's drawing, in front, the design running on the
     *  compiled engine. */
    async open() {
      art = await boardArtOf(page, await tryOwnOnBench(page));
      if (await view((d) => document.querySelector(`${d} .sysemu-engine`)?.value, BAR) !== 'compiled') throw new Error('Try it is not on its compiled engine');
      const mhz = await view(() => [...document.querySelectorAll('#console-log .ln')].map((l) => /Clock \S+: ([\d.]+) MHz on the board/.exec(l.textContent)?.[1]).filter(Boolean).pop());
      if (mhz) period = 1000 / Number(mhz);
    },
    /** The board's time: its clock cycles (Try it's time over its FPGA's clock's period). */
    cycle: async () => Math.round((await now()) / period),
    /** Whether it runs (its Try it bar's Run / Pause: ⏸ Pause). */
    running: async () => (await view((d) => document.querySelector(`${d} .sysemu-run`).textContent, BAR)) === (await tr(page, ['⏸ Pause']))[0],
    /** ⏸ Pause: the run in flight over, the board's time still (the cycle it stopped at). */
    async pause() {
      const [pauseL] = await tr(page, ['⏸ Pause']);
      await page.click(`${BAR} .sysemu-run`, { text: pauseL });
      let c = -1;
      for (let k = 0; k < 100; k++) {
        await sleep(60);
        const n = await now();
        if (n >= 0 && n === c) break;
        c = n;
      }
      await sleep(100);   // (its last picture drawn)
      return a.cycle();
    },
    /** ▶ Run. */
    async run() {
      const [runL] = await tr(page, ['▶ Run']);
      await page.click(`${BAR} .sysemu-run`, { text: runL });
    },
    /** Run until the board's time is `cycles` on from now, then ⏸ Pause: the cycle it stopped at. */
    async runFor(cycles) {
      const until = ((await a.cycle()) + cycles) * period;
      await a.run();
      await page.waitFor((u) => (window.Silinx.active.circuitEditor.sim()?.time ?? 0) >= u, [until], { what: `the board's time at cycle ${Math.round(until / period)}`, timeout: Math.max(60000, cycles / 50) });
      return a.pause();
    },
    /** A switch (SW`k`) clicked where the board's drawing shows it. */
    switch: (k) => clickOnBoard(page, art, `sw${k}`),
    /** A button (BTN`k`) clicked: pressed and let go (held down until the design saw a real press). */
    button: (k) => clickOnBoard(page, art, `btn${k}`),
    /** A button Shift+clicked: kept pressed, or let go when it was (#8512). */
    async latch(k) { await aimAtPart(page, art, `btn${k}`); await page.click(`${art} [data-part="btn${k}"]`, { modifiers: 8 }); },
    /** The LEDs lit: LD7..LD0, '1' lit. */
    leds: () => view((d) => [7, 6, 5, 4, 3, 2, 1, 0].map((k) => {
      const l = document.querySelector(`${d} [data-part="led${k}"]`);
      return l && (l.matches('.circ-bd-on') || l.querySelector('.circ-bd-on')) ? '1' : '0';
    }).join(''), art),
    /** The display: each digit, an<0>… an<3>, its segments a..g and point lit ('1': more than half bright), null dark. */
    digits: () => view((d) => [0, 1, 2, 3].map((k) => {
      const p = document.querySelector(`${d} [data-part="an${k}"]`), s = p?.tagName.toLowerCase() === 'svg' ? p : p?.querySelector('svg');
      if (!s) return null;
      const lit = (e) => (Number(e.getAttribute('opacity')) > 0.5 ? '1' : '0');
      const paths = [...s.querySelectorAll('path')], seg = paths.map(lit).join(''), dp = lit(s.querySelector('circle'));
      // (the segments lit at all, a dark one drawn at 0.08, and those lit all the time: earliestNumber's)
      const over = (v) => paths.map((e) => (Number(e.getAttribute('opacity')) > v ? '1' : '0')).join('');
      return seg === '0000000' && dp === '0' ? null : { seg, dp, any: over(0.09), all: over(0.99) };
    }), art),
    /** A line typed in the Serial terminal (its FPGA's box's) and Enter. */
    async typeLine(text) {
      await page.click(`${BAR} .emu-serial-in`);
      await page.type(text);
      await page.key('Enter');
    },
    /** The Serial terminal's text. */
    terminal: () => view((d) => document.querySelector(`${d} .emu-serial-out`).textContent, BAR),
    /** The VGA monitor's picture (its FPGA's box's): its rows run-length encoded as lib/board-ref.js vgaFrameOf's (the
     *  colour bits of each pixel, from its colour by the monitor's palette), and the line under it. */
    vga: () => view(async (d) => {
      const { vgaPalette } = await import('/core/vga.js');
      const pal = vgaPalette([3, 3, 2]), idx = new Map([...pal].map((c, i) => [c, i]));
      const cv = document.querySelector(`${d} .emu-vga canvas`);
      const px = new Uint32Array(cv.getContext('2d').getImageData(0, 0, 640, 480).data.buffer);
      const rows = [];
      for (let y = 0; y < 480; y++) {
        const runs = [];
        for (let x = 0; x < 640; x++) {
          const v = idx.get(px[y * 640 + x]) ?? -1;
          if (runs.length && runs.at(-1)[0] === v) runs.at(-1)[1]++;
          else runs.push([v, 1]);
        }
        rows.push(runs.map(([v, n]) => `${v}x${n}`).join(','));
      }
      return { rows, stat: document.querySelector(`${d} .emu-vga-stat`).textContent };
    }, BAR),
    /** The buttons drawn pressed and the switches drawn up (on), by their parts' names, as a person sees them. */
    held: () => view((d) => [...document.querySelectorAll(`${d} :is([data-input="bd-btn"], [data-input="bd-sw"])`)].filter((g) => {
      if (g.dataset.input === 'bd-btn') return !!g.querySelector('.circ-bd-pressed');
      const sw = g.querySelector('.circ-bd-sw'), knob = g.querySelector('.circ-bd-sw-knob');
      return +knob.getAttribute('y') < +sw.getAttribute('y') + +sw.getAttribute('height') / 2;
    }).map((g) => g.dataset.part), art),
    /** The board's drawing's selector (boardArtOf's), once open. */
    art: () => art,
  };
  return a;
}
