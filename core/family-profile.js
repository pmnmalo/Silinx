// The device families' profiles (#2310): what each family offers the interface, as data. The interface asks the
// profile (its clock manager, its block RAMs, its multiplier, its open flow, its Map's choice) instead of testing a family's name, so that
// a new family is an entry here (test/family-conditions.test.js keeps web/js free of family names in conditions).
// The resources' counts stay in the device resources model (packages/silinx-fpga/src/resources.js, #790): a profile
// names the resource, the part counts it.
import { ICE40_STEPS, ICE40_PARTS, ECP5_STEPS, ECP5_PARTS, GOWIN_STEPS, GOWIN_PARTS, GATEMATE_STEPS, GATEMATE_PARTS, MACHXO2_STEPS, MACHXO2_PARTS, MACHXO3_PARTS, CROSSLINKNX_PARTS, CERTUSNX_PARTS, NEXUS_STEPS, MISTRAL_STEPS, MISTRAL_PARTS, XC7_STEPS } from '../packages/silinx-fpga/src/parts.js';
import { psTopped } from './project-devices.js';
import { deviceFamily, familyName, isIseFamily, openFamilyOf, openFlowDevice, quartusDevice, vivadoDevice } from '../packages/silinx-fpga/src/parts.js';

export const FAMILY_PROFILES = {
  spartan3e: {
    // the Clocking Wizard's primitive: a DCM_SP, its fixed outputs, CLKIN_DIVIDE_BY_2 and PHASE_SHIFT (core/clocking.js)
    clock: { manager: 'dcm', primitive: 'DCM_SP', resource: 'dcm' },
    // the Block Memory wizard's unit: one RAMB16 of 18 Kbit (core/blockram.js)
    blockRam: { resource: 'ramb16', halves: false },
    multiplier: 'mult18x18',
    // the Silinx toolchain's: its parts, the bit database in bitdb/, and nextpnr as its engine (nextpnr-himbaechel-spartan3e, #2137)
    openFlow: { parts: /^xc3s\d+e$/, bitDb: 'bitdb', nextpnr: true },
  },
  spartan6: {
    // a PLL_BASE: six outputs from one VCO frequency, each with its phase
    clock: { manager: 'pll', primitive: 'PLL_BASE', resource: 'pll' },
    // halves of 9 Kbit: RAMB8BWER, and RAMB16BWER as two of them
    blockRam: { resource: 'ramb8bwer', halves: true },
    multiplier: 'dsp48a1',
    // the Nexys3's, Atlys's, Mimas V2's and EDGE Spartan 6's parts (#7066, #7364), the bit databases in bitdb/s6 (#2103), and nextpnr as its engine (nextpnr-himbaechel-spartan6, #2138, #2137)
    openFlow: { parts: /^xc6slx\d+$/, bitDb: 's6', nextpnr: true },
    // its Map's choice in Process Properties (#3138): nextpnr's packer (the default since #3140), or Silinx's (impl.s6Map)
    mapChoice: true,
  },
  artix7: {
    // the Silinx toolchain's 7-series back end (#3146), in the browser edition too (#3143): nextpnr-himbaechel-xc7 (its
    // micro-architecture uarch, its function runner; layout: the browser edition's key of its bundle, its chip databases in
    // ../chipdb beside it; mb: its WebAssembly and a chip database, the log's), Project X-Ray's bit databases in bitdb/xc7
    // (one per part: <part>.json.gz), its steps (nextpnr packs in its Place & Route); the Zynq-7000's XC7Z007S, XC7Z010 and XC7Z020 too,
    // their programmable logic (#4680: family.js openFamilyOf), and the Spartan-7's XC7S50 (#6842); the Artix-7's parts with a
    // bit database alone, the XC7A35T and XC7A100T (the XC7A15T, 50T, 75T, 200T AMD Vivado's alone, #8943)
    openFlow: { parts: /^xc7a(35|100)t$|^xc7z0(?:07s|[12]0)$|^xc7s50$/, bitDb: 'xc7', nextpnr: true, uarch: 'xilinx', runner: 'runNextpnrHimbaechelXilinx', layout: 'nextpnrXc7', mb: 6, steps: XC7_STEPS },
    // its Place & Route's seeds in Process Properties (#3825): one, or the best of 3 (impl.xc7Seeds)
    seedsChoice: true,
  },
  ice40: {
    // Optimization Maximum in Process Properties (#9522): Place & Route with up to 40 seeds (impl.maximum)
    maximumChoice: true,
    // its own tools (#2295): nextpnr-ice40 and icepack, their steps, no device description of the Silinx toolchain;
    // YoWASP's package, downloaded on first use (#2444)
    // (its parts, nextpnr-ice40's; layout: the browser edition's key of its bundle, #2444)
    openFlow: { tools: 'nextpnr-ice40', packer: 'icepack', package: '@yowasp/nextpnr-ice40', mb: 80, layout: 'nextpnrIce40', parts: new RegExp(`^ice40(${ICE40_PARTS.join('|')})$`), partOf: 'an iCE40 part', steps: ICE40_STEPS },
    // its board programmed: the .bin into its SPI flash (#2298)
    program: 'spi-flash',
  },
  ecp5: {
    maximumChoice: true,
    // its own tools (#2302): nextpnr-ecp5 and ecppack (Project Trellis), as the iCE40's; no clock manager, block RAM or
    // multiplier wizard (their primitives the Xilinx families')
    openFlow: { tools: 'nextpnr-ecp5', packer: 'ecppack', package: '@yowasp/nextpnr-ecp5', mb: 30, layout: 'nextpnrEcp5', parts: new RegExp(`^(${Object.keys(ECP5_PARTS).join('|')})$`), partOf: 'an ECP5 part', steps: ECP5_STEPS },
    // its board programmed: the .bit loaded into the FPGA's SRAM (#2298)
    program: 'sram',
  },
  machxo2: {
    // its own tools (#6184): nextpnr-machxo2 and ecppack (Project Trellis), as the ECP5's; YoWASP's package, downloaded on first
    // use, the MachXO3's too
    openFlow: { tools: 'nextpnr-machxo2', packer: 'ecppack', package: '@yowasp/nextpnr-machxo2', mb: 38, layout: 'nextpnrMachxo2',
      parts: new RegExp(`^(${Object.keys(MACHXO2_PARTS).join('|')})$`), partOf: 'a MachXO2 part', steps: MACHXO2_STEPS },
    // its boards programmed: the .bit loaded into the FPGA's SRAM (#6200)
    program: 'sram',
  },
  machxo3: {
    // the MachXO2's tools (#6184), synth_lattice's xo3
    openFlow: { tools: 'nextpnr-machxo2', packer: 'ecppack', package: '@yowasp/nextpnr-machxo2', mb: 38, layout: 'nextpnrMachxo2',
      parts: new RegExp(`^(${Object.keys(MACHXO3_PARTS).join('|')})$`), partOf: 'a MachXO3 part', steps: MACHXO2_STEPS },
    program: 'sram',
  },
  crosslinknx: {
    // its own tools (#9212): nextpnr-nexus and prjoxide (Project Oxide), as the MachXO2's; YoWASP's package, downloaded on first
    // use, the Certus-NX's too
    openFlow: { tools: 'nextpnr-nexus', packer: 'prjoxide', package: '@yowasp/nextpnr-nexus', mb: 7, layout: 'nextpnrNexus',
      parts: new RegExp(`^(${Object.keys(CROSSLINKNX_PARTS).join('|')})$`), partOf: 'a CrossLink-NX part', steps: NEXUS_STEPS },
    // its board programmed: the .bit loaded into the FPGA's SRAM (#9212)
    program: 'sram',
  },
  certusnx: {
    // the CrossLink-NX's tools (#9212), synth_lattice's lfd2nx
    openFlow: { tools: 'nextpnr-nexus', packer: 'prjoxide', package: '@yowasp/nextpnr-nexus', mb: 7, layout: 'nextpnrNexus',
      parts: new RegExp(`^(${Object.keys(CERTUSNX_PARTS).join('|')})$`), partOf: 'a Certus-NX part', steps: NEXUS_STEPS },
    program: 'sram',
  },
  gowin: {
    maximumChoice: true,
    // its own tools (#2303): nextpnr-himbaechel-gowin (Project Apicula) and gowin_pack, Silinx's port of Apicula's (the
    // package's is Python)
    openFlow: { tools: 'nextpnr-himbaechel-gowin', packer: 'gowin_pack', package: '@yowasp/nextpnr-himbaechel-gowin', mb: 32, layout: 'nextpnrGowin',
      parts: new RegExp(`^(${GOWIN_PARTS.join('|')})$`), partOf: 'a Gowin part', steps: GOWIN_STEPS },
    // its board programmed: the .fs loaded into the FPGA's SRAM (#2298); its program page titled by the part, Gowin GW2AR-18C,
    // the family's name, GW1N, not the GW2A's nor the GW5A's (#7188)
    program: 'sram', programTitle: part => `Gowin ${part.toUpperCase()}`,
    // the Clocking Wizard's PLLA, the GW5A-25A's alone (#7041, core/clocking.js planPlla): seven outputs from one VCO, no phase
    clock: { manager: 'plla', primitive: 'PLLA', resource: 'pll', parts: /^gw5a-25a$/ },
  },
  gatemate: {
    // its own tools (#2431): nextpnr-himbaechel-gatemate and gmpack (Project Peppercorn), as the ECP5's; its board not
    // programmed from Silinx (no program: openFPGALoader's, not in the browser)
    openFlow: { tools: 'nextpnr-himbaechel-gatemate', packer: 'gmpack', package: '@yowasp/nextpnr-himbaechel-gatemate', mb: 4, layout: 'nextpnrGatemate',
      parts: new RegExp(`^(${Object.keys(GATEMATE_PARTS).join('|')})$`), partOf: 'a GateMate part', steps: GATEMATE_STEPS },
  },
  cyclone5: {
    // its own tools (#5377): nextpnr-mistral (Silinx's package, the Mistral project's routing data of the e50f and the sx120f),
    // which writes the .rbf itself; Intel Quartus Prime its other back end on the local server (#5378)
    openFlow: { tools: 'nextpnr-mistral', packer: 'nextpnr-mistral', package: '@silinx/nextpnr-mistral', mb: 66, layout: 'nextpnrMistral',
      parts: MISTRAL_PARTS, partOf: 'a Cyclone V part of Mistral\'s e50f or sx120f', steps: MISTRAL_STEPS },
    // its board programmed: the .rbf loaded into the FPGA's SRAM (#5379)
    program: 'sram',
    // the Clocking Wizard's altera_pll (#9219, core/clocking-intel.js): on the DE0-CV's, the DE1-SoC's and the DE10-Nano's parts, those
    // whose PLL settings were compared with Quartus Prime's (nextpnr-mistral 0.4.0 refuses another)
    clock: { manager: 'altera_pll', primitive: 'altera_pll', resource: 'pll', parts: /^(5ceba4|5csema5|5cseba6)$/ },
  },
};

