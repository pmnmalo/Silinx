// UI (#8499, #8500, #8502): a board of 8 bits a colour (the DE2-115) runs its VGA monitor on the bench's Try it. Each run
// is given a fixed cost of 100 ms (the page's thread held after each run is asked of the worker: a slow computer's round
// trip, the same at any run length), whatever the machine's speed: its run length grows past that cost (#8502: paced by
// the engine's time; before, every run held at 10 µs, 0.0001× real time), the run at a good part of real time. The
// worker's frames carry the colours' widths, never a palette (#8499: 64 MB a frame at 8 bits a colour), their pixels 32
// bits (#8500); its colour on the monitor as the design drives it, its blue too. No warnings but the slow-down one, which
// the fixed cost may well bring.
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
// the page's Worker: each run asked held 100 ms on the page's thread; the frames it gets back recorded (a palette in one,
// its frame's pixels' bytes)
const slowRuns = (page) => page.eval(() => {
  const W = window.Worker;
  window.__frames = { palette: false, bytes: new Set(), runs: 0 };
  window.Worker = class extends W {
    constructor(...a) {
      super(...a);
      this.addEventListener('message', (e) => {
        for (const b of Object.values(e.data?.boards ?? {})) if (b?.vga) { window.__frames.palette ||= 'palette' in b.vga; window.__frames.bytes.add(b.vga.fb?.BYTES_PER_ELEMENT); }
      });
    }
    postMessage(m, ...r) {
      super.postMessage(m, ...r);
      if (m?.type === 'run') { window.__frames.runs++; for (const t = performance.now(); performance.now() - t < 100;); }
    }
  };
});
const SLOW = /^WARNING: Try it: bench: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up$/;
const boardTime = (page) => page.eval(() => window.Silinx.active.circuitEditor.sim().time);   // (ns)

uiTest('#8499 #8502 the DE2-115\'s 24-bit VGA on the bench\'s Try it, each run given a fixed cost of 100 ms: its run length grows past it; no palette in its frames; its colour, blue too', E, async (page) => {
  const board = 'de2-115';
  await makeProject(env, { name: 'Vga24', board, device: resolveBoard(board).device, files: { [`${folderBase(board)}/src/hl.vhd`]: VGA24 }, top: 'hl' });
  await page.setViewport(1680, 1050);
  await page.openProject('Vga24');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await slowRuns(page);
  const node = await tryOwnOnBench(page), box = `${P} .sysemu-fpga[data-node="${node}"]`;
  await page.waitFor((b) => document.querySelector(`${b} .emu-vga-nosig`)?.hidden, [box], { what: 'a VGA picture', timeout: 120000 });
  // its board time over 8 s of the user's: a good part of it (50 ms a run of 100 ms and more); 0.0001× before #8502
  const t0 = await boardTime(page), w0 = Date.now(), n0 = await page.eval(() => window.__frames.runs);
  await new Promise((r) => setTimeout(r, 8000));
  const rate = (await boardTime(page) - t0) / ((Date.now() - w0) * 1e6), runs = await page.eval(() => window.__frames.runs) - n0;
  assert.ok(runs > 5, `${runs} runs, each held 100 ms`);
  assert.ok(rate > 0.1, `the run at ${rate.toFixed(6)}× real time`);
  // its frames: no palette, 32 bits a pixel
  assert.deepEqual(await page.eval(() => [window.__frames.palette, [...window.__frames.bytes]]), [false, [4]]);
  // its colour in the monitor's middle: R 0x12, G 0x80, B 0xFF
  assert.deepEqual(await page.eval((b) => [...document.querySelector(`${b} .emu-vga canvas`).getContext('2d').getImageData(320, 240, 1, 1).data], box), [0x12, 0x80, 0xFF, 0xFF]);
  await stopBench(page);
  assert.deepEqual((await lines(page)).filter((l) => !SLOW.test(l)), []);
}, { timeout: 300000 });
