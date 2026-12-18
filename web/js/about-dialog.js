// Silinx - the About dialog (#8890: out of wizards.js, loaded on first use as Toolchain Settings is, #6800, so the
// start-up does not hold it nor the open-source components' list, core/third-party.js). wizards.js's aboutDialog imports it.
import { api } from './api.js';
import { PRODUCT, PRODUCT_FULL, VERSION, REPOSITORY } from '/core/version.js';
import { h, dialog } from './ui.js';
import { S } from './app.js';
import { THIRD_PARTY } from '/core/third-party.js';
import { systemsOn } from '/core/build-channel.js';
import { siteCounts } from './analytics.js';
import { supportedFamilies } from '/core/family-profile.js';
import { GOATCOUNTER_URL, WHO_URL, link, updateCheckEnabled } from './wizards.js';

const gcLink = () => { const a = link(GOATCOUNTER_URL, 'GoatCounter'); a.dataset.noI18n = ''; return a; };   // a name: never translated

// the open-source components shipped with Silinx (core/third-party.js, generated), collapsible;
// the standalone edition embeds only some of them
function componentsNode() {
  const list = THIRD_PARTY.filter(c => !api.standalone || c.standalone);
  const tbl = h('table', { class: 'grid about-components', style: { fontSize: '11px' } },
    h('tr', {}, h('th', {}, 'Component'), h('th', {}, 'Version'), h('th', {}, 'Licence')),
    ...list.map(c => h('tr', { 'data-no-i18n': '' }, h('td', {}, link(c.url, c.name)), h('td', {}, c.version), h('td', {}, c.license))));   // names: not translated
  return h('details', { class: 'about-oss', style: { margin: '6px 0' } },
    h('summary', {}, `Open-source components (${list.length})`),
    h('div', { class: 'hint', style: { margin: '4px 0' } }, 'Each keeps its own licence; the full texts are in ', h('span', { 'data-no-i18n': '' }, link(`https://github.com/${REPOSITORY}/blob/main/THIRD-PARTY-NOTICES.md`, 'THIRD-PARTY-NOTICES.md')), '. elkjs (EPL-2.0) source code: ', link('https://github.com/kieler/elkjs', 'github.com/kieler/elkjs'), '.'),
    h('div', { style: { maxHeight: '160px', overflow: 'auto' } }, tbl));
}

// About's paragraphs (#6329): what Silinx is, the Systems' clause only where systemsOn() (core/build-channel.js), each a
// text node of its own (translated one by one, web/js/i18n-general.js)
const ABOUT_LAB = 'A digital and embedded systems lab for teaching, from logic gates on a breadboard to a design on a real board: VHDL and Verilog projects, or design and simulation projects with no FPGA; schematics, FSM and ASM charts, truth tables and Karnaugh maps, Petri nets and breadboard circuits, each tried live and making its HDL; module and test bench wizards; simulation with waveforms; a board emulator; FPGA builds with the Silinx toolchain (Spartan-3E, Spartan-6, iCE40, ECP5, Gowin, GateMate, 7-series and Zynq) or, optionally, with Xilinx ISE 14.7, AMD Vivado and Intel Quartus; processor boards: Arduino, Raspberry Pi Pico, ESP32, PIC24 and the Zynq\'s Cortex-A9;';
const ABOUT_SYSTEMS = ' systems of several boards linked, simulated and emulated together;';
const ABOUT_PROGRAM = ' the board programmed from the browser over USB too.';
const ABOUT_TOOLS = 'Synthesis, place & route and bitstream generation use the Silinx toolchain (Yosys, nextpnr and Silinx\'s bitstream writers; icepack, ecppack and gmpack for the iCE40, ECP5 and GateMate), or, if installed, Xilinx ISE 14.7, AMD Vivado or Intel Quartus. Xilinx, ISE, ISim, iMPACT, Spartan and Vivado are trademarks of AMD; Quartus is Intel\'s; Silinx is an independent project, not affiliated with or endorsed by AMD or Intel.';
const aboutText = () => [ABOUT_LAB, ...(systemsOn() ? [ABOUT_SYSTEMS] : []), ABOUT_PROGRAM];
// the browser edition's toolchain (#8556: no Toolchain Settings there): the families the Silinx toolchain implements, from the
// device database (filled in when it answers), and where Vivado and Quartus run
function aboutToolchainRow() {
  const families = h('span', { 'data-no-i18n': '' });
  (S.devices ? Promise.resolve(S.devices) : api.devices()).then(db => { S.devices ||= db; families.textContent = ` ${supportedFamilies(db).silinx.join(', ')}.`; }).catch(() => {});
  return h('tr', { class: 'about-toolchain' }, h('td', { style: { paddingRight: '10px', verticalAlign: 'top', fontWeight: 'bold' } }, 'Toolchain:'),
    h('td', {}, h('div', { class: 'tc-supported' }, h('b', {}, 'Silinx toolchain:'), families),
      h('div', { class: 'hint' }, 'The browser edition runs the Silinx toolchain alone: AMD Vivado and Intel Quartus Prime run in the Silinx application (npm start; File > Export Project (.zip)… moves a project there).')));
}

