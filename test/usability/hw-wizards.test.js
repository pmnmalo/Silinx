// Usability (#9253, area E): the wizards that make a device's own blocks, as a person uses them. A Basys2 design whose two
// modules are missing: the Clocking Wizard and Block Memory make them (their summaries), its test bench reads the memory
// back and times the 65 MHz, Implement Top Module goes to the bitstream. A Basys 3 design: the XADC Wizard's module and a
// register map on I²C (a register added, renamed, two at one address and corrected, its C header), its test bench writes a
// register over I²C and reads the temperature's code, the Silinx toolchain synthesizes it and says why it cannot place the
// XADC. A Basys2 design on a register map on SPI (#5333: a register added, renamed, made read-only), its test bench writes
// one register over SPI and reads the other, Implement Top Module goes to the bitstream. The logic analyzer's settings on blinky-fpga: too many samples before the trigger refused, then saved (no board).
// After every step the project's state, the Errors and Warnings tabs and the console's lines. In Portuguese too
// (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import { setupUi, uiTest, makeProject, readWs } from '../ui/harness.js';
import { newSourceWizardOf, pickSourceType } from '../ui/new-source-helpers.js';
import { RUN } from './lib/session.js';
import { BenchSession } from './lib/bench-project.js';
import { pinActions } from './lib/pin-actions.js';
import { flowActions } from './lib/flow-actions.js';
import { tr } from './lib/hdl-actions.js';
import { same } from './lib/project-session.js';

const FILE = 'test/usability/hw-wizards.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DLG = '.dlg-overlay';

/** Add Source…, the type `type` and its name, Wizard >: its wizard's window. */
async function wizard(page, type, name, title) {
  const [typeL, titleL, menu, item, dialog, wizardL] = await tr(page, [type, title, 'Project', 'Add Source…', 'Add Source', 'Wizard >']);
  await newSourceWizardOf(page, typeL, name, titleL, { menu, item, dialog, wizard: wizardL });
}
/** Next > to the Summary, its text, Finish; the module's row in the Design pane. */
async function finish(page, name) {
  const [nextL, finishL] = await tr(page, ['Next >', 'Finish']);
  for (let k = 0; k < 6; k++) {
    if (await page.eval((t) => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].some((b) => b.textContent.trim() === t && !b.disabled && b.getClientRects().length), finishL)) break;
    const h = await page.eval(() => document.querySelector('.dlg-overlay .wiz-main h3').textContent);
    await page.dialogButton(nextL);
    await page.waitFor((x) => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent !== x, [h], { what: `the page after ${h}` });
  }
  const summary = await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre')?.textContent);
  await page.dialogButton(finishL);
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.modules.some((m) => m.name === n), [name], { what: `${name} in the project` });
  return summary;
}

// a Basys2 design on the two modules the wizards make: the memory written with 8 words, then read back and compared, on
// the clock manager's 50 MHz; a square wave of 8 cycles of its 65 MHz
const LAB = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity lab is port (clk, rst : in std_logic; led : out std_logic_vector(7 downto 0)); end lab;
architecture rtl of lab is
  signal clk0, clkfx, locked, we : std_logic;
  signal n : unsigned(4 downto 0) := (others => '0');
  signal d : unsigned(2 downto 0) := (others => '0');
  signal ok, bad : std_logic := '0';
  signal addr : std_logic_vector(11 downto 0);
  signal din, dout : std_logic_vector(8 downto 0);
begin
  u_clk : entity work.clkgen port map (clk_in => clk, rst => rst, clk0 => clk0, clkfx => clkfx, locked => locked);
  u_mem : entity work.bram port map (clka => clk0, wea => we, addra => addr, dina => din, douta => dout);
  we <= '1' when locked = '1' and n < 8 else '0';
  addr <= "000000000" & std_logic_vector(n(2 downto 0));
  din <= std_logic_vector(n(2 downto 0)) & "100101";
  process (clk0) begin
    if rising_edge(clk0) then
      if locked = '1' and n < 18 then n <= n + 1; end if;
      if n > 8 and n < 17 and dout /= std_logic_vector(n(2 downto 0) - 1) & "100101" then bad <= '1'; end if;
      if n = 17 then ok <= not bad; end if;
    end if;
  end process;
  process (clkfx) begin
    if rising_edge(clkfx) then d <= d + 1; end if;
  end process;
  led <= locked & ok & bad & d(2) & dout(8 downto 5);
