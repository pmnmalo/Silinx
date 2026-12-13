// Usability tests (#5206, phase 2): the model of a project made through the interface, step after step: its sources
// (each kind of New Source's, by its name), the top, the test bench simulated, the constraints file, the sources
// removed, the documents open. From it what must be true after every step: the Design pane's rows (one per module: the
// top first, then by name; the drawing's badge first, its base marked, [VHDL] / [Verilog] last; a drawing that makes no
// module yet a row of its file's name), the project's files on disk (silinx.json's sources and their roles, every file
// of the folder), the modules their HDL holds, the editors open and the one in front, the drawings' errors.

import { BENCH_PATH } from '../../../core/bench-doc.js';

// each kind: its files (the first its own, `hdl` the HDL it has on disk), its role in silinx.json, its row's badges
// (the project's language VHDL: a Verilog module's translation after its own), the rows of its instances, its editor's
// document (none: a wizard's module, opened by no one), the errors its drawing's check gives while it is open
// (a single device's files in its folder, #7200: the lifecycle's project on the Basys2, its folder basys2/; a guided lab's
// at the project's root, labs/, #7299)
export const DEVICE_FOLDER = 'basys2';
const D = `${DEVICE_FOLDER}/`;
const KINDS = {
  vhdl: { file: (n) => `${D}src/${n}.vhd`, hdl: true, badges: ['VHDL-93*'], doc: 'file' },
  verilog: { file: (n) => `${D}src/${n}.v`, hdl: true, badges: ['Verilog*', 'VHDL-93'], doc: 'file' },
  sch: { file: (n) => `${D}src/${n}.sch.json`, made: (n) => `${D}src/${n}.vhd`, badges: ['Schematic*', 'VHDL-93'], doc: 'sch' },
  tt: { file: (n) => `${D}src/${n}.bool.json`, made: (n) => `${D}src/${n}.vhd`, badges: ['Algebra*', 'Schematic', 'VHDL-93'], doc: 'tt' },
  pn: { file: (n) => `${D}src/${n}.pn.json`, made: (n) => `${D}src/${n}.vhd`, badges: ['Petri*', 'FSM', 'VHDL-93'], doc: 'pn' },
  // (a circuit the bench's, the root's src/: no source of an FPGA, #8042; its row the bench's, after the device's, no
  // language badge; no HDL file, the bench having no target language, #8219, #8351)
  circ: { file: (n) => `src/${n}.circ.json`, badges: ['Circuit*', 'Schematic'], doc: 'circ', bench: true },
  // (an empty state diagram or ASM chart: its module from the start, its HDL made from it, #7839, #7944)
  // (their emptiness not an error while they open, #7540: listed once checked, which these scenarios do not)
  fsm: { file: (n) => `${D}src/${n}.fsm.json`, made: (n) => `${D}src/${n}.vhd`, badges: ['FSM*', 'Schematic', 'VHDL-93'], doc: 'fsm' },
  asm: { file: (n) => `${D}src/${n}.asm.json`, made: (n) => `${D}src/${n}.vhd`, badges: ['ASM*', 'VHDL-93'], doc: 'asm' },
  c: { file: (n) => `${D}src/${n}.c`, badges: ['C*', 'VHDL-93'], doc: 'file' },
  cpp: { file: (n) => `${D}src/${n}.cpp`, badges: ['C++*', 'VHDL-93'], doc: 'file' },
  clock: { file: (n) => `${D}src/${n}.vhd`, hdl: true, badges: ['Clocking Wizard*', 'VHDL-93'], kids: ['u_bufg_clk0 : BUFG (primitive)', 'u_dcm : DCM_SP (primitive)', 'u_ibufg : IBUFG (primitive)'] },
  bram: { file: (n) => `${D}src/${n}.vhd`, hdl: true, badges: ['Block Memory*', 'VHDL-93'], kids: ['u_ram_0_0 : RAMB16_S9 (primitive)'] },
  tb: { file: (n) => `${D}sim/${n}.vhd`, hdl: true, role: 'sim', doc: 'file' },
  ucf: { file: (n) => `${D}constraints/${n}.ucf`, doc: 'file' },
  mem: { file: (n) => `${D}src/${n}.mem`, doc: 'file' },
  lab: { file: (n) => `labs/${n}.lab.json`, doc: 'file' },
};
export const KIND_NAMES = Object.keys(KINDS);

const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
const base = (p) => p.split('/').pop();

export class ProjectModel {
  constructor(name) {
    // (its bench: a new project's, its device on it, #6906, #7189; its file at the root, #7426)
    Object.assign(this, { name, top: '', simTop: '', constraints: `${D}constraints/top.ucf`, bench: BENCH_PATH, sources: [], docs: [], active: null });
  }
  clone(name) {
    const m = new ProjectModel(name);
    Object.assign(m, { top: this.top, simTop: this.simTop, constraints: this.constraints, bench: this.bench, sources: this.sources.map((s) => ({ ...s })), docs: [], active: null });
    return m;
  }
  source(name) {
    const s = this.sources.find((x) => x.name === name);
    if (!s) throw new Error(`no source ${name} in the model`);
    return s;
  }
  static fileOf(s) { return KINDS[s.kind].file(s.name); }
  static docOf(s) { const k = KINDS[s.kind]; return k.doc ? `${k.doc}:${k.file(s.name)}` : null; }
  /** Every file a source has on disk: its own, and the HDL its drawing makes. */
  static filesOf(s) { const k = KINDS[s.kind]; return [k.file(s.name), ...(k.made ? [k.made(s.name)] : [])]; }
  static hdlOf(s) { const k = KINDS[s.kind]; return k.made ? k.made(s.name) : k.hdl ? k.file(s.name) : null; }

