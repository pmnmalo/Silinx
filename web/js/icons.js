// Small 16x16 SVG icons in the spirit of the ISE toolbar / tree icons.
import { esc } from './dom.js';
import { trustedHtml } from '../../core/trusted-types.js';
const S = (body, vb = '0 0 16 16') => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
// line icon (24x24, stroked in the current text colour)
const L = body => `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

// a sheet's paper and its edge (#6126: once, its icons' colours); a file's sheet, its corner turned down; a kind's
// letters on it, in its ink
const PAPER = 'fill="#fff" stroke="#556"', EDGE = 'stroke="#556"';
const SHEET = `<path d="M3 1.5h7l3 3v10H3z" ${PAPER}/><path d="M10 1.5v3h3" fill="none" ${EDGE}/>`;
const INK = { c: '#0050a0', h: '#306030', ino: '#00808a', asm: '#806000', ld: '#606', py: '#3a6ea5', hex: '#a03000', data: '#506070' };
const KIND = (text, ink, size) => S(`${SHEET}<text x="8" y="12" font-size="${+size}" text-anchor="middle" fill="${esc(ink)}" font-family="Arial" font-weight="bold">${esc(text)}</text>`);
// (the project's folder: New, Close, Import and Export Project's, #8840)
const FOLDER = '<path d="M2 4h5l1 1.5h6v8.5H2z" fill="#f4d27a" stroke="#b48a2c"/>';
export const icons = {
  newProject: S(FOLDER + '<path d="M11 1v6M8 4h6" stroke="#2a8a2a" stroke-width="2"/>'),
  closeProject: S(FOLDER + '<path d="M9.5 1.5l4 4M13.5 1.5l-4 4" stroke="#c0392b" stroke-width="2"/>'),
  // (Import Project… and Export Project (.zip)…, the main toolbar's, #8840: a folder, an arrow into it, out of it)
  importProject: S(FOLDER + '<path d="M11.5 1v6M9 4.5l2.5 2.5L14 4.5" fill="none" stroke="#2a8a2a" stroke-width="1.8"/>'),
  exportProject: S(FOLDER + '<path d="M11.5 7V1M9 3.5L11.5 1 14 3.5" fill="none" stroke="#2b6fd1" stroke-width="1.8"/>'),
  open: S('<path d="M1.5 4h5l1 1.5h6v8H1.5z" fill="#f4d27a" stroke="#b48a2c"/><path d="M3 8h12l-2 5.5H1.5z" fill="#fbe7a6" stroke="#b48a2c"/>'),
  save: S('<rect x="2" y="2" width="12" height="12" rx="1" fill="#4a72b8" stroke="#24467e"/><rect x="4.5" y="2.5" width="7" height="4.5" fill="#fff"/><rect x="4" y="9" width="8" height="5" fill="#d9e4f5"/>'),
  saveAll: S('<rect x="4" y="1" width="11" height="11" rx="1" fill="#7f9fd6" stroke="#24467e"/><rect x="1" y="4" width="11" height="11" rx="1" fill="#4a72b8" stroke="#24467e"/><rect x="3.5" y="4.5" width="6" height="4" fill="#fff"/>'),
  undo: S('<path d="M5 3L1.5 6.5 5 10" fill="none" stroke="#2b5797" stroke-width="2"/><path d="M2 6.5h7a4.5 4.5 0 010 9H6" fill="none" stroke="#2b5797" stroke-width="2"/>'),
  redo: S('<path d="M11 3l3.5 3.5L11 10" fill="none" stroke="#2b5797" stroke-width="2"/><path d="M14 6.5H7a4.5 4.5 0 000 9h3" fill="none" stroke="#2b5797" stroke-width="2"/>'),
  cut: S('<circle cx="4.5" cy="12" r="2.3" fill="none" stroke="#333" stroke-width="1.4"/><circle cx="11.5" cy="12" r="2.3" fill="none" stroke="#333" stroke-width="1.4"/><path d="M5.8 10L11 1.5M10.2 10L5 1.5" stroke="#555" stroke-width="1.4"/>'),
  copy: S('<rect x="5" y="1.5" width="9" height="10" fill="#fff" stroke="#555"/><rect x="2" y="4.5" width="9" height="10" fill="#fff" stroke="#555"/>'),
  paste: S('<rect x="2" y="2.5" width="10" height="12" rx="1" fill="#c79a52" stroke="#7a5a26"/><rect x="5" y="1" width="4" height="3" fill="#ddd" stroke="#666"/><rect x="7" y="6" width="7.5" height="9" fill="#fff" stroke="#555"/>'),
  print: S('<rect x="4" y="1.5" width="8" height="4" fill="#fff" stroke="#555"/><rect x="1.5" y="5.5" width="13" height="6" rx="1" fill="#c8ccd2" stroke="#555"/><rect x="4" y="9.5" width="8" height="5" fill="#fff" stroke="#555"/><path d="M5.5 11.5h5M5.5 13h3.5" stroke="#888"/>'),
  // (three nodes joined: Share Project, #3716)
  share: S('<path d="M5.2 7.1l5.6-3M5.2 8.9l5.6 3" stroke="#2b5797" stroke-width="1.5"/><circle cx="4" cy="8" r="2.4" fill="#dff0ff" stroke="#2b5797" stroke-width="1.3"/><circle cx="12" cy="3.6" r="2.4" fill="#dff0ff" stroke="#2b5797" stroke-width="1.3"/><circle cx="12" cy="12.4" r="2.4" fill="#dff0ff" stroke="#2b5797" stroke-width="1.3"/>'),
  find: S('<circle cx="6.5" cy="6.5" r="4.3" fill="#dff0ff" stroke="#2b5797" stroke-width="1.6"/><path d="M9.6 9.6L14.5 14.5" stroke="#2b5797" stroke-width="2.4"/>'),
  run: S('<path d="M3 2l11 6-11 6z" fill="#21a121" stroke="#0d6b0d"/>'),
  stop: S('<rect x="3" y="3" width="10" height="10" fill="#d33" stroke="#900"/>'),
  schematic: S('<path d="M1 5h4M1 11h4M11 8h4" stroke="#000080"/><path d="M5 3h3.5a5 5 0 010 10H5z" fill="#fffff0" stroke="#000080"/>'),
  wave: S('<rect x="0.5" y="1.5" width="15" height="13" fill="#000"/><path d="M1.5 11h3V5h3v6h3V5h4" fill="none" stroke="#0f0" stroke-width="1.3"/>'),
  sim: S('<rect x="0.5" y="1.5" width="15" height="13" rx="1" fill="#1b2a44"/><path d="M2 10h2.5V5H7v5h2.5V5H12" fill="none" stroke="#0f0"/><path d="M10 9l5 3-5 3z" fill="#2ecc40"/>'),
  // (a plain chip: no "X" inside, which read as an error's mark, #5777)
  chip: S('<rect x="3" y="3" width="10" height="10" fill="#444" stroke="#111"/><path d="M5 1v2M8 1v2M11 1v2M5 13v2M8 13v2M11 13v2M1 5h2M1 8h2M1 11h2M13 5h2M13 8h2M13 11h2" stroke="#888"/>'),
  project: S(`<rect x="2" y="1.5" width="12" height="13" ${PAPER}/><path d="M4 5h8M4 8h8M4 11h5" stroke="#6a8fc8"/><rect x="2" y="1.5" width="12" height="2.5" fill="#6a8fc8"/>`),
  module: S('<rect x="3" y="3" width="10" height="10" fill="#e8f0ff" stroke="#000080"/><path d="M1 6h2M1 10h2M13 8h2" stroke="#000080"/>'),
  moduleTop: S('<rect x="3" y="3" width="10" height="10" fill="#cfe8cf" stroke="#006000"/><path d="M1 6h2M1 10h2M13 8h2" stroke="#006000"/><rect x="5.5" y="5.5" width="5" height="5" fill="#2a2"/>'),
  vhdl: S(`<rect x="2" y="1.5" width="12" height="13" ${PAPER}/><text x="8" y="11" font-size="6.5" text-anchor="middle" fill="#a03000" font-family="Arial" font-weight="bold">VHD</text>`),
  verilog: S(`<rect x="2" y="1.5" width="12" height="13" ${PAPER}/><text x="8" y="11" font-size="7.5" text-anchor="middle" fill="#0050a0" font-family="Arial" font-weight="bold">V</text>`),
  ucf: S(`<rect x="2" y="1.5" width="12" height="13" ${PAPER}/><text x="8" y="11" font-size="6" text-anchor="middle" fill="#606" font-family="Arial" font-weight="bold">UCF</text>`),
  asm: S('<rect x="4" y="1" width="8" height="4" fill="#fff8d0" stroke="#806000"/><path d="M8 5v2" stroke="#806000"/><path d="M8 7l4 2.5-4 2.5-4-2.5z" fill="#e0f0ff" stroke="#004080"/><path d="M8 12v3" stroke="#806000"/>'),
  petri: S('<circle cx="3.5" cy="8" r="2.6" fill="#e8f0ff" stroke="#004080"/><circle cx="3.5" cy="8" r=".9" fill="#004080"/><rect x="7.4" y="3" width="1.6" height="10" fill="#004080"/><circle cx="12.5" cy="8" r="2.6" fill="#e8f0ff" stroke="#004080"/><path d="M6.2 8h1.1M9.1 8h.9" stroke="#806000"/>'),
  // a multi-device project's System (#4700): two nodes linked
  system: S('<rect x="1" y="3" width="5.5" height="10" rx="1" fill="none" stroke="currentColor"/><rect x="9.5" y="3" width="5.5" height="10" rx="1" fill="none" stroke="currentColor"/><path d="M6.5 6.5h3M6.5 9.5h3" stroke="currentColor"/>'),
  // a register map (#5288): a table of registers, their addresses
  regmap: S('<rect x="1.5" y="1.5" width="13" height="13" fill="none" stroke="currentColor"/><path d="M1.5 5.5h13M1.5 9h13M1.5 12.3h13M6 1.5v13" stroke="currentColor" stroke-width=".8"/><path d="M2.6 3.4h2.4M2.6 7.2h2.4M2.6 10.7h2.4M7.3 3.4h5.6M7.3 7.2h4M7.3 10.7h5" stroke="currentColor" stroke-width="1.1"/>'),
  // a digital circuit (#3897): a 14-pin DIP on a breadboard's holes
  circuit: S('<rect x="1" y="2" width="14" height="12" rx="1.5" fill="#f2efe6" stroke="#8a836f"/><rect x="3.5" y="5" width="9" height="6" rx=".8" fill="#222"/><circle cx="4.6" cy="8" r=".8" fill="#777"/><path d="M5 5V3.6M7 5V3.6M9 5V3.6M11 5V3.6M5 11v1.4M7 11v1.4M9 11v1.4M11 11v1.4" stroke="#999"/>'),
  fsm: S('<circle cx="4" cy="11" r="3" fill="#e8f0ff" stroke="#004080"/><circle cx="12" cy="5" r="3" fill="#e8f0ff" stroke="#004080"/><circle cx="12" cy="5" r="1.7" fill="none" stroke="#004080" stroke-width=".7"/><path d="M5.5 8.6Q6.5 5.5 9 5" fill="none" stroke="#806000"/><path d="M8.2 4.2l1 .8-1.1.7" fill="none" stroke="#806000"/>'),
  // the Boolean Algebra source (#2105): an expression with a bar, Ā·B, on paper (drawn, not <text>: a row's textContent stays its label)
  algebra: S(`<rect x="1.5" y="1.5" width="13" height="13" ${PAPER}/><path d="M3.2 4.3h3.6" stroke="#d62728" stroke-width="1.2"/><path d="M3 12.2L5 5.8l2 6.4M3.7 10h2.6M9.6 5.8v6.4h2.1a1.6 1.6 0 000-3.2H9.6h1.8a1.6 1.6 0 000-3.2z" fill="none" stroke="#000080" stroke-width="1.2" stroke-linejoin="round"/><circle cx="8.3" cy="9.2" r=".7" fill="#000080"/>`),
  file: S(SHEET),
  // a source's kind on its sheet, as VHD / V / UCF (#6126: web/js/file-kind-icons.js)
  srcC: KIND('C', INK.c, 7.5), srcCpp: KIND('C++', INK.c, 5.5), srcH: KIND('H', INK.h, 7.5), srcIno: KIND('INO', INK.ino, 5),
  srcAsm: KIND('ASM', INK.asm, 5), srcLd: KIND('LD', INK.ld, 6), srcPy: KIND('PY', INK.py, 6), srcHex: KIND('HEX', INK.hex, 5),
  srcMem: KIND('MEM', INK.data, 5), srcData: KIND('DAT', INK.data, 5),
  folder: S('<path d="M1.5 3.5h5l1 1.5h7v9h-13z" fill="#f4d27a" stroke="#b48a2c"/>'),
  ok: S('<circle cx="8" cy="8" r="6.5" fill="#2da12d" stroke="#176b17"/><path d="M4.8 8.2l2.2 2.2 4.3-4.6" fill="none" stroke="#fff" stroke-width="1.8"/>'),
  warn: S('<path d="M8 1.5l7 12.5H1z" fill="#f5c400" stroke="#9c7a00"/><path d="M8 5.5v4.2" stroke="#000" stroke-width="1.6"/><circle cx="8" cy="11.8" r=".9"/>'),
  err: S('<circle cx="8" cy="8" r="6.5" fill="#d42020" stroke="#8a0d0d"/><path d="M5.3 5.3l5.4 5.4M10.7 5.3l-5.4 5.4" stroke="#fff" stroke-width="1.8"/>'),
  stale: S('<circle cx="8" cy="8" r="6.5" fill="#f0f0f0" stroke="#888"/><text x="8" y="11.5" font-size="9" text-anchor="middle" fill="#c08000" font-family="Arial" font-weight="bold">?</text>'),
  running: S('<circle cx="8" cy="8" r="6" fill="none" stroke="#ccc" stroke-width="2.5"/><path d="M8 2a6 6 0 016 6" fill="none" stroke="#2b7de9" stroke-width="2.5"><animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur="0.9s" repeatCount="indefinite"/></path>'),
  // a runnable process (not a box with a plus: that reads as an expander)
  process: S('<circle cx="8" cy="8" r="6" fill="#e6eefb" stroke="#6b85b6"/><path d="M6.5 5l4 3-4 3z" fill="#3a5f9e"/>'),
  // expanders of the trees: ⊞ collapsed, ⊟ expanded
  expand: S('<rect x="3.5" y="3.5" width="9" height="9" fill="#fff" stroke="#8a8a8a"/><path d="M5.5 8h5M8 5.5v5" stroke="#333"/>'),
  collapse: S('<rect x="3.5" y="3.5" width="9" height="9" fill="#fff" stroke="#8a8a8a"/><path d="M5.5 8h5" stroke="#333"/>'),
  procGroup: S('<path d="M2 4h12v9H2z" fill="#eef3fb" stroke="#6b85b6"/><path d="M2 4l2-2h8l2 2" fill="#dbe5f5" stroke="#6b85b6"/>'),
  report: S(`<rect x="2.5" y="1.5" width="11" height="13" ${PAPER}/><path d="M4.5 10l2-3 2 2 3-4" fill="none" stroke="#2a7" stroke-width="1.3"/>`),
  pins: S('<rect x="4" y="4" width="8" height="8" fill="#333"/><path d="M6 1v3M10 1v3M6 12v3M10 12v3M1 6h3M1 10h3M12 6h3M12 10h3" stroke="#b08000" stroke-width="1.5"/>'),
  board: S('<rect x="1" y="3" width="14" height="10" rx="1.5" fill="#2a6b45" stroke="#174a2d"/><rect x="3" y="5" width="6" height="3" fill="#111"/><path d="M4 6.5h1M6 6.5h1" stroke="#f33"/><circle cx="11.5" cy="6.5" r="1" fill="#6f6"/><rect x="3" y="10" width="2" height="2" fill="#ddd"/><rect x="6" y="10" width="2" height="2" fill="#ddd"/><circle cx="12" cy="11" r="1.2" fill="#222" stroke="#aaa" stroke-width=".5"/>'),
  // (a System's emulation, Emulate Bench and Emulate Node, #5597: not an Arduino node's board)
  emulate: S('<rect x="1" y="3" width="14" height="10" rx="1.5" fill="var(--panel)" stroke="var(--accent)"/><rect x="3" y="5" width="5" height="3" fill="none" stroke="var(--accent)"/><path d="M9.5 7.2l4.6 2.8-4.6 2.8z" fill="var(--success)" stroke="var(--success)" stroke-width=".6"/>'),   // (the theme's colours: its dark themes too, #4763)
  impact: S('<rect x="1" y="5" width="6" height="6" fill="#444"/><rect x="9" y="5" width="6" height="6" fill="#444"/><path d="M7 8h2" stroke="#e33" stroke-width="2"/><path d="M4 2v3M12 2v3" stroke="#e33"/>'),
  gear: S('<circle cx="8" cy="8" r="2.5" fill="none" stroke="#555" stroke-width="1.5"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3M3 3l2 2M11 11l2 2M13 3l-2 2M5 11l-2 2" stroke="#555" stroke-width="1.8"/>'),
  help: S('<circle cx="8" cy="8" r="6.5" fill="#2b6fd1" stroke="#15458e"/><text x="8" y="12" font-size="10" text-anchor="middle" fill="#fff" font-family="Georgia" font-weight="bold">?</text>'),
  close: S('<path d="M4 4l8 8M12 4l-8 8" stroke="#555" stroke-width="1.6"/>'),
  template: S(`<rect x="2" y="1.5" width="12" height="13" ${PAPER}/><path d="M4 5h3M4 8h7M4 11h5" stroke="#a03000"/>`),
  summary: S(`<rect x="1.5" y="1.5" width="13" height="13" ${PAPER}/><rect x="1.5" y="1.5" width="13" height="3" fill="#8fb0e0"/><path d="M3.5 7h9M3.5 9.5h9M3.5 12h6" stroke="#999"/>`),
  console: S(`<rect x="1" y="2" width="14" height="12" ${PAPER}/><path d="M3 6l2 2-2 2M7 10h4" stroke="#333" fill="none"/>`),
  up: S('<path d="M8 2l5 6h-3v6H6V8H3z" fill="#4a7bd0" stroke="#24467e"/>'),
  refresh: S('<path d="M13 8a5 5 0 11-1.6-3.7" fill="none" stroke="#2b7a2b" stroke-width="1.8"/><path d="M13.5 1.5v4h-4" fill="none" stroke="#2b7a2b" stroke-width="1.8"/>'),
  add: S('<path d="M8 2v12M2 8h12" stroke="#2a8a2a" stroke-width="2.4"/>'),
  remove: S('<path d="M2 8h12" stroke="#c22" stroke-width="2.4"/>'),

  // the Silinx interface (web/css/silinx.css): line icons in the text colour
  mHome: L('<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9v11h5v-6h4v6h5V9"/>'),
  mDesign: L('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M10 6.5h4a2.5 2.5 0 012.5 2.5v5"/>'),
  mFiles: L('<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'),
  mTeach: L('<path d="M2.5 9L12 4.5 21.5 9 12 13.5z"/><path d="M6.5 11v5c0 1.6 2.5 3 5.5 3s5.5-1.4 5.5-3v-5M21.5 9v5.5"/>'),   // (the Teaching tab, #3533)
  mCollab: L('<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10M18 9c0 5-12 3-12 8"/>'),   // (the Collaboration tab, #4215: git's branches)
  mSearch: L('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
  mSettings: L('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'),   // (the header's Settings, #1314)
  mSun: L('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
  mMoon: L('<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>'),
  mCheck: L('<path d="M4 12.5l5 5L20 6.5"/>'),
  mPlay: L('<path d="M7 4.5v15l12-7.5z"/>'),
  mTest: L('<path d="M9 3h6M10 3v6.5L4.8 18.2A1.9 1.9 0 006.4 21h11.2a1.9 1.9 0 001.6-2.8L14 9.5V3"/><path d="M7.2 15h9.6"/>'),
  mWave: L('<path d="M2 16h3V8h4v8h4V8h4v8h5"/>'),
  mBolt: L('<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>'),
  mBoard: L('<rect x="2.5" y="5" width="19" height="14" rx="2"/><rect x="6" y="8.5" width="6" height="4" rx=".5"/><path d="M15.5 9h2.5M15.5 12h2.5M6 16h1.5M10 16h1.5"/>'),
  mUpload: L('<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5"/><path d="M4 15v3.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V15"/>'),
  mStop: L('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'),
  mPanel: L('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>'),
};
icons.truthtable = icons.algebra;   // the old id (#2105)

export function icon(name) {
  const span = document.createElement('span');
  span.className = 'ico';
  span.dataset.ico = name;
  span.innerHTML = trustedHtml(icons[name] || icons.file);
  return span;
}