const NONE = Object.freeze({});

/** The profile of a family id ('spartan3e', …): an empty one for a family with none (it offers none of these). */
export const familyProfile = family => FAMILY_PROFILES[family] || NONE;
/** The Clocking Wizard's clock manager of a device ({ family, part }): its family's, when the family's names its parts, one of
 *  them (#7041: the Gowin's PLLA, the GW5A-25A's); null when none. */
export function clockManagerOf(device) {
  const c = familyProfile(device?.family).clock;
  return c && (!c.parts || c.parts.test(String(device?.part || '').toLowerCase())) ? c : null;
}

// The toolchains a device offers (#6800: out of web/js/device-picker.js's lockSynth, so that the interface, the server and
// the MCP tools ask one place; here, not in a module of its own: the start-up's module budget). A project's toolchain is its
// synthesis tool (project.synthTool): silinx (the Silinx toolchain, no vendor tool), vivado (AMD Vivado), quartus (Intel
// Quartus Prime). XST (Xilinx ISE) is one no more (#6940): a project that chose it builds with the Silinx toolchain.
/** Does the Silinx toolchain implement this device: a part of its family's back end (core/family-profile.js openFlow.parts;
 *  the Zynq-7000's the 7-series')? */
export function silinxImplements(device) {
  const part = String(device?.part || '').toLowerCase();
  const parts = familyProfile(openFamilyOf(deviceFamily({ part }))).openFlow?.parts;
  return !!part && parts instanceof RegExp && parts.test(part);
}

