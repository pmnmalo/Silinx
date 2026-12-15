// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The boards' look (#8051 phase 6b: out of the Board Emulator, web/js/emulator.js): the style of the bench's Try it
// panel's boxes (an FPGA's Watch, oscilloscope, XADC, VGA monitor and serial terminal), of a board drawing's art and its
// ports' names, and its 7-segment digit, each segment's brightness. (The Board Emulator's DOM boards, their layouts and
// their parts' style, gone with #8540.)
import { adoptStyle } from './adopt-style.js';

const SVG = (tag, attrs = {}) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

let styled = false;
/** The style of the Try it panel's boxes and of a board drawing's art (web/js/bench-emu-view.js mountSystemEmulator's). */
export function injectStyle() {
  if (styled) return;
  styled = true;
  // (constructed sheets, not <style> elements: the page's policy, #6926)
  adoptStyle(`
.emu-box { background: var(--panel, #fff); border: 1px solid var(--border, #aaa); border-radius: 4px; padding: 8px; }
.emu-box h4 { margin: 0 0 6px; font-size: 12px; }
.emu-box table { border-collapse: collapse; width: 100%; font-family: var(--mono, monospace); table-layout: fixed; font-variant-numeric: tabular-nums; }
.emu-box td { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.emu-box td { padding: 2px 4px; border-bottom: 1px solid var(--frame-lighter); }
/* the Watch (#6812): a name wrapped rather than cut, its value's column, its row's CH1 / CH2 and ✕ */
.emu-watch td.emu-watch-name, .emu-watch td.emu-watch-val { white-space: normal; overflow-wrap: anywhere; }
.emu-watch td.emu-watch-val { text-align: right; }
.emu-watch .emu-watch-val-col { width: 34%; } .emu-watch .emu-watch-keys-col { width: 72px; }
.emu-watch td.emu-watch-keys { text-align: right; }
.emu-watch .emu-watch-ch { font: 10px var(--mono, monospace); padding: 0 3px; margin-right: 2px; border: 1px solid var(--border, #aaa); border-radius: 3px; background: none; color: inherit; cursor: pointer; }
.emu-watch .emu-watch-ch1 { border-color: #c9a400; } .emu-watch .emu-watch-ch2 { border-color: #17a5c8; }
.emu-pcb-art { position: absolute; left: 0; top: 0; }
.bd-pin-port { font: 9px var(--mono, monospace); fill: #ffcf66; stroke: #1c1c1c; stroke-width: 2.4px; stroke-linejoin: round; paint-order: stroke; }
/* the VGA monitor (#420) */
.emu-vga { flex: none; }
.emu-vga-frame { position: relative; width: 480px; max-width: 100%; aspect-ratio: 4 / 3; background: #000; border: 6px solid #2b2b2b; border-radius: 6px; }
.emu-vga-frame canvas { display: block; width: 100%; height: 100%; }
.emu-vga-nosig { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; padding: 12px; color: #c8c8c8; font-size: 14px; }
.emu-vga-nosig[hidden] { display: none; }   /* (its display: flex would show it hidden too, #453) */
.emu-vga-stat { margin-top: 4px; font-family: var(--mono, monospace); color: var(--grey-3); }
/* the serial terminal (#2536) */
.emu-serial { flex: none; width: 380px; max-width: 100%; }
.emu-serial-out { height: 180px; margin: 4px 0; padding: 4px 6px; overflow: auto; background: #111; color: #c8f0c8; font: 12px var(--mono, monospace); white-space: pre-wrap; overflow-wrap: anywhere; border-radius: 3px; }
.emu-serial-bar { display: flex; gap: 6px; align-items: center; }
.emu-serial-in { flex: 1; min-width: 0; font-family: var(--mono, monospace); }
`);
}

// 7-segment digit (a..g + dp), brightness per segment
const SEG_PATHS = [
  'M8,4 L32,4 L28,9 L12,9 Z',        // a
  'M33,6 L33,30 L28,26 L28,10 Z',     // b
  'M33,34 L33,58 L28,54 L28,38 Z',    // c
  'M8,60 L32,60 L28,55 L12,55 Z',     // d
  'M7,34 L7,58 L12,54 L12,38 Z',      // e
  'M7,6 L7,30 L12,26 L12,10 Z',       // f
  'M9,32 L13,28 L27,28 L31,32 L27,36 L13,36 Z', // g
];
export function makeDigit() {
  const s = SVG('svg', { viewBox: '0 0 44 64', width: 36, height: 54 });
  const segs = SEG_PATHS.map((d) => { const p = SVG('path', { d, fill: '#ff2a1a', opacity: 0.08 }); s.append(p); return p; });
  const dp = SVG('circle', { cx: 39, cy: 58, r: 3.2, fill: '#ff2a1a', opacity: 0.08 });
  s.append(dp);
  // (its segments written only when what it shows changed, #719)
  let shown = '';
  return { el: s, set(d) {
    const key = d ? `${d.seg.map((x) => Math.round(100 * x)).join()},${Math.round(100 * d.dp)}` : '';
    if (key === shown) return;
    shown = key;
    segs.forEach((p, j) => p.setAttribute('opacity', d ? 0.08 + 0.92 * d.seg[j] : 0.08)); dp.setAttribute('opacity', d ? 0.08 + 0.92 * d.dp : 0.08);
  } };
}
