// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The boards' look (#8051 phase 6b: out of the Board Emulator, web/js/emulator.js): the style of a board's parts and of
// each layout's (Try it's board, I/O Pin Planning's Board view, #2694, a bench's board, the exercises'), and its 7-segment
// digit, each segment's brightness.
import { adoptStyle } from './adopt-style.js';
import { BOARD_LAYOUTS } from './emulator-layouts.js';

const SVG = (tag, attrs = {}) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

let styled = false;
/** The emulator's style (its board's parts, each layout's): also I/O Pin Planning's Board view (#2694). */
export function injectStyle() {
  if (styled) return;
  styled = true;
  // (constructed sheets, not <style> elements: the page's policy, #6926)
  adoptStyle(`
.emu { display: flex; flex-direction: column; height: 100%; background: var(--bg, #f0f0f0); font: 12px var(--font, system-ui); overflow: auto; container-type: inline-size; }
.emu-bar { flex: none; position: relative; z-index: 5; display: flex; align-items: center; gap: 6px; padding: 6px 44px 6px 8px; border-bottom: 1px solid var(--border, #aaa); background: var(--panel-alt, #f7f7f7); flex-wrap: wrap; }
.emu-bar .sep { width: 1px; height: 20px; background: var(--frame); margin: 0 4px; }
.emu-bar .emu-zoom { display: inline-flex; align-items: center; padding: 2px 4px; }   /* (the board's zoom, #6816) */
.emu-bar .emu-zoom svg { width: 16px; height: 16px; }
.emu > .doc-status > .stat { font-family: var(--mono, monospace); font-variant-numeric: tabular-nums; }   /* (in its status line, #2763) */
/* (the zoom gives way to the time when the line is short: shortened, the time whole, #7005) */
.emu > .doc-status > .emu-zoom-stat { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/* the board and its modules (main), the side panel at their right, as the diagram editors' Properties (#2666) */
.emu-body { flex: 1; display: flex; min-height: 0; }
.emu-main { flex: 1; min-width: 0; overflow: auto; scroll-padding: 12px; display: flex; gap: 12px; padding: 12px; flex-wrap: wrap; align-items: flex-start; align-content: flex-start; }   /* (a part scrolled to: clear of the edge and its scrollbar) */
.emu-board { background: linear-gradient(#25603d, #1d4f32); border-radius: 10px; padding: 14px 18px 12px; color: #e9f3ea; box-shadow: 0 2px 8px #0005; min-width: 520px; }
.emu-board h3 { margin: 0 0 10px; font-size: 13px; letter-spacing: .04em; color: #fff; font-weight: 600; }
.emu-row { display: flex; gap: 10px; align-items: flex-end; margin: 10px 0; flex-wrap: wrap; }
.emu-cell { display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 46px; }
.emu-cell .res { font: bold 10px var(--mono, monospace); color: #fff; }
.emu-cell .port { font: 10px var(--mono, monospace); color: #bfe3c6; max-width: 70px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.emu-cell.nc .port { color: #8fb39a; font-style: italic; }
.emu-led { width: 16px; height: 16px; border-radius: 50%; border: 1px solid #0b2; background: #1b3a23; }
.emu-sw { width: 20px; height: 38px; border-radius: 4px; background: #222; position: relative; cursor: pointer; border: 1px solid #000; }
.emu-sw::after { content: ''; position: absolute; left: 2px; right: 2px; height: 16px; bottom: 2px; background: #ddd; border-radius: 3px; transition: bottom .08s; }
.emu-sw.on::after { bottom: 18px; background: #fff; }
.emu-btn { width: 30px; height: 30px; border-radius: 50%; background: radial-gradient(#555, #111); border: 2px solid #999; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; }
.emu-btn.on { background: radial-gradient(#d33, #600); border-color: #fcc; }
.emu-cell.nc .emu-sw, .emu-cell.nc .emu-btn { opacity: .45; }
.emu-disp { background: #111; border-radius: 6px; padding: 8px 10px; display: flex; gap: 6px; }
.emu-side { width: 280px; flex: none; overflow-y: auto; background: var(--panel, #fff); border-left: 1px solid var(--border, #aaa); }
.emu-side .asm-cap { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; height: 20px; padding: 2px 6px;
  background: var(--title-grad, linear-gradient(#e9eff8, #c9d7ed)); color: var(--title-fg, #15428b); font-weight: bold; border-bottom: 1px solid #99bbe8; white-space: nowrap; }
.emu-side .asm-cap .sp { flex: 1; }
.emu-side .asm-fold { border: 0; background: none; padding: 0 2px; margin-right: -2px; color: inherit; display: inline-flex; align-items: center; cursor: pointer; opacity: .75; }
.emu-side .asm-fold:hover { opacity: 1; }
.emu-side .emu-box { border: 0; border-bottom: 1px solid var(--frame-lighter, #ddd); border-radius: 0; background: none; }
.emu-side > .emu-hint { padding: 6px 8px; }
@container (min-width: 900px) {
  .emu.props-folded .emu-side { width: 24px; cursor: pointer; overflow: hidden; display: flex; flex-direction: column; }
  .emu.props-folded .emu-side > :not(.asm-cap) { display: none; }
  .emu.props-folded .emu-side .asm-cap { flex: 1; height: auto; writing-mode: vertical-rl; flex-direction: row-reverse; justify-content: flex-end; padding: 6px 0; gap: 8px; border-bottom: 0; }
  .emu.props-folded .emu-side .asm-cap .sp { display: none; }
  .emu.props-folded .emu-side .asm-fold { writing-mode: horizontal-tb; margin: 0; }
}
/* the emulator narrow (a tablet, the Tasks interface's panel beside it): the side panel over the board, as the diagram
   editors' (#266), shown and hidden by the bar's Properties button (.side-open), which is there only then (#2713) */
.emu-bar .emu-props-btn { display: none; }
@container (max-width: 899px) {
  .emu-bar .emu-props-btn { display: inline-flex; }
  .emu-bar .emu-props-btn.on { border-color: var(--accent, #3c7fb1); }
  .emu-body { position: relative; }
  .emu-side { position: absolute; z-index: 6; top: 0; right: 0; bottom: 0; width: min(280px, 85%); box-shadow: -6px 0 20px rgba(0, 0, 0, .22); }
  .emu:not(.side-open) .emu-side { display: none; }
  .emu-side .asm-fold { display: none; }
}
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
.emu-log { font-family: var(--mono, monospace); max-height: 140px; overflow: auto; white-space: pre-wrap; color: var(--grey-1); }
.emu-log .error { color: var(--log-error); } .emu-log .warning { color: var(--log-warning); }
.emu-hint { color: var(--grey-4); }
.emu-board-wrap { flex: none; display: flex; flex-direction: column; gap: 6px; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
.emu-board-note { color: var(--grey-3); font-size: 11px; }
.emu-pcb { position: relative; flex: none; }
.emu-pcb-art { position: absolute; left: 0; top: 0; }
/* the room for a board's modules given back, none being shown (#2522) */
.emu-no-room > * { translate: 0 calc(-1 * var(--emu-room)); }
.emu-no-room.emu-room-below > * { translate: none; }
.emu-no-room > .emu-pcb-art { pointer-events: none; }
.emu-at { position: absolute; transform: translateX(-50%); display: flex; justify-content: center; }
.emu-silk { color: #e8edf7; font: bold 10px Arial, sans-serif; white-space: nowrap; }
/* the power switch (a slide switch, ON to the right) and its LED */
.emu-power { display: flex; align-items: center; gap: 5px; cursor: pointer; user-select: none; }
.emu-power-sw { width: 34px; height: 14px; border-radius: 2px; background: #111; border: 1px solid #000; position: relative; }
.emu-power-sw::after { content: ''; position: absolute; top: 1px; bottom: 1px; left: 2px; width: 14px; background: #ddd; border-radius: 1px; transition: left .08s; }
.emu-power.on .emu-power-sw::after { left: 16px; background: #fff; }
.emu-power-led { width: 7px; height: 7px; border-radius: 50%; background: #4a1414; border: 1px solid #200; }
.emu-power.on .emu-power-led { background: #ff3b30; box-shadow: 0 0 5px #ff3b30; }
.emu-power:focus-visible { outline: 2px solid #9cf; outline-offset: 2px; }
.emu.off .emu-pcb { filter: saturate(.85) brightness(.92); }
.emu-port { color: #ffcf66; font: 9px var(--mono, monospace); white-space: nowrap; max-width: 50px; overflow: hidden; text-overflow: ellipsis; }
.emu-port.nc { color: #8090bb; }
.bd-pin-ports { position: absolute; left: 0; top: 0; pointer-events: none; }
.bd-pin-port { font: 9px var(--mono, monospace); fill: #ffcf66; stroke: #1c1c1c; stroke-width: 2.4px; stroke-linejoin: round; paint-order: stroke; }
.b2-led { width: 16px; height: 10px; border-radius: 2px; border: 1px solid #0a0a0a; background: #1b3a23; }
.b2-sw { width: 22px; height: 44px; border-radius: 3px; background: #111; border: 1px solid #000; position: relative; cursor: pointer; }
.b2-sw::after { content: ''; position: absolute; left: 3px; right: 3px; height: 17px; bottom: 3px; background: #e6e6e6; border-radius: 2px; transition: bottom .08s; }
.b2-sw.on::after { bottom: 22px; background: #fff; }
.b2-btn { width: 32px; height: 32px; border-radius: 4px; background: #1a1a1a; border: 1px solid #000; position: relative; cursor: pointer; user-select: none; box-shadow: 0 2px 0 #000; }
.b2-btn::after { content: ''; position: absolute; left: 6px; top: 6px; width: 20px; height: 20px; border-radius: 50%; background: radial-gradient(#5a5a5a, #222); }
.b2-btn.on { box-shadow: none; transform: translateY(1px); }
.b2-btn.on::after { background: radial-gradient(#d33, #700); }
.s3e-knob { width: 34px; height: 34px; border-radius: 50%; background: radial-gradient(#666, #1c1c1c); border: 2px solid #777; cursor: pointer; user-select: none; }
.s3e-knob.on { background: radial-gradient(#d33, #700); }
.emu-lcd { position: relative; width: 248px; height: 44px; }
.emu-lcd-cell { position: absolute; color: #1c2a08; font: bold 15px/19px var(--mono, monospace); text-align: center; overflow: hidden; }
.emu-rot { display: flex; gap: 46px; }
.emu-rot-btn { width: 24px; height: 24px; border-radius: 50%; border: 1px solid #000; background: #2a2a2a; color: #eee; cursor: pointer; font-size: 14px; line-height: 20px; padding: 0; }
.emu-rot-btn:active { background: #c22; }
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
  adoptStyle(Object.values(BOARD_LAYOUTS).map((l) => l.css || '').join(''));   // (each board's parts, after the common ones)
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
