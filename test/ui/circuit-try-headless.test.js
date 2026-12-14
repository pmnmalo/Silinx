// UI (#8496): the bench's Try it runs its FPGA boards headless, the old Try it view's board never mounted (its PCB, its
// parts, its note under it), and loses nothing it showed: on the Spartan-3E Starter Kit and on the DE2-115 (no Xilinx
// board) a design writes its LCD (on the board's drawing), sends a byte on its serial port (its terminal in the board's
// box), scans a VGA picture (its monitor in the box) and lights its LEDs; the Spartan-3E's rotary encoder turned on its
// drawing (↻, a detent its design counts, its mark turned a detent); each board's clock said once in the console (core/
// fpga-note.js, the old view's note under its board), in Portuguese too. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { folderBase } from '../../core/import-source.js';
import { tryOwnOnBench, stopBench, boardArtOf, clickOnBoard, untilBenchLeds } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const P = '.doc:not([hidden]) .circuit-editor .circ-simbar .circ-run-panels';
// (the emulation slowed down to keep up: this computer's speed, not the design's, test/ui/bench-firmware-trust.test.js's; the
// DE2-115's 24-bit VGA much slower on a slow one, #8499)
const SLOW = /^WARNING: Try it: bench: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up$/;
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)))
  .then((ls) => ls.filter((l) => !SLOW.test(l)));

// a design of the board's: its LEDs 1010_0000 plus its knob's detents (ROT_A rising, ROT_B low clockwise; none on the DE2-115), its
// LCD written (`lcd`: its interface's process, `rom` its bytes), a K on its serial port at 9600 baud once, a red 640×480
// frame at 25 MHz (its clock halved) on its VGA connector, `w` bits a colour
const design = ({ tx, w, rot, lcdPorts, lcd }) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity hl is
  port (clk : in std_logic;${rot ? ' rot_a, rot_b : in std_logic;' : ''} led : out std_logic_vector(7 downto 0); ${tx} : out std_logic;
        vga_hsync, vga_vsync : out std_logic; vga_red, vga_green, vga_blue : out std_logic_vector(${w - 1} downto 0);
        ${lcdPorts});
end hl;
architecture rtl of hl is
  signal n : unsigned(7 downto 0) := "10100000";
  signal a0 : std_logic := '1';   -- (ROT_A idles high: no edge at the start)
  signal frame : std_logic_vector(9 downto 0) := '1' & x"4B" & '0';
  signal baud : integer range 0 to 5207 := 0;
  signal b : integer range 0 to 11 := 0;
  signal px : std_logic := '0';
  signal hc : integer range 0 to 799 := 0;
  signal vc : integer range 0 to 524 := 0;
begin
  process (clk) begin
    if rising_edge(clk) then
${rot ? "      a0 <= rot_a;\n      if a0 = '0' and rot_a = '1' then if rot_b = '0' then n <= n + 1; else n <= n - 1; end if; end if;\n" : ''}      if baud = 5207 then baud <= 0; if b < 11 then b <= b + 1; end if; else baud <= baud + 1; end if;
      px <= not px;
      if px = '1' then
        if hc = 799 then hc <= 0; if vc = 524 then vc <= 0; else vc <= vc + 1; end if; else hc <= hc + 1; end if;
      end if;
    end if;
  end process;
  led <= std_logic_vector(n);
  ${tx} <= frame(b - 1) when b >= 1 and b <= 10 else '1';
  vga_hsync <= '0' when hc >= 656 and hc < 752 else '1';
  vga_vsync <= '0' when vc >= 490 and vc < 492 else '1';
  vga_red <= (others => '1') when hc < 640 and vc < 480 else (others => '0');
  vga_green <= (others => '0');
  vga_blue <= (others => '0');
