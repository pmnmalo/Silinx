// UI: Try it's board fitted to its room (#5118, web/js/tasks-emu.js; the Board Emulator's until #8051 phase 6), refitted
// when the window changes or Try it's tab is brought to the front again.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { folderBase } from '../../core/import-source.js';
import { tryOwn, TRY_DOC } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// a counter on the 8 LEDs
const BLINK = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity blink is
  port (clk : in std_logic; led : out std_logic_vector(7 downto 0));
end blink;
architecture rtl of blink is
  signal q : unsigned(31 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then q <= q + 1; end if;
  end process;
  led <= std_logic_vector(q(31 downto 24));
end rtl;
`;

const EMU = '.doc:not([hidden]) .sys-emu';
/** Try it open on `board` with the counter. */
async function emulatorOn(page, board, name) {
  // (its file in the board's folder, #7200)
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { [`${folderBase(board)}/src/blink.vhd`]: BLINK }, top: 'blink' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await tryOwn(page);
}

/** The board once it is fitted to its room (web/js/tasks-emu.js fitBoards: its zoom said "(fit)" in the status line, the
 *  whole board in its frame, the same two frames running): { w, h, zoom } (its size on the screen). The room depends on
 *  the browser's fonts and scrollbars, so the zoom is not a fixed number. `range`: [least, most], the fit waited for. */
const fitted = (page, what, range = [0, 3]) => page.waitFor(async (e, [lo, hi]) => {
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const sys = document.querySelector(e), wrap = sys?.querySelector('.sys-emu-boards'), main = sys?.querySelector('.sys-emu-main');
  const b = wrap?.querySelector('.sys-emu-board');
  if (!b || !wrap.style.zoom || !/\(fit\)$/.test(sys.dataset.zoomText || '')) return false;
  const r = b.getBoundingClientRect(), m = main.getBoundingClientRect(), zoom = Number(wrap.style.zoom);
  if (r.bottom > m.bottom + 1 || r.right > m.right + 1 || window.__fitZoom !== zoom) { window.__fitZoom = zoom; return false; }
  return zoom >= lo && zoom <= hi && { w: Math.round(r.width), h: Math.round(r.height), zoom };
}, [EMU, range], { what: `the board fitted to its room (${what})` });

// each board in each window fitted to its room (the ISE style interface's, which fitted it as the Silinx one does, retired,
// #6331): in a large window at the largest zoom, 1.5; in a laptop's below 1
const CASES = [['basys2', 2560, 1600], ['nexys2', 2560, 1600], ['basys2', 1400, 900], ['nexys2', 1400, 900], ['basys2', 1100, 700]];
uiTest('#5118 Try it\'s board fitted to the window, at the largest zoom in a large one', E, async (page) => {
  for (const [board, w, h] of CASES) {
    await page.setViewport(w, h);
    await emulatorOn(page, board, `Size-${board}-${w}`);
    const silinx = await fitted(page, `${board}, ${w}×${h}`, w === 2560 ? [1.5, 1.5] : [0, 0.99]);
    const what = `${board} in ${w}×${h}: ${JSON.stringify(silinx)}`;
    if (w === 2560) assert.equal(silinx.zoom, 1.5, what);
    else assert.ok(silinx.zoom >= 0.5 && silinx.zoom < 1, what);
  }
  // the window made smaller while the HDL file is in front: Try it fitted again once its tab is in front again
  await page.setViewport(2560, 1600);
  await fitted(page, 'a large window', [1.5, 1.5]);
  await page.eval(() => window.SilinxApp.openFile('basys2/src/blink.vhd'));
  await page.waitFor((d) => window.Silinx.active?.id !== d, [TRY_DOC], { what: 'the HDL file in front' });
  await page.setViewport(1400, 900);
  await page.eval((d) => window.SilinxApp.activateDoc(window.SilinxApp.findDoc(d)), TRY_DOC);
  await page.waitFor((d) => window.Silinx.active?.id === d, [TRY_DOC], { what: 'Try it in front' });
  assert.ok((await fitted(page, 'smaller again', [0, 0.99])).zoom < 1);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
}, { ui: 'silinx', timeout: 600000 });
