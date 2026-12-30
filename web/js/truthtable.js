// Boolean Algebra / Karnaugh Map editor (#2017: it was Truth Table; documents <name>.bool.json, <name>.tt.json before #2065). The inputs (1–16,
// #3939: a large table's rows drawn as they scroll into view, web/js/tt-rows.js) and outputs (any number: the table scrolls, one output at a time
// in the tabs) are named in the toolbar; the truth table is edited by clicking its output cells (0 → 1 → X) or by typing an expression per
// output, its columns reordered by dragging their headers (#5863, web/js/tt-col-drag.js) and edited from their right-click
// menu (#5869, web/js/tt-col-menu.js), the results
// (web/js/tt-results.js): the forms of the fewest gates and of the least delay (#1427), the Karnaugh map's
// (up to 6 inputs) and Quine-McCluskey's simplified function (SOP or POS as clicked, #3939), the map under its result when its
// Show K-map button is pressed (its groups, the minimal solution used chosen there when it has several, #2950, #4057) and
// Quine-McCluskey's steps under its own when its Show Steps is,
// canonical SOP and POS with their lists Σm / ΠM, the XOR form when it is cheaper (#435), the NAND-only and NOR-only forms
// (#694), each one's gates and delay as a circuit. The console says when a result is not proven minimal (`opts.log(text, cls)`).
// The expressions are written in the notation of the Settings (Boolean Notation, #3915; a̅.b + c by default), typed in any
// (/a.b + c, #434, #1496); one may be written by hand (#1056), and the whole table drawn by hand (#1066), both from the
// Development menu (#1098). Logic: core/logic.js. The table always has its HDL module,
// in its language (the project's preferred one), generated from it by the host (app.js), which keeps both in sync,
// and its schematic (#694, a view of its module in the Design pane), each output in the form ticked among its results
// (#2951: its HDL logic; least gates by default); its language is the project's (#696).
//
//   const ed = mountTtEditor(host, { model, onChange(model), onFromModule(), linkInfo() -> { file, why } | null,
//                                    onOpenFile(path), log(text, cls), readOnly, banner });
//   (readOnly: a table to read, a shared project followed, #3181: tt-readonly.js; its notice, `banner`)
//   ed.getModel(), ed.setModel(m), ed.setLink(file), ed.destroy(); ed.tryIt(), ed.trying() (its Try it, #9243: tt-try.js)
//   edited live (#3183, web/js/collab-drawing.js): ed.setShared({ push(model), undo(), redo(), canUndo(), canRedo() } | null)
//   (each change pushed, Undo / Redo the shared history's), ed.applyModel(m, { mine }) (the merged table in place), ed.busy()
// Styles: web/css/truthtable.css.
import { esc, h, linkModel, linkSnapshot, message } from './ui.js';
import { ttDivider } from './tt-divider.js';
import { ICON, toolWide } from './editor-icons.js';
import { setChoice, toolbarMenu } from './toolbar-menu.js';
import {
  normalizeTable, normColumn, shapeTable, analyzeOutput, parseExpr, exprColumn,
  kmapLayout, kmapRects, MAX_EDIT_INPUTS, MAX_KMAP_INPUTS, setOutputLogic, formOf,
} from '/core/logic.js';
import { cellText, placeKmap } from './tt-kmap3d.js';
import { domSnapshot } from './print-view.js';
import { t as tr } from './i18n.js';
import { statusLine } from './status-line.js';
import { notationChoice, renderTtResults, tableNotation } from './tt-results.js';
import { drawBarsIn } from './overbar.js';
import { renderTtTable } from './tt-rows.js';
import { onNotation } from './notation.js';
import { showExpr } from '/core/expr-notation.js';
import { ttReadOnlyChrome, lockTt } from './tt-readonly.js';
import { renderTtLink } from './tt-link.js';
import { ttLook } from './tt-look.js';
import { mountTtTry } from './tt-try.js';
import { wireColumns } from './tt-col-menu.js';