${lcd}
end rtl;
`;
// (the Spartan-3E's LCD, 4 bits: test/ui/circuit-try-fpga-io.test.js's, HI; the DE2-115's, 8 bits: test/ui/emu-terasic-2.test.js's, Hi)
const LCD4 = `  lcd_block : block
    type rom_t is array (0 to 6) of std_logic_vector(4 downto 0);
    constant ROM : rom_t := ("00010", "00000", "01100", "10100", "11000", "10100", "11001");
    signal step : integer range 0 to 7 := 0;
    signal ph : integer range 0 to 2 := 0;
  begin
    process (clk) begin
      if rising_edge(clk) then
        if step < 7 then
          if ph = 2 then ph <= 0; step <= step + 1; else ph <= ph + 1; end if;
        end if;
      end if;
    end process;
    lcd_rw <= '0';
    lcd_e  <= '1' when ph = 1 and step < 7 else '0';
    lcd_rs <= ROM(step)(4) when step < 7 else '0';
    lcd_d  <= ROM(step)(3 downto 0) when step < 7 else "0000";
  end block;`;
const LCD8 = `  lcd_block : block
    type rom_t is array (0 to 7) of std_logic_vector(8 downto 0);
    constant ROM : rom_t := ('0' & x"38", '0' & x"0C", '0' & x"01", '0' & x"06", '1' & x"48", '1' & x"69", '0' & x"06", '0' & x"06");
    signal c : unsigned(1 downto 0) := "00";
    signal i : integer range 0 to 7 := 0;
  begin
    process (clk) begin
      if rising_edge(clk) then
        c <= c + 1;
        if c = "11" and i < 7 then i <= i + 1; end if;
      end if;
    end process;
    lcd_e <= '1' when c = "01" and i < 7 else '0';
    lcd_rs <= ROM(i)(8);
    lcd_d <= ROM(i)(7 downto 0);
    lcd_rw <= '0';
    lcd_on <= '1';
  end block;`;
const BOARDS = {
  's3e-starter': { text: 'HI', src: design({ tx: 'rs232_dce_txd', w: 1, rot: true, lcdPorts: 'lcd_e, lcd_rs, lcd_rw : out std_logic; lcd_d : out std_logic_vector(3 downto 0)', lcd: LCD4 }) },
  'de2-115': { text: 'Hi', src: design({ tx: 'uart_tx', w: 8, rot: false, lcdPorts: 'lcd_e, lcd_rs, lcd_rw, lcd_on : out std_logic; lcd_d : out std_logic_vector(7 downto 0)', lcd: LCD8 }) },
};
// the LEDs as a number (LD0 its lowest bit)
const value = (leds) => leds.reduce((n, x, k) => n | (x ? 1 << k : 0), 0);

for (const [board, { text, src }] of Object.entries(BOARDS)) {
  uiTest(`#8496 ${board} on the bench's Try it headless: no old board mounted; its LCD, its serial terminal, its VGA monitor, its LEDs${board === 's3e-starter' ? ', its knob' : ''}; its clock in the console, in Portuguese too`, E, async (page) => {
    const name = `Headless-${board}`;
    await makeProject(env, { name, board, device: resolveBoard(board).device, files: { [`${folderBase(board)}/src/hl.vhd`]: src }, top: 'hl' });
    await page.setViewport(1680, 1050);
    await page.openProject(name);
    assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
    // (every element the page makes while Try it starts and runs, kept: none of them the old view's board)
    await page.eval(() => {
      const made = window.__made = [], create = document.createElement;
      document.createElement = function (...a) { const el = create.apply(this, a); made.push(el); return el; };
      window.__unspy = () => { document.createElement = create; };
    });
    try {
      const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node), box = `${P} .sysemu-fpga[data-node="${node}"]`;
      // its LCD on the board's drawing
      await page.waitFor((s, x) => document.querySelector(`${s} .circ-bd-lcd[data-row="0"]`)?.dataset.text === x, [sel, text], { what: `${text} on the LCD`, timeout: 60000 });
      // its serial terminal and its VGA monitor in its box
      await page.waitFor((b) => document.querySelector(`${b} .emu-serial-out`)?.textContent === 'K', [box], { what: 'K on its serial terminal', timeout: 90000 });
      await page.waitFor((b) => document.querySelector(`${b} .emu-vga-nosig`)?.hidden, [box], { what: 'a VGA picture', timeout: 120000 });
      // its LEDs
      assert.equal(value(await untilBenchLeds(page, node, (l) => value(l) === 0xa0)), 0xa0);
      if (board === 's3e-starter') {
        // ↻ on its drawing: a detent, counted by its design; its mark turned a detent (18°)
        const mark = () => page.eval((s) => document.querySelector(`${s} .circ-bd-knob .circ-enc-mark`).getAttribute('transform').match(/^rotate\(([-\d.]+) /)[1], sel);
        assert.equal(await mark(), '0');
        await clickOnBoard(page, sel, 'rot-cw');
        assert.equal(value(await untilBenchLeds(page, node, (l) => value(l) === 0xa1, { what: 'a detent counted' })), 0xa1);
        assert.equal(await mark(), '18');
        assert.equal(await page.eval((s) => document.querySelectorAll(`${s} [data-part="rot-ccw"], ${s} [data-part="rot-cw"]`).length, sel), 2);
      }
      // the old view's board never made: its PCB, its parts' frame, its note
      assert.deepEqual(await page.eval(() => window.__made.filter((el) => /(^|\s)(emu-board|emu-board-wrap|emu-board-note|emu-pcb|sys-emu-board)(\s|$)/.test(el.className)).map((el) => el.className)), []);
      // its clock said once in the console, nothing it does not show (its serial port its terminal's, its VGA its monitor's,
      // its LCD its drawing's; the DE2-115's: its VGA's blanking and clock pins not wired)
      const said = () => page.eval((n) => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => new RegExp(`: ${n}: (Clock |Manual clock |No clock input|Relógio |Nenhuma entrada de relógio)`).test(l)), node);
      assert.deepEqual(await said(), [`Try it: bench: ${node}: Clock clk: 50 MHz on the board`]);
      await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
      try {
        await page.waitFor(() => document.documentElement.lang === 'pt');
        assert.deepEqual(await said(), [`Experimentar: bancada: ${node}: Relógio clk: 50 MHz na placa`]);
      } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
      await stopBench(page);
    } finally { await page.eval(() => window.__unspy?.()); }
    assert.deepEqual(await bad(page), []);
  }, { timeout: 300000 });
}