end rtl;
`;
const UCF = ['clk B8', 'rst G12', 'led<0> M5', 'led<1> M11', 'led<2> P7', 'led<3> P6', 'led<4> N5', 'led<5> N4', 'led<6> P4', 'led<7> G1'].map((x) => { const [n, l] = x.split(' '); return `NET "${n}" LOC = "${l}" | IOSTANDARD = LVCMOS33 ;\n`; }).join('');
const TB_LAB = `library ieee; use ieee.std_logic_1164.all;
entity tb_lab is end tb_lab;
architecture sim of tb_lab is
  signal clk, done, rst : std_logic := '0';
  signal led : std_logic_vector(7 downto 0);
begin
  uut : entity work.lab port map (clk => clk, rst => rst, led => led);
  clk <= not clk after 10 ns when done = '0' else '0';
  process variable t : time; begin
    wait until led(7) = '1';
    report "locked";
    wait until led(6) = '1';
    assert led(5) = '0' report "the memory gave a wrong word" severity error;
    wait until rising_edge(led(4)); t := now;
    wait until rising_edge(led(4));
    report "8 cycles of clkfx in " & time'image(now - t);
    done <= '1';
    report "TEST PASSED";
    wait;
  end process;
end sim;
`;
// a Basys 3 design on the XADC Wizard's module and the register map's: a code on the LEDs, the register ctrl on the last four
const MON = `library ieee; use ieee.std_logic_1164.all;
entity mon is port (clk, rst, pot_p, pot_n, scl : in std_logic; sda : inout std_logic; sw : in std_logic_vector(1 downto 0); led : out std_logic_vector(15 downto 0)); end mon;
architecture rtl of mon is
  signal temp, pot, count : std_logic_vector(11 downto 0);
  signal ctrl : std_logic_vector(7 downto 0);
begin
  u_adc : entity work.adc port map (clk => clk, rst => rst, temp => temp, pot => pot, eos => open, pot_p => pot_p, pot_n => pot_n);
  u_regs : entity work.pwm_regs port map (clk => clk, scl => scl, sda => sda, ctrl => ctrl, count => count);
  led(11 downto 0) <= temp when sw = "00" else pot when sw = "01" else count;
  led(15 downto 12) <= ctrl(7 downto 4) xor ctrl(3 downto 0);
end rtl;
`;
const XDC = ['clk W5', 'rst U18', 'pot_p J3', 'pot_n K3', 'scl A14', 'sda A16', 'sw[0] V17', 'sw[1] V16',
  ...['U16', 'E19', 'U19', 'V19', 'W18', 'U15', 'U14', 'V14', 'V13', 'V3', 'W3', 'U3', 'P3', 'N3', 'P1', 'L1'].map((l, k) => `led[${k}] ${l}`)]
  .map((x) => { const [n, l] = x.split(' '); return `set_property -dict { PACKAGE_PIN ${l} IOSTANDARD LVCMOS33 } [get_ports {${n}}]\n`; }).join('') + 'create_clock -period 10.000 -name clk [get_ports clk]\n';
// (its bench: the I²C master writes 0x5A in ctrl, 0x00; the temperature's code read)
const TB_MON = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb_mon is end tb_mon;
architecture sim of tb_mon is
  signal clk, done : std_logic := '0';
  signal rst, scl : std_logic := '1';
  signal sda : std_logic := 'H';
  signal sw : std_logic_vector(1 downto 0) := "00";
  signal led : std_logic_vector(15 downto 0);
begin
  uut : entity work.mon port map (clk => clk, rst => rst, pot_p => '0', pot_n => '0', scl => scl, sda => sda, sw => sw, led => led);
  clk <= not clk after 5 ns when done = '0' else '0';
  sda <= 'H';
  process
    procedure send(b : std_logic_vector(7 downto 0)) is begin
      for k in 7 downto 0 loop
        if b(k) = '1' then sda <= 'Z'; else sda <= '0'; end if;
        wait for 100 ns; scl <= '1'; wait for 200 ns; scl <= '0'; wait for 100 ns;
      end loop;
      sda <= 'Z'; wait for 100 ns; scl <= '1'; wait for 100 ns;
      assert sda = '0' report "no acknowledge" severity error;
      wait for 100 ns; scl <= '0'; wait for 100 ns;
    end procedure;
  begin
    sda <= 'Z';
    wait for 100 ns; rst <= '0'; wait for 200 ns;
    sda <= '0'; wait for 200 ns; scl <= '0'; wait for 100 ns;
    send(x"84"); send(x"00"); send(x"5A");
    sda <= '0'; wait for 100 ns; scl <= '1'; wait for 100 ns; sda <= 'Z'; wait for 200 ns;
    assert led(15 downto 12) = x"F" report "ctrl is not 0x5A" severity error;
    report "the temperature's code: " & integer'image(to_integer(unsigned(led(11 downto 0))));
    sw <= "01"; wait for 100 ns;
    report "pot's code: " & integer'image(to_integer(unsigned(led(11 downto 0))));
    sw <= "10"; wait for 100 ns;
    assert unsigned(led(11 downto 0)) = 0 report "count is not 0" severity error;
    done <= '1';
    report "TEST PASSED";
    wait;
  end process;
end sim;
`;
// a Basys2 design on the register map's module alone: the register ctrl on the LEDs, keys the switches
const LAMPS = `library ieee; use ieee.std_logic_1164.all;
entity lamps is port (clk, sck, mosi, ss : in std_logic; miso : out std_logic; sw : in std_logic_vector(7 downto 0); led : out std_logic_vector(7 downto 0)); end lamps;
architecture rtl of lamps is begin
  u_regs : entity work.lamp_regs port map (clk => clk, sck => sck, mosi => mosi, ss => ss, miso => miso, ctrl => led, keys => sw);
end rtl;
`;
const LAMPS_UCF = ['clk B8', 'sck B2', 'mosi A3', 'ss J3', 'miso B5', ...['P11', 'L3', 'K3', 'B4', 'G3', 'F3', 'E2', 'N3'].map((l, k) => `sw<${k}> ${l}`), ...['M5', 'M11', 'P7', 'P6', 'N5', 'N4', 'P4', 'G1'].map((l, k) => `led<${k}> ${l}`)]
  .map((x) => { const [n, l] = x.split(' '); return `NET "${n}" LOC = "${l}" | IOSTANDARD = LVCMOS33 ;\n`; }).join('');
