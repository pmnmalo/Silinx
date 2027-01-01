// The Add Source dialog (#6417: New Source and Import Source in one; moved from wizards.js, #405). Its New Source tab:
// one page (#7615; its steps list on the left again, #7794, as the wizards it opens): the source type and its file name under it, then the type's own pages (a module's, a test bench's);
// Finish writes the skeleton source, in the place of the [Add] used, else the selected row's, else the default. The
// Wizard > button opens the type's wizard instead (#958), at its own pages, with the name typed (#2082). Its Import Files tab: the files picked, the device's kinds only,
// copied in through the import gate (wizards.js importSources).
import { api } from './api.js';
import { icons, icon } from './icons.js';
import { h, runAction } from './ui.js';
import { uutInfo } from '/core/uut-info.js';
import { S, app } from './app.js';
import { appLog, commandError } from './console.js';
import { isView } from '/core/view-hdl.js';
import { reservedError } from '/core/reserved.js';
import { wizard, field, select, replaceGuard, closeBeforeReplace, moduleElsewhere, drawnHdlTaken, importSources, languageSelect } from './wizards.js';
import { NAME_RE, sourceBase, newSourceRefusal } from '/core/ident.js';
import { noDevice } from '/core/project-devices.js';
import { panes } from './state-panes.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { systemDocOf } from './bench-doc-open.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { benchDrawingOf, newSourcePlace, shownDevices } from './design-bench.js';
import { withBoardPs, PS_IMPORTS } from '/core/zynq-ps.js';
import { sourceTypesOf, noSourcesText, sourceExtOf, importsOf, importAcceptOf } from '/core/source-types.js';
import { hdlExtOf, hdlOf, languageName, languageOf, pathDeviceLanguage, sourceLanguageIn } from '/core/preferred-language.js';
import { deviceSub } from '/core/import-source.js';
import { takenMessage } from '/core/module-names.js';
import { compile } from '/core/compile.js';
import { designSources } from './design-sources.js';
import { deviceAt, topSources, twinProblem } from './top-sources.js';
import { projectAt } from './c-source.js';
export { cTemplate, cppTemplate } from './c-templates.js';