  /** New Source of `kind`: its files, its editor opened in front (a wizard's module: none); the first test bench the
   *  one simulated (`uut`: the module it tests); the first constraints file the project's when its own is not written. */
  add(kind, name, { uut } = {}) {
    if (!KINDS[kind]) throw new Error(`no kind ${kind}`);
    const s = { kind, name, removed: false, ...(uut ? { uut } : {}) };
    this.sources.push(s);
    this.openDoc(ProjectModel.docOf(s));
    if (kind === 'tb' && !this.simTop) this.simTop = name;
    if (kind === 'ucf' && !this.tree().includes(this.constraints)) this.constraints = ProjectModel.fileOf(s);
    return s;
  }
  openDoc(id) {
    if (!id) return;
    if (!this.docs.includes(id)) this.docs.push(id);
    this.active = id;
  }
  closeDoc(id) {
    const i = this.docs.indexOf(id);
    if (i < 0) return;
    this.docs.splice(i, 1);
    if (this.active === id) this.active = this.docs[Math.min(i, this.docs.length - 1)] ?? null;
  }
  /** Remove from Project: its files stay in the folder, out of the project; its editor closed. */
  remove(name) { const s = this.source(name); s.removed = true; this.closeDoc(ProjectModel.docOf(s)); }
  /** Undo of Remove from Project: back in the project (its editor not reopened). */
  restore(name) { this.source(name).removed = false; }
  /** Rename… of a module: its file renamed with it (its editor's too), the top and the bench simulated follow. */
  rename(name, to) {
    const s = this.source(name), old = ProjectModel.docOf(s);
    s.name = to;
    if (this.top === name) this.top = to;
    for (const x of this.sources) if (x.uut === name) x.uut = to;
    const i = this.docs.indexOf(old);
    if (i >= 0) { this.docs[i] = ProjectModel.docOf(s); if (this.active === old) this.active = this.docs[i]; }
  }
  /** Set as Top Module: the device's constraints file its new top's (a constraints file per top module, #8302, #8351: none on
   *  disk yet, I/O Pin Planning makes it). */
  setTop(name) { this.source(name); this.top = name; this.constraints = `${D}constraints/${name}.ucf`; }

  /** The project folder's files (the removed ones too, its bench's), sorted. */
  tree() { return [...(this.bench ? [this.bench] : []), ...this.sources.flatMap((s) => ProjectModel.filesOf(s))].sort(); }
  /** silinx.json's sources, "path:role", sorted: the HDL files of the sources in the project. */
  files() {
    return this.sources.filter((s) => !s.removed && ProjectModel.hdlOf(s)).map((s) => `${ProjectModel.hdlOf(s)}:${KINDS[s.kind].role || 'design'}`).sort();
  }
  /** silinx.json's excluded: the removed sources' own files. */
  excluded() { return this.sources.filter((s) => s.removed).map((s) => ProjectModel.fileOf(s)).sort(); }
  /** The modules the HDL files on disk hold (silinx.json's), sorted. */
  modules() { return this.sources.filter((s) => !s.removed && ProjectModel.hdlOf(s)).map((s) => s.name).sort(); }

  /** The Design pane's rows under the device's, then the bench's (as lib/project-actions.js designRows reads them, in
   *  English). */
  rows() {
    const all = this.sources.filter((s) => !s.removed), top = this.top;
    const live = all.filter((s) => !KINDS[s.kind].bench), bench = all.filter((s) => KINDS[s.kind].bench).sort((a, b) => natural(a.name, b.name));
    const mods = live.filter((s) => KINDS[s.kind].badges).sort((a, b) => (b.name === top) - (a.name === top) || natural(a.name, b.name));
    const lone = live.filter((s) => KINDS[s.kind].lone).sort((a, b) => KINDS[a.kind].lone - KINDS[b.kind].lone || natural(a.name, b.name));
    const row = (s) => {
      const k = KINDS[s.kind];
      // (its file in its tip, not on the row, #7576)
      return [`${s.name === top ? '▲' : ''}${s.name} ${k.badges.map((b) => `[${b}]`).join(' ')}`, ...(k.kids || []).map((x) => `  ${x}`)];
    };
    return [...mods.flatMap(row), ...lone.map((s) => base(ProjectModel.fileOf(s))), ...bench.flatMap(row)];
  }
  /** The errors the open drawings' checks give, in their documents' order: [its tag and file, its message]. */
  errors() {
    return this.docs.flatMap((id) => {
      const s = this.sources.find((x) => ProjectModel.docOf(x) === id);
      return s && KINDS[s.kind].errors ? KINDS[s.kind].errors(ProjectModel.fileOf(s)) : [];
    });
  }
}
