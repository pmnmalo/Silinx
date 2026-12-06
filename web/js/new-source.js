// The Add Source dialog (#6417: New Source and Import Source in one; moved from wizards.js, #405). Its New Source tab:
// the source type, its file name and location, then the type's pages; Finish writes the skeleton source. The Wizard >
// button of the File Name and Location page opens the type's wizard instead (#958), at its own pages: the name, the
// location and the language are this page's (#2082). Its Import Files tab: the files picked, the device's kinds only,
// copied in through the import gate (wizards.js importSources).
import { api } from './api.js';
import { icons, icon } from './icons.js';
import { h } from './ui.js';
import { locationField, moreOptions } from './new-source-location.js';
import { uutInfo } from '/core/uut-info.js';
import { S, app } from './app.js';
import { appLog, commandError } from './console.js';
import { isView } from '/core/view-hdl.js';
import { reservedError } from '/core/reserved.js';
import { wizard, field, select, replaceGuard, closeBeforeReplace, moduleElsewhere, drawnHdlTaken, importSources, hdlOfChoice, languageSelect } from './wizards.js';
import { NAME_RE, sourceBase, newSourceRefusal } from '/core/ident.js';
import { designOnly } from './design-only.js';
import { panes } from './state-panes.js';
import { designState } from './state-design.js';
import { systemsOn } from '/core/build-channel.js';
import { newSourcePlace } from './design-system.js';
import { psOfBoard, boardPsRefusal, withBoardPs, PS_IMPORTS } from '/core/zynq-ps.js';
import { sourceTypesOf, noSourcesText, sourceExtOf, importsOf, importAcceptOf } from '/core/source-types.js';
import { languageName, sourceLanguageIn } from '/core/preferred-language.js';
import { deviceSub } from '/core/import-source.js';
import { takenMessage } from '/core/system-layout.js';
export { cTemplate, cppTemplate } from './c-templates.js';