// (its bench: the SPI master writes 0x5A in ctrl, 0x00, then reads keys, 0x01: the switches at 0xC3)
const TB_LAMPS = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb_lamps is end tb_lamps;
architecture sim of tb_lamps is
  signal clk, done, sck, mosi, miso : std_logic := '0';
  signal ss : std_logic := '1';
  signal sw : std_logic_vector(7 downto 0) := x"C3";
  signal led : std_logic_vector(7 downto 0);
begin
  uut : entity work.lamps port map (clk => clk, sck => sck, mosi => mosi, ss => ss, miso => miso, sw => sw, led => led);
  clk <= not clk after 10 ns when done = '0' else '0';
  process
    variable got : std_logic_vector(7 downto 0);
    procedure swap(b : std_logic_vector(7 downto 0)) is begin
      for k in 7 downto 0 loop
        mosi <= b(k); wait for 200 ns; sck <= '1'; got := got(6 downto 0) & miso; wait for 200 ns; sck <= '0';
      end loop;
    end procedure;
  begin
    wait for 200 ns; ss <= '0'; wait for 200 ns;
    swap(x"00"); swap(x"5A");
    wait for 200 ns; ss <= '1'; wait for 200 ns;
    assert led = x"5A" report "ctrl is not 0x5A" severity error;
    ss <= '0'; wait for 200 ns;
    swap(x"81"); swap(x"00");
    wait for 200 ns; ss <= '1'; wait for 200 ns;
    report "keys read: " & integer'image(to_integer(unsigned(got)));
    assert got = sw report "keys is not the switches" severity error;
    done <= '1';
    report "TEST PASSED";
    wait;
  end process;
