// The circuit editor's drawing of a board (#5215, core/circuit-boards.js), as the emulators draw it (#5366): the Board
// Emulator's Basys2, Nexys2, Zybo Z7, Basys 3, Nexys A7 and Arty Z7 (web/js/emulator-basys2.js, emulator-nexys2.js, emulator-zybo-z7.js, #6433,
// emulator-basys3.js, emulator-nexys-a7.js, emulator-arty-z7.js, #6602; the Nexys3 and the Atlys, emulator-nexys3.js, emulator-atlys.js,
// #6607; the Spartan-3 boards, emulator-s3e.js, emulator-s3a.js, emulator-s3-starter.js, emulator-papilio-one.js,
// emulator-elbert-v2.js, #6610; the Mimas V2 and the Cmod S6, emulator-mimas-v2.js, emulator-cmod-s6.js, #6612; the Cmod A7, emulator-cmod-a7.js, #6636; the iCEBreaker, the ULX3S, the STEP-MXO2, the MachXO3LF
// Starter Kit and the Tang Nano 9K alone, their kits not drawn, #6617; the GateMate Evaluation Board alone,
// emulator-gatemate-evb.js, #6748; the Arty S7 and the EDGE Spartan 6, emulator-arty-s7.js, emulator-edge-spartan6.js,
// #6750; the DE10-Lite, the DE0-CV and the DE0-Nano, emulator-de10-lite.js,
// emulator-de0-cv.js, emulator-de0-nano.js, #6755; the DE1-SoC, the DE10-Nano and the DE2-115, emulator-de1-soc.js,
// emulator-de10-nano.js, emulator-de2-115.js, #6758; the OrangeCrab, emulator-orangecrab.js, #6893; the Colorlight i5,
// emulator-colorlight-i5.js, #6899; the Tang Primer Docks, emulator-tangprimer20k.js, emulator-tangprimer25k.js, #6902; the Boolean Board and the
// Urbana, emulator-boolean.js, emulator-urbana.js, #6883: their drawing, their LEDs, switches,
// buttons, digits and power switch where they put them), the System Emulator's Arduino Uno and Nano
// (emulator-arduino.js), ESP32 DevKitC (emulator-esp32.js, #5495) and Explorer 16/32 (emulator-explorer.js, #5484), at the circuit's scale (a pitch of the drawing a pitch of the grid), its pin 1 at the part's
// place: its headers' and Pmods' pins where the circuit's are. Its id under it. Drawn under the wires, with the
// breadboards (web/js/circuit-draw.js); all SVG, so that Print and the image export have it. Its parts' look:
// web/css/circuit-editor.css.
import { sv } from './dom.js';
import { drawMcuChip } from './circuit-draw-mcu-chip.js';
import { hasMcuChip } from '/core/board-chip-mcu.js';
import { BOARD_ART, VGA_OVER } from '/core/circuit-boards.js';
import { mcuBoard, nodeMcuBoard, mcuType } from '/core/bench-doc.js';
import { explorerOfBoard } from '/core/explorer-boards.js';
import { BOARDS } from '/core/boards.js';
import { svgEl } from './emulator-pcb.js';
import { arduinoArt } from './emulator-arduino.js';
import { esp32BoardArt } from './emulator-esp32.js';
import { picoArt } from './emulator-pico.js';
import { microbitArt } from './emulator-microbit-art.js';
import { stm32Art, STM32_ARTS } from './emulator-stm32.js';
import { msp430Art, MSP430_ARTS } from './emulator-msp430.js';
import { explorerArt } from './emulator-explorer.js';
import { drawExplorerParts } from './circuit-draw-explorer.js';
import { drawMcuParts, LED_COLOURS } from './circuit-draw-mcu.js';
import { ledTip, tipped } from './circuit-draw-tips.js';
import { basys2Art, basys2Places } from './emulator-basys2.js';
import { nexys2Art, nexys2Places } from './emulator-nexys2.js';
import { makeDigit } from './emulator-style.js';
import { resourceSignal } from '/core/bench-signals.js';
import { ENCODER_DETENTS } from '/core/circuit-encoder.js';
import { headerSignals } from './board-header-signals.js';
import { drawBoardChip, hasBoardChip } from './circuit-draw-board-chip.js';

