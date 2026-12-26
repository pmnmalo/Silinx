// UI: the Design pane's rows of device primitives (#4188): a primitive placed in a schematic (RAMB16_S9, BUFG) or
// instantiated in HDL (Verilog's BUFG, VHDL's DCM_SP) is a leaf marked "(primitive)" with the chip's icon, on a Basys2's
// Spartan-3E and a Nexys3's Spartan-6; a module that is not in the project stays "(missing)", with the error's icon;
// so are the other families' (#11069: the iCE40's, ECP5's, Gowin's, GateMate's, MachXO3's PLLs), named as their makers write them;
// the chip's icon, the device's row's too, with no "X" in it (#5777); in Portuguese too; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { folderBase } from '../../core/import-source.js';
import { newDoc } from '../../core/schdoc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const VLOG = `module clk_top(input clk, input a, output y);
  wire g;
  BUFG ub (.I(clk), .O(g));
  gone ux (.a(a), .y(y));
endmodule
`;
const VHDL = `library ieee; use ieee.std_logic_1164.all;
library unisim; use unisim.vcomponents.all;
entity dcm_top is port (clk : in std_logic; o : out std_logic); end entity;
architecture rtl of dcm_top is
begin
  ud : DCM_SP port map (CLKIN => clk, CLKFB => '0', RST => '0', PSEN => '0', PSINCDEC => '0', PSCLK => '0', DSSEN => '0', CLK0 => o);
end architecture;
`;
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln.warn, #console-log .ln.error')].map((l) => l.textContent));

for (const [board, device] of [
  ['basys2', { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }],
  ['nexys3', { family: 'spartan6', part: 'xc6slx16', package: 'csg324', speed: '-3' }],
]) {
  uiTest(`#4188 the Design pane: a device primitive's instance is "(primitive)", a module not in the project "(missing)" (${board}), Portuguese`, E, async (page) => {
    const doc = newDoc('mem', 'vhdl');
    doc.symbols.push({ id: 'S1', type: 'bufg', x: 300, y: 200, rot: 0, mirror: false, name: 'U1', params: {} });
    if (device.family === 'spartan3e') doc.symbols.push({ id: 'S2', type: 'ramb16_s', x: 700, y: 200, rot: 0, mirror: false, name: 'U2', params: { portWidth: '9' } });
    const name = `Prim_${board}`;
    await makeProject(env, { name, top: 'mem', board, device, files: Object.fromEntries([['mem.sch.json', JSON.stringify(doc)], ['clk_top.v', VLOG], ['dcm_top.vhd', VHDL]].map(([f, x]) => [`${folderBase(board ?? device.part)}/src/${f}`, x])) });
    const before = (await warnings(page)).length;   // (the machine's own: no ISE, no programmer)
    await page.openProject(name);
    const want = ['u1 : BUFG (primitive)', ...(device.family === 'spartan3e' ? ['u2 : RAMB16_S9 (primitive)'] : []), 'ub : BUFG (primitive)', 'ux : gone (missing)', 'ud : DCM_SP (primitive)'];
    const text = () => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => /^u/.test(r.querySelector('.lbl').textContent))
      .map((r) => `${r.querySelector('.lbl').textContent} ${r.querySelector('.meta')?.textContent}`));
    await page.waitFor((n) => [...document.querySelectorAll('#hier .row .lbl')].filter((l) => /^u/.test(l.textContent)).length === n, [want.length], { what: 'the instances\' rows' });
    assert.deepEqual((await text()).sort(), [...want].sort());
    // (the primitives a leaf with the chip's icon; the missing module the error's)
    const look = await page.eval(() => Object.fromEntries([...document.querySelectorAll('#hier .row')].filter((r) => /^u/.test(r.querySelector('.lbl').textContent))
      .map((r) => [r.querySelector('.lbl').textContent, { leaf: r.querySelector('.twisty').textContent, ico: r.children[1].outerHTML }])));
    for (const [k, v] of Object.entries(look)) {
      assert.equal(v.leaf, '', `${k}: a leaf`);
      assert.equal(v.ico.includes('fill="#444"'), k !== 'ux : gone', `${k}: its icon`);
      // (#5777: the chip's icon has no "X" in it, which read as an error's mark; the missing module keeps its cross)
      if (k !== 'ux : gone') assert.ok(!/<text\b/.test(v.ico), `${k}: no "X" in the chip's icon`);
      else assert.ok(v.ico.includes('fill="#d42020"') && v.ico.includes('M5.3 5.3l5.4 5.4'), `${k}: the error's red cross`);
    }
    // (#5777: the device's row, the same plain chip; named by its board, its device beside it since #6903)
    const devIco = await page.eval((p) => [...document.querySelectorAll('#hier .row')].find((r) => r.textContent.includes(p))?.children[1]?.outerHTML, device.part);
    assert.ok(devIco?.includes('fill="#444"'), 'the device\'s row: the chip\'s icon');
    assert.ok(!/<text\b/.test(devIco), 'the device\'s row: no "X" in its icon');
    assert.deepEqual((await warnings(page)).slice(before), []);   // (no warnings)
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    try {
      await page.waitFor(() => [...document.querySelectorAll('#hier .row .meta')].some((m) => m.textContent === '(primitiva)'), [], { what: 'the PT rows' });
      assert.deepEqual((await text()).sort(), want.map((w) => w.replace('(primitive)', '(primitiva)').replace('(missing)', '(em falta)')).sort());
    } finally {
      await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    }
  });
}

// (#11069) each family's PLL on a board of it, in VHDL by its name in lower case; another family's a module the project has not
const PLLS = [['icestick', 'SB_PLL40_CORE'], ['ulx3s', 'EHXPLLL'], ['tangnano9k', 'rPLL'], ['gatemate-evb', 'CC_PLL'], ['machxo3-sk', 'EHXPLLJ'], ['basys3', 'MMCME2_BASE']];
uiTest('#11069 the Design pane: every family\'s primitives "(primitive)" on its boards, another family\'s "(missing)"; Portuguese', E, async (page) => {
  const rows = () => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => /^u/.test(r.querySelector('.lbl').textContent)).map((r) => `${r.querySelector('.lbl').textContent} ${r.querySelector('.meta')?.textContent}`).sort());
  for (const [board, pll] of PLLS) {
    const other = board === 'ulx3s' ? 'SB_GB' : 'DCCA', name = `Pll_${board.replace(/-/g, '')}`;
    const text = `entity t is port (clk : in bit); end t;\narchitecture a of t is\n  component ${pll.toLowerCase()} is end component;\n  component ${other} is end component;\nbegin\n  u1 : ${pll.toLowerCase()};\n  u2 : ${other};\nend a;\n`;
    await makeProject(env, { name, top: 't', board, files: { [`${folderBase(board)}/src/t.vhd`]: text } });
    await page.openProject(name);
    const want = [`u1 : ${pll} (primitive)`, `u2 : ${other} (missing)`];
    await page.waitFor((w) => [...document.querySelectorAll('#hier .row')].some((r) => `${r.querySelector('.lbl').textContent} ${r.querySelector('.meta')?.textContent}` === w), [want[0]], { what: `${board}: ${want[0]}` });
    assert.deepEqual((await rows()).map((x) => x.replace(/^(u2 : )dcca|^(u2 : )sb_gb/i, `u2 : ${other}`)), want, board);
  }
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try { await page.waitFor(() => [...document.querySelectorAll('#hier .row .meta')].some((m) => m.textContent === '(primitiva)'), [], { what: 'the PT rows' }); }
  finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});
