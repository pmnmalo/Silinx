// UI (#8499): a board of 8 bits a colour (the DE2-115) runs its VGA monitor on the bench's Try it at real time on a slow
// computer (its CPU throttled 6×, SILINX_UI_THROTTLE's): no "slowed down to keep up" warning, its board time keeping up
// (a frame carried its colours' widths, no palette of their 16.7 million values cloned 30 times a second), and its colour
// on the monitor as the design drives it, its blue too (a pixel's 24 bits kept). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { folderBase } from '../../core/import-source.js';
import { tryOwnOnBench, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const P = '.doc:not([hidden]) .circuit-editor .circ-simbar .circ-run-panels';

// a 640x480 frame of one colour at 25 MHz (its clock halved): red 0x12, green 0x80, blue 0xFF
const VGA24 = `library ieee; use ieee.std_logic_1164.all;
entity hl is
  port (clk : in std_logic; vga_hsync, vga_vsync : out std_logic; vga_red, vga_green, vga_blue : out std_logic_vector(7 downto 0));
end hl;
architecture rtl of hl is
  signal px : std_logic := '0';
  signal hc : integer range 0 to 799 := 0;
  signal vc : integer range 0 to 524 := 0;
  signal on_screen : boolean;
begin
  process (clk) begin
    if rising_edge(clk) then
      px <= not px;
      if px = '1' then
        if hc = 799 then hc <= 0; if vc = 524 then vc <= 0; else vc <= vc + 1; end if; else hc <= hc + 1; end if;
      end if;
    end if;
  end process;
  on_screen <= hc < 640 and vc < 480;
  vga_hsync <= '0' when hc >= 656 and hc < 752 else '1';
  vga_vsync <= '0' when vc >= 490 and vc < 492 else '1';
  vga_red <= x"12" when on_screen else x"00";
  vga_green <= x"80" when on_screen else x"00";
  vga_blue <= x"FF" when on_screen else x"00";
end rtl;
`;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// (a slow computer: Chrome's CPU throttled, as SILINX_UI_THROTTLE's; a browser without it its own speed)
const throttle = (page, rate) => Promise.resolve(page.send?.('Emulation.setCPUThrottlingRate', { rate })).catch(() => {});
const boardTime = (page) => page.eval(() => window.Silinx.active.circuitEditor.sim().time);   // (ns)

uiTest('#8499 the DE2-115\'s 24-bit VGA on the bench\'s Try it on a slow computer: real time, no slow-down warning; its colour, blue too', E, async (page) => {
  const board = 'de2-115';
  await makeProject(env, { name: 'Vga24', board, device: resolveBoard(board).device, files: { [`${folderBase(board)}/src/hl.vhd`]: VGA24 }, top: 'hl' });
  await page.setViewport(1680, 1050);
  await page.openProject('Vga24');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await throttle(page, 6);
  try {
    const node = await tryOwnOnBench(page), box = `${P} .sysemu-fpga[data-node="${node}"]`;
    await page.waitFor((b) => document.querySelector(`${b} .emu-vga-nosig`)?.hidden, [box], { what: 'a VGA picture', timeout: 120000 });
    // its board time over 8 s of the user's: about as much (real time); far below half of it before #8499 (0.0001×)
    const t0 = await boardTime(page), w0 = Date.now();
    await new Promise((r) => setTimeout(r, 8000));
    const rate = (await boardTime(page) - t0) / ((Date.now() - w0) * 1e6);
    assert.ok(rate > 0.5, `the run at ${rate.toFixed(6)}× real time`);
    assert.deepEqual(await lines(page), []);
    // its colour in the monitor's middle: R 0x12, G 0x80, B 0xFF
    assert.deepEqual(await page.eval((b) => [...document.querySelector(`${b} .emu-vga canvas`).getContext('2d').getImageData(320, 240, 1, 1).data], box), [0x12, 0x80, 0xFF, 0xFF]);
    await stopBench(page);
  } finally { await throttle(page, 1); }
  assert.deepEqual(await lines(page), []);
}, { timeout: 300000 });