const P = 20;
const FPGA = { basys2: [basys2Art, basys2Places], nexys2: [nexys2Art, nexys2Places] };
// (the boards whose drawing is loaded when first drawn, #6433: out of the page's start-up, #5093; till then its outline)
const LAZY = { 'zybo-z7': () => import('./emulator-zybo-z7.js').then((m) => [m.zyboZ7Art, m.zyboZ7Places]),
  // (the Digilent 7-series boards', #6602)
  basys3: () => import('./emulator-basys3.js').then((m) => [m.basys3Art, m.basys3Places]),
  'nexys-a7': () => import('./emulator-nexys-a7.js').then((m) => [m.nexysA7Art, m.nexysA7Places]),
  'arty-z7': () => import('./emulator-arty-z7.js').then((m) => [m.artyZ7Art, m.artyZ7Places]),
  'pynq-z1': () => import('./emulator-pynq-z1.js').then((m) => [m.pynqZ1Art, m.pynqZ1Places]),   // (#4692)
  'pynq-z2': () => import('./emulator-pynq-z2.js').then((m) => [m.pynqZ2Art, m.pynqZ2Places]),   // (#4692)
  'cora-z7': () => import('./emulator-cora-z7.js').then((m) => [m.coraZ7Art, m.coraZ7Places]),   // (#4692)
  'arty-a7': () => import('./emulator-arty-a7.js').then((m) => [m.artyA7Art, m.artyA7Places]),
  // (the Digilent Spartan-6 boards', #6607)
  nexys3: () => import('./emulator-nexys3.js').then((m) => [m.nexys3Art, m.nexys3Places]),
  atlys: () => import('./emulator-atlys.js').then((m) => [m.atlysArt, m.atlysPlaces]),
  // (the Spartan-3 boards', #6610)
  's3e-starter': () => import('./emulator-s3e.js').then((m) => [m.s3eArt, m.s3ePlaces]),
  's3a-starter': () => import('./emulator-s3a.js').then((m) => [m.s3aArt, m.s3aPlaces]),
  's3-starter': () => import('./emulator-s3-starter.js').then((m) => [m.s3StarterArt, m.s3StarterPlaces]),
  'papilio-one': () => import('./emulator-papilio-one.js').then((m) => [m.papilioOneArt, m.papilioOnePlaces]),
  'elbert-v2': () => import('./emulator-elbert-v2.js').then((m) => [m.elbertV2Art, m.elbertV2Places]),
  // (#6612)
  'mimas-v2': () => import('./emulator-mimas-v2.js').then((m) => [m.mimasV2Art, m.mimasV2Places]),
  'cmod-s6': () => import('./emulator-cmod-s6.js').then((m) => [m.cmodS6Art, m.cmodS6Places]),
  // (the Cmod A7's DIP on a breadboard, #6636)
  'cmod-a7': () => import('./emulator-cmod-a7.js').then((m) => [m.cmodA7Art, m.cmodA7Places]),
  // (the boards alone, their breadboard kits not drawn, #6617)
  icebreaker: () => import('./emulator-icebreaker.js').then((m) => [m.icebreakerArt, m.icebreakerPlaces]),
  ulx3s: () => import('./emulator-ulx3s.js').then((m) => [m.ulx3sArt, m.ulx3sPlaces]),
  'step-mxo2': () => import('./emulator-step-mxo2.js').then((m) => [m.stepMxo2Art, m.stepMxo2Places]),
  'machxo3-sk': () => import('./emulator-machxo3-sk.js').then((m) => [m.machxo3SkArt, m.machxo3SkPlaces]),
  'crosslink-nx-evn': () => import('./emulator-crosslink-nx-evn.js').then((m) => [m.crosslinkNxEvnArt, m.crosslinkNxEvnPlaces]),   // (#9212)
  'certus-nx-versa': () => import('./emulator-certus-nx-versa.js').then((m) => [m.certusNxVersaArt, m.certusNxVersaPlaces]),
  tangnano9k: () => import('./emulator-tangnano9k.js').then((m) => [m.tangnano9kArt, m.tangnano9kPlaces]),
  tangnano20k: () => import('./emulator-tangnano20k.js').then((m) => [m.tangnano20kArt, m.tangnano20kPlaces]),   // (#6641)
  tangnano4k: () => import('./emulator-tangnano4k.js').then((m) => [m.tangnano4kArt, m.tangnano4kPlaces]),   // (#6961)
  tangnano1k: () => import('./emulator-tangnano1k.js').then((m) => [m.tangnano1kArt, m.tangnano1kPlaces]),   // (#6984)
  icestick: () => import('./emulator-icestick.js').then((m) => [m.icestickArt, m.icestickPlaces]),   // (the board alone, #8365)
  // (the GateMate Evaluation Board alone, #6748)
  'gatemate-evb': () => import('./emulator-gatemate-evb.js').then((m) => [m.gatemateEvbArt, m.gatemateEvbPlaces]),
  // (#6750)
  'arty-s7': () => import('./emulator-arty-s7.js').then((m) => [m.artyS7Art, m.artyS7Places]),
  'edge-spartan6': () => import('./emulator-edge-spartan6.js').then((m) => [m.edgeSpartan6Art, m.edgeSpartan6Places]),
  // (the Terasic boards', #6755)
  'de10-lite': () => import('./emulator-de10-lite.js').then((m) => [m.de10LiteArt, m.de10LitePlaces]),
  'de0-cv': () => import('./emulator-de0-cv.js').then((m) => [m.de0CvArt, m.de0CvPlaces]),
  'de0-nano': () => import('./emulator-de0-nano.js').then((m) => [m.de0NanoArt, m.de0NanoPlaces]),
  // (Terasic's, #6758)
  'de1-soc': () => import('./emulator-de1-soc.js').then((m) => [m.de1SocArt, m.de1SocPlaces]),
  'de10-nano': () => import('./emulator-de10-nano.js').then((m) => [m.de10NanoArt, m.de10NanoPlaces]),
  'de2-115': () => import('./emulator-de2-115.js').then((m) => [m.de2115Art, m.de2115Places]),
  // (#6638: the UPduino v3, a DIP module on the breadboard)
  upduino: () => import('./emulator-upduino.js').then((m) => [m.upduinoArt, m.upduinoPlaces]),
  // (#6893: the OrangeCrab, a Feather board on the breadboard)
  orangecrab: () => import('./emulator-orangecrab.js').then((m) => [m.orangecrabArt, m.orangecrabBoardPlaces]),
  // (#6899: the Colorlight i5 in its extension board)
  'colorlight-i5': () => import('./emulator-colorlight-i5.js').then((m) => [m.colorlightI5Art, m.colorlightI5BoardPlaces]),
  // (#6902: the Tang Primer Docks)
  tangprimer20k: () => import('./emulator-tangprimer20k.js').then((m) => [m.tangprimer20kArt, m.tangprimer20kPlaces]),
  tangprimer25k: () => import('./emulator-tangprimer25k.js').then((m) => [m.tangprimer25kArt, m.tangprimer25kPlaces]),
  // (#6883: RealDigital's Boolean Board and Urbana)
  boolean: () => import('./emulator-boolean.js').then((m) => [m.booleanArt, m.booleanPlaces]),
  urbana: () => import('./emulator-urbana.js').then((m) => [m.urbanaArt, m.urbanaPlaces]) };