const SOURCE_TYPES = [
  // ext null: VHDL or Verilog, the place's language (the extension follows it)
  // wiz: the wizard the Wizard > button opens (#958); only: no plain source, Next > disabled
  { id: 'tt', label: 'Boolean Algebra', ico: 'algebra', ext: '.bool.json', dir: 'src', wiz: 'boolean' },
  // (ICs on a breadboard, #3897; second, its wizard's typical assemblies, #4061)
  { id: 'circuit', label: 'Digital Electronic Circuit', ico: 'circuit', ext: '.circ.json', dir: 'src', wiz: 'circuit', drawn: true },
  { id: 'hdl', label: 'Module (HDL)', ico: 'vhdl', ext: null, dir: 'src', wiz: 'module' },
  { id: 'sch', label: 'Schematic', ico: 'schematic', ext: '.sch.json', dir: 'src', wiz: 'schematic', drawn: true },
  { id: 'fsm', label: 'Finite State Machine (FSM)', ico: 'fsm', ext: '.fsm.json', dir: 'src', wiz: 'fsm', drawn: true },
  { id: 'asm', label: 'Algorithmic State Machine (ASM)', ico: 'asm', ext: '.asm.json', dir: 'src', wiz: 'asm', drawn: true },
  { id: 'petri', label: 'Petri Net', ico: 'petri', ext: '.pn.json', dir: 'src', wiz: 'petri', drawn: true },
  // (a System's register map, its FPGA slave generated from it, #5288)
  { id: 'regmap', label: 'Register Map', ico: 'regmap', ext: '.regs.json', dir: 'src', drawn: true },
  { id: 'clkwiz', label: 'Clock Manager (DCM / PLL)', ico: 'template', ext: null, dir: 'src', wiz: 'clock', only: true },
  { id: 'bramwiz', label: 'Block Memory', ico: 'template', ext: null, dir: 'src', wiz: 'memory', only: true },
  // (the 7-series' XADC, #5385: shown for a device that has one)
  { id: 'xadcwiz', label: 'XADC (analog inputs)', ico: 'template', ext: null, dir: 'src', wiz: 'xadc', only: true },   // (a 7-series': shown below)
  { id: 'tb', label: 'Test Bench', ico: 'vhdl', ext: null, dir: 'sim', wiz: 'testbench' },
  // (no constraints file, #5873: I/O Pin Planning makes the user's constraints, #5642)
  { id: 'mem', label: 'Memory Initialization File (.mem)', ico: 'file', ext: '.mem', dir: 'src' },
  { id: 'lab', label: 'Guided Lab', ico: 'help', ext: '.lab.json', dir: 'labs' },   // (a teacher's, its steps checked: #3179)
  { id: 'c', label: 'C Function (HLS)', ico: 'file', ext: '.c', dir: 'src' },   // (Silinx HLS, compatible with Vitis HLS: #1531)
  { id: 'cpp', label: 'C++ Function (HLS)', ico: 'file', ext: '.cpp', dir: 'src' },   // (#1590)
  // (a Zynq board's PS's program, #4686: shown for a device that has a PS, alone or beside others, #11686)
  { id: 'ps', label: 'PS Program (Zynq)', ico: 'file', ext: '.c', dir: 'ps' },   // (shown below)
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
// the project's files and its bench's text, as its devices are found by (core/bench-devices.js)
const benchNow = () => ({ files: filesState.fileTree || [], texts: designState.viewTexts || {} });
// a microcontroller's program's files: no HDL, no language asked
const FIRMWARE = ['sketch', 'c_source', 'cpp_source', 'assembly', 'c_header', 'python'];

// name, location, lang: a wizard's < Back (#2082): New Source again, its name and its place as left
// New Source's types as core/new-source-text.js (the MCP's new_source) names them
// (and core/source-types.js's, which says what each device takes: the wizards' too)
const KIND_OF = { hdl: 'module', 'vhdl-pkg': 'package', tb: 'test_bench', mem: 'mem', lab: 'lab', c: 'c', cpp: 'cpp', ps: 'ps', sch: 'schematic', asm: 'asm',
  fsm: 'fsm', petri: 'petri', circuit: 'circuit', tt: 'boolean', regmap: 'regmap', clkwiz: 'clock_manager', bramwiz: 'block_memory', xadcwiz: 'xadc',
  sketch: 'sketch', c_source: 'c_source', cpp_source: 'cpp_source', assembly: 'assembly', c_header: 'c_header', python: 'python' };

/** Add Source (`node`: a System's node, an [Add Source] tag's, #5873: else the selected one, else the project's first;
 *  `tab` 'import': its Import Files tab first; `ps`: a Zynq's PS row's, #6100: its files imported into its ps/). */
export async function newSourceWizard({ type, name = '', location = null, lang = null, choice = null, node = null, tab = 'new', ps = false } = {}) {
  if (!S.project) return;
  // old type ids (vhdl, verilog, vhdl-tb, verilog-tb) still accepted: they preset the language; the old wizard types
  // (modwiz, schwiz, pnwiz, tbwiz) select the type whose Wizard button opens that wizard (#958)
  const LEGACY = { vhdl: ['hdl', 'vhdl'], verilog: ['hdl', 'verilog'], 'vhdl-tb': ['tb', 'vhdl'], 'verilog-tb': ['tb', 'verilog'],
    modwiz: ['hdl'], schwiz: ['sch'], pnwiz: ['petri'], tbwiz: ['tb'] };
  // the types of the device (#5873, core/source-types.js): a project with no device the bench's, a Schematic by
  // default (#3780, #7892); a microcontroller's its program's; a PIC24's none
  const design = noDevice(S.project), at = newSourcePlace('src', node);
  const device = at?.kind ?? (design ? 'design' : 'fpga'), offered = sourceTypesOf(device);
  // (its imports, Import Source's before #6417: the device's kinds, an FPGA's family's constraints only, #6096; a PS's)
  const part = at ? at.device : S.project?.device, imports = ps || importsOf(device, part).length > 0;
  if (!offered.length && !imports) return commandError('Add Source', noSourcesText(device));
  let mode = !offered.length || (tab === 'import' && imports) ? 'import' : 'new';
  // (in the device's order: a microcontroller's program first)
  const listed = SOURCE_TYPES.filter(t => offered.includes(KIND_OF[t.id])).sort((a, b) => offered.indexOf(KIND_OF[a.id]) - offered.indexOf(KIND_OF[b.id]));
  let st = listed.find(t => t.id === (LEGACY[type]?.[0] || type)) || listed.find(t => t.id === (design ? 'sch' : 'hdl')) || listed.find(t => !t.hidden);   // default: Module (HDL); a microcontroller's first
  const noXadc = !/^(artix7|kintex7|spartan7|zynq)/.test(part?.family || '');   // (its device's, #11286)
  const Ps = await import('/core/zynq-ps-new.js'), noPs = !Ps.hasPs(S.project, `${at?.node ?? ''}/x`, benchNow());   // (loaded when used)
  // (why the PS program `p`, its device's first, cannot be set on the bench beside others, or null)
  const benchUnsaved = p => (Ps.psOnBench(S.project, p, benchNow()) && systemDocOf(BENCH_PATH)?.dirty ? `${BENCH_PATH} has unsaved changes: save it first` : null);
  const shown = () => listed.filter(t => !(t.hidden || (t.id === 'xadcwiz' && noXadc) || (t.id === 'ps' && noPs)) || t === st);
  // language of HDL modules and test benches (Define Module / Associate Source pages)
  // (a multi-device project's: in the node's folder, in its base language, #5488)
  const placeOf = t => (t ? newSourcePlace(t.dir, at?.node ?? null) : null);   // (none: an import only, #6417)
  // (the four choices, #6801: none by default, the source following its place's language, #7710: a multi-device project's
  // FPGA's, its own or the project's (core/preferred-language.js pathDeviceLanguage), else the project's Preferred
  // Language; resolved() the language it is in, L() its HDL)
  const langSel = languageSelect(choice ?? (lang || LEGACY[type]?.[1] || ''));
  const placeLanguage = () => pathDeviceLanguage(S.project, shownDevices(), `${where()}/x`);
  const resolved = () => (langSel.value ? sourceLanguageIn(S.project, langSel.value) : placeLanguage() ?? languageOf(S.project)), L = () => hdlOf(resolved());
  const extOf = t => sourceExtOf(kindNow(), KIND_OF[t.id], t.ext) ?? hdlExtOf(resolved());   // (SystemVerilog's .sv, #8034)
  const guard = replaceGuard('Add Source');
  const fname = h('input', { type: 'text', placeholder: 'file name', value: name });
  const dirOf = t => placeOf(t)?.location ?? (t?.dir ? deviceSub(S.project, t.dir) : '');   // (a single device's folder, #7013)
  // (no Location, #7615, the maintainer's: the source goes where Add Source was asked from, a device's, the bench's or the
  // Library's [Add Source] (#7593), else the selected row's place, else the project's default place, its type's folder there;
  // a wizard's < Back's as it was)
  const kindNow = () => device;
  const where = () => location ?? dirOf(st);
  const list = h('div', { class: 'src-types' });
  let refresh = () => {};   // the wizard's steps and buttons for the type now (bound by the wizard)
  const renderList = () => {
    list.replaceChildren();
    for (const t of shown()) {
      const row = h('div', { class: `st${t === st ? ' sel' : ''}` }, icon(t.ico), t.label);
      // the pages, the steps and the buttons follow the type (their number depends on it)
      row.addEventListener('click', () => { st = t; renderList(); refresh(); });
      row.addEventListener('dblclick', () => { st = t; refresh(); list.closest('.dlg')?.querySelector('.dlg-buttons .btn.primary')?.click(); });
      list.append(row);
    }
  };
  renderList();
  // the Import Files tab (#6417): the files to copy in
  const files = h('input', { type: 'file', multiple: true, accept: ps ? PS_IMPORTS.join(',') : importAcceptOf(device, part) });
  // (its File name under the list, #7615: one panel)
  const newPane = h('div', { class: 'add-source-new' }, h('div', { class: 'hint' }, 'Select the type of the new source and name its file.'), list,
    h('div', { class: 'form-grid add-source-name' }, ...field('File name:', fname)));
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
    title: 'New or Imported Source',
    // (the tabs when the device has both: a PIC24's or a System node's PS's imports only)
    render: () => h('div', {}, offered.length && imports ? tabs : null, newPane, importPane),
    onShow: () => setTimeout(() => (mode === 'new' ? fname : null)?.focus(), 0),
    noNext: () => mode === 'new' && !!st.only,   // a wizard-only type: Wizard >
    validate: () => (mode !== 'import' ? fileOk() : !files.files.length ? 'Select the files to import.' : ps && [...files.files].some(f => /\.c$/i.test(f.name)) ? benchUnsaved(`${at?.node ?? ''}/ps/x.c`) : null),
  };
  // the file name and the location; Wizard (#958) opens the type's wizard with them (it asks the rest on its pages)
  const nameOf = () => sourceBase(fname.value);
  // (the MCP's new_source's check, #6271: a guided lab in the project's labs folder, the file's name its id, core/labs.js isLabFile)
  const fileError = () => newSourceRefusal(nameOf(), where(), { lab: st.id === 'lab' });
  // the file name's check (#7615: the panel's; a module's and a test bench's next page then)
  const fileOk = async () => {
    {
      const n = nameOf();
      const e = fileError();
      if (e) return e;
      const p = `${where()}/${n}${extOf(st)}`;
      // the module named as the file (a drawing, a test bench, a package): not a reserved word of VHDL or
      // Verilog, in any letter case (#679; a module's own name is asked on the next page)
      if (st.id === 'ps') {   // (in ps/, #4686; its device's part of the bench written too, beside others, #11686)
        const why = Ps.newPsRefusal(S.project, p, benchNow());
        if (why) return why;
        if (benchUnsaved(p)) return benchUnsaved(p);
      }
      if (!['hdl', 'mem', 'lab', 'ps', ...FIRMWARE].includes(st.id)) {
        const r = reservedError(n.split('/').pop().replace(/[^A-Za-z0-9_]/g, '_'));
        if (r) return `${r}: choose another name.`;
      }
      // a drawing: its module (named as the file) and its HDL file must be free (#230)
      if (isView(p)) {
        const mod = n.split('/').pop().replace(/[^A-Za-z0-9_]/g, '_');
        if (moduleElsewhere(mod, p)) return takenMessage(mod, moduleElsewhere(mod, p), p);
        const taken = drawnHdlTaken(p, mod, resolved());
        if (taken) return taken;
      }
      const r = await guard(p);
      if (r) setTimeout(() => { fname.focus(); fname.select(); }, 0);   // Cancel: the name kept, to edit (#1467)
      return r;
    }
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
    if (moduleElsewhere(mod, p)) return takenMessage(mod, moduleElsewhere(mod, p), p);
    return isView(p) ? drawnHdlTaken(p, mod, resolved()) : null;
  };
  // ports page (modules)
  const ports = [{ name: 'clk', dir: 'in', bus: false, msb: '', lsb: '' }, { name: 'rst', dir: 'in', bus: false, msb: '', lsb: '' }];
  const archName = h('input', { type: 'text', value: 'Behavioral' });
  const entName = h('input', { type: 'text' });
  const portTbl = h('table', { class: 'grid' });
  const renderPorts = () => {
    portTbl.replaceChildren();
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
  // UUT association page (test benches): not a module of the bench, which has no HDL test bench (#8219)
  const onBench = await benchDrawingOf(), benchOnly = designState.modules.some(m => m.role === 'design' && onBench(m.file));
  const uuts = () => designState.modules.filter(m => m.role === 'design' && !onBench(m.file));
  let uutName = uuts().find(m => m.name === S.project.top)?.name || uuts()[0]?.name || '';
  const uutList = h('div', { class: 'src-types' });
  const renderUut = () => {
    uutList.replaceChildren();
    for (const m of uuts()) {
      const row = h('div', { class: `st${m.name === uutName ? ' sel' : ''}` }, icon(m.lang === 'vhdl' ? 'vhdl' : 'verilog'), `${m.name} (${m.file})`);
      row.addEventListener('click', () => { uutName = m.name; renderUut(); });
      uutList.append(row);
    }
    if (!uutList.childElementCount) uutList.append(h('div', { class: 'st' }, benchOnly ? 'The bench\'s modules have no HDL test bench: Try it simulates them.' : 'No design modules in the project.'));
  };
  const p2tb = {
    title: 'Associate Source',
    render: () => { renderUut(); return h('div', {}, h('div', { class: 'hint' }, 'Select the source (Unit Under Test) to associate with the new test bench.'), uutList); },
    validate: () => (uuts().some(m => m.name === uutName) ? twinProblem(designSources(), uutName, `${where()}/x`) : 'Select a module.'),
  };
  // (one page, #7615: no Summary; its steps list on the left, #7794; a module's ports and a test bench's unit under test after it, a wizard's
  // own pages from its Wizard >)
  const pages = () => {
    if (mode === 'import') return [p1];   // (Finish imports them)
    if (st.id === 'hdl') return [p1, p2];
    if (st.id === 'tb') return [p1, p2tb];
    return [p1];
  };
  const ok = await wizard('Add Source', pages, {
    width: 760, bind: r => { refresh = r; },
    extra: { label: 'Wizard >', value: 'wizard', shown: p => p === p1 && mode === 'new', disabled: () => !st?.wiz, validate: wizardError },
  });
  if (!ok) return;
  if (mode === 'import') { const copy = () => importSources([...files.files], { node, ps }); return ps ? runAction('Add Source…', copy) : copy(); }   // (a PS's: one Undo with its device's setting, #11686)
  if (ok === 'wizard') return openWizard(st.wiz, { name: nameOf(), location: where(), lang: L(), choice: langSel.value, ext: st.ext,
    back: () => newSourceWizard({ type: st.id, name: fname.value.trim(), location, node }) });
  const n = nameOf();
  const path = `${where()}/${n}${extOf(st)}`;
  const pj = S.project;
  // (of a device's folder, that device's module of the name, #11287)
  const uutOf = f => { const at = deviceAt(f), m = designState.modules.find(x => x.name === uutName), mod = at && compile(topSources(designSources(), uutName, at)).modules.get(uutName); return mod ? { name: mod.name, lang: mod.lang, mod } : m; };
  // its text: core/new-source-text.js, the MCP's new_source's (#4751)
  const kind = KIND_OF[st.id];
  const { sourceText } = await import('/core/new-source-text.js');
  const text = await sourceText(kind, {
    file: n, lang: L(), pj: projectAt(path).project, device: kindNow(),
    ...(kind === 'module' ? { entity: entName.value.trim(), arch: archName.value.trim(), ports } : {}),
    ...(kind === 'test_bench' ? { uut: uutInfo(uutOf(path)) } : {}),
  });
  await closeBeforeReplace(path);
  // (a drawing of the bench, its lone FPGA's folder still empty: that folder made first, so the drawing is the bench's and
  // has no HDL file, as the MCP's new_source, #8939; a circuit there is the bench's already, #8391)
  const folder = kindNow() === 'bench' && isView(path) && !/\.circ\.json$/i.test(path)
    ? await (await import('/core/bench-hdl.js')).giveLoneFolder((await import('./page-store.js')).pageStore(), pj.name) : null;
  // (a PS program and its device's setting, one Undo for both, from a row's [Add] too, #11686; its open bench shown it then)
  if (st.id === 'ps') await runAction('Add Source…', () => writePs(Ps, pj.name, path, text));
  else await api.writeFile(pj.name, path, text);   // registers the new file in silinx.json
  // reload first: saving the project settings from the old copy would drop that registration
  await app.reloadProject();
  // (its Language's choice kept, #6801: a device's alone; the bench's and the Library's have none, their modules taking their
  // device's when part of one, #7483)
  if (kindNow() === 'fpga') await (await import('./drawings-lang.js')).keepLanguage(path, langSel.value);
  if (st.id === 'tb') app.showInSim(n);   // selected in the Simulation view, ready to simulate
  appLog(`Created ${st.label}${st.ext ? '' : ` (${languageName(resolved())})`} '${path}'.`, 'ok');
  if (folder) appLog(folder, 'info');
  if (st.id === 'fsm') { app.openFsm(path); return; }
  if (st.id === 'petri') { app.openPetri(path); return; }
  if (st.id === 'asm') app.openAsm(path); else if (st.id === 'tt') app.openTt(path); else if (st.id === 'sch') app.openSch(path); else app.openFile(path);
}

// a PS program written, the device's first one set as its own: the project's `ps` for a lone one (#4686), else its part's of
// the bench (#11686, `Ps`: core/zynq-ps-new.js)
async function writePs(Ps, name, path, text) {
  const node = Ps.psDevice(S.project, path, benchNow());
  if (node) return Ps.newPsProgram((await import('./page-store.js')).pageStore(), name, node, path, text);
  await api.writeFile(name, path, text);
  await app.reloadProject();
  if (!S.project.ps) { Object.assign(S.project, withBoardPs(S.project, path)); await app.saveProjectJson(); }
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