export function aboutDialog() {
  return dialog({
    title: `About ${PRODUCT}`, width: 520,
    body: h('div', { style: { display: 'flex', gap: '16px' } },
      h('div', { style: { width: '64px', height: '64px', background: '#c4161c', color: '#fff', font: 'bold 40px Arial', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px' } }, 'S'),
      h('div', {}, h('div', { style: { fontSize: '16px', fontWeight: 'bold' } }, PRODUCT_FULL), h('div', {}, `Version ${VERSION}`),
        // what Silinx is (#6329, as the README and the user's guide say it, #6131); Systems only where the build has them
        h('p', {}, ...aboutText()),
        h('p', { style: { fontStyle: 'italic' } }, 'Silinx was developed for educational purposes, specifically to support the teaching of Digital Systems, because AMD/Xilinx discontinued support for Xilinx ISE a long time ago.'),
        h('table', { class: 'about-info', style: { borderSpacing: '0 3px', margin: '6px 0 10px' } },
          h('tr', {}, h('td', { style: { paddingRight: '10px', verticalAlign: 'top', fontWeight: 'bold' } }, 'Project:'),
            h('td', {}, link(`https://github.com/${REPOSITORY}`, `github.com/${REPOSITORY}`))),
          h('tr', {}, h('td', { style: { paddingRight: '10px', verticalAlign: 'top', fontWeight: 'bold' } }, 'Developers:'),
            h('td', {}, h('div', {}, 'Pedro Maló — ', link('https://github.com/pmnmalo', 'github.com/pmnmalo')),
              h('div', { style: { color: 'var(--grey-4)' } }, 'developed with Claude (Anthropic)'))),
          api.standalone ? aboutToolchainRow() : null,
          // whether this copy counts its use (only the published site does, with GoatCounter)
          h('tr', { class: 'about-counts' }, h('td', { style: { paddingRight: '10px', verticalAlign: 'top', fontWeight: 'bold' } }, 'Usage counts:'),
            h('td', {}, ...(siteCounts()
              ? ['This page counts its visits and what is used (a new project, a simulation, a bitstream…) with ', gcLink(), ': no cookies, no personal data, never the content of a project.']
              : ['None: this copy sends nothing.', ' Only the site (pmnmalo.github.io/Silinx) counts its visits, with ', gcLink(), ' (no cookies, no personal data).']))),
          // what the start-up check for updates reaches (#488), and where it is turned off
          h('tr', { class: 'about-updates' }, h('td', { style: { paddingRight: '10px', verticalAlign: 'top', fontWeight: 'bold' } }, 'Update check:'),
            h('td', {}, updateCheckEnabled()
              ? 'At start-up, the latest release is asked of GitHub (api.github.com and raw.githubusercontent.com, at most once an hour): the version only, nothing about you or your projects; the published site asks only itself. Help > Check for Updates at Start-up turns it off.'
              : 'Off: nothing is asked at start-up. Help > Check for Updates… checks by hand; Help > Check for Updates at Start-up turns it on again.'))),
        h('p', {}, `Copyright 2026 Pedro Maló. Free software under the GNU Affero General Public License v3.0 (`, link(`https://github.com/${REPOSITORY}/blob/main/LICENSE`, 'LICENSE'), ', with an additional permission for elkjs: ', link(`https://github.com/${REPOSITORY}/blob/main/NOTICE`, 'NOTICE'), ').'),
        h('p', { class: 'hint' }, 'This program comes with ABSOLUTELY NO WARRANTY. Source code: ', link(`https://github.com/${REPOSITORY}`, `github.com/${REPOSITORY}`), '.'),
        h('p', { class: 'hint' }, 'Using Silinx in a course? ', link(WHO_URL, 'Tell us who you are'), '.'),
        componentsNode(),
        h('p', { style: { color: 'var(--grey-4)' } }, ABOUT_TOOLS))),
    buttons: [{ label: 'OK', primary: true, value: true }],
  });
}