// (the processor boards' the same, #5506, #10123: a board's art(id), or a PICDEM's module, its drawing and its parts')
const MCU_LAZY = {
  picdem2plus: () => import('./circuit-draw-picdem.js'),
  picdem4: () => import('./circuit-draw-picdem4.js'),   // (#10068)
  'esp32-devkit-v1': () => import('./emulator-devkit-v1.js').then((m) => m.devkitV1Art),
  'xiao-esp32c3': () => import('./emulator-xiao.js').then((m) => m.xiaoArt),
  'xiao-esp32s3': () => import('./emulator-xiao.js').then((m) => m.xiaoArt),
  'd1-mini': () => import('./emulator-d1mini.js').then((m) => m.d1MiniArt),
  'nodemcu-v1': () => import('./emulator-nodemcu.js').then((m) => m.nodeMcuArt),
  'nano-33-ble': () => import('./emulator-nano33.js').then((m) => m.nano33Art),
  blackpill: () => import('./emulator-blackpill.js').then((m) => m.blackPillArt),
  'esp32c3-supermini': () => import('./emulator-supermini.js').then((m) => m.superMiniArt),
  'nano-esp32': () => import('./emulator-nano-esp32.js').then((m) => m.nanoEsp32Art),
};
const MCU_ART = {};
const lazy = (id) => LAZY[id] ?? MCU_LAZY[id], drawn = (id) => FPGA[id] ?? MCU_ART[id];
const loading = new Set(), waiting = new Set();
/** Whether the board part `d`'s drawing is there (not one loaded when first drawn, or loaded): a thumbnail drawn before
 *  is its outline alone, kept no longer (#6815). */
export const boardArtLoaded = (d) => { const id = d.art ?? d.board; return !lazy(id) || !!drawn(id); };
/** Called (`fn()`) each time a board's drawing has loaded, to draw again what showed its outline; returns its removal. */
export function onBoardArt(fn) { waiting.add(fn); return () => waiting.delete(fn); }
/** What showed a part not loaded yet drawn again (a microcontroller chip's pins loaded, #7662), as a board's drawing. */
export function drawnAgain() { for (const fn of [...waiting]) fn(); }
/** An FPGA board's drawing, its art and its places ([art(board), places(board)]), loaded if it is not yet; null for a
 *  board drawn otherwise (a microcontroller's). */
export async function boardDrawing(id) {
  if (LAZY[id] && !FPGA[id]) await loadArt(id);
  return FPGA[id] ?? null;
}
const loads = new Map();
function loadArt(id) {
  if (!loads.has(id)) loads.set(id, lazy(id)().then((art) => { (LAZY[id] ? FPGA : MCU_ART)[id] = art; for (const fn of [...waiting]) fn(); }));
  return loads.get(id);
}

