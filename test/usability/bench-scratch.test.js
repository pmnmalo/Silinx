// Usability (#5333): a bench of two devices made from nothing, as a person makes it (docs/user/en/bench-devices.md): New
// Project ▸ Multi-device, a Basys2 and a Nexys2 placed from the Parts panel, each one's VHDL and constraints imported by its
// row's [Add Source] and its module set as its top, a cable drawn with the Cable tool between boards that have no interface
// yet (+ UART on each), Check Bench refusing it (a UART with no port), its ports typed in each board's Properties, Check
// Bench passed, then Try it: the Basys2's BTN0 clicked, the count it sends read on both boards' LEDs. After every step the
// project's state (lib/bench-project.js), the Errors and Warnings tabs and the console's lines exactly. In Portuguese too
// (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest } from '../ui/harness.js';
import { importFiles } from '../ui/new-source-helpers.js';
import { boardArtOf } from '../ui/try-device.js';
import { BenchSession } from './lib/bench-project.js';
import { benchRunActions } from './lib/bench-actions.js';
import { emuActions } from './lib/emu-actions.js';
import { CED } from './lib/circ-actions.js';
import { tr } from './lib/hdl-actions.js';
import { SLOW } from './lib/mcu-actions.js';
import { NOT_SIMULATED } from './lib/not-simulated.js';
import { same } from './lib/project-session.js';

const FILE = 'test/usability/bench-scratch.test.js';
let env, dir;
before(async () => { env = await setupUi(); dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'silinx-scratch-')); });
after(async () => { await env?.teardown?.(); if (dir) await fsp.rm(dir, { recursive: true, force: true }); });
const E = () => env;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// the Basys2's: each press of BTN0 (looked at every ms) counted, the count on its LEDs and sent, 9600 baud 8N1
const BEACON = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity beacon is port (clk, btn : in std_logic; tx : out std_logic; led : out std_logic_vector(7 downto 0)); end beacon;
architecture rtl of beacon is
  signal tick : integer range 0 to 49999 := 0;
  signal now, was : std_logic := '0';
  signal n : unsigned(7 downto 0) := (others => '0');
  signal frame : std_logic_vector(9 downto 0) := (others => '1');
  signal baud : integer range 0 to 5207 := 0;
  signal left : integer range 0 to 10 := 0;
begin
  process (clk) begin
    if rising_edge(clk) then
      if tick = 49999 then tick <= 0; now <= btn; was <= now; else tick <= tick + 1; end if;
      if tick = 0 and now = '1' and was = '0' and left = 0 then
        n <= n + 1; frame <= '1' & std_logic_vector(n + 1) & '0'; left <= 10; baud <= 0;
      elsif left /= 0 then
        if baud = 5207 then baud <= 0; left <= left - 1; frame <= '1' & frame(9 downto 1); else baud <= baud + 1; end if;
      end if;
    end if;
  end process;
  tx <= frame(0);
  led <= std_logic_vector(n);