const SOURCE_TYPES = [
  // ext null: VHDL or Verilog, the language of the File Name and Location page (the extension follows it)
  // wiz: the wizard the Wizard > button opens (#958); only: no plain source, Next > disabled
  { id: 'tt', label: 'Boolean Algebra', ico: 'algebra', ext: '.bool.json', dir: 'src', wiz: 'boolean' },
  // (ICs on a breadboard, #3897; second, its wizard's typical assemblies, #4061)
  { id: 'circuit', label: 'Digital Electronic Circuit', ico: 'circuit', ext: '.circ.json', dir: 'src', wiz: 'circuit', drawn: true },
  { id: 'hdl', label: 'Module (HDL)', ico: 'vhdl', ext: null, dir: 'src', wiz: 'module' },
  { id: 'sch', label: 'Schematic', ico: 'schematic', ext: '.sch.json', dir: 'src', wiz: 'schematic', drawn: true },
  { id: 'fsm', label: 'Finite State Machine (FSM)', ico: 'fsm', ext: '.fsm.json', dir: 'src', wiz: 'fsm', drawn: true },
  { id: 'asm', label: 'Algorithmic State Machine (ASM)', ico: 'asm', ext: '.asm.json', dir: 'src', wiz: 'asm', drawn: true },
  { id: 'petri', label: 'Petri Net', ico: 'petri', ext: '.pn.json', dir: 'src', wiz: 'petri', drawn: true },
  // (a System's register map, its FPGA slave generated from it, #5288; not in a release yet, #5202)
  { id: 'regmap', label: 'Register Map', ico: 'regmap', ext: '.regs.json', dir: 'src', drawn: true, get hidden() { return !systemsOn(); } },
  { id: 'clkwiz', label: 'Clock Manager (DCM / PLL)', ico: 'template', ext: null, dir: 'src', wiz: 'clock', only: true },
  { id: 'bramwiz', label: 'Block Memory', ico: 'template', ext: null, dir: 'src', wiz: 'memory', only: true },
  // (the 7-series' XADC, #5385: shown for a device that has one)
  { id: 'xadcwiz', label: 'XADC (analog inputs)', ico: 'template', ext: null, dir: 'src', wiz: 'xadc', only: true, get hidden() { return !/^(artix7|kintex7|spartan7|zynq)/.test(S.project?.device?.family || ''); } },
  { id: 'tb', label: 'Test Bench', ico: 'vhdl', ext: null, dir: 'sim', wiz: 'testbench' },
  // (no constraints file, #5873: I/O Pin Planning makes the user's constraints, #5642)
  { id: 'mem', label: 'Memory Initialization File (.mem)', ico: 'file', ext: '.mem', dir: 'src' },
  { id: 'lab', label: 'Guided Lab', ico: 'help', ext: '.lab.json', dir: 'labs' },   // (a teacher's, its steps checked: #3179)
  { id: 'c', label: 'C Function (HLS)', ico: 'file', ext: '.c', dir: 'src' },   // (Silinx HLS, compatible with Vitis HLS: #1531)
  { id: 'cpp', label: 'C++ Function (HLS)', ico: 'file', ext: '.cpp', dir: 'src' },   // (#1590)
  // (a Zynq board's PS's program, #4686: a single device project's on a Zybo Z7 or an Arty Z7)
  { id: 'ps', label: 'PS Program (Zynq)', ico: 'file', ext: '.c', dir: 'ps', get hidden() { return !psOfBoard(S.project?.board); } },
  // a microcontroller's program (#5873, core/source-types.js): an Arduino's sketch, C, C++ and assembly; a Pico's or an
  // ESP32's Python
  { id: 'sketch', label: 'Arduino Sketch', ico: 'file', ext: '.ino', dir: 'src' },
  { id: 'c_source', label: 'C Source', ico: 'file', ext: '.c', dir: 'src' },
  { id: 'cpp_source', label: 'C++ Source', ico: 'file', ext: '.cpp', dir: 'src' },
  { id: 'assembly', label: 'Assembly', ico: 'file', ext: '.asm', dir: 'src' },   // (a PIC24's a .s: sourceExtOf, #6093)
  { id: 'c_header', label: 'C Header', ico: 'file', ext: '.h', dir: 'src' },
  { id: 'python', label: 'Python Program', ico: 'file', ext: '.py', dir: 'src' },
  // not in the list any more; newSourceWizard({ type: 'vhdl-pkg' }) still creates one
  { id: 'vhdl-pkg', label: 'VHDL Package', ico: 'vhdl', ext: '.vhd', dir: 'src', hidden: true },
];
// a microcontroller's program's files: no HDL, no language asked
const FIRMWARE = ['sketch', 'c_source', 'cpp_source', 'assembly', 'c_header', 'python'];

// name, location, lang, atFile: a wizard's < Back (#2082): New Source again at the File Name and Location page, as left
// New Source's types as core/new-source-text.js (the MCP's new_source) names them
// (and core/source-types.js's, which says what each device takes: the wizards' too)
const KIND_OF = { hdl: 'module', 'vhdl-pkg': 'package', tb: 'test_bench', mem: 'mem', lab: 'lab', c: 'c', cpp: 'cpp', ps: 'ps', sch: 'schematic', asm: 'asm',
  fsm: 'fsm', petri: 'petri', circuit: 'circuit', tt: 'boolean', regmap: 'regmap', clkwiz: 'clock_manager', bramwiz: 'block_memory', xadcwiz: 'xadc',
  sketch: 'sketch', c_source: 'c_source', cpp_source: 'cpp_source', assembly: 'assembly', c_header: 'c_header', python: 'python' };

/** Add Source (`node`: a System's node, an [Add Source] tag's, #5873: else the selected one, else the project's first;
 *  `tab` 'import': its Import Files tab first; `ps`: a Zynq's PS row's, #6100: its files imported into its ps/, a System
 *  node's PS imported only). */
