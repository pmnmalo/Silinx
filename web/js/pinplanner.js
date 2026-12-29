// I/O Pin Planning: assign top-level ports to package pins / board resources and write the UCF.
// The look of the diagram editors (#2671, asm-editor.css): their toolbar, and their side panel for the board's resources,
// folded to a strip (side-fold.js), its groups folded each, over the table on a narrow window (narrow.js).
// Two views (#2694): the table, and the board as the Board Emulator draws it (pinplanner-board.js), the ports dragged
// from the Ports panel on its left (pinplanner-ports.js, #2715) onto its parts or onto the rows of Board Resources; and the
// text (#5642): the constraints file in the text editor (Edit Constraints (Text) of before), the table's changes written
// into it as the format writes them, its own read back into the table. Check (#5642, before Clear All): Check Constraints
// of the file, its lines the console's (web/js/implement.js checkUcfFile).
// One model (#5788): the assignments, the clocks and the file's other lines; the three views drawn from it on every
// change (the text as it is typed), and it read again from the file when its text editor saves it, when it changes
// outside the page (web/js/project-watch.js: fileOf, fileText) and, opened, from the file's editor's text not saved yet.
// Read only (#5247), as the other editors: a followed project's (#3181; but an editor's link that edits its constraints)
// and a phone's (#5121): its notice at the right end of its toolbar, the assignments shown, nothing changed (Auto-assign
// and Clear All hidden, the table's fields disabled, no port dragged nor taken off its pin).
import { constraintsExt } from './constraints-format.js';
import { readToEdit, writeEdited } from '/core/constraints-edit.js';
import { pinAttrsOf } from '/core/constraints-check.js';
import { topGenerics } from '/core/board-constraints.js';
import { toolWide } from './editor-icons.js';
import { mountSideFold } from './side-fold.js';
import { mountPinPorts } from './pinplanner-ports.js';
import { checkPins, mountPinText } from './pinplanner-text.js';
import { followPinFile } from './pinplanner-file.js';
import { panelToggle, PORTS_KEY, RESOURCES_KEY } from './narrow.js';
import { api } from './api.js';
import { icons } from './icons.js';
import { h, toast, confirmDlg, popupMenu } from './ui.js';
import { bitName, boardAutoAssign, deviceLabel, standardOnPin } from '/packages/silinx-fpga/src/parts.js';
import { compile, elaborate } from '/core/compile.js';
import { deviceSources, nodeSources } from '/core/device-sources.js';
import { boardDrawn, boardRemove, groupTitle, pinLabels, resourceOfPin } from '/core/pin-board.js';
import { bothPartsSaid, spareParts } from '/core/spare-parts.js';
import { S, app, setDirty } from './app.js';
import { statusLine } from './status-line.js';
import { logError, logWarning } from './console.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { following, followNotice } from './collab-state.js';
import { phoneNotice } from './phone-readonly.js';
import { lockFields } from './lock-fields.js';

// a top's first, its file not there yet (#8302): its pins the board's by its ports' names, as New Project's, written when saved
const newFileLine = (pj, top, board) => `I/O Pin Planning: ${pj.constraints} is new: ${top}'s pins taken from the ${board.name}'s, written when it is saved.`;