const NEXT = { 0: '1', 1: 'X', X: '0' };
const COLORS = ['#d62728', '#1f77b4', '#2ca02c', '#9467bd', '#ff7f0e', '#17becf', '#e377c2', '#8c564b', '#bcbd22', '#7f7f7f'];
const SVGNS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const c of kids) if (c != null) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
};
const names = s => String(s || '').split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);

// the minimal solutions of the SOP or POS on the Karnaugh map (#2928; there, #2950): how many, the one used ("Solution 2
// of 5", the one of its HDL and results), previous / next (round: `go(±1)`)
function solutionPicker(r, go) {
  return h('div', { class: 'tt-sol' },
    h('button', { type: 'button', class: 'tt-sol-btn tt-sol-prev', title: 'Previous solution', onclick: () => go(-1) }, '◀'),
    // (how many: its tip, #3077)
    h('span', { class: 'tt-sol-n', title: r.solutions >= 64 ? 'Many minimal solutions exist; the first 64 can be browsed.' : `${r.solutions} minimal solutions exist.` }, `Solution ${r.pick + 1} of ${r.alternatives.length}`),
    h('button', { type: 'button', class: 'tt-sol-btn tt-sol-next', title: 'Next solution', onclick: () => go(1) }, '▶'));
}

// A truth table's print view (#1510): the table, the Karnaugh map of the output in front (flat or 3D, as shown, its
// tab) and the results; the commands, the expression's field, the hints and the options left out (the notes when it
// has some).
function ttPrintView(root, notes, name) {
  const drop = ['.tt-toolbar', '.doc-status', '.tt-row', '.hint', '.tt-expr-err', '.tt-groups', '.tt-tab:not(.active)', '.tt-k3d-reset', '.tt-sol-btn', '.tt-show', '.tt-split', '.tt-try-panel'];
  if (!notes.value.trim()) drop.push('.tt-cap-notes', '.tt-notes');
  return { title: `${tr('Truth table')} ${name}`, app: true, body: domSnapshot(root, { drop }) };
}

// what the status line says of a table (#2763): its inputs, outputs and rows
const shapeText = (m) => { const ni = m.inputs.length, no = m.outputs.length; return `${ni} input${ni === 1 ? '' : 's'} · ${no} output${no === 1 ? '' : 's'} · ${2 ** ni} rows`; };

// a menu item as the schematic editor's: an icon and a label (#2505)
const menuItem = (icon, label, title, onclick, cls = '') => h('button', { type: 'button', class: `tt-menu-item tb-menu-item ${cls}`, title, html: `${ICON[icon]}<span>${esc(label)}</span>`, onclick });

// the Karnaugh map's order of the variables (#2924), saved with the table: MSB → LSB by columns then rows (the default),
// or by rows then columns
function kmapOrderSelect(order, set) {
  const osel = h('select', { class: 'tt-kmap-order', title: 'Order of the variables on the map, from the most significant to the least', onchange: () => set(osel.value) },
    ...[['cols', 'MSB → LSB by columns, then rows'], ['rows', 'MSB → LSB by rows, then columns']].map(([v, l]) => h('option', { value: v, selected: (order || 'cols') === v }, l)));
  return h('label', { class: 'tt-check' }, 'Order:', ' ', osel);
}