export async function newSourceWizard({ type, name = '', location = null, lang = null, choice = null, atFile = false, node = null, tab = 'new', ps = false } = {}) {
  if (!S.project) return;
  // old type ids (vhdl, verilog, vhdl-tb, verilog-tb) still accepted: they preset the language; the old wizard types
  // (modwiz, schwiz, pnwiz, tbwiz) select the type whose Wizard button opens that wizard (#958)
  const LEGACY = { vhdl: ['hdl', 'vhdl'], verilog: ['hdl', 'verilog'], 'vhdl-tb': ['tb', 'vhdl'], 'verilog-tb': ['tb', 'verilog'],
    modwiz: ['hdl'], schwiz: ['sch'], pnwiz: ['petri'], tbwiz: ['tb'] };
  // the types of the device (#5873, core/source-types.js): a design and simulation project's its drawings and its labs
  // only, a Schematic by default, no language (#3780); a microcontroller's its program's; a PIC24's none
  const design = designOnly(), at = newSourcePlace('src', node);
  const device = at?.kind ?? (design ? 'design' : 'fpga'), offered = ps && node ? [] : sourceTypesOf(device);
  // (its imports, Import Source's before #6417: the device's kinds, an FPGA's family's constraints only, #6096; a PS's)
  const part = at ? at.device : S.project?.device, imports = ps || importsOf(device, part).length > 0;
  if (!offered.length && !imports) return commandError('Add Source', noSourcesText(device));
  let mode = !offered.length || (tab === 'import' && imports) ? 'import' : 'new';
  // (in the device's order: a microcontroller's program first)
  const listed = SOURCE_TYPES.filter(t => offered.includes(KIND_OF[t.id])).sort((a, b) => offered.indexOf(KIND_OF[a.id]) - offered.indexOf(KIND_OF[b.id]));
  let st = listed.find(t => t.id === (LEGACY[type]?.[0] || type)) || listed.find(t => t.id === (design ? 'sch' : 'hdl')) || listed.find(t => !t.hidden);   // default: Module (HDL); a microcontroller's first
  const shown = () => listed.filter(t => !t.hidden || t === st);
  // language of HDL modules and test benches (Define Module / Associate Source pages)
  // (a multi-device project's: in the node's folder, in its base language, #5488)
  const placeOf = t => (t ? newSourcePlace(t.dir, at?.node ?? null) : null);   // (none: an import only, #6417)
  const hdl = l => (l === 'vhdl' || l === 'verilog' ? l : null);
  // (the four choices, #6801: the project's Preferred Language by default; L() the HDL the choice writes)
  const langSel = languageSelect(choice ?? (lang || LEGACY[type]?.[1] || hdl(placeOf(st)?.lang) || '')), L = () => hdlOfChoice(langSel.value);
  const extOf = t => sourceExtOf(kindNow(), KIND_OF[t.id], t.ext) ?? (L() === 'verilog' ? '.v' : '.vhd');
  const guard = replaceGuard('Add Source');
  const fname = h('input', { type: 'text', placeholder: 'file name', value: name });
  const dirOf = t => placeOf(t)?.location ?? (t?.dir ? deviceSub(S.project, t.dir) : '');   // (a single device's folder, #7013)
  // the Location, a list of the project's places, and More options' Language (#7592: new-source-location.js)
  const locField = locationField({ at, device, design, dirOf, langOf: t => placeOf(t)?.lang, ownOnly: t => FIRMWARE.includes(t.id) || t.id === 'ps', type: () => st });
  const { loc } = locField, placeNow = locField.place, kindNow = locField.kind;
  // (its language the place's: a device's own, else the project's Preferred Language with its VHDL standard, #6147)
  const placeLang = () => { if (!lang && !choice && !LEGACY[type]?.[1]) langSel.value = hdl(placeNow()?.lang) || ''; };
  locField.onChange(placeLang);
  const fillPlaces = locField.fill;
  fillPlaces(st, location ?? dirOf(st));
  const where = () => loc.value;
  const list = h('div', { class: 'src-types' });
  let refresh = () => {};   // the wizard's steps and buttons for the type now (bound by the wizard)
  const renderList = () => {
    list.innerHTML = '';
    for (const t of shown()) {
      const row = h('div', { class: `st${t === st ? ' sel' : ''}` }, icon(t.ico), t.label);
      // the pages, the steps and the buttons follow the type (their number depends on it)
      row.addEventListener('click', () => { st = t; fillPlaces(t, dirOf(t)); placeLang(); renderList(); refresh(); });
      row.addEventListener('dblclick', () => { st = t; refresh(); list.closest('.dlg')?.querySelector('.dlg-buttons .btn.primary')?.click(); });
      list.append(row);
    }
  };
  renderList();
  // the Import Files tab (#6417): the files to copy in
  const files = h('input', { type: 'file', multiple: true, accept: ps ? PS_IMPORTS.join(',') : importAcceptOf(device, part) });
  const newPane = h('div', { class: 'add-source-new' }, h('div', { class: 'hint' }, 'Select the type of the new source; its name and location come next.'), list);
  const importPane = h('div', { class: 'add-source-import' }, h('div', { class: 'hint' }, 'Select the files to copy into the project.'), h('div', { class: 'form-grid' }, ...field('Files:', files)));
  const tabs = h('div', { class: 'add-source-tabs', role: 'tablist' });
  const showMode = () => {
    newPane.hidden = mode !== 'new'; importPane.hidden = mode !== 'import';
    for (const b of tabs.children) { const on = b.dataset.tab === mode; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); }
  };
  for (const [id, label] of [['new', 'New Source'], ['import', 'Import Files']]) {
    const b = h('button', { type: 'button', class: 'tab', role: 'tab', 'data-tab': id }, label);
    b.addEventListener('click', () => { mode = id; showMode(); refresh(); });
    tabs.append(b);
  }
  showMode();
  const p1 = {
    title: 'Select Source Type',
    // (the tabs when the device has both: a PIC24's or a System node's PS's imports only)
    render: () => h('div', {}, offered.length && imports ? tabs : null, newPane, importPane),
    validate: () => (mode === 'import' && !files.files.length ? 'Select the files to import.' : null),
  };
  // the file name and the location; Wizard (#958) opens the type's wizard with them (it asks the rest on its pages)
  const nameOf = () => sourceBase(fname.value);
  // (the MCP's new_source's check, #6271: a guided lab in the project's labs folder, the file's name its id, core/labs.js isLabFile)
  const fileError = () => newSourceRefusal(nameOf(), loc.value, { lab: st.id === 'lab' });
  const typeShown = h('span');   // (the page is drawn once: the type set on show)
  // the same page for every type (#2140): its type, the file name, the location and the language (an HDL file's, the
  // extension follows it, or a drawing's HDL; the project's preferred language by default; a device's alone, #7483: the
  // bench's and the Library's none, their HDL the project's); the rest on the next pages or in the type's wizard
  // (no Language asked, #7592: the place's, a device's own, else the project's Preferred Language, changed afterwards in
  // Source Properties; More options, folded, its Language preset to it, the other one for a device's source, "Mais opções":
  // folded again each time the dialog opens, nothing kept)
  const fileGrid = h('div', { class: 'form-grid' }, ...field('Source type:', typeShown), ...field('File name:', fname), ...field('Location:', loc));
  const more = moreOptions(langSel, kindNow), showMore = more.show;
  locField.onChange(showMore);
  const typeShownAt = () => { typeShown.textContent = st.label; };
  const pFile = {
    title: 'File Name and Location',
    render: () => h('div', {}, fileGrid, more.button, more.body),   // (a new source is always in the project: no Add to project box, #3890)
    onShow: () => { typeShownAt(); showMore(); setTimeout(() => fname.focus(), 0); },
    noNext: () => !!st.only,   // a wizard-only type: Wizard
    validate: async () => {
      const n = nameOf();
      const e = fileError();
      if (e) return e;
      const p = `${where()}/${n}${extOf(st)}`;
      // the module named as the file (a drawing, a test bench, a package): not a reserved word of VHDL or
      // Verilog, in any letter case (#679; a module's own name is asked on the next page)
      if (st.id === 'ps') { const why = boardPsRefusal(S.project, p); if (why) return why; }   // (in ps/, #4686)
      if (!['hdl', 'mem', 'lab', 'ps', ...FIRMWARE].includes(st.id)) {
        const r = reservedError(n.split('/').pop().replace(/[^A-Za-z0-9_]/g, '_'));
        if (r) return `${r}: choose another name.`;
      }
      // a drawing: its module (named as the file) and its HDL file must be free (#230)
      if (isView(p)) {
        const mod = n.split('/').pop().replace(/[^A-Za-z0-9_]/g, '_');
        if (moduleElsewhere(mod, p)) return takenMessage(mod, moduleElsewhere(mod, p));
        const taken = drawnHdlTaken(p, mod, L());
        if (taken) return taken;
      }
      const r = await guard(p);
      if (r) setTimeout(() => { fname.focus(); fname.select(); }, 0);   // Cancel: the name kept, to edit (#1467)
      return r;
    },
  };
  // Wizard > (#2082): the wizard has no page of the name any more, so the name is checked here as the module the wizard
  // names after it (a test bench's is asked on its wizard's first page; a UCF names no module)
  const wizardError = () => {
    const e = fileError();
    if (e || st.id === 'tb') return e;
    const mod = identOf(nameOf().split('/').pop());
    const r = reservedError(mod);
    if (r) return `${r}: choose another name.`;
    const p = `${where()}/${nameOf()}${extOf(st)}`;
    if (moduleElsewhere(mod, p)) return takenMessage(mod, moduleElsewhere(mod, p));
    return isView(p) ? drawnHdlTaken(p, mod, L()) : null;
  };
  // ports page (modules)
  const ports = [{ name: 'clk', dir: 'in', bus: false, msb: '', lsb: '' }, { name: 'rst', dir: 'in', bus: false, msb: '', lsb: '' }];
  const archName = h('input', { type: 'text', value: 'Behavioral' });
  const entName = h('input', { type: 'text' });
  const portTbl = h('table', { class: 'grid' });
  const renderPorts = () => {
    portTbl.innerHTML = '';
    portTbl.append(h('tr', {}, h('th', {}, 'Port Name'), h('th', {}, 'Direction'), h('th', {}, 'Bus'), h('th', {}, 'MSB'), h('th', {}, 'LSB'), h('th', {}, '')));
    const rows = [...ports, { name: '', dir: 'in', bus: false, msb: '', lsb: '', blank: true }];
    rows.forEach((p, i) => {
      const nm = h('input', { type: 'text', value: p.name });
      const dir = select([['in', 'in'], ['out', 'out'], ['inout', 'inout']], p.dir);
      const bus = h('input', { type: 'checkbox', checked: p.bus });
      const msb = h('input', { type: 'text', value: p.msb, style: { width: '50px' } });
      const lsb = h('input', { type: 'text', value: p.lsb, style: { width: '50px' } });
      const del = h('button', { class: 'tb-btn', html: icons.remove, title: 'Remove' });
      const sync = () => {
        if (p.blank && nm.value.trim()) { delete p.blank; ports.push(p); p.name = nm.value.trim(); renderPorts(); portTbl.querySelectorAll('input[type=text]')[i * 3]?.focus(); return; }
        p.name = nm.value.trim(); p.dir = dir.value; p.bus = bus.checked; p.msb = msb.value; p.lsb = lsb.value;
        if (p.bus && p.msb === '') { p.msb = msb.value = '7'; p.lsb = lsb.value = '0'; }
      };
      [nm, dir, bus, msb, lsb].forEach(e => e.addEventListener('change', sync));
      nm.addEventListener('input', () => { if (p.blank && nm.value.trim()) sync(); });
      del.addEventListener('click', () => { const k = ports.indexOf(p); if (k >= 0) ports.splice(k, 1); renderPorts(); });
      portTbl.append(h('tr', {}, h('td', {}, nm), h('td', {}, dir), h('td', { style: { textAlign: 'center' } }, bus), h('td', {}, msb), h('td', {}, lsb), h('td', {}, p.blank ? '' : del)));
    });
  };
  const archLbl = h('label', {}, 'Architecture name:');
  const syncArch = () => { const v = L() === 'vhdl'; archLbl.style.display = archName.style.display = v ? '' : 'none'; };
  langSel.addEventListener('change', syncArch);
  const p2 = {
    title: 'Define Module',
    render: () => {
      renderPorts();
      return h('div', {},
        h('div', { class: 'form-grid' }, ...field('Entity / Module name:', entName), archLbl, archName),   // (its language: the previous page's, #2140)
        h('div', { style: { marginTop: '10px', maxHeight: '250px', overflow: 'auto', border: '1px solid var(--frame)' } }, portTbl));
    },
    onShow: () => { if (!entName.value) entName.value = fname.value.trim().replace(/\..*$/, ''); syncArch(); },
    validate: () => {
      if (!NAME_RE.test(entName.value.trim())) return 'Invalid module name.';
      const r = reservedError(entName.value.trim()) || ports.map(p => reservedError(p.name)).find(Boolean);
      if (r) return `${r}: choose another name.`;
      for (const p of ports) {
        if (!NAME_RE.test(p.name)) return `Invalid port name '${p.name}'.`;
        if (p.bus && (isNaN(+p.msb) || isNaN(+p.lsb))) return `Port '${p.name}': MSB/LSB must be numbers.`;
      }
      if (new Set(ports.map(p => p.name.toLowerCase())).size !== ports.length) return 'Duplicate port names.';
      return null;
    },
  };
  // UUT association page (test benches)
  let uutName = S.project.top || designState.modules.find(m => m.role === 'design')?.name || '';
  const uutList = h('div', { class: 'src-types' });
  const renderUut = () => {
    uutList.innerHTML = '';
    for (const m of designState.modules.filter(m => m.role === 'design')) {
      const row = h('div', { class: `st${m.name === uutName ? ' sel' : ''}` }, icon(m.lang === 'vhdl' ? 'vhdl' : 'verilog'), `${m.name} (${m.file})`);
      row.addEventListener('click', () => { uutName = m.name; renderUut(); });
      uutList.append(row);
    }
    if (!uutList.childElementCount) uutList.append(h('div', { class: 'st' }, 'No design modules in the project.'));
  };
  const p2tb = {
    title: 'Associate Source',
    render: () => { renderUut(); return h('div', {}, h('div', { class: 'hint' }, 'Select the source (Unit Under Test) to associate with the new test bench.'), uutList); },
    validate: () => (designState.modules.some(m => m.name === uutName) ? null : 'Select a module.'),
  };
  const summary = h('pre', { class: 'code-box' });
  const pSum = {
    title: 'Summary',
    render: () => summary,
    onShow: () => {
      const n = nameOf();
      const lg = languageName(sourceLanguageIn(S.project, langSel.value));
      summary.textContent = `Project Navigator will create a new skeleton source with the following specifications.\n\nAdd to Project: Yes\nSource Directory: ${where()}\nSource Type: ${st.label}${st.ext ? '' : ` (${lg})`}\nSource Name: ${n}${extOf(st)}\n` +
        (st.id === 'hdl' ? `\nEntity name: ${entName.value}\n${L() === 'vhdl' ? `Architecture name: ${archName.value}\n` : ''}\nPort Definitions:\n${ports.map(p => `    ${p.name.padEnd(12)} ${p.bus ? `Bus[${p.msb}:${p.lsb}]` : 'Pin'.padEnd(8)}  ${p.dir}`).join('\n')}` : '') +
        (st.id === 'tb' ? `\nAssociated Source: ${uutName}` : '');
    },
  };
  const pages = () => {
    if (mode === 'import') return [p1];   // (Finish imports them)
    if (st.id === 'hdl') return [p1, pFile, p2, pSum];
    if (st.id === 'tb') return [p1, pFile, p2tb, pSum];
    if (st.only) return [p1, pFile];   // the wizard only: Wizard on the File Name page
    return [p1, pFile, pSum];
  };
  // the language (extension) may have changed after page 1; the name as on the File Name page (#1467: x.fsm.json was
  // checked there as src/x.fsm.json and written as src/x.fsm.json.fsm.json)
  pSum.validate = () => guard(`${where()}/${nameOf()}${extOf(st)}`);
  const ok = await wizard('Add Source', pages, {
    width: 760, bind: r => { refresh = r; }, start: atFile ? 1 : 0,
    extra: { label: 'Wizard >', value: 'wizard', shown: p => p === pFile, disabled: () => !st?.wiz, validate: wizardError },
  });
  if (!ok) return;
  if (mode === 'import') return importSources([...files.files], { node, ps });
  if (ok === 'wizard') return openWizard(st.wiz, { name: nameOf(), location: where(), lang: L(), choice: langSel.value, ext: st.ext,
    back: () => newSourceWizard({ type: st.id, name: fname.value.trim(), location: loc.value, choice: langSel.value, atFile: true, node }) });
  const n = nameOf();
  const path = `${where()}/${n}${extOf(st)}`;
  const pj = S.project;
  // its text: core/new-source-text.js, the MCP's new_source's (#4751)
  const kind = KIND_OF[st.id];
  const { sourceText } = await import('/core/new-source-text.js');
  const text = await sourceText(kind, {
    file: n, lang: L(), pj, device: kindNow(),
    ...(kind === 'module' ? { entity: entName.value.trim(), arch: archName.value.trim(), ports } : {}),
    ...(kind === 'test_bench' ? { uut: uutInfo(designState.modules.find(x => x.name === uutName)) } : {}),
  });
  await closeBeforeReplace(path);
  await api.writeFile(pj.name, path, text);   // registers the new file in silinx.json
  // reload first: saving the project settings from the old copy would drop that registration
  await app.reloadProject();
  // (its Language's choice kept, #6801: a device's alone; the bench's and the Library's have none, their modules taking their
  // device's when part of one, #7483)
  if (kindNow() === 'fpga') await (await import('./drawings-lang.js')).keepLanguage(path, langSel.value);
  // (a Zynq board's PS program: the project's first its PS's, #4686)
  if (st.id === 'ps' && !S.project.ps) { Object.assign(S.project, withBoardPs(S.project, path)); await app.saveProjectJson(); await app.reloadProject(); }
  if (st.id === 'tb') app.showInSim(n);   // selected in the Simulation view, ready to simulate
  appLog(`Created ${st.label}${st.ext ? '' : ` (${languageName(sourceLanguageIn(S.project, langSel.value))})`} '${path}'.`, 'ok');
  if (st.id === 'fsm') { app.openFsm(path); return; }
  if (st.id === 'petri') { app.openPetri(path); return; }
  if (st.id === 'asm') app.openAsm(path); else if (st.id === 'tt') app.openTt(path); else if (st.id === 'sch') app.openSch(path); else app.openFile(path);
}