// what a board's drawing shows that a connector pin's signal must not cover (#8074): its silkscreen's texts and its
// parts (its LEDs, switches, buttons, digits, their names and their signals' places), boxes { l, t, r, b } in its
// drawing's coordinates, measured once in the page (none where there is no page)
const obstacles = new Map();
/** The boxes a board part `d`'s connector signals keep off (its drawing's), or null while its drawing is not loaded. */
function boardObstacles(d) {
  const id = d.art ?? d.board;
  if (obstacles.has(id)) return obstacles.get(id);
  const fpga = FPGA[id];
  if (!fpga || typeof document === 'undefined') return null;
  const a = BOARD_ART[id], board = BOARDS.find((b) => b.id === d.board);
  const s = sv('svg', { width: a.w, height: a.h, class: 'circuit-editor bd-pin-measure', style: 'position: fixed; left: 0; top: 0; visibility: hidden; pointer-events: none' });
  const art = sv('g', {});
  art.append(svgEl(a.w, a.h, fpga[0](board)));
  // (a part's signal's place: the emulator's label, 50 pixels at most)
  for (const q of fpga[1](board)) if (q.kind === 'port') art.append(sv('rect', { x: q.x - 25, y: q.y, width: 50, height: 11 })); else placed(art, q);
  s.append(art);
  document.body.append(s);
  const o = s.getBoundingClientRect();
  const els = [...art.querySelectorAll('.emu-pcb-art text'), ...[...art.children].slice(1)].filter((e) => e.tagName !== 'text' || e.textContent.trim());
  const boxes = els.map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => ({ l: r.left - o.left, t: r.top - o.top, r: r.right - o.left, b: r.bottom - o.top }));
  s.remove();
  obstacles.set(id, boxes);
  return boxes;
}
/** A board as its variant `v` makes it (#8451: the Arty A7-100's FPGA marked XC7A100T): its device, its resources'
 *  overrides; the board itself when it has no such variant. */
const variantOf = (b, v) => {
  const x = v && b?.variants?.find((q) => q.id === v);
  if (!x) return b;
  const ov = x.resourceOverrides ?? {};
  return { ...b, device: { ...x.device }, resources: b.resources.map((r) => (ov[r.name] ? { ...r, ...ov[r.name] } : r)) };
};

/** The body of a board part, appended to g (its pins are circuit-draw.js's); `sig` the design's signals at its package
 *  pins (core/bench-signals.js partSignals', #8070), each drawn at its part as the Board Emulator does; `inside` (Show
 *  inside, #8225): its chip drawn wired to its I/O, `device` its project's ({ part, package }). */