end rtl;
`;
// the Nexys2's: the last byte received on its LEDs
const METER = `library ieee; use ieee.std_logic_1164.all;
entity meter is port (clk, rx : in std_logic; led : out std_logic_vector(7 downto 0)); end meter;
architecture rtl of meter is
  signal sync : std_logic_vector(1 downto 0) := "11";
  signal baud : integer range 0 to 5207 := 0;
  signal left : integer range 0 to 10 := 0;
  signal byte, shown : std_logic_vector(7 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      sync <= sync(0) & rx;
      if left = 0 then
        if sync(1) = '0' then left <= 10; baud <= 2604; end if;
      elsif baud /= 0 then baud <= baud - 1;
      else
        baud <= 5207; left <= left - 1;
        if left = 1 then shown <= byte; elsif left < 10 then byte <= sync(1) & byte(7 downto 1); end if;
      end if;
    end if;
  end process;
  led <= shown;
end rtl;
`;
const ucf = (pins, leds) => [...pins, ...leds.map((l, k) => `led<${k}> ${l}`)].map((x) => { const [n, l] = x.split(' '); return `NET "${n}" LOC = "${l}" ;\n`; }).join('');
const SOURCES = {
  'beacon.vhd': BEACON, 'beacon.ucf': ucf(['clk B8', 'btn G12', 'tx A3'], ['M5', 'M11', 'P7', 'P6', 'N5', 'N4', 'P4', 'G1']),
  'meter.vhd': METER, 'meter.ucf': ucf(['clk B8', 'rx L17'], ['J14', 'J15', 'K15', 'K14', 'E17', 'P15', 'F4', 'R4']),
};

// (Try it's lines: each board's Check Syntax, then its run's, what the run leaves out among them; the Nexys2's JA, which
// the cable runs through, emulated: #10218)
const CHECKED = (top, n) => ['Started : "Check Syntax".', ...['basys2/src/beacon.vhd', 'fpga/src/meter.vhd', 'bench.circ.json'].map((f) => `Parsing VHDL file "${f}" into library work`),
  `Elaborating top module <${top}>: ${n}.`, 'Process "Check Syntax" completed successfully'];
const ENGINE = (node) => `Try it: bench: ${node}: the design is compiled (its netlist, by Yosys) and runs at up to the board's clock rate; registers without an initial value start at 0, as on the FPGA; the event-driven engine shows X values and the design's messages.`;
const TRIED = [...CHECKED('beacon', '11 signals, 3 processes'), ...CHECKED('meter', '8 signals, 2 processes'), 'Try it: bench: compiling…',
  NOT_SIMULATED.compiled('basys2', 'fpga'), 'Try it: bench: basys2: Clock clk: 50 MHz on the board',
  'Try it: bench: fpga: Clock clk: 50 MHz on the board', 'Try it: bench: basys2, fpga ready, 2 board(s).', ENGINE('basys2'), ENGINE('fpga'),
  'Try it: bench: basys2: the serial terminal: TX: tx (pin A3) · RX: not connected in the UCF.'];

uiTest('usability: bench: a Basys2 and a Nexys2 from an empty Multi-device project to Try it: sources imported, a cable with new UARTs, Check Bench wrong then right (#5333)', E, async (page) => {
  await page.setViewport(1680, 1050);
  for (const [f, text] of Object.entries(SOURCES)) await fsp.writeFile(path.join(dir, f), text);
  const s = new BenchSession(page, env, { file: FILE, title: 'bench: from scratch' });
  const b = benchRunActions(page, s.a), P = 'UsabScratch', B = 'bench.circ.json';
  const ALONE = [`WARNING:Circuit - "${B}": basys2 (Digilent Basys2) joins nothing`, `WARNING:Circuit - "${B}": fpga (Digilent Nexys2) joins nothing`];
  // (Check Bench's, of a cable's UARTs with no port yet: in the Errors tab until it runs again, #9260)
  const NO_PORT = ['basys2', 'fpga'].map((d) => `${d}.uart1: a UART with no tx nor rx port`), LISTED = NO_PORT.map((m) => `ERROR:Bench - "${B}": ${m}`);
  /** The device `label`'s [Add Source] ▸ Import Files: `files` picked, Finish. */
  const importTo = async (label, files) => {
    const [dialog, finish] = await tr(page, ['Add Source', 'Finish']);
    await page.leftTab('design');
    const open = async () => {
      const k = await page.waitFor((l) => { const i = [...document.querySelectorAll('#hier .row')].findIndex((r) => r.querySelector('.lbl')?.textContent.trim() === l); return i >= 0 ? i + 1 : 0; }, [label], { what: `${label}'s row` });
      const key = await page.eval((i) => document.querySelectorAll('#hier .row')[i].dataset.key, k - 1);
      await page.click(`#hier .row[data-key="${key}"] .row-tag[data-tag=add]`);
    };
    await importFiles(page, files.map((f) => path.join(dir, f)), { open, dialog, finish });
    await page.waitNoDialog();
  };
  /** The board `part` clicked on the bench, its UART's `field` (tx, rx) typed in its Properties. */
  const port = async (part, field, value) => {
    await s.a.circ.selectPart(part);
    const sel = `${CED} .circ-selection .circ-iface-in[data-iface="uart1"][data-field="${field}"]`;
    await page.waitForSelector(sel);
    await page.fill(sel, value);
    await page.waitFor((p, f, v) => window.Silinx.active.circuitEditor.getModel().parts.find((x) => x.id === p).interfaces?.[0]?.[f] === v, [part, field, value], { what: `${part}'s ${field}` });
  };
  await s.start();
  await s.act('New Project: Multi-device', { name: P }, () => s.a.newProject({ start: 'multi', name: P }), {
    want: { rows: [`${P} [Circuit*]`], tree: [B], devices: [], cables: [], active: `circ:${B}` }, lines: [`Project "${P}" opened (no device on its bench).`],
  });
  await s.act('Parts ▸ Boards: Basys2', { at: [5, 5] }, () => s.a.placeBoard('fpga-basys2', 5, 5, 'basys2', { lone: true }), {
    want: { rows: [`${P} [Circuit*]`, '  Basys2 [VHDL-93] (xc3s250e-4-cp132)'], devices: ['basys2:fpga-basys2'] },
    lines: [`${B}: basys2: on the bench, its Digilent Basys2 (F1, labelled basys2)`, `${P}: on its bench now: Digilent Basys2 (basys2).`,
      'its folder basys2/, its constraints file basys2/constraints/top.ucf; no top module yet: the bench\'s own modules stay where they are (a module\'s Move to moves one into it)'],
  });
  await s.act('Parts ▸ Boards: Nexys2', { at: [70, 5] }, async () => {
    // (the lone Basys2 fills the view: Zoom Out, for the room beside it)
    for (let k = 0; k < 4; k++) await page.click(`${CED} [data-act=zout]`);
    await s.a.placeBoard('fpga-nexys2', 70, 5, 'fpga');
  }, {
    want: { rows: [`${P} [Circuit*]`, '  basys2 [VHDL-93] (Digilent Basys2)', '  fpga [VHDL-93] (Digilent Nexys2)'], devices: ['basys2:fpga-basys2', 'fpga:fpga-nexys2'] },
    lines: [`${B}: fpga: on the bench, its Digilent Nexys2 (F2, labelled fpga)`, `${P}: on its bench now: Digilent Basys2 (basys2), Digilent Nexys2 (fpga).`], warnings: ALONE,
  });
  await s.act('basys2: [Add Source] ▸ Import Files', { files: ['beacon.vhd', 'beacon.ucf'] }, () => importTo('basys2', ['beacon.vhd', 'beacon.ucf']), {
    // (a device's sources in its folder's src/, #11291, its constraints in its constraints/)
    want: { tree: ['basys2/constraints/beacon.ucf', 'basys2/src/beacon.vhd', B] }, lines: ['Added 2 source file(s).'], warnings: ALONE,
  });
  await s.act('beacon: Set as Top Module', {}, () => s.a.setTop('beacon'), { lines: ["Set as Top Module: 'beacon' is now basys2's top module (the bench stays the project's top)."], warnings: ALONE });
  await s.act('fpga: [Add Source] ▸ Import Files', { files: ['meter.vhd', 'meter.ucf'] }, () => importTo('fpga', ['meter.vhd', 'meter.ucf']), {
    want: { tree: ['basys2/constraints/beacon.ucf', 'basys2/src/beacon.vhd', B, 'fpga/constraints/meter.ucf', 'fpga/src/meter.vhd'] }, lines: ['Added 2 source file(s).'], warnings: ALONE });
  await s.act('meter: Set as Top Module', {}, () => s.a.setTop('meter'), { lines: ["Set as Top Module: 'meter' is now fpga's top module (the bench stays the project's top)."], warnings: ALONE });

  let menus, said;
  await s.act('Cable: basys2 + UART, fpga + UART', {}, async () => { await b.openBench(); menus = await b.drawCable('F1', '+ UART', 'F2', '+ UART'); }, {
    want: { cables: ['basys2.uart1-fpga.uart1'], active: `circ:${B}` },
    lines: [`${B}: basys2.uart1: a UART interface added to basys2, for the cable`, `${B}: Cable: from basys2.uart1; now click the other board`, `${B}: fpga.uart1: a UART interface added to fpga, for the cable`],
    // (the second board offers what the cable's other end takes only)
    expect: () => same(menus, [['+ UART', '+ GPIO', '+ SPI', '+ I²C'], ['+ UART']], 'the menus'),
  });
  await s.act('Check Bench: no port yet', {}, async () => { said = await b.checkBench(P); }, { lines: null, errors: LISTED,
    expect: async () => same(said, await s.trs([`Started : "Check Bench" of ${B}.`, ...NO_PORT.map((m) => `ERROR: ${m}`), 'Process "Check Bench" failed']), 'Check Bench\'s lines') });
  await s.act("basys2's Properties: uart1's TX port tx", {}, () => port('F1', 'tx', 'tx'), { changes: false, errors: LISTED });
  await s.act("fpga's Properties: uart1's RX port rx", {}, () => port('F2', 'rx', 'rx'), { changes: false, errors: LISTED });
  await s.act('Check Bench', {}, async () => { said = await b.checkBench(P); }, { lines: null, expect: async () => same(said, await s.trs([`Started : "Check Bench" of ${B}.`, 'Process "Check Bench" completed successfully']), 'Check Bench\'s lines') });

  s.quiet = [SLOW];   // (two boards run at once: this computer's speed)
  let tx, rx;
  // (both boards' LEDs once they show `want`, within 15 s, else what they last showed)
  const leds = async (want) => {
    let got;
    for (const t0 = Date.now(); Date.now() - t0 < 15000; await sleep(100)) if (JSON.stringify(got = [await tx.leds(), await rx.leds()]) === JSON.stringify([want, want])) break;
    return got;
  };
  const show = (want) => async () => same(await leds(want), [want, want], 'the LEDs of basys2 and of fpga');
  await s.act('Try it', {}, async () => {
    await b.tryBench(P);
    tx = emuActions(page, await boardArtOf(page, 'basys2')); rx = emuActions(page, await boardArtOf(page, 'fpga'));
  }, { changes: false, want: { active: `circ:${B}` }, lines: TRIED, ignore: [SLOW], expect: show('00000000') });
  for (const n of [1, 2, 3]) await s.act('Click BTN0 on basys2', { press: n }, async () => { await tx.button(0); await leds(n.toString(2).padStart(8, '0')); }, { changes: false, ignore: [SLOW], expect: show(n.toString(2).padStart(8, '0')) });
  await s.act('Try it ✕', {}, () => b.stopTry(), { changes: false, ignore: [SLOW] });
}, { timeout: 300000 });