// a file name that is not an identifier (e.g. with -) as the module's name
const identOf = name => name.replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').replace(/_$/, '');

// the wizard of a source type (New Source ▸ Wizard >, #958) with the file name, the location and the language typed:
// it opens at its own pages, without its page of the name (named, #2082)
// (< Back on its first page: New Source again, `back`)
async function openWizard(wiz, { name, location, lang, choice, ext, back }) {
  const o = { name: identOf(name), location, lang, choice, named: true, back };
  switch (wiz) {
    case 'module': return (await import('./modwizard.js')).moduleWizard(o);
    case 'schematic': return (await import('./modwizard.js')).schematicWizard(o);
    case 'petri': return (await import('./petri-wizard.js')).petriWizard(o);
    case 'circuit': return (await import('./circuit-wizard.js')).circuitWizard(o);
    case 'fsm': return (await import('./chart-wizards.js')).fsmWizard(o);
    case 'asm': return (await import('./chart-wizards.js')).asmWizard(o);
    case 'boolean': return (await import('./tt-wizard.js')).booleanWizard({ path: `${location}/${name}${ext}`, name: o.name, lang, choice, back });
    case 'testbench': return (await import('./tbwizard.js')).testBenchWizard({ module: panes.sel?.module, name: name || null, location, choice, back });
    case 'clock': return (await import('./clock-wizard.js')).clockWizard(o);
    case 'memory': return (await import('./bram-wizard.js')).blockMemoryWizard(o);
    case 'xadc': return (await import('./xadc-wizard.js')).xadcWizard(o);
  }
}