export function mountTtEditor(container, opts = {}) {
  let M = normalizeTable(opts.model);
  let out = M.outputs[0];
  let groups = 'sop';            // groups drawn on the K-map: 'sop' (1s) or 'pos' (0s), its result's SOP or POS (#3939)
  let qmKind = 'sop', qmSteps = false;   // Quine-McCluskey's result: SOP or POS, its steps shown (#3939)
  let mapShown = false;          // the Karnaugh map under its result, shown by its Show K-map button (#4057; the editor's own)
  let kindsOf = null;            // (the output they were set for: an output's own form when it is one of theirs)
  const logged = new Set();      // (the console's notes already written, #3939)
  let destroyed = false;
  const readOnly = !!opts.readOnly;
  // Undo / Redo: snapshots of the table (the notes typed are one step per pause)
  const hist = [JSON.stringify(M)];
  let hi = 0, shared = null;
  const snap = () => {
    const s = JSON.stringify(M);
    if (s === hist[hi]) return;
    if (shared) { hist.length = 0; hist.push(s); hi = 0; shared.push(normalizeTable(M)); return; }   // (its merge may change M)
    hist.length = hi + 1; hist.push(s);
    if (hist.length > 200) hist.shift();
    hi = hist.length - 1;
  };
  const restore = i => {
    hi = i;
    M = normalizeTable(JSON.parse(hist[hi]));
    if (!M.outputs.includes(out)) out = M.outputs[0];
    render(); opts.onChange?.(M);
  };
  // (an Undo / Redo shows the table's names in its boxes, the focused one too, #5268: leaving it applies only what is typed
  // after; a box whose text the step did not change keeps what is being typed in it)
  const boxes = () => [[inIn, M.inputs.join(', ')], [outIn, M.outputs.join(', ')], [exprIn, M.exprs[out] || ''], [notes, M.notes]];
  const reshow = step => {
    const was = boxes().map(([, v]) => v);
    step();
    boxes().forEach(([f, v], i) => { if (v !== was[i]) f.value = v; });
  };
  const undo = () => reshow(() => { if (shared) shared.undo(); else if (hi > 0) restore(hi - 1); });
  const redo = () => reshow(() => { if (shared) shared.redo(); else if (hi < hist.length - 1) restore(hi + 1); });

  container.replaceChildren();
  const root = h('div', { class: 'tt-editor' });
  container.append(root);

  // ------------------------------------------------------------------ toolbar
  const inIn = h('input', { type: 'text', class: 'tt-inputs', title: `Input names (1 to ${MAX_EDIT_INPUTS}), separated by commas or spaces; the first is the most significant bit of a row`, spellcheck: 'false' });
  const outIn = h('input', { type: 'text', class: 'tt-outputs', title: 'Output names (1 or more), separated by commas or spaces', spellcheck: 'false' });
  // (a refused shape or expression: its error in the console, #4747: no message in the editor's window)
  const refuse = text => message(text, 'error');
  const applyShape = () => {
    // (its checks and a name changed in place, a rename, #5165: the MCP's set_output_logic's too)
    let next;
    try { next = shapeTable(M, names(inIn.value), names(outIn.value)); } catch (e) { refuse(e.message); return; }
    if (JSON.stringify(next) === JSON.stringify(M)) return;
    M = next;
    if (!M.outputs.includes(out)) out = M.outputs[0];
    changed();
  };
  for (const el of [inIn, outIn]) {
    el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyShape(); } });
    el.addEventListener('change', applyShape);
  }
  const btn = (label, title, onclick, cls = '') => h('button', { type: 'button', class: `btn tt-btn ${cls}`, title, onclick }, label);
  const link = h('span', { class: 'tt-link' });
  let notationItems = [];
  const more = toolbarMenu([
    menuItem('module', 'Algebra from Module…', 'Fill the table with the truth table of a combinational module of the project (exhaustive simulation)', () => opts.onFromModule?.()),
    menuItem('pen', 'Handwritten Algebra…', 'Write the expressions by hand, one a line, with any names: they become the table\'s inputs, outputs and expressions', () => handwritten(), 'tt-ink'),
    menuItem('pen', 'Handwritten Boolean Algebra…', 'Draw the whole truth table by hand: its inputs, its outputs and their rows, with a pen, a finger or the mouse', () => handwrittenTable(), 'tt-ink-table'),
    // its expressions' notation (#3939): the Settings' by default, or the table's own (saved with it)
    ...(notationItems = notationChoice(M, v => { if (v) M.notation = v; else delete M.notation; changed(); })),
  ], { title: 'Fill the table, its notation' });
  const toolbar = h('div', { class: 'tt-toolbar' },
    h('label', {}, 'Inputs:'), inIn, h('label', {}, 'Outputs:'), outIn,
    h('span', { class: 'tt-sep' }), toolWide('sim', 'Try it', 'Try the table out: set its inputs, see its outputs and the row they come from', () => tryer.toggle(), 'tt-try try-btn'),
    more.el, link);

  // ------------------------------------------------------------------ body
  const tableHost = h('div', { class: 'tt-table-host', title: 'Click an output cell to change it: 0 → 1 → X (don\'t care).' });   // (its tip, no hint line, #4747)
  const notes = h('textarea', { class: 'tt-notes', placeholder: 'Notes (saved with the table)', rows: 3 });
  let notesT = null;
  notes.addEventListener('input', () => { M.notes = notes.value; opts.onChange?.(M); clearTimeout(notesT); notesT = setTimeout(() => { notesT = null; snap(); }, 600); });
  const left = h('div', { class: 'tt-left' }, h('div', { class: 'tt-caption' }, 'Truth table'), tableHost, h('div', { class: 'tt-caption tt-cap-notes' }, 'Notes'), notes);
  const tabs = h('div', { class: 'tt-tabs' });
  const exprIn = h('input', { type: 'text', class: 'tt-expr-in', spellcheck: 'false', placeholder: 'e.g. /a.b + c' });
  const applyExpr = () => {
    const text = exprIn.value.trim();
    if (!text) return;
    try {
      const col = exprColumn(parseExpr(text, { vars: M.inputs }), M.inputs);
      M.table[out] = col; M.exprs[out] = text; delete M.solutions?.[out];   // (a new column: its first minimal solutions, #2950)
      changed();
    } catch (e) { refuse(e.message); }
  };
  exprIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyExpr(); } });
  const exprLbl = h('span', { class: 'tt-expr-lbl' });
  // written by hand in the toolbar (#2010), the whole table drawn by hand there too (#9160; the Development menu's before, #1098): web/js/tt-ink.js
  const ink = {
    model: () => M, output: () => out, alive: () => !destroyed,
    replace: m => { M = m; if (!M.outputs.includes(out)) out = M.outputs[0]; changed(true); },
  };
  const handwritten = () => import('./tt-ink.js').then(m => m.handwrittenExpressions(ink));
  const handwrittenTable = () => import('./tt-ink.js').then(m => m.handwrittenWholeTable(ink));
  const exprRow = h('div', { class: 'tt-row' }, exprLbl, exprIn, btn('Fill Table', 'Fill the column of this output from the expression', applyExpr));
  const OPS = "Operators: / ' ~ (NOT), . · * (AND), ⊕ ^ or xor (XOR), xnor, + (OR)";
  exprIn.title = OPS;
  const kmapHost = h('div', { class: 'tt-kmap-host' });
  const d3 = { on: false };   // (the map's 3D box: this table's, unticked when opened, #3074)
  const grpSel = h('div', { class: 'tt-groups' });
  const kmapBox = h('div', { class: 'tt-kmap-box' }, grpSel, kmapHost);   // (under the Karnaugh map result, #4057)
  const results = h('div', { class: 'tt-results' });
  const right = h('div', { class: 'tt-right' },
    tabs,
    exprRow,   // (no caption over the function's field, #4093; its operators its field's tip, no hint line, #4747)
    h('div', { class: 'tt-caption tt-cap-results' }, 'Expressions'), results);
  const status = statusLine();   // (its inputs, outputs and rows, #2763)
  const divider = ttDivider(left);   // (the table's and the expressions' divider, #4099)
  const tryer = mountTtTry({ root, body: h('div', { class: 'tt-body' }, left, divider, right), model: () => M, log: (text, cls) => opts.log?.(text, cls), mark: () => renderTable() });
  root.append(toolbar, tryer.main, status.el);   // (its Try it's panel below the table and its expressions, #9243)
  if (readOnly) {
    ttReadOnlyChrome({ root, toolbar, fields: [inIn, outIn, notes, exprIn], hide: [more.el, exprRow.querySelector('.tt-btn')], banner: opts.banner });
    tableHost.removeAttribute('title');   // (its cells' tip, #4747: nothing to click, #5061)
  }
  root.tabIndex = -1;
  root.addEventListener('keydown', e => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;   // (their own undo)
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); e.stopPropagation(); redo(); }
  });

  // ------------------------------------------------------------------ rendering
  let A = null;   // analysis of the selected output
  const changed = (user) => { if (readOnly) { M = normalizeTable(JSON.parse(hist[hi])); render(); return; }   // (read only: nothing changes)
    snap(); render(); opts.onChange?.(M, user ? { user: true } : undefined); };   // (user: in a dialog, the main toolbar's Undo's, #2505)
  const cycle = (o, r) => {
    const col = normColumn(M.table[o], M.inputs.length);   // (whole: a table of too many values has only the rows given, #11803)
    M.table[o] = col.slice(0, r) + NEXT[col[r]] + col.slice(r + 1);
    delete M.exprs[o]; delete M.solutions?.[o];   // the column no longer comes from the typed expression; its first minimal solutions (#2950)
    changed();
  };

  const renderTable = () => renderTtTable(tableHost, { M, out, select: o => { out = o; render(); }, cycle, readOnly, now: () => tryer.row() });   // (a large one: its rows in view, #3939)
  // its columns' headers dragged, Alt+Shift+← / → (#5863), their right-click menu (#5869): web/js/tt-col-menu.js
  wireColumns(tableHost, { readOnly, model: () => M, refuse, set: (m, o, user) => { M = m; if (o) out = o; changed(user); } });

  function renderTabs() {
    tabs.replaceChildren();
    for (const o of M.outputs) tabs.append(h('button', { type: 'button', class: `tt-tab${o === out ? ' active' : ''}`, 'data-out': o, onclick: () => { out = o; render(); } }, o));
  }

  function renderKmap() {
    kmapHost.replaceChildren();
    grpSel.replaceChildren();
    const n = M.inputs.length;
    // (none past 6 inputs: the console says so, #3939; drawn when shown, its groups its result's SOP or POS, #4057)
    if (n > MAX_KMAP_INPUTS || !mapShown) return;
    if (n >= 2) grpSel.append(kmapOrderSelect(M.kmapOrder, o => { if (o === 'rows') M.kmapOrder = 'rows'; else delete M.kmapOrder; changed(); }));
    const L = kmapLayout(n, M.kmapOrder || 'cols');
    const res = groups === 'pos' ? A.pos : A.sop, k = res.alternatives.length;
    const picker = res.several && solutionPicker(res, d => { M = setOutputLogic(M, out, { solution: { [groups]: (res.pick + d + k) % k } }); changed(); });   // (beside the map, above its groups, #3077)
    const C = 40, rowsN = L.rowCodes.length, colsN = L.colCodes.length;
    const gw = colsN * C, gh = rowsN * C;
    const left0 = 18 + 12 * Math.max(1, L.rowVars.length), top0 = 46;
    const mapW = left0 + gw + 24, mapH = top0 + gh + 18;
    const perRow = L.maps.length > 1 ? 2 : 1;
    const W = mapW * perRow, H = mapH * Math.ceil(L.maps.length / perRow);
    const svg = sv('svg', { class: 'tt-kmap', width: W, height: H, viewBox: `0 0 ${W} ${H}` });
    const vn = vs => vs.map(v => M.inputs[v]).join('');
    const bits = (code, k) => (k ? code.toString(2).padStart(k, '0') : '');
    L.maps.forEach((m, mi) => {
      // maps placed by their code (6 inputs: 00 01 / 10 11): neighbouring maps differ in one variable
      const ox = (m.code % perRow) * mapW + left0, oy = Math.floor(m.code / perRow) * mapH + top0;
      if (L.mapVars.length) svg.append(sv('text', { x: ox + gw / 2, y: oy - 34, class: 'tt-k-title', 'text-anchor': 'middle' }, `${vn(L.mapVars)} = ${bits(m.code, L.mapVars.length)}`));
      // corner: row variables \ column variables
      svg.append(sv('line', { x1: ox - left0 + 4, y1: oy - 26, x2: ox, y2: oy, class: 'tt-k-diag' }));
      svg.append(sv('text', { x: ox - 4, y: oy - 18, class: 'tt-k-var', 'text-anchor': 'end' }, vn(L.colVars)));
      if (L.rowVars.length) svg.append(sv('text', { x: ox - left0 + 4, y: oy - 2, class: 'tt-k-var' }, vn(L.rowVars)));
      L.colCodes.forEach((c, j) => svg.append(sv('text', { x: ox + j * C + C / 2, y: oy - 6, class: 'tt-k-code', 'text-anchor': 'middle' }, bits(c, L.colVars.length))));
      L.rowCodes.forEach((c, i) => svg.append(sv('text', { x: ox - 6, y: oy + i * C + C / 2 + 4, class: 'tt-k-code', 'text-anchor': 'end' }, bits(c, L.rowVars.length))));
      for (let i = 0; i < rowsN; i++) for (let j = 0; j < colsN; j++) {
        const mt = L.minterm(mi, i, j), v = M.table[out][mt] ?? '0';
        const g = sv('g', { class: `tt-kcell v${v}`, 'data-row': mt });
        g.append(sv('rect', { x: ox + j * C, y: oy + i * C, width: C, height: C }));
        g.append(sv('text', { x: ox + j * C + 3, y: oy + i * C + 10, class: 'tt-k-m' }, mt));
        g.append(sv('text', { x: ox + j * C + C / 2, y: oy + i * C + C / 2 + 6, class: 'tt-k-v', 'text-anchor': 'middle' }, cellText(v, groups)));
        g.addEventListener('click', () => cycle(out, mt));
        svg.append(g);
      }
      const clipId = `tt-clip-${uid}-${mi}`;
      svg.append(sv('clipPath', { id: clipId }, sv('rect', { x: ox, y: oy, width: gw, height: gh })));
      const gl = sv('g', { 'clip-path': `url(#${clipId})`, class: 'tt-k-groups' });
      res.terms.forEach((t, ti) => {
        const col = COLORS[ti % COLORS.length], ins = 3 + (ti % 4) * 3;
        for (const rc of kmapRects(L, t)) {
          if (rc.map !== mi) continue;
          let x = ox + rc.c0 * C + ins, y = oy + rc.r0 * C + ins, w = (rc.c1 - rc.c0 + 1) * C - 2 * ins, hh = (rc.r1 - rc.r0 + 1) * C - 2 * ins;
          if (rc.open.left) { x -= C; w += C; }
          if (rc.open.right) w += C;
          if (rc.open.top) { y -= C; hh += C; }
          if (rc.open.bottom) hh += C;
          gl.append(sv('rect', { x, y, width: w, height: hh, rx: 12, ry: 12, class: 'tt-group', 'data-term': ti, stroke: col, fill: col, 'fill-opacity': 0.12, 'stroke-width': 2.5 }));
        }
      });
      svg.append(gl);
      svg.append(sv('rect', { x: ox, y: oy, width: gw, height: gh, class: 'tt-k-frame' }));
    });
    placeKmap({ host: kmapHost, options: grpSel, svg, changed: () => renderKmap(), d3, layout: L, col: normColumn(M.table[out], M.inputs.length), terms: res.terms, groups, colors: COLORS, onCell: mt => cycle(out, mt), title: c => `${vn(L.mapVars)} = ${bits(c, L.mapVars.length)}` });   // (3D: #1407)
    // legend: one line per group
    const leg = h('div', { class: 'tt-legend' }, picker || null);
    res.terms.forEach((t, ti) => {
      const one = { ...res, terms: [t] };
      const text = showExpr(groups === 'pos' ? clauseAst(one) : termAst(one), tableNotation(M));
      leg.append(h('div', { class: 'tt-leg' }, h('span', { class: 'tt-swatch', style: { borderColor: COLORS[ti % COLORS.length], background: `${COLORS[ti % COLORS.length]}22` } }), h('code', { 'data-no-i18n': '' }, text),
        h('span', { class: 'tt-leg-cells' }, ` ${groups === 'pos' ? 'M' : 'm'}(${t.minterms.join(', ')})`)));   // (no "essential" mark, #3080)
    });
    if (!res.terms.length) leg.append(h('div', { class: 'hint' }, groups === 'pos' ? 'No 0s: no groups (the output is always 1).' : 'No 1s: no groups (the output is always 0).'));
    drawBarsIn(leg);   // (the bars drawn, #4058)
    kmapHost.append(leg);
    lockTt(readOnly, root);
  }
  const termAst = r => { const lit = l => (l.neg ? { t: 'not', a: { t: 'var', name: M.inputs[l.v] } } : { t: 'var', name: M.inputs[l.v] }); const ls = r.terms[0].literals; return ls.length === 0 ? { t: 'const', v: 1 } : ls.length === 1 ? lit(ls[0]) : { t: 'and', args: ls.map(lit) }; };
  const clauseAst = r => { const lit = l => (l.neg ? { t: 'var', name: M.inputs[l.v] } : { t: 'not', a: { t: 'var', name: M.inputs[l.v] } }); const ls = r.terms[0].literals; return ls.length === 0 ? { t: 'const', v: 0 } : ls.length === 1 ? lit(ls[0]) : { t: 'or', args: ls.map(lit) }; };

  // the map's SOP or POS, its result's too (#3939); Quine-McCluskey's
  // (a result ticked, the output's HDL logic: its SOP or POS clicked, the output's logic that one, the result still ticked, #4092)
  const keepTicked = (ticked, form) => {
    if (!ticked || readOnly) return false;
    M = setOutputLogic(M, out, { form }); changed(); return true;
  };
  const setGroups = k => { const f = formOf(M, out); groups = k; if (!keepTicked(M.inputs.length <= MAX_KMAP_INPUTS && (f === 'sop' || f === 'pos') && f !== k, k)) { renderKmap(); renderResults(); } };
  const setQmKind = k => {
    const f = formOf(M, out), q = M.inputs.length > MAX_KMAP_INPUTS && (f === 'sop' || f === 'pos') ? `q${f}` : f;   // (past 6 inputs the minimal ones are Quine-McCluskey's, #3939)
    qmKind = k;
    if (!keepTicked((q === 'qsop' || q === 'qpos') && q !== `q${k}`, `q${k}`)) { renderResults(); notes3939(); }
  };
  const renderResults = () => { renderTtResults({ results, M: () => M, out: () => out, A: () => A, notation: () => tableNotation(M),
    groups: () => groups, setGroups, qmKind: () => qmKind, setQmKind,
    qmSteps: () => qmSteps, setQmSteps: on => { qmSteps = on; renderResults(); },
    kmapBox, mapShown: () => mapShown, setMapShown: on => { mapShown = on; renderKmap(); renderResults(); },
    setM: m => { M = m; }, changed, renderKmap, renderResults }); lockTt(readOnly, results); };
  // the console's notes (#3939: a message is the console's, docs/UI-GUIDELINES.md): no Karnaugh map past 6 inputs, a
  // simplified function not proven minimal; each once
  const note = (key, text, cls) => { if (!logged.has(key)) { logged.add(key); opts.log?.(text, cls); } };
  function notes3939() {
    const n = M.inputs.length, K = k => k.toUpperCase();
    if (n > MAX_KMAP_INPUTS) note(`kmap:${n}`, `${M.name}: no Karnaugh map for more than ${MAX_KMAP_INPUTS} inputs (it has ${n}): the simplified function is Quine-McCluskey's.`);
    else if (!A[groups].exact) note(`k:${out}:${groups}`, `WARNING: ${M.name}: ${out}: the Karnaugh map's ${K(groups)}: the exact search was cut short: this solution may not be minimal.`, 'warn');
    else logged.delete(`k:${out}:${groups}`);   // (said again once it is not minimal again, not at every change)
    if (A.qm[qmKind].exact) logged.delete(`q:${out}:${qmKind}`);
    else note(`q:${out}:${qmKind}`, `WARNING: ${M.name}: ${out}: Quine-McCluskey's ${K(qmKind)} is not proven minimal (${A.qm[qmKind].method === 'heuristic' ? 'too many implicants: a cover heuristic' : 'the search for the cover was bounded'}).`, 'warn');
  }
  // (the notation changed in the Settings: drawn again, #3915)
  const offNotation = onNotation(() => { if (!destroyed) { renderResults(); renderKmap(); } });

  const renderLink = () => renderTtLink(link, opts);   // (its HDL link's banner: tt-link.js, #4194)

  function render() {
    if (destroyed) return;
    if (!M.outputs.includes(out)) out = M.outputs[0];
    if (document.activeElement !== inIn) inIn.value = M.inputs.join(', ');
    if (document.activeElement !== outIn) outIn.value = M.outputs.join(', ');
    if (document.activeElement !== notes) notes.value = M.notes;
    A = analyzeOutput(M, out);   // (past 6 inputs, Quine-McCluskey's: bounded, #3939)
    if (kindsOf !== out) {   // (an output's SOP or POS: its own form's when it is one of the K-map's or Quine-McCluskey's)
      kindsOf = out;
      const f = formOf(M, out);
      if (f === 'sop' || f === 'pos') groups = qmKind = f;
      if (f === 'qsop' || f === 'qpos') qmKind = f.slice(1);
    }
    exprLbl.textContent = `${out} =`;
    if (document.activeElement !== exprIn || !exprIn.value) exprIn.value = M.exprs[out] || '';
    setChoice(notationItems, M.notation || '');   // (an undo, a merge, another table set)
    tryer.follow(); renderTabs(); renderTable(); renderKmap(); renderResults(); renderLink(); status.set([shapeText(M)]); notes3939();
  }
  // (its look in live sharing, #4192, #4193: the followed participant's put, the table unchanged)
  const look = ttLook(() => ({ out, groups, qm: qmKind, map: mapShown, steps: qmSteps, outputs: M.outputs }), v => { out = v.out; kindsOf = v.out; groups = v.groups; qmKind = v.qm; mapShown = v.map; qmSteps = v.steps; render(); });
  const uid = Math.random().toString(36).slice(2, 8);
  render();

  return {
    getModel: () => normalizeTable(M),   // (a copy; empty choices left out, #2950)
    setModel(m) { M = normalizeTable(m); hist.length = 0; hist.push(JSON.stringify(M)); hi = 0; render(); },
    undo, redo,
    canUndo: () => (shared ? shared.canUndo() : hi > 0),
    canRedo: () => (shared ? shared.canRedo() : hi < hist.length - 1),
    setShared(sh) { shared = sh; hist.length = 0; hist.push(JSON.stringify(M)); hi = 0; },
    applyModel(m, { mine = false } = {}) {
      M = normalizeTable(m); hist.length = 0; hist.push(JSON.stringify(M)); hi = 0;
      render(); if (mine) opts.onChange?.(M);
    },
    // (a change under way the merge must wait for: notes typed, not pushed yet; a name or an expression being typed)
    busy: () => !!notesT || boxes().slice(0, 3).some(([f, v]) => document.activeElement === f && f.value !== v),
    // its HDL file linked (generatedFile, #245): nothing else changes, Undo / Redo keep the link
    setLink(file) { linkModel(M, file); hist.forEach((s, i) => { hist[i] = linkSnapshot(s, file); }); renderLink(); },
    refreshLink: () => renderLink(),
    select(o) { if (M.outputs.includes(o)) { out = o; render(); } },
    sharedSelection: look.shared, setLook: look.set,   // (live sharing, #4192, #4193: tt-look.js)
    ...tryer.api, handwritten, handwrittenTable, printView: () => ttPrintView(root, notes, M.name),   // (#1510)
    destroy() { destroyed = true; offNotation(); tryer.destroy(); more.close(); container.replaceChildren(); },
  };
}