/** Every toolchain's id. */
export const TOOLCHAIN_IDS = ['silinx', 'vivado', 'quartus'];

/** Is this device one of an ISE family's the Silinx toolchain does not implement (the Spartan-3, the Virtex-5…, #6940):
 *  XST implemented it alone, so it is for design and simulation now, with no implementation. */
export const iseOnlyDevice = device => !!device?.part && isIseFamily(deviceFamily({ part: device.part })) && !vivadoDevice({ part: device.part }) && !silinxImplements(device);

/** Why an ISE-only device (iseOnlyDevice) has no implementation (#6940): an implementation's refusal, and the MCP's. */
export const iseOnlyMessage = device => `the Silinx toolchain does not implement the ${String(device?.part || '').toUpperCase()} (${familyName(deviceFamily({ part: device?.part }))}), which only Xilinx ISE's XST did, and Silinx no longer runs it: a project on it is for design and simulation, with no implementation`;

/**
 * The toolchains of a device: { kind, ids, locked, only }. kind: whose list it is (quartus: an Intel device's on the local
 * server, #5378; vivado: a 7-series' on the local server, #1649; silinx: the others'); ids: the choices, the device's default
 * first; locked: no other choice (the list shown, its choice fixed); only: that choice, when it is not the list's first.
 * An Intel or a 7-series device on the local server: its vendor's tool, and the Silinx toolchain on trial when it implements
 * the part (#5377, #3146; a Vivado-only family's, #3895, its vendor's alone); the others (and every device in the browser
 * edition): the Silinx toolchain alone (#6940: XST no more; an ISE-only device's, iseOnlyDevice, implements nothing).
 */