export function drawBoard(g, p, d, live = null, sig = null, { inside = false, device = null } = {}) {
  // (a board with a VGA module on a header, #6749: its base board's drawing, the module over the pins it covers)
  const id = d.art ?? d.board, a = BOARD_ART[id], k = P / a.pitch;
  const ox = p.x * P - a.pin1[0] * k, oy = p.y * P - a.pin1[1] * k, w = a.w * k, ht = a.h * k;
  // (its body: what selects it; its outline over the drawing, lit when selected)
  g.append(sv('rect', { x: ox, y: oy, width: w, height: ht, rx: 4, class: 'circ-board-body' }));
  if (lazy(id) && !drawn(id)) {
    loadArt(id);
    g.append(sv('rect', { x: ox, y: oy, width: w, height: ht, rx: 4, class: 'circ-board-outline' }), sv('text', { x: ox, y: oy + ht + 14, class: 'circ-label', 'data-no-i18n': 'true' }, p.label || p.id));
    return;
  }
  const art = sv('g', { class: 'circ-board-art', transform: `translate(${ox} ${oy}) scale(${k})`, 'data-no-i18n': 'true' });
  const fpga = FPGA[id];
  if (fpga) {
    const board = variantOf(BOARDS.find((b) => b.id === d.board), p.variant);
    art.append(svgEl(a.w, a.h, fpga[0](board)));
    // (its silkscreen dark on a white board, its signals too)
    const places = fpga[1](board), ink = places.some((q) => q.kind === 'silk' && q.ink);
    for (const q of places) placed(art, q, live);
    if (sig) for (const q of places.filter((x) => x.kind === 'port')) signalAt(art, q, resourceSignal(board, sig, q.res, q.k), ink);
    // (and at its connectors' pins, its Pmods' JA1…, #8074)
    if (sig) art.append(...headerSignals(d, (loc) => sig[loc] ?? null, boardObstacles(d)));
    // (Show inside, #8225: its chip, its I/O's connection points, the constraints' wires)
    if (inside && hasBoardChip(d)) drawBoardChip(art, d, places, sig, device);
  } else if (explorerOfBoard(d.board)) {
    // (the Explorer 16/32's: the System Emulator's drawing, #5484; its LEDs, buttons, LCD, R6 and TC1047A where they are,
    // live on the bench's run, #8362)
    art.append(svgEl(a.w, a.h, explorerArt(explorerOfBoard(d.board).mark)));
    drawExplorerParts(art, d.board, live);
    if (inside && hasMcuChip(d)) drawMcuChip(art, d);
  } else if (MCU_ART[id]?.picdemArt) {
    // (the PICDEM 2 Plus's and the PICDEM 4's, their parts live on the bench's run, #5506, #10068)
    const { mcu: chip } = nodeMcuBoard({ board: d.board, mcu: p.mcu });
    art.append(svgEl(a.w, a.h, MCU_ART[id].picdemArt(chip)));
    MCU_ART[id].drawPicdemParts(art, live, chip);
  } else {
    // (an Arduino's LED L and power LED; an ESP32's power LED, #5495, #6645; a Pico's LED, no power LED, #5898, #6644, a Pico
    // W's none live, its wireless chip's, #8515; a XIAO ESP32S3's on GPIO21, a D1 mini's, a NodeMCU's or an ESP32 DevKit V1's on GPIO2, #10123; a
    // micro:bit on its edge connector's breakout, #6646; an STM32 board's LED and power LED, #6647; an MSP430 LaunchPad's,
    // #6648; the micro:bit's display and buttons, the LaunchPads' LEDs and buttons, the Nucleo's B1, live on the bench's
    // run, #8366; their tips, the LED's name and pin, the power LED's, #8517)
    // (its LEDs lit in their own colours, red where no document of its maker's gives one, #10541)
    const colourOf = (k) => (LED_COLOURS[d.board]?.[k] ? ` circ-bd-${LED_COLOURS[d.board][k]}` : '');
    const { art: body, l, on } = MCU_ART[d.board] ? MCU_ART[d.board](d.board) : mcuBoard(d.board)?.arch === 'esp32' ? esp32BoardArt(d.board) : d.board === 'microbit-v2' ? microbitArt({ breakout: true }) : STM32_ARTS.includes(d.board) ? stm32Art(d.board) : MSP430_ARTS.includes(d.board) ? msp430Art(d.board) : mcuType(mcuBoard(d.board)) === 'rp2040' ? picoArt(d.board) : arduinoArt(mcuBoard(d.board));
    art.append(svgEl(a.w, a.h, body), ...(l && (mcuBoard(d.board)?.led || !mcuBoard(d.board)?.network) ? [tipped(sv('circle', { cx: l.x, cy: l.y, r: 6, class: `circ-bd-led${colourOf('led')}${live?.led > 0.05 ? ' circ-bd-on' : ''}`, ...(live?.led > 0.05 ? { 'fill-opacity': 0.3 + 0.7 * live.led } : {}) }), ledTip(d.board))] : []), ...(on ? [tipped(sv('circle', { cx: on.x, cy: on.y, r: 6, class: `circ-bd-led${colourOf('power')} circ-bd-on` }), 'Power')] : []));
    drawMcuParts(art, d.board, live);
    // (Show inside, #8225: its microcontroller and the board's fixed wiring)
    if (inside && hasMcuChip(d)) drawMcuChip(art, d);
  }
  g.append(art, ...(VGA_OVER[d.board] ? [vgaModule(p, VGA_OVER[d.board])] : []), sv('rect', { x: ox, y: oy, width: w, height: ht, rx: 4, class: 'circ-board-outline' }),
    sv('text', { x: ox, y: oy + ht + 14, class: 'circ-label', 'data-no-i18n': 'true' }, p.label || p.id));
}

// a VGA module on a board's header (#6749): its board over the header's pins it covers (`over`, the part's grid), its
// DB-15 connector, its name; over two headers apart (a list, #6902), a board on each, the connector and the name on the
// widest
function vgaModule(p, { over, module }) {
  const rects = [over].flat(), widest = rects.reduce((a, o) => ((o.x1 - o.x0 + 1) * (o.y1 - o.y0 + 1) > (a.x1 - a.x0 + 1) * (a.y1 - a.y0 + 1) ? o : a));
  return sv('g', { class: 'circ-vga', 'data-no-i18n': 'true' }, ...rects.flatMap((o) => vgaBoardOver(p, o, o === widest ? module : null)));
}
// a VGA module's board over the pins of one rectangle, with its DB-15 and its name when `module`
function vgaBoardOver(p, over, module) {
  const x = (p.x + over.x0 - 0.6) * P, y = (p.y + over.y0 - 0.6) * P, w = (over.x1 - over.x0 + 1.2) * P, h = (over.y1 - over.y0 + 1.2) * P;
  // (its connector along the module: across a tall one, turned)
  const tall = h > w, [L, T] = tall ? [h, w] : [w, h];
  const cw = Math.min(L * 0.7, 3.2 * P), ch = Math.min(T * 0.45, 1.1 * P), cx = x + w / 2, cy = y + h / 2 - (!tall && h > 1.6 * P ? ch * 0.4 : 0);
  const db15 = tall ? `M${cx - ch / 2},${cy - cw / 2}v${cw}l${ch},${-cw * 0.08}v${-cw * 0.84}z` : `M${cx - cw / 2},${cy - ch / 2}h${cw}l${-cw * 0.08},${ch}h${-cw * 0.84}z`;
  const board = sv('rect', { x, y, width: w, height: h, rx: 3, class: 'circ-vga-board' });
  return !module ? [board] : [board, sv('path', { d: db15, class: 'circ-vga-db15' }),
    sv('text', { x: cx, y: tall ? cy + cw / 2 + 11 : h > 1.6 * P ? cy + ch / 2 + 11 : y + h - 3, 'text-anchor': 'middle', class: 'circ-bd-silk circ-vga-name' }, module)];
}

