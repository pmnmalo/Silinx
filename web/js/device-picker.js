// Silinx - the device picker of the New Project and Design Properties dialogs (#405: out of web/js/wizards.js).
import { experimentalDevice, noFlowMessage, noOpenFlowMessage, openFlowDevice, quartusDevice, vivadoDevice } from '/packages/silinx-fpga/src/parts.js';
import { toolchainsFor } from '/core/family-profile.js';
import { api } from './api.js';
import { h } from './ui.js';

// an experimental family's (#3142: the 7-series, no flow runs it yet) family and boards, so marked in the lists
const FAMILY_MARK = ' (experimental)';
/** The Evaluation Development Board list's options: none, then the boards, an experimental family's marked. */
export const boardOptions = db => [['', 'None Specified'], ...db.boards.map(b => [b.id, `${b.name}${experimentalDevice(b.device) ? FAMILY_MARK : ''}`])];

/** The console's warning for a device of an experimental family with no back end here (set_design_properties says the same),
 *  else null: the Artix-7's is AMD Vivado's on the local server (#1649), the Silinx toolchain's in the browser edition (#3143);
 *  the Spartan-7's and the Kintex-7's AMD Vivado's alone (#3895): none in the browser edition. */
export const noFlowWarning = device => (experimentalDevice(device) && !vivadoDevice(device) && !(quartusDevice(device) && (!api.standalone || openFlowDevice(device))) ? `WARNING: ${noFlowMessage(device)}.`
  : vivadoDevice(device) && !openFlowDevice(device) && api.standalone ? `WARNING: ${noOpenFlowMessage(device)}.` : null);

/** The synthesis tools of an Artix-7 project on the local server (#3146): AMD Vivado's flow, or the Silinx toolchain's; a
 *  Vivado-only family's (#3895) the first alone. */
/** An Intel device's on the local server (#5378): Intel Quartus Prime; a Cyclone V part of nextpnr-mistral's (#5377) the Silinx
 *  toolchain's too, on trial. */
const QUARTUS_TOOLS = [['quartus', 'Quartus (VHDL/Verilog; Intel Quartus Prime Lite)'], ['silinx', 'Silinx (VHDL/Verilog; no Quartus needed; on trial)']];
const VIVADO_TOOLS = [['vivado', 'Vivado (VHDL/Verilog; AMD Vivado 2025.2)'], ['silinx', 'Silinx (VHDL/Verilog; no Vivado needed; on trial)']];
/** The synthesis tools of the other families (Silinx: the Silinx toolchain's whole flow, no ISE; XST: Xilinx ISE). */
export const SYNTH_TOOLS = [['silinx', 'Silinx (VHDL/Verilog; no ISE needed)'], ['xst', 'XST (VHDL/Verilog; Xilinx ISE)']];

/** A device's toolchains (core/family-profile.js toolchainsFor, #6800) with their labels: { kind, ids, locked, only, options }
 *  (Design Properties' Toolchain and Toolchain Settings' This project say the same). */
export function toolchainOptions(device) {
  const t = toolchainsFor(device, { standalone: api.standalone });
  const labels = { quartus: QUARTUS_TOOLS, vivado: VIVADO_TOOLS }[t.kind] || SYNTH_TOOLS;
  return { ...t, options: t.ids.map(id => labels.find(o => o[0] === id)) };
}

// Cascading Family -> Device -> Package -> Speed selectors over the device database.
export function devicePicker(db, device) {
  const families = (db.families || []).filter(f => (f.parts || []).length);
  const famOf = part => db.parts.find(p => p.part === part)?.family || 'spartan3e';
  const famSel = h('select'), partSel = h('select'), pkgSel = h('select'), spdSel = h('select');
  let cur = { ...device }, fitSynth = null;
  const fillFam = () => {
    famSel.innerHTML = '';
    for (const f of families) famSel.append(h('option', { value: f.id, selected: f.id === famOf(cur.part) }, `${f.displayName || f.name}${f.experimental ? FAMILY_MARK : ''}`));
  };
  const fillParts = () => {
    partSel.innerHTML = '';
    const parts = db.parts.filter(p => p.family === famSel.value);
    if (!parts.some(p => p.part === cur.part)) cur.part = parts[0]?.part;
    for (const p of parts) partSel.append(h('option', { value: p.part, selected: p.part === cur.part }, p.part.toUpperCase()));
    fillPkgs();
  };
  const fillPkgs = () => {
    const part = db.parts.find(p => p.part === partSel.value);
    pkgSel.innerHTML = ''; spdSel.innerHTML = '';
    if (!part) return;
    const pkgs = Object.keys(part.packages);
    if (!pkgs.includes(cur.package)) cur.package = pkgs[0];
    for (const k of pkgs) pkgSel.append(h('option', { value: k, selected: k === cur.package }, `${k.toUpperCase()}  (${part.packages[k].userIo ?? '?'} I/O)`));
    if (!part.speeds.includes(cur.speed)) cur.speed = part.speeds.find(x => !/L|N$/i.test(x)) || part.speeds[0]; // a standard grade, not low-power
    if (!part.speeds.length) cur.speed = '';   // (a family with no speed grades: the iCE40's)
    for (const sp of part.speeds) spdSel.append(h('option', { value: sp, selected: sp === cur.speed }, sp));
    spdSel.disabled = !part.speeds.length;
    fitSynth?.();
  };
  famSel.addEventListener('change', () => fillParts());
  partSel.addEventListener('change', () => { cur.part = partSel.value; fillPkgs(); });
  pkgSel.addEventListener('change', () => { cur.package = pkgSel.value; });
  spdSel.addEventListener('change', () => { cur.speed = spdSel.value; });
  const set = d => { cur = { ...d }; fillFam(); fillParts(); };
  set(device);
  return {
    famSel, partSel, pkgSel, spdSel, set,
    // (no ISE for the family; an experimental one: no tool runs it yet, the choice kept 'silinx' and locked, #3142; the
    // Artix-7 on the local server: AMD Vivado, the default, or the Silinx toolchain, on trial, #3146: the list's
    // choices those two, a Vivado-only family's, #3895, Vivado alone and locked; want: the project's choice, else the list's
    // first, the one selected for the other families)
    lockSynth(sel, want = null) {
      const own = [...sel.options].map(o => [o.value, o.textContent]), first = sel.value;
      const fill = list => {
        if ([...sel.options].map(o => o.value).join() === list.map(o => o[0]).join()) return;
        sel.replaceChildren(...list.map(([v, t]) => h('option', { value: v }, t)));
        const has = v => list.some(o => o[0] === v);
        sel.value = has(want) ? want : list === own && has(first) ? first : list[0][0];
      };
      (fitSynth = () => {
        // (the device's toolchains, core/family-profile.js toolchainsFor, #6800)
        // (XST alone for a family of ISE's the Silinx toolchain does not implement)
        const t = toolchainOptions({ part: partSel.value });
        fill(t.kind === 'ise' && t.ids.length === 2 ? own : t.options);
        if (t.only) sel.value = t.only;
        sel.disabled = t.locked;
      })();
    },
    disable(on) { [famSel, partSel, pkgSel].forEach(e => { e.disabled = on; }); spdSel.disabled = on || !spdSel.options.length; },
    value: () => ({ family: famSel.value, part: partSel.value, package: pkgSel.value, speed: spdSel.value }),
    familyName: () => famSel.selectedOptions[0]?.textContent || famSel.value,   // (with its experimental mark)
  };
}