export function toolchainsFor(device, { standalone = false } = {}) {
  const d = { part: device?.part };
  if (!standalone && quartusDevice(d)) { const only = !openFlowDevice(d); return { kind: 'quartus', ids: only ? ['quartus'] : ['quartus', 'silinx'], locked: only, only: null }; }
  if (!standalone && vivadoDevice(d)) { const only = !openFlowDevice(d); return { kind: 'vivado', ids: only ? ['vivado'] : ['vivado', 'silinx'], locked: only, only: null }; }
  return { kind: 'silinx', ids: ['silinx'], locked: true, only: null };
}

/** The toolchain a project builds with (#6800): its own (project.synthTool) when its device offers it, else its device's
 *  default (#6940: a project that chose XST, or built with ISE before #6800, the Silinx toolchain). */
export function projectToolchain(pj, { standalone = false } = {}) {
  const t = toolchainsFor(pj?.device, { standalone });
  // (a Zynq's PL top written by Silinx, its register map or its EMIO lines: the Silinx toolchain's alone, as on a bench of several, #9683)
  if (psTopped(pj) && t.ids.includes('silinx')) return 'silinx';
  const offered = id => (t.locked ? (t.only || t.ids[0]) === id : t.ids.includes(id));
  if (pj?.synthTool && offered(pj.synthTool)) return pj.synthTool;
  return t.only || t.ids[0];
}

/** The console's note on a project that chose XST (#6940: its synthesis tool 'xst'); null for any other (one with none of
 *  its own says nothing: the old global mode, #6800, was this computer's, not the project's). Said when it opens (the
 *  interface) and by project_info (the MCP). */
export function retiredToolchainNote(pj) {
  if (!pj?.device?.part || pj.synthTool !== 'xst') return null;
  if (toolchainsFor(pj.device).kind !== 'silinx') return null;   // (a Vivado or Quartus device: XST never built it)
  const part = String(pj.device.part).toUpperCase();
  return iseOnlyDevice(pj.device)
    ? `Project ${pj.name} synthesized with XST (Xilinx ISE), which Silinx no longer runs, and the Silinx toolchain does not implement the ${part}: it is for design and simulation, with no implementation.`
    : `Project ${pj.name} synthesized with XST (Xilinx ISE), which Silinx no longer runs: it builds with the Silinx toolchain.`;
}

// the JTAG cables' tools of the Xilinx families (iMPACT ISE's, for its families)
const JTAG_TOOLS = ['openFPGALoader', 'djtgcfg', 'xc3sprog'];

/** The programmers that program a project's FPGA (#6800): its board's tools, else its family's (a Xilinx part's JTAG tools,
 *  iMPACT for ISE's families; openFPGALoader for the others); none for no device. */
export function programmersFor(board, device) {
  const own = Object.keys(board?.programmer?.tools || {});
  if (own.length) return own;
  const d = { part: device?.part };
  if (!d.part) return [];
  if (vivadoDevice(d)) return JTAG_TOOLS.slice(0, 2);
  if (isIseFamily(deviceFamily(d))) return ['impact', ...JTAG_TOOLS];
  return ['openFPGALoader'];
}

/** The families each toolchain implements, by their names (Toolchain Settings' supported devices, #6800), from the device
 *  database ({ families: [{ id, name, displayName }], parts: [{ part, family }] }): the Silinx toolchain's (a part it
 *  implements), Vivado's, Quartus's. */
export function supportedFamilies(db) {
  const out = { silinx: [], vivado: [], quartus: [] };
  for (const f of db?.families || []) {
    const parts = (db.parts || []).filter(p => p.family === f.id).map(p => ({ part: p.part }));
    if (!parts.length) continue;
    const name = f.displayName || f.name || f.id;
    if (parts.some(silinxImplements)) out.silinx.push(name);
    if (parts.some(vivadoDevice)) out.vivado.push(name);
    if (parts.some(quartusDevice)) out.quartus.push(name);
  }
  return out;
}