// `target`: a System's FPGA node's (#5581: { board, device, constraints (its file), saved() }), else the project's;
// `view`: the view shown first (the table's, else the text's: #5642)
export function mountPinPlanner(el, doc, top, target = null, { view: first = 'table' } = {}) {
  const pj = target ? { ...S.project, board: target.board, device: target.device, constraints: target.constraints } : S.project;
  const db = S.devices;
  const board = app.projectBoard(pj);
  const notice = following() ? followNotice(pj.constraints) : phoneNotice(), readOnly = !!notice;
  const root = h('div', { class: 'asm-editor pin-planner' });
  el.append(root);

  // ports of the top module (elaborated to get real widths)
  // (a bench's device's: its own folder's module, #10308)
  const hdl = (designState.sources || []).filter(s => s.lang === 'vhdl' || s.lang === 'verilog'), own = target?.node != null ? deviceSources(hdl, target.node) : nodeSources(S.project, hdl);
  const design = elaborate(own !== hdl ? compile(own) : designState.lib, top);
  // a top the project does not have (its source removed), or one that does not elaborate: said so,
  // not an empty table (#253)
  if (!design.top) {
    const err = (design.diags || []).find(d => d.severity === 'error');
    const known = designState.modules?.some(m => m.name.toLowerCase() === String(top).toLowerCase());
    root.append(h('div', { class: 'pp-missing' },
      h('p', {}, known ? `The ports of the top-level module '${top}' cannot be read: ${err?.message || 'it does not elaborate'}.` : `The top-level module '${top}' is not in the project.`),
      h('p', {}, known ? 'Correct its errors (Check Syntax), then open I/O Pin Planning again.' : 'Set the top module (a module\'s right-click menu: Set as Top Module), then open I/O Pin Planning again.')));
    doc.pinPlanner = { undo: () => {}, redo: () => {}, canUndo: () => false, canRedo: () => false };
    return { save: () => {} };
  }
  const ports = (design.top?.ports || []).map(p => {
    const t = p.sig.t;
    const bus = t.w > 1 || (t.kind === 'logic' && !t.scalar);   // a 1-bit vector is x<0> in the UCF
    return { name: p.name, dir: p.dir, width: t.w, msb: bus ? t.left : null, lsb: bus ? t.right : null, bus };
  });
  const nets = [];
  for (const p of ports) {
    if (!p.bus) nets.push({ net: bitName(p.name), port: p, bit: null });
    else {
      const step = p.msb >= p.lsb ? -1 : 1;
      for (let i = p.lsb; ; i -= step) { nets.push({ net: bitName(p.name, i), port: p, bit: i }); if (i === p.msb) break; }
    }
  }
  // board resources -> pins
  const resPins = [];
  // (a spare part's after them, on another part's pins, #10932)
  const parts = [...(board?.resources || []), ...spareParts(board)];
  for (const r of parts) r.pins.forEach((pin, i) => resPins.push({ res: r, pin, label: pinLabels(r)[i], idx: i }));
  const famId = db?.parts?.find(p => p.part === pj.device.part)?.family || pj.device.family;
  // (the attributes the device's format writes, #2296: a PCF's pull-up only; an LPF's and a CST's own I/O standards, drives…)
  const can = pinAttrsOf(pj.device);
  const iostds = Array.isArray(can.iostandard) ? can.iostandard : can.iostandard ? db?.families?.find(f => f.id === famId)?.ioStandards || db?.iostandards || ['LVCMOS33', 'LVCMOS25', 'LVTTL'] : [];

  let asg = {}, clocks = [], other = [];
  // (the text the model was read from, edited in place, #10805: null with no file yet; unread: why it cannot be read, #10806: no change then)
  let base = null, unread = null;
  // Undo / Redo of the assignments (Edit menu, Ctrl+Z / Ctrl+Y on the page)
  const hist = [];
  let hi = -1;
  const snap = () => { const t = JSON.stringify({ asg, clocks, other, base, unread }); if (t === hist[hi]) return; hist.length = hi + 1; hist.push(t); if (hist.length > 200) hist.shift(); hi = hist.length - 1; };   // (the file's text too, #5788)
  const back = () => { ({ asg, clocks, other, base, unread = null } = JSON.parse(hist[hi])); };
  const restore = i => { hi = i; back(); textView.tableChanged(); render(); setDirty(doc, true); };
  // (a change the file cannot take: said, with the line that stops it, and taken back; false)
  const changed = () => {
    try { if (unread) throw new Error(unread); pinsText(); } catch (e) {
      logError(`I/O Pin Planning: ${pj.constraints} not changed: ${e.message}`);
      back(); render();
      return false;
    }
    snap(); textView.tableChanged(); setDirty(doc, true);
    return true;
  };
  // (the Text view: its editor's own Undo / Redo, #5642)
  const textEd = () => (view === 'text' ? textView.editor() : null);
  doc.pinPlanner = {
    undo: () => { if (textEd()) textEd().exec('undo'); else if (hi > 0) restore(hi - 1); },
    redo: () => { if (textEd()) textEd().exec('redo'); else if (hi < hist.length - 1) restore(hi + 1); },
    canUndo: () => (textEd() ? textEd().historySize().undo > 0 : hi > 0), canRedo: () => (textEd() ? textEd().historySize().redo > 0 : hi < hist.length - 1),
  };
  root.addEventListener('keydown', e => {
    if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || e.target.closest?.('.cm-editor')) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); doc.pinPlanner.undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); e.stopPropagation(); doc.pinPlanner.redo(); }
  });
  // the bits of the buses written x[1] or x(1) become x<1>; any other name stays as written (#63)
  const parse = (text, quiet = false) => {   // (quiet: as it is typed, a line half written its diagnostics', #5788)
    try {
      const u = readToEdit(pj.device, text, { ports });
      asg = u.assignments || {}; clocks = u.clocks || []; other = u.other || []; base = text; unread = null;
    } catch (e) { base = text; unread = e.message; if (!quiet) logError(`cannot parse ${pj.constraints}: ${e.message}`); }
  };
  const load = async () => {
    const open = follow.openText();   // (the file's text editor's, open: its edits not saved yet too, #5788)
    if (open != null) { parse(open); textView.load(open); }
    else if (pj.constraints && filesState.fileTree.includes(pj.constraints)) {
      let text = null;
      try { text = await api.readFile(pj.name, pj.constraints); } catch (e) { unread = e.message; logError(`cannot open ${pj.constraints}: ${e.message}`); }
      if (text != null) { doc.had = text; parse(text); textView.load(text); }
    } else if (pj.constraints && board && !readOnly) { snap(); app.log(newFileLine(pj, top, board)); autoAssign(); return; }   // (#8302)
    snap();
    render();
  };
  // the file's text, written by its text editor or outside the page: the model read again from it, undoable (#5788)
  const follow = followPinFile({ doc, file: () => pj.constraints, text: () => textView.text(), reload: text => { parse(text); snap(); textView.load(text); render(); } });

  const tableHost = h('div', { class: 'pp-table' });
  const boardHost = h('div', { class: 'pp-board', hidden: true });
  const textHost = h('div', { class: 'pp-text editor-host', hidden: true });
  // (the Text view, #5642: its edits read into the table when it is left, the table's written into it when it is shown)
  const checkTarget = target ? { top, board: target.board, device: target.device } : null;
  const textView = mountPinText({
    host: textHost, file: () => pj.constraints, text: null, readOnly, generate: () => pinsText(),
    read: (text, { live = false } = {}) => { parse(text, live); if (!live) snap(); render(); }, edited: () => setDirty(doc, true),
    diagnostics: async text => (await import('./implement.js')).ucfDiagnostics(text, pj.constraints || `constraints/top${constraintsExt(pj.device)}`, checkTarget),
  });
  // the board's view: the ports on its left (folded to a strip, remembered), dragged onto it
  const portsList = h('div', { class: 'pp-portlist' });
  const portsSide = h('aside', { class: 'pp-ports-side', hidden: true }, h('div', { class: 'asm-cap' }, 'Ports'), portsList);
  const portsView = board && mountPinPorts({ list: portsList, root, board, ports, assignments: () => asg, drop: boardDrop, remove: removeNets, readOnly });
  // the view shown: the table, the board (its drawing loaded the first time: the bench's, #8372) or the text (#5642)
  let view = 'table', boardView = null;
  const viewBtn = (id, label, title) => h('button', { type: 'button', class: 'asm-btn asm-wide pp-view', 'data-view': id, title, onclick: () => setView(id) }, label);
  const viewBtns = [viewBtn('table', 'Table', 'The assignments as a table'), viewBtn('board', 'Board',
    !board ? 'Select a board in Design Properties' : boardDrawn(board) ? 'Drag the ports onto the parts of the board' : 'Silinx has no drawing of this board yet'),
    viewBtn('text', 'Text', 'The constraints file as text')];
  viewBtns[1].disabled = !boardDrawn(board);
  async function setView(id) {
    if (view === 'text' && id !== 'text') textView.sync();
    if (id === 'board' && !boardView) {
      const { mountPinBoard } = await import('./pinplanner-board.js');
      boardView = mountPinBoard({ host: boardHost, board, assignments: () => asg, pinMenu });
    }
    view = id;
    render();
  }
  // a port or a bit dropped on the board: its pins, undoable; what it placed, took and warns of in the console
  function boardDrop(r) {
    for (const [net, a] of Object.entries(r.changes)) asg[net] = { ...(asg[net] || {}), ...a };
    clocks = clocks.filter(c => !r.clocks.some(x => x.net === c.net)).concat(r.clocks);
    if (!changed()) return;
    render();
    if (r.placed.length) app.log(`I/O Pin Planning: ${r.placed.map(([n, l]) => `${n} → ${l}`).join(', ')}.`, 'ok');
    for (const n of r.notes) app.log(`I/O Pin Planning: ${n}.`, 'info');
    for (const w of r.warnings) app.log(`I/O Pin Planning: ${w}.`, 'warn');
  }
  // bits taken off their pins (a ✕ of the Ports panel, a pin's menu), undoable
  function removeNets(list) {
    const r = boardRemove({ nets: list, assignments: asg, board });
    if (!r.removed.length) return;
    for (const [net, a] of Object.entries(r.changes)) asg[net] = { ...(asg[net] || {}), ...a };
    clocks = clocks.filter(c => !(c.net in r.changes));
    if (!changed()) return;
    render();
    app.log(`I/O Pin Planning: removed from their pins: ${r.removed.map(([n, l]) => `${n} (${l})`).join(', ')}.`, 'info');
  }
  // the right-click menu of a pin (a part of the board, a row of Board Resources) with bits on it
  function pinMenu(e, pin) {
    const on = used().get(String(pin).toUpperCase());
    if (!on || readOnly) return;
    e.preventDefault();
    popupMenu(on.map(n => ({ label: `Remove ${n} from its pin`, action: () => removeNets([n]) })), e.clientX, e.clientY);
  }
  const resHost = h('div', { class: 'pp-res' });
  // (its status line, #2763: the ports assigned, the top, the device, the board)
  const line = statusLine();
  const setStatus = (t) => { line.set([{ text: t, cls: 'pp-status' }, { text: `Top: ${top}`, cls: 'pp-info' }, `Device ${pj.device.part}-${pj.device.package}`, board ? `Board: ${board.name}` : 'no board selected']); };
  const sep = () => h('span', { class: 'asm-sep' });
  const autoBtn = toolWide('beautify', 'Auto-assign from Board', board ? 'Match port names with board resources (clk, led, sw, btn, seg, an…)' : 'Select a board in Design Properties', () => autoAssign());
  autoBtn.disabled = !board;
  const portsBtn = panelToggle(root, h('button', { type: 'button', class: 'asm-btn asm-wide', title: 'Show / hide the ports panel' }, '☰ Ports'), { cls: 'ports-open', key: PORTS_KEY });
  // (Check before Clear All, #5642: Check Constraints, read only too)
  const checkBtn = toolWide('check', 'Check', 'Check the constraints file: its syntax, the top module\'s ports, the board\'s pins (Check Constraints)', () => check(), 'pp-check');
  const clearBtn = toolWide('del', 'Clear All', 'Remove every pin assignment', () => { textView.sync(); asg = {}; clocks = []; if (changed()) render(); }, 'pp-clear');
  autoBtn.hidden = clearBtn.hidden = readOnly;
  const editing = h('div', { class: 'asm-group' }, autoBtn, checkBtn, clearBtn);
  const bar = h('div', { class: 'asm-toolbar pp-bar' },
    h('div', { class: 'asm-group' }, ...viewBtns),
    sep(),
    editing,
    h('div', { class: 'asm-spacer' }),
    // (a narrow window: the ports and the board's resources over the board and the table, shown by these)
    h('div', { class: 'asm-group' }, portsBtn, panelToggle(root, h('button', { type: 'button', class: 'asm-btn asm-wide', title: 'Show / hide the board resources panel' }, '☰ Board Resources'), { key: RESOURCES_KEY })),
    notice);   // (read only: its notice at the right end, docs/UI-GUIDELINES.md)
  const side = h('aside', { class: 'asm-side pp-side' }, h('div', { class: 'asm-cap' }, 'Board Resources'), resHost);
  root.append(bar, h('div', { class: 'asm-body' }, portsSide, h('div', { class: 'asm-main' }, tableHost, boardHost, textHost), side), line.el);
  mountSideFold({ root, side, key: 'silinx.pins.props.folded', titles: { fold: 'Collapse the Board Resources panel', unfold: 'Expand the Board Resources panel' } });
  mountSideFold({ root, side: portsSide, key: 'silinx.pins.ports.folded', titles: { fold: 'Collapse the Ports panel', unfold: 'Expand the Ports panel' }, cls: 'ports-folded', toward: 'left' });

  function used() {
    const m = new Map();
    for (const [n, a] of Object.entries(asg)) if (a.loc) { const k = a.loc.toUpperCase(); m.set(k, [...(m.get(k) || []), n]); }
    return m;
  }

  function render() {
    const u = used();
    tableHost.hidden = view !== 'table'; boardHost.hidden = view !== 'board'; portsSide.hidden = view !== 'board'; portsBtn.style.display = view === 'board' ? '' : 'none';
    textHost.hidden = view !== 'text';
    for (const b of viewBtns) { b.classList.toggle('on', b.dataset.view === view); b.setAttribute('aria-pressed', String(b.dataset.view === view)); }
    if (view === 'board') { boardView.render(); portsView.render(); }
    textView.shown(view === 'text', root, line.el);
    tableHost.replaceChildren();
    const tbl = h('table', { class: 'grid' }, h('tr', {}, ...['I/O Name', 'Direction', 'Board Resource', 'Site (LOC)', 'I/O Std.', 'Drive', 'Slew', 'Pull', 'Clock period (ns)'].map(t => h('th', {}, t))));
    for (const n of nets) {
      const a = asg[n.net] || {};
      const set = (k, v, more) => { asg[n.net] = { ...(asg[n.net] || {}), [k]: v || undefined, ...more }; changed(); };
      const place = pin => set('loc', pin, standardOnPin(board, asg, n.net, pin));   // (its board's I/O standard, by the file's others, #10539)
      const loc = h('input', { type: 'text', value: a.loc || '', list: 'pp-pins', style: { textTransform: 'uppercase' } });
      loc.addEventListener('change', () => { place(loc.value.trim().toUpperCase()); render(); });
      const on = a.loc && resourceOfPin(board, a.loc, n.net);   // (one row, a pin of two resources too, #8770)
      const resSel = h('select', {}, h('option', { value: '' }, '—'), ...resPins.map(r => h('option', { value: r.pin, selected: !!on && r.res.name === on.res.name && r.label === pinLabels(on.res)[on.idx] }, `${r.label} (${r.pin})`)));
      resSel.addEventListener('change', () => {
        const r = resPins[resSel.selectedIndex - 1];
        place(resSel.value);
        if (r?.res.pull) asg[n.net].pull = r.res.pull;
        render();
      });
      // (an attribute the format has not: its select disabled)
      const std = h('select', { disabled: !can.iostandard }, h('option', { value: '' }, 'default'), ...iostds.map(s => h('option', { value: s, selected: a.iostandard === s }, s)));
      std.addEventListener('change', () => set('iostandard', std.value));
      const drive = h('select', { disabled: !can.drive }, ...['', ...(can.drive || [])].map(v => h('option', { value: v, selected: String(a.drive || '') === v }, v || '—')));
      drive.addEventListener('change', () => set('drive', drive.value ? +drive.value : undefined));
      const slew = h('select', { disabled: !can.slew }, ...['', ...(can.slew || [])].map(v => h('option', { value: v, selected: String(a.slew || '').toLowerCase() === v }, v || '—')));
      slew.addEventListener('change', () => set('slew', slew.value));
      const pull = h('select', {}, ...['', ...can.pull].map(v => h('option', { value: v, selected: (a.pull || '') === v }, v || '—')));
      pull.addEventListener('change', () => set('pull', pull.value));
      const clk = clocks.find(c => c.net === n.net);
      const per = h('input', { type: 'text', value: clk ? clk.period : '', style: { width: '70px' }, disabled: n.port.dir !== 'in' || n.port.bus });
      per.addEventListener('change', () => {
        clocks = clocks.filter(c => c.net !== n.net);
        if (per.value.trim()) clocks.push({ net: n.net, period: per.value.trim(), duty: 50 });
        changed();
      });
      const conflict = a.loc && (u.get(a.loc.toUpperCase()) || []).length > 1;
      tbl.append(h('tr', {}, h('td', {}, n.net), h('td', {}, n.port.dir === 'in' ? 'Input' : n.port.dir === 'out' ? 'Output' : 'Bidir'),
        h('td', {}, resSel), h('td', { class: conflict ? 'conflict' : '', title: conflict ? `Pin used by ${u.get(a.loc.toUpperCase()).join(', ')}` : '' }, loc),
        h('td', {}, std), h('td', {}, drive), h('td', {}, slew), h('td', {}, pull), h('td', {}, per)));
    }
    if (readOnly) lockFields(tbl.querySelectorAll('input, select'));
    tableHost.append(tbl, h('datalist', { id: 'pp-pins' }, ...resPins.map(r => h('option', { value: r.pin }, r.label))));
    const assigned = nets.filter(n => asg[n.net]?.loc).length;
    setStatus(`${assigned}/${nets.length} I/Os assigned`);
    // resources panel
    resHost.replaceChildren();
    if (!board) { resHost.append(h('div', { class: 'asm-section pp-none' }, 'No board selected. Choose one in Project ▸ Design Properties to see the board resources and auto-assign pins.')); return; }
    let grp = null, body = null;
    for (const r of parts) {
      if (!body || groupTitle(r) !== grp) {
        grp = groupTitle(r);
        const name = grp;
        body = h('div', { class: 'asm-section-body' });
        // (a plain section with its heading: the panel folds as a whole, never a group of it, #4764)
        resHost.append(h('div', { class: 'asm-section pp-grp', 'data-grp': name }, h('h3', {}, name), body));
      }
      // (each pin a target of the Board view's drops, #2715: VGA, PS/2, the Pmods…; its right-click menu, the bits off it)
      r.pins.forEach((pin, i) => {
        const who = u.get(pin);
        body.append(h('div', { class: `res pp-target${who ? ' used' : ''}`, 'data-res': r.name, 'data-idx': i, ...(r.when ? { 'data-spare': 1 } : {}), oncontextmenu: e => pinMenu(e, pin),
          title: `${r.label}${r.verified === false ? ' (unverified)' : ''}${who ? `\nassigned to ${who.join(', ')}` : ''}` },
          h('span', {}, pinLabels(r)[i]), h('span', {}, pin)));
      });
    }
  }

  // by name (clk, led, sw, btn, seg, an…), then the ports left by direction: inputs on the free
  // switches and buttons, outputs on the LEDs (packages/silinx-fpga/src/ucf.js boardAutoAssign)
  function autoAssign() {
    textView.sync();
    const r = boardAutoAssign(ports.map(p => ({ name: p.name, dir: p.dir, width: p.width, msb: p.msb, lsb: p.lsb })), board, { byDirection: true, generics: topGenerics(design.top), kept: asg });
    for (const [net, a] of Object.entries(r.assignments)) asg[net] = { ...(asg[net] || {}), ...a };
    for (const c of r.clocks) if (!clocks.some(x => x.net === c.net)) clocks.push(c);
    if (!changed()) return;
    render();
    const n = Object.keys(r.assignments).length;
    const dirN = r.byDirection.reduce((k, d) => k + d.nets.length, 0);
    const msg = [`${n} I/Os assigned from ${board.name}`];
    if (dirN) msg.push(`${dirN} by direction (${r.byDirection.map(d => `${d.port} → ${d.nets.map(([, l]) => l).join(', ')}`).join('; ')})`);
    if (r.unmatched.length) msg.push(`not assigned: ${r.unmatched.join(', ')}`);
    // (an action done: a toast; nothing assigned, or some not: a warning of the console, #3591, never a "done" toast, #4747)
    if (n && !r.unmatched.length) { toast(msg.join('; '), 'ok', 8000); app.log(`I/O Pin Planning: ${msg.join('; ')}.`, 'ok'); }
    else logWarning(`I/O Pin Planning: ${msg.join('; ')}.`);
  }

  // the table's assignments as the constraints file's text
  const pinsText = () => {
    if (unread) return base ?? '';   // (as the user wrote it)
    return writeEdited(pj.device, base, {
    ports: ports.map(p => ({ name: p.name, dir: p.dir, msb: p.msb, lsb: p.lsb, width: p.width })),
    assignments: asg, clocks, other, board,   // (its pins' I/O standards for the pins with none, #5877)
    header: `${constraintsExt(pj.device).slice(1).toUpperCase()} generated by Silinx I/O Pin Planning for top '${top}' (${deviceLabel(pj.device)}${board ? `, ${board.name}` : ''})`,
  });
  };

  // Check (#5642): Check Constraints of the file, saved first (made, when there is none yet: the table's)
  const check = () => checkPins({ file: () => pj.constraints, save: readOnly ? null : save, target: checkTarget });

  let lastDups = '';
  async function save(opts) {
    if (readOnly) return;   // (nothing changed)
    if (unread && base == null) { logError(`cannot open ${pj.constraints}: ${unread}`); return { refused: true }; }   // (never written over)
    // (the Text view's edits read into the table first, the text it saves; else the table's, #5642)
    const text = textView.toSave();
    const u = used();
    const dup = [...u.entries()].filter(([, v]) => v.length > 1);
    // (a message the console's, not its status line's, #2784: once, until the pins in question change; saved, the tab's mark)
    const dups = dup.map(([k, nets]) => `${k}${bothPartsSaid(board, k, nets)}`).join(', ');
    if (dups && dups !== lastDups) app.log(`I/O Pin Planning: pins assigned more than once: ${dups}.`, 'warn');
    lastDups = dups;
    if (!target) pj.constraints = S.project.constraints ||= `constraints/top${constraintsExt(pj.device)}`;
    // (over the text it had only, else which to keep asked, #9329)
    if (!await (await import('./docs-written.js')).saveText(doc, pj.constraints, text, opts)) return { refused: true };
    if (target) await target.saved?.();   // (a System's FPGA node's file, #5581: the node told its file once it has one)
    else { await app.saveProjectJson(); await app.reloadProject(); }
    setDirty(doc, false);
    textView.saved(text);
    const d = app.findDoc(`file:${pj.constraints}`);
    if (d) { d.editor.setValue(text); d.editor.markClean(); setDirty(d, false); }
  }

  load().then(() => { if (first !== 'table') setView(first); });
  return { save, destroy: () => { follow.destroy(); textView.destroy(); }, pinView: () => view, setPinView: setView, pinText: () => textView.editor(), ...follow.doc };
}