// one of an FPGA board's parts at its place (x its middle, y its top: the board's places, emulator-basys2.js basys2Places),
// drawn as it shows it off: an LED dark, a switch down, a button up, a digit dark, the power switch on (lying: `flat`,
// the EDGE Spartan 6's, #6750, the Urbana's, its middle `dx` right of x and its ON side the left, `onLeft`, #8452; a red push button: `round`, Terasic's, #6758); a name dark on a white board (`ink`, the Arty S7's)
/** A board part's name, as its board's places give it (#8372: its drawn element's `data-part`, I/O Pin Planning's
 *  targets'): led3, sw0, btn_n, an2 (a digit), an RGB LED's rgb_red…; null for a place of no part. */
export const partName = (q) => q.part ?? ({ led: `led${q.k}`, sw: `${q.res ?? 'sw'}${q.k}`, digit: `an${q.k}`, btn: q.res ?? `btn${q.k}`, power: 'power' })[q.kind] ?? null;

function placed(art, q, live = null) {
  const { x, y } = q, named = { 'data-part': partName(q) };
  // (tried on the bench, #7785: `live` what the board shows ({ leds, digits }, core/bench-emu.js boardStates') and its
  // switches' and buttons' states ({ sw, btn }: { res+k: on }); a switch or a button a Try it's input, its resource and
  // index its lever)
  const input = (kind, res) => (live ? { 'data-input': kind, 'data-res': res, 'data-lever': String(q.k) } : {});
  if (q.kind === 'silk') art.append(sv('text', { x, y: y + 7, 'text-anchor': 'middle', class: q.ink ? 'circ-bd-silk circ-bd-silk-dark' : 'circ-bd-silk' }, q.text));
  else if (q.kind === 'led') {
    const v = live?.leds?.[q.num ?? q.k] ?? 0;
    art.append(sv('rect', { ...named, x: x - q.w / 2, y, width: q.w, height: q.h, rx: 2, class: `circ-bd-led${v > 0.05 ? ` circ-bd-on circ-bd-${q.colour ?? 'green'}` : ''}`, ...(v > 0.05 ? { 'fill-opacity': 0.3 + 0.7 * v } : {}) }));
  } else if (q.kind === 'ws2812') {
    // (a WS2812, #8368: its colour, [r, g, b] (core/ws2812.js), at its brightest hue, as bright as its brightest channel)
    const c = live?.ws2812, m = c ? Math.max(...c) : 0;
    art.append(sv('circle', { cx: x, cy: y + q.h / 2, r: q.w / 2, class: `circ-bd-ws2812${m ? ' circ-bd-on' : ''}`, 'data-part': q.part,
      ...(m ? { 'data-rgb': c.join(','), style: `fill: rgb(${c.map((v) => Math.round((v * 255) / m)).join(', ')})`, 'fill-opacity': (0.35 + (0.65 * m) / 255).toFixed(2) } : {}) }));
  } else if (q.kind === 'sw') {
    const res = q.res ?? 'sw', on = !!live?.ins?.[`${res}${q.k}`];
    art.append(sv('g', { ...named, ...input('bd-sw', res) }, sv('rect', { x: x - q.w / 2, y, width: q.w, height: q.h, rx: 2, class: 'circ-bd-sw' }),
      sv('rect', { x: x - q.w * 0.35, y: y + q.h * (on ? 0.07 : 0.54), width: q.w * 0.7, height: q.h * 0.39, rx: 1, class: 'circ-bd-sw-knob' })));
  } else if (q.kind === 'btn') {
    const res = q.res ?? 'btn', on = !!live?.ins?.[`${res}${q.k}`];
    art.append(sv('g', { ...named, ...input('bd-btn', res) }, sv('rect', { x: x - q.w / 2, y, width: q.w, height: q.h, rx: 3, class: `circ-bd-btn circ-bd-btn-${q.look}${on ? ' circ-bd-pressed' : ''}` }),
      sv('circle', { cx: x, cy: y + q.h / 2, r: q.w * (on ? 0.22 : 0.26), class: `circ-bd-cap circ-bd-cap-${q.look}` })));
  } else if (q.kind === 'digit') {
    const dg = makeDigit(), s = dg.el, w = q.w ?? 36;
    if (live?.digits) dg.set(live.digits[q.k] ?? null);
    s.setAttribute('x', x - w / 2); s.setAttribute('y', y); s.setAttribute('data-part', named['data-part']);
    if (q.w) { s.setAttribute('width', q.w); s.setAttribute('height', q.h); }
    art.append(s);
  } else if (q.kind === 'power') powerSwitch(art, q, { ...named, ...input('bd-power', 'power') }, !live?.off);
  else if (q.kind === 'lcd') lcdCells(art, q, live);   // (its character LCD's text, #8372)
  else if (q.kind === 'knob') knobPart(art, q, live);   // (its rotary encoder, #8496)
}