end sim;
`;

/** Simulate Behavioral Model on the bench, then Run All: SSim's lines. */
async function simulate(page, f, bench) {
  const [procL, runL] = await tr(page, ['Simulate Behavioral Model', 'Run All']);
  await page.setView('sim');
  await page.treeRow('#hier', bench);
  await page.treeRow('#procs', procL, { dbl: true, exact: true });
  const idle = () => page.waitFor((b) => window.Silinx.active?.id === `isim:${b}` && window.Silinx.active.view && !window.Silinx.active.view.state.running, [bench], { what: 'the simulator', timeout: 60000 });
  // (its first run done, not before it starts: Run All pressed then on a slow computer)
  await page.waitFor((b) => window.Silinx.active?.id === `isim:${b}` && window.Silinx.active.view?.state.runTarget > 0, [bench], { what: 'the first run', timeout: 60000 });
  await idle();
  if (!(await f.ssim()).some((l) => /TEST PASSED/.test(l))) {
    await page.click(`.doc:not([hidden]) .tb-btn[title="${runL}"]`);
    await page.waitFor(() => /TEST PASSED/.test(document.querySelector('.doc:not([hidden]) .isim-console')?.textContent || ''), [], { what: 'the test passed', timeout: 15000 });
    await idle();
  }
  await page.setView('impl');
}

const VHD = (f) => `Parsing VHDL file "${f}" into library work`;
const SIMULATED = (top, n, files) => ['Started : "Behavioral Check Syntax".', ...files.map(VHD), `Elaborating top module <${top}>: ${n}.`, 'Process "Check Syntax" completed successfully',
  'Started : "Simulate Behavioral Model".', `Building simulation model for top '${top}'...`, `Simulation model ready: ${n}. Launching SSim view.`,
  'SSim (Silinx behavioural simulator)', 'Time resolution is 1 ps', 'Simulator is doing circuit initialization process.', 'Finished circuit initialization process.', 'SSim> run 1 us'];
/** Implement Top Module to its end: its processes' states and its console's lines. */
async function implement(page) {
  const lines = () => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  const n = (await lines()).length;
  const states = await pinActions(page).implement();
  return { states, lines: (await lines()).slice(n) };
}
/** A run's lines hold each of `want` (translated), in their order; none is a warning. */
async function holds(s, lines, want) {
  const w = await s.trs(want);
  same(w.filter((x) => !lines.includes(x)), [], 'the lines not said');
  const at = w.map((x) => lines.indexOf(x));
  same(at, [...at].sort((a, b) => a - b), 'the order of its lines');
  same(lines.filter((l) => /^(WARNING|AVISO)/.test(l)), [], 'its warnings');
}

const ED = '.doc:not([hidden]) .regmap-editor';
/** Add Source…, the type Register Map and its name, Finish: its editor in front, its first register's row. */
async function registerMap(page, name) {
  const [proj, item, dlg, type, fin] = await tr(page, ['Project', 'Add Source…', 'Add Source', 'Register Map', 'Finish']);
  await page.menu(proj, item); await page.waitDialog(dlg); await pickSourceType(page, type);
  await page.fill('.dlg-overlay .add-source-name input[type=text]', name);
  await page.dialogButton(fin); await page.waitNoDialog();
  await page.waitFor((e) => document.querySelector(`${e} .regs-row`), [ED], { what: 'the register map' });
}
const CTRL = { name: 'ctrl', addr: 0, width: 8, access: 'rw', reset: 0 };
/** A step that changes the register map in front only: its bus and its registers after ctrl, exactly; nothing said. */
const regsAre = (page, bus, ...r) => ({ changes: false, lines: [], expect: async () => { const m = await page.eval(() => window.Silinx.active.regsEditor.getModel()); same([m.bus, m.registers], [bus, [CTRL, ...r]], 'the register map'); } });

uiTest('usability: the hardware wizards: a clock manager and a block memory in a Basys2, synthesized', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabWiz', board: 'basys2', top: 'lab', constraints: 'basys2/constraints/lab.ucf', files: { 'basys2/src/lab.vhd': LAB, 'basys2/sim/tb_lab.vhd': TB_LAB, 'basys2/constraints/lab.ucf': UCF } });
  const s = new BenchSession(page, env, { file: FILE, title: 'the hardware wizards: Basys2' });
  await s.start();
  const f = flowActions(page, s.a);
  const DEV = '  Basys2 [VHDL-93] (xc3s250e-4-cp132)', CLK = ['      u_clk : clkgen [Clocking Wizard*] [VHDL-93]', ...['clk0 : BUFG', 'clkfx : BUFG'].map((x) => `        u_bufg_${x} (primitive)`), '        u_dcm : DCM_SP (primitive)', '        u_ibufg : IBUFG (primitive)'];
  const summary = (en) => async () => { if (RUN.lang === 'en') same(sum, en.join('\n'), 'the wizard\'s summary'); else same(sum.split('\n').length, en.length, 'the summary\'s lines'); };
  let sum, r;
  await s.act('Open Project…', { name: 'UsabWiz' }, () => s.a.open('UsabWiz'), {
    want: { name: 'UsabWiz', top: 'lab', rows: ['UsabWiz [Circuit*]', DEV, '    ▲lab [VHDL-93*]', '      u_clk : clkgen (missing)', '      u_mem : bram (missing)'] }, lines: ['Project "UsabWiz" opened (xc3s250e-4-cp132).'],
  });
  await s.act('Clocking Wizard: 65 MHz', {}, async () => {
    await wizard(page, 'Clock Manager (DCM / PLL)', 'clkgen', 'Clocking Wizard');
    const [nextL] = await tr(page, ['Next >']);
    await page.dialogButton(nextL);
    await page.waitFor(() => document.querySelector('.dlg-overlay .cw-on[data-pin=CLKFX]')?.getClientRects().length, [], { what: 'the outputs' });
    await page.fill(`${DLG} .cw-on[data-pin=CLKFX]`, true);
    await page.fill(`${DLG} .cw-mhz[data-pin=CLKFX]`, '65');
    sum = await finish(page, 'clkgen');
  }, {
    want: { rows: ['UsabWiz [Circuit*]', DEV, '    ▲lab [VHDL-93*]', ...CLK, '      u_mem : bram (missing)'] },
    lines: ['Clocking Wizard: created basys2/src/clkgen.vhd, the module clkgen: clk0 50 MHz, clkfx 65 MHz.'],
    expect: summary(['The wizard will create basys2/src/clkgen.vhd (VHDL): the module clkgen, a DCM_SP and 2 global buffer(s).', '', 'Input: clk_in, 50 MHz, from a pin (IBUFG)',
      'Output clk0: 50 MHz (CLK0: CLKIN)', 'Output clkfx: 65 MHz (CLKFX: CLKIN x 13 / 10)', 'Reset: rst', 'LOCKED: locked']),
  });
  await s.act('Block Memory: 4096 x 9', {}, async () => {
    await wizard(page, 'Block Memory', 'bram', 'Block Memory');
    await page.fill(`${DLG} .bw-width`, '9');
    await page.fill(`${DLG} .bw-depth`, '4096');
    sum = await finish(page, 'bram');
  }, {
    want: { rows: ['UsabWiz [Circuit*]', DEV, '    ▲lab [VHDL-93*]', ...CLK, '      u_mem : bram [Block Memory*] [VHDL-93]', '        u_ram_0_0 : RAMB16_S9 (primitive)', '        u_ram_1_0 : RAMB16_S9 (primitive)'] },
    lines: ['Block Memory: created basys2/src/bram.vhd, the module bram: 4096 x 9, 2 RAMB16_S9.'],
    expect: summary(['The wizard will create basys2/src/bram.vhd (VHDL): the module bram.', '', 'RAM: 4096 words of 9 bits, one port, READ_FIRST', 'Written as: 2 RAMB16_S9',
      'Block RAMs: 2 RAMB16 of the 12 on this device; RAMB16_S9 of 2048 x 9, 1 side by side, 2 deep.', 'Initial contents: zeros']),
  });
  const FILES = ['basys2/src/lab.vhd', 'basys2/src/clkgen.vhd', 'basys2/src/bram.vhd'];
  // (8 cycles of 65 MHz: 123.077 ns; the model's period a whole number of ps)
  await s.act('Simulate Behavioral Model', {}, () => simulate(page, f, 'tb_lab'), {
    want: { active: 'isim:tb_lab' },
    lines: [...SIMULATED('tb_lab', '61 signals, 55 processes', [FILES[0], 'basys2/sim/tb_lab.vhd', ...FILES.slice(1)]), 'at 50 ns: Note: locked (tb_lab.vhd:11)', 'at 608.456 ns: Note: 8 cycles of clkfx in 123072 ps (tb_lab.vhd:16)',
      'at 608.456 ns: Note: TEST PASSED (tb_lab.vhd:18)', 'Coverage of tb_lab: statements 256/285 (89%), branches 55/78 (70%), toggles 119/290 (41%)'],
  });
  // (one of its two block RAMs: the design's addresses stay in the first)
  await s.act('Implement Top Module', {}, async () => { r = await implement(page); }, { changes: false, lines: null, expect: async () => {
    same(r.states, ['ok', 'ok', 'ok', 'ok', 'ok', 'ok'], 'the processes');
    await holds(s, r.lines, ['Started : "Generate Programming File".', 'Number of RAMB16s: 1 out of 12 8%',
      'Number of DCMs: 1 out of 4 25%', 'Netlist of <lab> read; constraints: lab.ucf, 10 pin location(s), 0 PERIOD constraint(s).', 'Number of bonded IOBs: 10 out of 92 11%', 'All signals are completely routed.', '=== SILINX DONE ===', 'Process "Generate Programming File" completed successfully']);
  } });
}, { timeout: 400000 });

uiTest('usability: the hardware wizards: the XADC on a Basys 3, a register map on I²C', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabXadc', board: 'basys3', top: 'mon', constraints: 'basys3/constraints/mon.xdc', files: { 'basys3/src/mon.vhd': MON, 'basys3/sim/tb_mon.vhd': TB_MON, 'basys3/constraints/mon.xdc': XDC } });
  const s = new BenchSession(page, env, { file: FILE, title: 'the hardware wizards: Basys 3' });
  await s.start();
  const DEV = '  Basys 3 [VHDL-93] (xc7a35t-1-cpg236)', ADC = ['      u_adc : adc [XADC Wizard*] [VHDL-93]', '        adc : XADC (primitive)'];
  await s.act('Open Project…', { name: 'UsabXadc' }, () => s.a.open('UsabXadc'), {
    want: { name: 'UsabXadc', top: 'mon', rows: ['UsabXadc [Circuit*]', DEV, '    ▲mon [VHDL-93*]', '      u_adc : adc (missing)', '      u_regs : pwm_regs (missing)'] }, lines: ['Project "UsabXadc" opened (xc7a35t-1-cpg236).'],
  });
  let sum;
  await s.act('XADC Wizard', {}, async () => {
    await wizard(page, 'XADC (analog inputs)', 'adc', 'XADC Wizard');
    await page.click(`${DLG} .xw-ch-on[data-ch="vaux6"]`);
    await page.fill(`${DLG} .xw-ch-port[data-ch="vaux6"]`, 'pot');
    sum = await finish(page, 'adc');
  }, {
    want: { rows: ['UsabXadc [Circuit*]', DEV, '    ▲mon [VHDL-93*]', ...ADC, '      u_regs : pwm_regs (missing)'] }, lines: ['XADC Wizard: created basys3/src/adc.vhd, the module adc: temp, pot.'],
    expect: async () => {
      const en = ['The wizard will create basys3/src/adc.vhd (VHDL): the module adc, an XADC reading 2 channel(s).', '', 'DCLK: clk, 100 MHz', 'temp: Die temperature', 'pot: VAUX6 (auxiliary input)', 'Reset: rst', 'EOS: eos',
        'ADCCLK 25 MHz (DCLK / 4): a conversion every 26 cycles, 961.5 kSPS in all, 480.8 kSPS a channel.'];
      if (RUN.lang === 'en') same(sum, en.join('\n'), 'the wizard\'s summary'); else same(sum.split('\n').length, en.length, 'the summary\'s lines');
    },
  });
  await s.act('Add Source…: Register Map', {}, () => registerMap(page, 'pwm_regs'), {
    want: { active: 'regs:basys3/src/pwm_regs.regs.json', rows: ['UsabXadc [Circuit*]', DEV, '    ▲mon [VHDL-93*]', ...ADC, '      u_regs : pwm_regs [Registers*] [VHDL-93]'] },
    lines: ['basys3/src/pwm_regs.vhd generated from basys3/src/pwm_regs.regs.json (every source has its HDL)', 'Created Register Map \'basys3/src/pwm_regs.regs.json\'.'],
  });
  const regs = (bus, ...r) => regsAre(page, bus, ...r);
  const reg = (name, addr, width) => ({ name, addr, width, access: 'rw', reset: 0 });
  const TWICE = 'count and ctrl both at address 0', NOT = `basys3/src/pwm_regs.vhd not updated: basys3/src/pwm_regs.regs.json has errors: ${TWICE}`;
  await s.act('+ Register', {}, () => page.click(`${ED} .regs-add`), regs('spi', reg('reg1', 1, 8)));
  await s.act('Its name: count', {}, () => page.fill(`${ED} .regs-row[data-name="reg1"] .regs-name`, 'count'), regs('spi', reg('count', 1, 8)));
  await s.act('Its width: 12', {}, () => page.fill(`${ED} .regs-row[data-name="count"] .regs-width`, '12'), regs('spi', reg('count', 1, 12)));
  await s.act('Its address: 0', {}, () => page.fill(`${ED} .regs-row[data-name="count"] .regs-addr`, '0'), {
    ...regs('spi', reg('count', 0, 12)), changes: true, errors: [`ERROR:Register Map - "basys3/src/pwm_regs.regs.json": ${TWICE}`], warnings: [`WARNING:Silinx - ${NOT}`], lines: [`WARNING: ${NOT}`],
  });
  await s.act('Its address: 1', {}, () => page.fill(`${ED} .regs-row[data-name="count"] .regs-addr`, '1'), { ...regs('spi', reg('count', 1, 12)), changes: true });
  await s.act('Its bus: I²C', {}, () => page.fill(`${ED} .regs-bus`, 'i2c'), regs('i2c', reg('count', 1, 12)));
  await s.act('Header', {}, () => page.click(`${ED} .regs-header`), {
    lines: ['Wrote firmware/pwm_regs.h, the header of pwm_regs.regs.json.'], expect: async () => same(/#define PWM_REGS_I2C_ADDRESS 0x42/.test(await readWs(env, 'UsabXadc', 'firmware/pwm_regs.h')), true, 'the header\'s address'),
  });
  const f = flowActions(page, s.a);
  await s.act('Simulate Behavioral Model', {}, () => simulate(page, f, 'tb_mon'), {
    want: { active: 'isim:tb_mon' },
    // (2423: 25 °C, UG480's 503.975 K for 4096)
    lines: [...SIMULATED('tb_mon', '102 signals, 44 processes', ['src/mon', 'sim/tb_mon', 'src/adc', 'src/pwm_regs'].map((x) => `basys3/${x}.vhd`)),
      'Coverage of tb_mon: statements 75/191 (39%), branches 25/105 (23%), toggles 20/362 (5%), states 2/7 (28%), transitions 0/14 (0%)', 'SSim> run all', 'at 11.8 us: Note: the temperature\'s code: 2423 (tb_mon.vhd:30)',
      'at 11.9 us: Note: pot\'s code: 0 (tb_mon.vhd:32)', 'at 12 us: Note: TEST PASSED (tb_mon.vhd:36)', 'Simulation stopped: no more events scheduled (time 12 us)'],
  });
  await s.act('Design Properties…: the Silinx toolchain', {}, async () => {
    const [proj, item, dlg, tool, ok] = await tr(page, ['Project', 'Design Properties…', 'Design Properties', 'Toolchain:', 'OK']);
    await page.menu(proj, item); await page.waitDialog(dlg);
    await page.eval((l) => { const x = [...document.querySelectorAll('.dlg-overlay label')].find((e) => e.textContent === l).nextElementSibling; x.value = 'silinx'; x.dispatchEvent(new Event('change')); }, tool);
    await page.dialogButton(ok); await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project.synthTool === 'silinx', [], { what: 'the Silinx toolchain' });
  }, { changes: false, lines: ['Device set to xc7a35t-1-cpg236 (board basys3).'] });
  let r;
  const XADC = 'u_adc_adc (XADC): the XADC is implemented by Vivado only: the Silinx toolchain has no XADC site (the 7-series bit database has none)', FAILED = 'Process failed: Silinx toolchain failed in step \'par\': see the messages above.';
  await s.act('Implement Top Module: no XADC in the Silinx toolchain', {}, async () => { r = await implement(page); }, {
    // (why it failed in the interface's language in the Errors tab too, #9493)
    lines: null, errors: [`ERROR:Silinx - ${XADC}`, `ERROR:Silinx - ${(await s.trs([FAILED]))[0]}`],
    expect: async () => {
      same(r.states, ['ok', 'ok', null, 'err', 'err', null], 'the processes');
      // (its last line in English in Portuguese too, or translated: #9493)
      const [failed] = await s.trs([FAILED]);
      await holds(s, r.lines.map((l) => (l === FAILED ? failed : l)), ['BUFGCTRL: 1', 'Number of bonded IOBs: 24 out of 106 23%', 'Netlist of <mon> read; constraints: mon.xdc, 24 pin location(s), 1 PERIOD constraint(s).', `ERROR:Silinx - ${XADC}`, FAILED]);
    },
  });
}, { timeout: 300000 });

uiTest('usability: the hardware wizards: a register map on SPI in a Basys2, simulated and implemented to its bitstream (#5333)', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabRegs', board: 'basys2', top: 'lamps', constraints: 'basys2/constraints/lamps.ucf', files: { 'basys2/src/lamps.vhd': LAMPS, 'basys2/sim/tb_lamps.vhd': TB_LAMPS, 'basys2/constraints/lamps.ucf': LAMPS_UCF } });
  const s = new BenchSession(page, env, { file: FILE, title: 'the hardware wizards: a register map on SPI' });
  await s.start();
  const f = flowActions(page, s.a);
  const DEV = '  Basys2 [VHDL-93] (xc3s250e-4-cp132)';
  await s.act('Open Project…', { name: 'UsabRegs' }, () => s.a.open('UsabRegs'), {
    want: { name: 'UsabRegs', top: 'lamps', rows: ['UsabRegs [Circuit*]', DEV, '    ▲lamps [VHDL-93*]', '      u_regs : lamp_regs (missing)'] }, lines: ['Project "UsabRegs" opened (xc3s250e-4-cp132).'],
  });
  await s.act('Add Source…: Register Map', {}, () => registerMap(page, 'lamp_regs'), {
    want: { active: 'regs:basys2/src/lamp_regs.regs.json', rows: ['UsabRegs [Circuit*]', DEV, '    ▲lamps [VHDL-93*]', '      u_regs : lamp_regs [Registers*] [VHDL-93]'] },
    lines: ['basys2/src/lamp_regs.vhd generated from basys2/src/lamp_regs.regs.json (every source has its HDL)', 'Created Register Map \'basys2/src/lamp_regs.regs.json\'.'],
  });
  const keys = (o) => regsAre(page, 'spi', { name: 'keys', addr: 1, width: 8, ...o });
  await s.act('+ Register', {}, () => page.click(`${ED} .regs-add`), regsAre(page, 'spi', { name: 'reg1', addr: 1, width: 8, access: 'rw', reset: 0 }));
  await s.act('Its name: keys', {}, () => page.fill(`${ED} .regs-row[data-name="reg1"] .regs-name`, 'keys'), keys({ access: 'rw', reset: 0 }));
  await s.act('Its access: read only', {}, () => page.fill(`${ED} .regs-row[data-name="keys"] .regs-access`, 'ro'), keys({ access: 'ro' }));
  await s.act('Simulate Behavioral Model', {}, () => simulate(page, f, 'tb_lamps'), { want: { active: 'isim:tb_lamps' }, 
    // (0x5A written in ctrl, then the switches read: 195 is their 0xC3)
    lines: [...SIMULATED('tb_lamps', '19 signals, 6 processes', ['basys2/src/lamps.vhd', 'basys2/sim/tb_lamps.vhd', 'basys2/src/lamp_regs.vhd']),
      'Coverage of tb_lamps: statements 18/30 (60%), branches 9/18 (50%), toggles 5/42 (11%)', 'SSim> run all', 'at 14.2 us: Note: keys read: 195 (tb_lamps.vhd:26)',
      'at 14.2 us: Note: TEST PASSED (tb_lamps.vhd:29)', 'Simulation stopped: no more events scheduled (time 14.2 us)'],
  });
  let r;
  await s.act('Implement Top Module', {}, async () => { r = await implement(page); }, { changes: false, lines: null, expect: async () => {
    same(r.states, ['ok', 'ok', 'ok', 'ok', 'ok', 'ok'], 'the processes');
    await holds(s, r.lines, ['Started : "Generate Programming File".', 'Netlist of <lamps> read; constraints: lamps.ucf, 21 pin location(s), 0 PERIOD constraint(s).', 'Number of bonded IOBs: 21 out of 92 23%',
      'All signals are completely routed.', '=== SILINX DONE ===', 'Process "Generate Programming File" completed successfully']);
  } });
}, { timeout: 300000 });

uiTest('usability: the logic analyzer\'s settings: blinky-fpga\'s direction and count, a trigger', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabIla', template: 'blinky-fpga', board: 'basys2' });
  const s = new BenchSession(page, env, { file: FILE, title: 'the logic analyzer\'s settings' });
  await s.start();
  const D = '.dlg.capture-dialog';
  await s.act('Open Project…', {}, () => s.a.open('UsabIla'), { want: { name: 'UsabIla', top: 'top' }, lines: ['Project "UsabIla" opened (xc3s250e-4-cp132).'] });
  const seen = [];
  const state = () => page.eval((d) => { const x = document.querySelector(d); return [x.querySelector('.capture-cost').textContent, x.querySelector('.capture-problems').textContent, !x.querySelector('.dlg-buttons .btn.primary').disabled]; }, D);
  await s.act('Logic Analyzer Settings', {}, async () => {
    const [l] = await tr(page, ['Logic Analyzer Settings']);
    await page.treeRow('#procs', l, { dbl: true });
    await page.waitFor((d) => document.querySelector(d), [D], { what: 'the settings' });
    await page.eval((d) => { const l = document.querySelector(`${d} .capture-probes`); for (const o of l.options) o.selected = ['u_knight.count', 'u_knight.dir'].includes(o.value); l.dispatchEvent(new Event('change')); }, D);
    await page.fill(`${D} .capture-depth`, '16');
    await page.fill(`${D} .capture-pre`, '20');
    seen.push(await state());
    await page.fill(`${D} .capture-pre`, '2');
    seen.push(await state());
    // (its trigger: the direction rising)
    const [cond] = await tr(page, ['Add a condition']);
    await page.click(`${D} button`, { text: cond });
    await page.eval((d) => { const [a, o] = [...document.querySelectorAll(`${d} .capture-cond`)].pop().querySelectorAll('select'); a.value = 'u_knight.dir'; o.value = 'rise'; o.dispatchEvent(new Event('input')); }, D);
    await page.click(`${D} .dlg-buttons .btn.primary`);
    await page.waitFor((d) => !document.querySelector(d), [D], { what: 'saved' });
  }, {
    changes: false, lines: ['Logic analyzer: u_knight.dir, u_knight.count; 16 samples on clk. Implement the design and program the board to capture them.'],
    expect: async () => {
      const [cost, wrong] = await s.trs(['9 bits × 16 samples: no block RAM (distributed RAM)', 'The samples before the trigger are a whole number from 0 to 15.']);
      same(seen, [['', wrong, false], [cost, '', true]], 'the cost, the problem, Save');
      same(JSON.parse(await readWs(env, 'UsabIla', 'silinx.json')).capture, { probes: ['u_knight.dir', 'u_knight.count'], clock: 'clk', depth: 16, pre: 2, trigger: { combine: 'and', conditions: [{ probe: 'u_knight.dir', op: 'rise' }] } }, 'the settings saved');
    },
  });
}, { timeout: 200000 });
