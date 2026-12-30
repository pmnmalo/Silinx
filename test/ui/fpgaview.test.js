// UI: View Implemented Design (FPGA) — the chip with the used sites coloured by module, a site's
// logic and connections, nets and the clock network, zoom, and the Design hierarchy and the chip
// selecting each other's modules. The routed design is the XDL fixture (packages/silinx-fpga/test/fixtures/fpga), put in
// the project's build folder as the 'fpgaview' step of ISE would (no ISE needed).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk, a : in std_logic; y : out std_logic); end top;
architecture rtl of top is
  signal q : std_logic;
begin
  u1: entity work.sub port map (clk => clk, a => a, q => q);
  y <= a or q;
end rtl;
`;
const SUB = `library ieee; use ieee.std_logic_1164.all;
entity sub is port (clk, a : in std_logic; q : out std_logic); end sub;
architecture rtl of sub is
  signal r : std_logic := '1';
begin
  process (clk) begin if rising_edge(clk) then r <= a and not r; end if; end process;
  q <= r;
end rtl;
`;

// (its sources in the device's folder: the root's src/ is the bench's own since #7429, #7690)
async function routedProject(name) {
  await makeProject(env, { name, files: { 'xc3s250e/src/top.vhd': TOP, 'xc3s250e/src/sub.vhd': SUB }, top: 'top' });
  const build = path.join(env.server.workspace, name, 'build');
  await fs.mkdir(build, { recursive: true });
  await fs.writeFile(path.join(build, 'top.ncd'), 'NCD');
  const old = new Date(Date.now() - 60000);
  await fs.utimes(path.join(build, 'top.ncd'), old, old);
  for (const f of ['top.xdl', 'device.xdlrc']) await fs.copyFile(path.join(ROOT, 'packages', 'silinx-fpga', 'test', 'fixtures', 'fpga', f), path.join(build, f));
}
const V = '.doc:not([hidden]) .fv';
const idxOf = (page, inst) => page.eval(async (n) => (await (await fetch(`/api/projects/${window.Silinx.project.name}/fpga-view`)).json()).insts.findIndex((i) => i.name === n), inst);

uiTest('FPGA view: chip, modules, a site\'s logic and connections, nets, clock network, zoom; hierarchy and chip select each other', E, async (page) => {
  await routedProject('FpgaPj');
  await page.openProject('FpgaPj');
  // Processes ▸ Implement Design ▸ Place & Route ▸ View Implemented Design (FPGA); here from Tools
  assert.ok(await page.eval(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent === 'View Implemented Design (FPGA)')));
  await page.menu('Tools', 'Implemented Design (FPGA View)');
  await page.waitFor(() => window.Silinx.active?.id === 'fpgaview' && document.querySelector('.doc:not([hidden]) .fv-site'), [], { what: 'FPGA view open' });
  assert.equal(await page.eval(() => window.Silinx.active.title), 'FPGA (top)');
  // the chip: 7 placed sites drawn (the unplaced one is not), the free sites in one path
  const chip = await page.eval((v) => ({
    used: document.querySelectorAll(`${v} .fv-site`).length,
    free: !!document.querySelector(`${v} .fv-site-free`)?.getAttribute('d'),
    legend: [...document.querySelectorAll(`${v} .fv-mod`)].map((r) => [r.querySelector('.fv-mod-name').textContent, r.querySelector('.fv-mod-n').textContent]),
    util: [...document.querySelectorAll(`${v} .fv-util tr`)].map((r) => [r.cells[0].textContent, r.cells[1].textContent]),
    colours: new Set([...document.querySelectorAll(`${v} .fv-site`)].map((r) => r.style.fill)).size,
  }), V);
  assert.equal(chip.used, 7);
  assert.ok(chip.free);
  assert.deepEqual(chip.legend, [['u1 — sub', '2'], ['top (top level)', '5']]);
  assert.deepEqual(chip.util, [['IOBs', '3 / 4'], ['Global clock buffers', '1 / 1'], ['Slices', '3 / 8'], ['Block RAMs', '0 / 1'], ['Multipliers / DSPs', '0 / 1']]);
  assert.equal(chip.colours, 2, 'one colour per module');

  // a site of u1: its LUT (signal names, without the module path), flip-flop, carry, connections; u1 selected in the hierarchy
  const q = await idxOf(page, 'u1/q');
  await page.click(`${V} .fv-site[data-i="${q}"]`);
  await page.waitFor((v) => /SLICE_X1Y5/.test(document.querySelector(`${v} .fv-detail`).textContent), [V], { what: 'site details' });
  const det = await page.eval((v) => document.querySelector(`${v} .fv-detail`).innerText, V);
  assert.match(det, /Module\s+u1 — sub/);
  assert.match(det, /F u1\/q_next\n= \(a_IBUF · ¬q\)/);
  assert.match(det, /FFX u1\/q/);
  assert.match(det, /clock clk_BUFGP/);
  assert.match(det, /initial value 1/);
  assert.match(det, /XORF u1\/Madd_cnt_xor<0> carry chain/);
  assert.match(det, /Connections[\s\S]*CLK\s+clk_BUFGP/);
  await page.waitFor(() => document.querySelector('#hier .row.sel .lbl')?.textContent === 'u1 : sub', [], { what: 'u1 selected in the hierarchy' });
  // inside the slice: LUT F and FFX used (in the module's colour), LUT G and FFY not; the carry chain; pins with signals
  const inside = await page.eval((v) => ({
    on: [...document.querySelectorAll(`${v} .fv-slice .fv-sb.on`)].map((g) => g.dataset.bel),
    off: [...document.querySelectorAll(`${v} .fv-slice .fv-sb:not(.on)`)].map((g) => g.dataset.bel),
    pins: [...document.querySelectorAll(`${v} .fv-slice .fv-sp.on`)].map((t) => t.firstChild.textContent),
    fill: document.querySelector(`${v} .fv-slice .fv-sb.on rect`).style.fill === document.querySelector(`${v} .fv-site.sel`).style.fill,
  }), V);
  assert.deepEqual(inside.on.sort(), ['CYMUXF', 'F', 'FFX', 'XORF']);
  assert.deepEqual(inside.off.sort(), ['CYMUXG', 'FFY', 'G', 'XORG']);
  assert.deepEqual(inside.pins.sort(), ['CLK', 'F1', 'F2', 'XQ']);
  assert.ok(inside.fill, 'the used parts in the colour of the module');
  // how LUT F implements its function: truth table with the signal names, the 16 memory bits, INIT
  const lut = await page.eval((v) => {
    const c = document.querySelector(`${v} .fv-cell[data-cell="F"]`);
    return {
      head: [...c.querySelectorAll('.fv-tt tr:first-child th div')].map((d) => d.textContent),
      rows: [...c.querySelectorAll('.fv-tt tr')].slice(1).map((r) => [...r.cells].map((x) => x.textContent).join('')),
      mem: [...c.querySelectorAll('.fv-mem span')].map((x) => x.textContent).join(''),
      init: c.querySelector('.fv-lut').textContent.match(/INIT = (\w+)/)?.[1],
    };
  }, V);
  assert.deepEqual(lut.head, ['a_IBUF', 'q']);
  assert.deepEqual(lut.rows, ['000', '010', '101', '110']);
  assert.equal(lut.mem, '0010001000100010', 'address 15 … 0');
  assert.equal(lut.init, '2222');
  // a pin of the slice shows its net; Enlarge widens the panel
  await page.eval((v) => [...document.querySelectorAll(`${v} .fv-slice .fv-sp.on`)].find((t) => t.firstChild.textContent === 'F1').dispatchEvent(new MouseEvent('click')), V);
  await page.waitFor((v) => /^Net a_IBUF/.test(document.querySelector(`${v} .fv-info`).textContent), [V], { what: 'pin F1 -> net a_IBUF' });
  await page.click(`${V} .fv-enlarge`);
  assert.ok(await page.eval((v) => document.querySelector(`${v} .fv-side`).classList.contains('wide'), V));
  await page.click(`${V} .fv-enlarge`);
  // the other slices of the CLB: 4 buttons, the used ones enabled; u1/r is in SLICE_X0Y4
  const clb = await page.eval((v) => [...document.querySelectorAll(`${v} .fv-clb-s`)].map((b) => [b.textContent, b.disabled, b.classList.contains('cur')]), V);
  assert.deepEqual(clb, [['X0Y4', false, false], ['X0Y5', true, false], ['X1Y4', true, false], ['X1Y5', false, true]]);
  await page.click(`${V} .fv-clb-s`, { text: 'X0Y4' });
  await page.waitFor((v) => /SLICE_X0Y4/.test(document.querySelector(`${v} .fv-detail`).textContent), [V], { what: 'the other slice' });
  assert.match(await page.eval((v) => document.querySelector(`${v} .fv-cell[data-cell="G"] .fv-eq`).textContent, V), /^= \(q ⊕ GLOBAL_LOGIC1\)$/);
  await page.click(`${V} .fv-site[data-i="${q}"]`);
  await page.waitFor((v) => /SLICE_X1Y5/.test(document.querySelector(`${v} .fv-detail`).textContent), [V]);
  // its connections are drawn
  assert.ok(await page.eval((v) => document.querySelectorAll(`${v} .fv-conn line`).length, V) >= 3);
  // a net from the details: its loads and the tiles of its routing
  await page.click(`${V} .fv-detail a.fv-net`, { text: 'a_IBUF' });
  await page.waitFor((v) => document.querySelectorAll(`${v} .fv-picked line`).length === 2, [V], { what: 'net a_IBUF drawn' });
  assert.equal(await page.eval((v) => document.querySelectorAll(`${v} .fv-picked .fv-route`).length, V), 3);
  assert.match(await page.eval((v) => document.querySelector(`${v} .fv-info`).textContent, V), /^Net a_IBUF: 2 load\(s\), 3 routing switch\(es\) in 3 tile\(s\)$/);
  // the net is marked in the nets list, which is not rebuilt by a selection (the same row elements)
  const rows = await page.eval((v) => { window.__fvRows = [...document.querySelectorAll(`${v} .fv-netrow`)]; return window.__fvRows.filter((r) => r.classList.contains('sel')).map((r) => r.querySelector('a').textContent); }, V);
  assert.deepEqual(rows, ['a_IBUF']);
  await page.click(`${V} .fv-site[data-i="${q}"]`);
  await page.waitFor((v) => !document.querySelector(`${v} .fv-picked`), [V], { what: 'site selected again' });
  assert.deepEqual(await page.eval((v) => {
    const now = [...document.querySelectorAll(`${v} .fv-netrow`)];
    return { same: now.length === window.__fvRows.length && now.every((r, k) => r === window.__fvRows[k]), sel: now.filter((r) => r.classList.contains('sel')).length };
  }, V), { same: true, sel: 0 });
  // the clock network
  await page.click(`${V} .fv-bar .btn`, { text: 'Clock network' });
  await page.waitFor((v) => document.querySelectorAll(`${v} .fv-clock line`).length === 2, [V], { what: 'clock network' });
  assert.ok(await page.eval((v) => [...document.querySelectorAll(`${v} .fv-bar .btn`)].find((b) => b.textContent === 'Clock network').classList.contains('on'), V));
  // nets list: the clock first; search
  assert.equal(await page.eval((v) => document.querySelector(`${v} .fv-netrow a`).textContent, V), 'clk_BUFGP');
  await page.click(`${V} .fv-search`);
  await page.type('obuf');
  await page.waitFor((v) => [...document.querySelectorAll(`${v} .fv-netrow a`)].map((a) => a.textContent).join() === 'y_OBUF', [V], { what: 'search y_OBUF' });

  // hierarchy -> chip: u1 lights up its 2 sites; the top module shows everything again (selected in Design, the chip
  // Implement's)
  // (the Implementation tab, #8388: the FPGA view brought back by its tab)
  const impl = async () => {
    await page.implementation();
    await page.eval(() => window.SilinxApp.openDoc({ id: 'fpgaview' }));
  };
  await page.treeRow('#hier', 'top', { exact: false });
  await impl();
  await page.waitFor((v) => !document.querySelector(`${v} .fv-svg`).classList.contains('fv-dim'), [V]);
  await page.treeRow('#hier', 'u1 : sub');
  await impl();
  await page.waitFor((v) => document.querySelectorAll(`${v} .fv-site.hl`).length === 2 && document.querySelector(`${v} .fv-svg`).classList.contains('fv-dim'), [V], { what: 'u1 highlighted' });
  assert.match(await page.eval((v) => document.querySelector(`${v} .fv-mod.sel .fv-mod-name`).textContent, V), /^u1 — sub$/);
  // chip -> hierarchy: the legend's top level selects the top module
  await page.click(`${V} .fv-mod`, { index: 1 });
  await page.waitFor((v) => document.querySelectorAll(`${v} .fv-site.hl`).length === 5, [V], { what: 'top-level sites highlighted' });
  await page.waitFor(() => document.querySelector('#hier .row.sel .lbl')?.textContent === 'top', [], { what: 'top selected in the hierarchy' });

  // zoom in / out / fit (the viewBox)
  const vbw = () => page.eval((v) => document.querySelector(`${v} .fv-svg`).viewBox.baseVal.width, V);
  await page.click(`${V} .fv-bar [data-act=fit]`);   // (picking a net zoomed to it; the shared zoom tools, #8601)
  const w0 = await vbw();
  await page.click(`${V} .fv-bar [data-act=zin]`);
  assert.ok(await vbw() < w0 * 0.85, 'zoomed in');
  await page.click(`${V} .fv-bar [data-act=zout]`);
  await page.click(`${V} .fv-bar [data-act=fit]`);
  assert.ok(Math.abs(await vbw() - w0) < 1, 'back to the whole chip');
  // an I/O pad
  await page.click(`${V} .fv-site[data-i="${await idxOf(page, 'y')}"]`);
  await page.waitFor((v) => /Package pin\s+P2/.test(document.querySelector(`${v} .fv-detail`).innerText), [V]);
  const io = await page.eval((v) => document.querySelector(`${v} .fv-detail`).innerText, V);
  assert.match(io, /Port\s+y/);
  assert.match(io, /Direction\s+output/);
  assert.match(io, /I\/O standard\s+LVCMOS33/);
  assert.match(io, /Drive\s+12 mA/);
});

uiTest('FPGA view: not placed and routed yet asks to run Implement Design (No: nothing opens); Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NoRoute', files: { 'xc3s250e/src/top.vhd': TOP, 'xc3s250e/src/sub.vhd': SUB }, top: 'top' });
  await page.openProject('NoRoute');
  await page.menu('Tools', 'Implemented Design (FPGA View)');
  await page.waitDialog('View Implemented Design (FPGA)');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), /after Place & Route\. Run Implement Design/);
  await page.dialogButton('No');
  await page.waitNoDialog();
  assert.equal(await page.eval(() => !!window.SilinxApp.findDoc('fpgaview')), false);
  // the view in Portuguese: no untranslated text
  await routedProject('PtPj');
  await page.openProject('PtPj');
  await page.menu('Tools', 'Implemented Design (FPGA View)');
  await page.waitFor(() => window.Silinx.active?.id === 'fpgaview' && document.querySelector('.doc:not([hidden]) .fv-site'));
  await page.click(`${V} .fv-site[data-i="${await idxOf(page, 'u1/q')}"]`);
  await page.waitFor((v) => /SLICE_X1Y5/.test(document.querySelector(`${v} .fv-detail`).textContent), [V]);
  await page.eval(TEXTS);
  const en = await page.eval((v) => window.__uiTexts(document.querySelector(v)), V);
  await page.eval(() => window.SilinxApp.S && import('/js/i18n.js').then((m) => m.setLanguage('pt')));
  await page.waitFor(() => document.documentElement.lang === 'pt');
  const pt = await page.eval((v) => window.__uiTexts(document.querySelector(v)), V);
  assert.deepEqual(untranslated(en, pt, [/^@?(DCMs \/ PLLs|Flip-flops|IOBs)$/]), []);
  assert.match(await page.eval((v) => document.querySelector(`${v} .fv-detail`).innerText, V), /Tabelas de consulta \(LUTs\)[\s\S]*valor inicial 1/);
});

// #2668: the side panel as the Design editors' Properties: its title folds it to a strip (remembered), each section folds
// by its title; on a narrow window it goes over the chip, shown and hidden by the toolbar's ☰ Properties; in Portuguese
uiTest('#2668 FPGA view: the side panel as the Design editors\' Properties: folded to a strip and remembered, its sections plain (#4764), over the chip from the toolbar on a narrow window; Portuguese', E, async (page) => {
  await routedProject('PanelPj');
  await page.setViewport(1366, 768);
  await page.eval(async () => {
    const [{ prefKey }, { PROPS_KEY }] = await Promise.all([import('/js/prefs.js'), import('/js/narrow.js')]);
    localStorage.removeItem(prefKey('silinx.fpgaview.props.folded')); localStorage.removeItem(PROPS_KEY);
  });
  await page.openProject('PanelPj');
  const open = async () => {
    await page.menu('Tools', 'Implemented Design (FPGA View)');
    await page.waitFor(() => window.Silinx.active?.id === 'fpgaview' && document.querySelector('.doc:not([hidden]) .fv-site'), [], { what: 'FPGA view open' });
  };
  await open();
  const look = () => page.eval((v) => {
    const fv = document.querySelector(v), side = fv.querySelector('.fv-side'), shown = (e) => !!e && e.getClientRects().length > 0;
    const toggle = [...fv.querySelectorAll('.fv-bar .btn')].find((b) => /☰/.test(b.textContent));
    return { cap: side.querySelector('.asm-cap').textContent, width: side.offsetWidth, shown: shown(side), over: getComputedStyle(side).position === 'absolute',
      folded: fv.classList.contains('props-folded'), secs: [...side.querySelectorAll('.fv-sec')].map((d) => `${d.querySelector('.fv-sec-title').textContent}${d.tagName === 'DETAILS' ? ' (folds)' : ''}`),
      selection: side.querySelector('.fv-sec .fv-detail').textContent,
      toggle: shown(toggle) ? toggle.textContent : null, canvas: fv.querySelector('.fv-canvas').offsetWidth };
  }, V);
  // a wide window: the panel beside the chip, its four sections open, no ☰ Properties in the toolbar
  let L = await look();
  // (its sections plain, with their heading: the panel folds as a whole, never a section of it; nothing selected, the
  // Selection says nothing, #4764)
  assert.deepEqual({ ...L, canvas: undefined }, { cap: 'Properties', width: 330, shown: true, over: false, folded: false, secs: ['Device', 'Modules', 'Selection', 'Nets'], selection: '', toggle: null, canvas: undefined });
  const wide = L.canvas;
  // folded to a strip: the chip wider; remembered when the view opens again; a click on the strip expands it
  await page.click(`${V} .fv-side .asm-fold`);
  L = await look();
  assert.ok(L.folded && L.width === 24 && L.canvas > wide, JSON.stringify(L));
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('fpgaview')));
  await open();
  assert.deepEqual([(await look()).folded, (await look()).width], [true, 24], 'remembered');
  await page.click(`${V} .fv-side`);
  L = await look();
  assert.ok(!L.folded && L.width === 330, JSON.stringify(L));
  // a narrow window: the panel hidden, ☰ Properties in the toolbar shows it over the chip (the chip's size kept)
  await page.setViewport(900, 700);
  await page.waitFor((v) => !document.querySelector(`${v} .fv-side`).getClientRects().length, [V], { what: 'the panel hidden' });
  L = await look();
  assert.deepEqual([L.shown, L.toggle], [false, '☰ Properties']);
  const narrow = L.canvas;
  await page.click(`${V} .fv-bar .btn`, { text: '☰ Properties' });
  L = await look();
  assert.ok(L.shown && L.over && L.canvas === narrow, JSON.stringify(L));
  // in Portuguese
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('pt')));
  await page.waitFor(() => document.documentElement.lang === 'pt');
  L = await look();
  assert.deepEqual([L.cap, L.toggle, L.secs[0]], ['Propriedades', '☰ Propriedades', 'Dispositivo']);
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('en')));
  await page.click(`${V} .fv-bar .btn`, { text: '☰ Properties' });
  assert.equal((await look()).shown, false, 'hidden again');
  await page.setViewport(1366, 768);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});

// #8601: the FPGA view's toolbar as every document's (docs/UI-GUIDELINES.md): the shared zoom tools, Colour by a choice
// of its ⋮ menu (no select), "Not in sync with the sources" at its right end when the sources changed since the
// implementation (no bar under the toolbar), the status line its last line; in Portuguese
uiTest('#8601 FPGA view: the out-of-date notice at the toolbar\'s right end, no bar; the shared zoom tools; Colour by in its ⋮ menu; Portuguese', E, async (page) => {
  await routedProject('StalePj');
  await page.setViewport(1366, 768);
  await page.openProject('StalePj');
  await page.eval(async () => { (await import('/js/state-proc.js')).procState.status.par = 'stale'; });
  await page.menu('Tools', 'Implemented Design (FPGA View)');
  await page.waitFor(() => window.Silinx.active?.id === 'fpgaview' && document.querySelector('.doc:not([hidden]) .fv-site'), [], { what: 'FPGA view open' });
  const look = () => page.eval((v) => {
    const fv = document.querySelector(v), bar = fv.querySelector(':scope > .fv-bar'), note = bar.querySelector('.gen-banner');
    const shown = (c) => c.getClientRects().length > 0 && getComputedStyle(c).position !== 'absolute';
    const right = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight);
    return {
      children: [...fv.children].map((c) => c.className.split(' ')[0]),
      note: note && { text: note.textContent, cls: note.className, gap: Math.round(right - note.getBoundingClientRect().right),
        after: [...bar.children].filter((c) => c !== note && shown(c) && c.getBoundingClientRect().left >= note.getBoundingClientRect().left - 1).map((c) => c.className) },
      fields: bar.querySelectorAll('select, input').length,
      tools: [...bar.querySelectorAll(':scope > [data-act]')].map((b) => `${b.dataset.act}${b.querySelector('svg') ? ` ${Math.round(b.querySelector('svg').getBoundingClientRect().width)}×${Math.round(b.querySelector('svg').getBoundingClientRect().height)}` : ''}`),
      more: [...bar.querySelectorAll('.tb-more-menu > *')].map((e) => `${e.getAttribute('aria-checked') === 'true' ? '✓ ' : ''}${e.textContent.replace(/^✓/, '')}`),
      last: fv.lastElementChild.classList.contains('doc-status'),
    };
  }, V);
  const L = await look();
  assert.deepEqual(L, {
    children: ['doc-toolbar', 'fv-main', 'doc-status'],
    note: { text: 'Not in sync with the sources', cls: 'gen-banner out-of-sync fv-stale', gap: 0, after: [] },
    // (the icons at the other editors' size, #11649)
    fields: 0, tools: ['zin 16×16', 'zout 16×16', 'fit 16×16'], more: ['Colour by', '✓ Top-level modules'], last: true,
  });
  // the ⋮ menu's Colour by: the module colours kept, the choice checked
  await page.click(`${V} .fv-bar .tb-more-btn`);
  await page.click(`${V} .fv-bar .tb-more-menu [data-value="1"]`);
  assert.equal(await page.eval((v) => document.querySelectorAll(`${v} .fv-mod`).length, V), 2);
  // in Portuguese
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('pt')));
  try {
    await page.waitFor(() => document.documentElement.lang === 'pt');
    const P = await look();
    assert.deepEqual([P.note.text, P.note.gap, P.more], ['Não sincronizado com as fontes', 0, ['Colorir por', '✓ Módulos do nível de topo']]);
  } finally { await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('en'))); }
  // up to date: no notice
  await page.eval(async () => { (await import('/js/state-proc.js')).procState.status.par = 'ok'; });
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('fpgaview')));
  await page.menu('Tools', 'Implemented Design (FPGA View)');
  await page.waitFor(() => window.Silinx.active?.id === 'fpgaview' && document.querySelector('.doc:not([hidden]) .fv-site'), [], { what: 'FPGA view open again' });
  assert.equal((await look()).note, null);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});

// two Basys2 whose tops have one name, `u1` in each an instance of another module: aa's of alpha, bb's of beta (the routed design
// the same fixture's, in each one's build folder: the names are the sources')
uiTest('#11308 two devices\' tops of one name: each one\'s FPGA view names its own modules, and selects them in its own rows', E, async (page) => {
  const NAME = 'FpgaTwins', of = { aa: 'alpha', bb: 'beta' }, ids = Object.keys(of);
  await makeProject(env, { name: NAME, template: 'uart-two-fpga' });
  const at = (p) => `/api/projects/${NAME}/file?path=${encodeURIComponent(p)}`, put = (p, text) => env.server.api('PUT', at(p), text);
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', at('bench.circ.json'), undefined, { text: true }));
  await put('bench.circ.json', JSON.stringify({ ...own, parts: ids.map((label, k) => ({ id: `N${k + 1}`, type: 'fpga-basys2', x: k * 400, y: 0, label, module: 'top' })), wires: [] }, null, 2));
  for (const id of ids) {
    await put(`${id}/src/top.vhd`, TOP.replace('work.sub', `work.${of[id]}`));
    await put(`${id}/src/${of[id]}.vhd`, SUB.replaceAll('sub', of[id]));
    const build = path.join(env.server.workspace, NAME, 'build', 'nodes', id, 'build'), old = new Date(Date.now() - 60000);
    await fs.mkdir(build, { recursive: true });
    await fs.writeFile(path.join(build, 'top.ncd'), 'NCD');
    await fs.utimes(path.join(build, 'top.ncd'), old, old);
    for (const f of ['top.xdl', 'device.xdlrc']) await fs.copyFile(path.join(ROOT, 'packages', 'silinx-fpga', 'test', 'fixtures', 'fpga', f), path.join(build, f));
  }
  await page.openProject(NAME);
  await page.implementation();
  for (const id of ids) {
    const row = `#procs li[data-proc="impl-fpgaview-${id}"] > .row`;
    await page.waitFor((r) => document.querySelector(r), [row], { what: `${id}'s View Implemented Design` });
    await page.eval((r) => document.querySelector(r).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), row);
    await page.waitFor((d) => window.Silinx.active?.id === `fpgaview:${d}` && window.Silinx.active.el.querySelector('.fv-site'), [id], { what: `${id}'s FPGA view`, timeout: 60000 });
  }
  const seen = (sel) => page.eval((ds, q) => ds.map((d) => [...window.SilinxApp.findDoc(`fpgaview:${d}`).el.querySelectorAll(q)].map((e) => e.textContent)), ids, sel);
  assert.deepEqual(await page.eval((ds) => ds.map((d) => window.SilinxApp.findDoc(`fpgaview:${d}`).title), ids), ['FPGA (aa: top)', 'FPGA (bb: top)']);
  assert.deepEqual(await seen('.fv-mod-name'), [['u1 — alpha', 'top (top level)'], ['u1 — beta', 'top (top level)']]);
  // chip -> hierarchy: the device's own row; hierarchy -> chip: the device's own view alone
  const chosen = () => page.eval(() => document.querySelector('#hier .row.sel')?.dataset.key ?? null);
  for (const id of ids) {
    await page.eval((d) => window.SilinxApp.findDoc(`fpgaview:${d}`).el.querySelector('.fv-mod').click(), id);
    assert.equal(await chosen(), `m:${id}:top/u1`);
  }
  await page.eval((ds) => { for (const d of ds) window.SilinxApp.findDoc(`fpgaview:${d}`).view.highlightModule(null); }, ids);
  await page.eval(() => document.querySelector('#hier .row[data-key="m:aa:top/u1"] > .lbl').click());
  await page.waitFor(() => window.SilinxApp.findDoc('fpgaview:aa').el.querySelector('.fv-mod.sel'), [], { what: 'u1 on aa\'s chip' });
  assert.deepEqual(await seen('.fv-mod.sel .fv-mod-name'), [['u1 — alpha'], []]);
  assert.deepEqual(await problems(page), []);
}, { timeout: 180000 });