// a board's rotary encoder on the bench (#8496: the Spartan-3E's and -3A's Starter Kits'), turned as a circuit's encoder
// is (web/js/circuit-draw-encoder.js): its knob, its mark at its angle (`live.knob` its detents, a detent 18°), pushed
// while held (rot_center, a button's input), ↺ and ↻ on its sides a detent each way (data-input bd-turn, data-lever −1 or
// 1; tried on the bench only); q its middle x and its top y, `r` its radius
function knobPart(art, q, live) {
  const { x, r } = q, cy = q.y + r, on = !!live?.ins?.rot_center0, angle = (((live?.knob ?? 0) % ENCODER_DETENTS) * 360) / ENCODER_DETENTS;
  const input = (kind, res, lever) => (live ? { 'data-input': kind, 'data-res': res, 'data-lever': String(lever) } : {});
  art.append(sv('g', { class: `circ-enc-knob circ-bd-knob${on ? ' down' : ''}`, 'data-part': 'rot', ...input('bd-btn', 'rot_center', 0) },
    sv('circle', { cx: x, cy, r }),
    sv('line', { x1: x, y1: cy, x2: x, y2: cy - r * 0.85, class: 'circ-enc-mark', transform: `rotate(${angle} ${x} ${cy})` })));
  if (live) art.append(...[['↺', -1, 'rot-ccw'], ['↻', 1, 'rot-cw']].map(([glyph, dir, part]) => sv('g', { class: 'circ-enc-turn circ-bd-turn', 'data-part': part, ...input('bd-turn', 'rot', dir) },
    sv('circle', { cx: x + dir * r * 1.75, cy: cy - r * 1.1, r: r * 0.45 }),
    sv('text', { x: x + dir * r * 1.75, y: cy - r * 1.1 + r * 0.22, 'text-anchor': 'middle', 'data-no-i18n': 'true', style: `font-size: ${Math.round(r * 0.6)}px` }, glyph))));
}

// a board's character LCD on the bench's Try it (#8372: the Spartan-3E's and -3A's Starter Kits', the DE2-115's): its two
// rows of 16 cells where the board's glass has them (q: the first cell's row's middle x, its top y; a cell's pitch and
// size), `live.lcd` its rows' character codes (core/bench-emu.js fpgaShows'; null: off), a custom character (0–15)
// drawn from its dots (`live.cgram`, 8 rows of 5 a character), a code past the ROM's ASCII left blank
// a board's power switch (#8504: a control of the bench's run, `on` drawn up, off down; lying, `flat`, its ON side the
// left with `onLeft`; a red push button, `round`, pressed when off)
function powerSwitch(art, q, named, on) {
  const { x, y } = q;
  if (q.flat) {
    const left = on === !!q.onLeft, dx = q.dx ?? 0;
    art.append(sv('g', named, sv('rect', { x: x + dx - 31, y, width: 62, height: 20, rx: 2, class: 'circ-bd-sw' }), sv('rect', { x: x + dx + (left ? -29 : 2), y: y + 2, width: 26, height: 16, rx: 1, class: 'circ-bd-pow-knob' })));
  } else if (q.round) art.append(sv('g', named, sv('circle', { cx: x, cy: y + 13, r: on ? 13 : 11, class: 'circ-bd-pow-red' })));
  else art.append(sv('g', named, sv('rect', { x: x - 8, y, width: 16, height: 36, rx: 2, class: 'circ-bd-sw' }), sv('rect', { x: x - 7, y: y + (on ? 2 : 19), width: 14, height: 15, rx: 1, class: 'circ-bd-pow-knob' })));
}

function lcdCells(art, q, live) {
  const rows = live?.lcd;
  if (!Array.isArray(rows)) return;
  const x0 = q.x - (15 * q.cellW + q.cw) / 2, cg = live.cgram ?? [];
  rows.slice(0, 2).forEach((line, r) => {
    const codes = typeof line === 'string' ? [...line].map((c) => c.charCodeAt(0)) : line;
    const y = q.y + r * q.cellH, text = codes.map((c) => (c >= 0x20 && c < 0x7e ? String.fromCharCode(c) : ' ')).join('');
    const row = sv('g', { class: 'circ-bd-lcd', 'data-row': String(r), 'data-text': text.trimEnd() });
    codes.forEach((c, i) => {
      const x = x0 + i * q.cellW;
      if (c >= 0x20 && c < 0x7e && c !== 0x20) row.append(sv('text', { x: x + q.cw / 2, y: y + q.ch * 0.8, 'text-anchor': 'middle', 'font-size': q.ch * 0.8 }, String.fromCharCode(c)));
      else if (c < 16) {
        // (its 5 x 8 dots, those on)
        const dx = q.cw / 5, dy = q.ch / 8, base = (c & 7) * 8;
        for (let j = 0; j < 8; j++) for (let k = 0; k < 5; k++) if ((cg[base + j] >> (4 - k)) & 1) row.append(sv('rect', { x: x + k * dx, y: y + j * dy, width: dx * 0.85, height: dy * 0.85 }));
      }
    });
    art.append(row);
  });
}

// the design's signal at a board's part where the Board Emulator writes it (its `port` place, under the part's silkscreen,
// #8070): the port its constraints put there, a dash where none is (dimmed), the emulator's yellow (dark on a white board)
function signalAt(art, q, s, ink) {
  // (written downwards where the emulator writes it so, a `vport`'s: the DE10-Nano's LEDs, the Elbert V2's)
  const down = /vport/.test(q.wrap ?? '');
  const t = sv('text', { x: q.x, y: down ? q.y + 2 : q.y + 8, 'text-anchor': down ? 'start' : 'middle', class: `circ-bd-port${s === '—' ? ' nc' : ''}${ink ? ' circ-bd-port-dark' : ''}`,
    'data-port': `${q.res}${q.k ?? 0}`, ...(down ? { transform: `rotate(90 ${q.x} ${q.y + 2})`, 'dominant-baseline': 'central' } : {}) }, s);
  // (as wide as the emulator's label at most, 50 px: a longer name cut, the whole one in its tip)
  if (s.length > 9) { t.textContent = `${s.slice(0, 8)}…`; t.append(sv('title', {}, s)); }
  art.append(t);
}

// a bench's instruments that are a System's nodes (#6433, core/circuit-boards.js INSTRUMENTS): a Terminal, a computer's
// screen on its stand, its prompt, its USB-serial cable's end (TX, RX: its pins) under it; an MQTT broker, a server's
// case, its name. Each with its node's id (its label) under it.
const txt = (x, y, s, cls) => sv('text', { x, y, 'text-anchor': 'middle', class: cls, 'data-no-i18n': 'true' }, s);
// the lines a Terminal's screen shows on the bench's run: its text's last ones, each cut to the screen's width
const TERM_LINES = 5, TERM_COLS = 24;
const lastLines = (text) => String(text).replace(/\r/g, '').split('\n').slice(-TERM_LINES).map((l) => (l.length > TERM_COLS ? l.slice(-TERM_COLS) : l));

/** The body of a Terminal or an MQTT broker (`d` its definition), appended to g; `live`, on the bench's run (#7785): a
 *  Terminal's { text } received, its last lines on its screen, which a click types into (data-input term). */
export function drawNodePart(g, p, d, live = null) {
  const ox = (p.x + d.size.x0) * P, oy = (p.y + d.size.y0) * P, w = (d.size.x1 - d.size.x0) * P, ht = (d.size.y1 - d.size.y0) * P, cx = ox + w / 2;
  if (d.node === 'terminal') {
    // (its screen and stand over its cable's end, a header of its two pins at its place)
    const sh = ht - P * 2.5;
    g.append(sv('rect', { x: ox, y: oy, width: w, height: sh, rx: 4, class: 'circ-node-case' }),
      sv('rect', { x: ox + P * 0.4, y: oy + P * 0.4, width: w - P * 0.8, height: sh - P * 0.8, rx: 2, class: 'circ-node-screen' }),
      sv('path', { d: `M${cx - P * 0.5},${oy + sh}h${P}l${P * 0.4},${P * 0.8}h${-P * 1.8}z`, class: 'circ-node-case' }),
      sv('rect', { x: p.x * P - P * 0.5, y: p.y * P - P * 0.5, width: P * 2, height: P, rx: 2, class: 'circ-node-plug' }),
      txt(ox + P * 1.4, oy + P * 1.4, '>_', 'circ-node-prompt'));
    if (live) {
      const lines = lastLines(live.text ?? '');
      g.append(sv('g', { 'data-input': 'term' }, sv('rect', { x: ox + P * 0.4, y: oy + P * 0.4, width: w - P * 0.8, height: sh - P * 0.8, rx: 2, class: 'circ-node-screen circ-term-live' }),
        ...lines.map((l, i) => sv('text', { x: ox + P * 0.7, y: oy + P * 1.3 + i * P * 0.7, class: 'circ-term-text', 'data-no-i18n': 'true' }, l))));
    }
  } else {
    g.append(sv('rect', { x: ox, y: oy, width: w, height: ht, rx: 4, class: 'circ-node-case' }),
      ...[1, 2, 3].map((k) => sv('rect', { x: ox + P * 0.4, y: oy + k * P * 1.1 - P * 0.6, width: w - P * 0.8, height: P * 0.8, rx: 2, class: 'circ-node-screen' })),
      txt(cx, oy + ht - P * 0.5, 'MQTT', 'circ-node-name'));
  }
  g.append(txt(cx, oy + ht + 14, p.label || p.id, 'circ-label'));
}
