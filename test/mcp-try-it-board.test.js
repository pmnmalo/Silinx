// The MCP's try_it says every peripheral of an FPGA's board (#8051, phase 2: docs/SPECIFICATION.md, Emulation), as Try it shows
// them: the LCD's rows (a design of the Spartan-3E Starter Kit's: HI once SW0 is on), the bytes its serial port sent
// (uart-fpga's message, BTN0 pressed), its VGA monitor (vga-fpga's: its timing, its colours, its frame's checksum, the frame
// as a PNG in the exchange folder by vga_image); the warnings (none); vga_image's refusals: a file there already, no frame
// drawn, a path outside the exchange folder; set_process_properties' try_nodes (emulate_nodes before, no alias).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp, call;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-try-it-board-');
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
  fs.mkdirSync(process.env.SILINX_MCP_FOLDER);
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
});
after(() => { delete process.env.SILINX_MCP_FOLDER; fs.rmSync(tmp, { recursive: true, force: true }); });

const ok = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
const err = async (args) => { const r = await call('try_it', args); assert.equal(r.isError, true, r.content[0].text); return r.content[0].text; };
const boardLine = (text, id) => text.split('\n').find((l) => l.startsWith(`${id}'s board:`));

// (test/system-board.test.js's: the LCD shows HI once SW0 is on)
const S3E = `library ieee; use ieee.std_logic_1164.all;
entity s3e is
  port (clk : in std_logic; sw : in std_logic_vector(0 downto 0);
        lcd_e, lcd_rs, lcd_rw : out std_logic; lcd_d : out std_logic_vector(3 downto 0));
end s3e;
architecture rtl of s3e is
  type rom_t is array (0 to 6) of std_logic_vector(4 downto 0);
  constant ROM : rom_t := ("00010", "00000", "01100", "10100", "11000", "10100", "11001");
  signal step : integer range 0 to 7 := 0;
  signal ph : integer range 0 to 2 := 0;
begin
  process (clk) begin
    if rising_edge(clk) then
      if sw(0) = '1' and step < 7 then
        if ph = 2 then ph <= 0; step <= step + 1; else ph <= ph + 1; end if;
      end if;
    end if;
  end process;
  lcd_rw <= '0';
  lcd_e  <= '1' when ph = 1 and step < 7 else '0';
  lcd_rs <= ROM(step)(4) when step < 7 else '0';
  lcd_d  <= ROM(step)(3 downto 0) when step < 7 else "0000";
end rtl;
`;
const S3E_UCF = `NET "clk" LOC = "C9"; NET "sw<0>" LOC = "L13";
NET "lcd_e" LOC = "M18"; NET "lcd_rs" LOC = "L18"; NET "lcd_rw" LOC = "L17";
NET "lcd_d<0>" LOC = "R15"; NET "lcd_d<1>" LOC = "R16"; NET "lcd_d<2>" LOC = "P17"; NET "lcd_d<3>" LOC = "M15";
`;

test('#8051 try_it: an FPGA\'s LCD (the Spartan-3E Starter Kit\'s), off before SW0 and HI after', async () => {
  assert.equal((await call('new_project', { name: 'lc', board: 's3e-starter' })).isError, false);
  for (const [f, text] of [['s3e_starter/src/s3e.vhd', S3E], ['s3e_starter/constraints/top.ucf', S3E_UCF]]) assert.equal((await call('write_file', { project: 'lc', path: f, text })).isError, false, f);
  assert.equal((await call('set_top', { project: 'lc', top: 's3e' })).isError, false);
  const off = await ok({ project: 'lc', device: 's3e_starter', time_ns: 1e6 });
  assert.equal(off.data.boards.s3e_starter.lcd, null);
  assert.match(boardLine(off.text, 's3e_starter'), /; LCD off\.$/);
  const on = await ok({ project: 'lc', device: 's3e_starter', time_ns: 2e6, controls: [{ node: 's3e_starter', control: 'sw0', on: true, at_ns: 5e5 }] });
  assert.deepEqual(on.data.boards.s3e_starter.lcd, [`HI${' '.repeat(14)}`, ' '.repeat(16)]);
  assert.match(boardLine(on.text, 's3e_starter'), /; LCD "HI" \/ ""\.$/);
  assert.deepEqual([on.data.warnings, on.data.errors], [[], []]);
  assert.equal(on.data.boards.s3e_starter.serial, undefined);   // (no serial port in its constraints)
});

test('#8051 try_it: an FPGA\'s serial port (uart-fpga\'s message, BTN0 pressed), the bytes of the whole run', async () => {
  assert.equal((await call('new_project_from_example', { example: 'uart-fpga', name: 'ua' })).isError, false);
  const r = await ok({ project: 'ua', device: 'basys2', time_ns: 60e6, controls: [{ node: 'basys2', control: 'btn0', on: true, at_ns: 1e6 }, { node: 'basys2', control: 'btn0', on: false, at_ns: 30e6 }] });
  const s = r.data.boards.basys2;
  assert.equal(s.serial.map((b) => String.fromCharCode(b.byte)).join(''), 'Hello from Silinx!\r\n');
  assert.ok(s.serial.every((b) => !b.error));
  assert.match(boardLine(r.text, 'basys2'), /; serial "Hello from Silinx!\\r\\n"\.$/);
  assert.equal(s.vga, undefined);
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
  // (no frame to write)
  assert.equal(await err({ project: 'ua', device: 'basys2', time_ns: 1e6, vga_image: 'none.png' }), 'try_it: vga_image: no FPGA board drew a VGA frame');
});

test('#8051 try_it: an FPGA\'s VGA monitor (vga-fpga\'s): its timing, colours and checksum; its frame written by vga_image', async () => {
  assert.equal((await call('new_project_from_example', { example: 'vga-fpga', name: 'vg' })).isError, false);
  const r = await ok({ project: 'vg', device: 'basys2', time_ns: 40e6, vga_image: 'frame.png' });
  const v = r.data.boards.basys2.vga;
  assert.equal(v.signal, true);
  assert.deepEqual(v.warnings, []);
  assert.match(v.summary, /^59\.\d\d Hz · line 3\d\.\d\d µs · 52[45] lines$/);
  assert.ok(v.colours > 1, `${v.colours} colours`);
  assert.match(v.checksum, /^[0-9a-f]{8}$/);
  const file = path.join(process.env.SILINX_MCP_FOLDER, 'frame.png');
  assert.equal(v.image, '<exchange folder>/frame.png');   // (the folder named as such, #3418)
  const png = fs.readFileSync(file);
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [640, 480]);
  assert.ok(boardLine(r.text, 'basys2').includes(`; VGA ${v.summary}, ${v.colours} colours, frame ${v.checksum} (`));
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
  // (the same frame again: its checksum the same; a file there already never replaced; a path outside the folder)
  const again = await ok({ project: 'vg', device: 'basys2', time_ns: 40e6 });
  assert.equal(again.data.boards.basys2.vga.checksum, v.checksum);
  assert.equal(again.data.boards.basys2.vga.image, undefined);
  assert.match(await err({ project: 'vg', device: 'basys2', time_ns: 40e6, vga_image: 'frame.png' }), /^try_it: vga_image: '<exchange folder>\/frame\.png' exists: a frame does not replace a file \(give another path\)$/);
  assert.match(await err({ project: 'vg', device: 'basys2', time_ns: 1e6, vga_image: '../out.png' }), /^try_it: vga_image: '\.\.\/out\.png' is outside the exchange folder/);
});

test('#8051 set_process_properties: try_nodes, emulate_nodes no more', async () => {
  const t = (await import('../server/mcp-settings.js')).SETTINGS_TOOLS?.find((x) => x.name === 'set_process_properties');
  if (t) assert.ok('try_nodes' in t.inputSchema.properties && !('emulate_nodes' in t.inputSchema.properties));
  assert.equal((await call('new_project_from_example', { example: 'uart-avr', name: 'un' })).isError, false);
  const r = await call('set_process_properties', { project: 'un', emulate_nodes: ['fpga'] });
  assert.equal(r.isError, true);
});

// an FPGA's engine chosen (#8051 phase 3b, as its side panel chooses it): a blinker counting HALF = 25 000 000 cycles (half
// a second at 50 MHz) on the event-driven engine, its timing generic divided by 10 000 (said: HALF → 2 500), its LED
// blinking within 1 ms; on the compiled engine, not divided: its LED still off; an engine of no FPGA of the run refused
const BLINK = `library ieee; use ieee.std_logic_1164.all;
entity blink is
  generic (HALF : integer := 25000000);
  port (clk : in std_logic; led : out std_logic_vector(0 downto 0));
end blink;
architecture rtl of blink is
  signal n : integer range 0 to HALF - 1 := 0;
  signal q : std_logic := '0';
begin
  process (clk) begin
    if rising_edge(clk) then
      if n = HALF - 1 then n <= 0; q <= not q; else n <= n + 1; end if;
    end if;
  end process;
  led(0) <= q;
end rtl;
`;
const BLINK_UCF = 'NET "clk" LOC = "B8";\nNET "led<0>" LOC = "M5";\n';

test('#8051 try_it engines: an FPGA on the event-driven engine, its timing generics divided; an engine of no FPGA refused', async () => {
  assert.equal((await call('new_project', { name: 'bl', board: 'basys2' })).isError, false);
  for (const [f, text] of [['basys2/src/blink.vhd', BLINK], ['basys2/constraints/top.ucf', BLINK_UCF]]) assert.equal((await call('write_file', { project: 'bl', path: f, text })).isError, false, f);
  assert.equal((await call('set_top', { project: 'bl', top: 'blink' })).isError, false);
  const ev = await ok({ project: 'bl', device: 'basys2', time_ns: 1e6, engines: { basys2: 'event' } });
  assert.equal(ev.text.split('\n')[0], 'Try it: basys2: basys2: its timing generics divided by 10,000 (half), so that its counters advance at Try it\'s speed; the design is not changed.');
  assert.deepEqual([ev.data.boards.basys2.leds, ev.data.warnings], [[0.5], []], 'blinking every 2 500 cycles: lit half the time');
  const co = await ok({ project: 'bl', device: 'basys2', time_ns: 1e6 });
  assert.deepEqual([co.text.split('\n')[0], co.data.boards.basys2.leds, co.data.warnings], ['Try it: basys2: 1 ms simulated.', [0], []], 'compiled, not divided: still off');
  assert.equal(await err({ project: 'bl', device: 'basys2', time_ns: 1e6, engines: { nexys2: 'event' } }), "try_it: engines: 'nexys2' is not an FPGA of the run (basys2)");
  // (#9166: the device by its part's id on the bench, F1, as by its label: the same run; another id refused, the labels named)
  const byId = await ok({ project: 'bl', device: 'F1', time_ns: 1e6 });
  assert.deepEqual([byId.text.split('\n')[0], byId.data.boards.basys2.leds], ['Try it: basys2: 1 ms simulated.', [0]]);
  assert.equal(await err({ project: 'bl', device: 'F9', time_ns: 1e6 }), "try_it: device: no device 'F9' in the project 'bl' (basys2)");
});

// (#8051 phase 3c) an FPGA board's rotary encoder, serial port's RX and power switch by try_it's controls: on the Starter
// Kit, a design counting ROT_A's rising edges (LD3..LD0) and RX's falling edges (LD7..LD4)
const IO = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity io is port (clk, rot_a, rot_b, rx : in std_logic; led : out std_logic_vector(7 downto 0)); end;
architecture rtl of io is
  signal a0, r0 : std_logic := '1';
  signal na, nr : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      a0 <= rot_a; r0 <= rx;
      if a0 = '0' and rot_a = '1' then na <= na + 1; end if;
      if r0 = '1' and rx = '0' then nr <= nr + 1; end if;
    end if;
  end process;
  led <= std_logic_vector(nr & na);
end;`;
const IO_UCF = 'NET "clk" LOC = "C9";\nNET "rot_a" LOC = "K18";\nNET "rot_b" LOC = "G18";\nNET "rx" LOC = "R7";\n'
  + ['F12', 'E12', 'E11', 'F11', 'C11', 'D11', 'E9', 'F9'].map((p, k) => `NET "led<${k}>" LOC = "${p}";\n`).join('');
const counted = (leds) => { const v = leds.reduce((n, x, k) => n | (x > 0.5 ? 1 << k : 0), 0); return [v & 15, v >> 4]; };

test('#8051 phase 3c try_it controls: an FPGA board\'s rotary encoder (rot), a line on its RX (rx), its power switch; refusals', async () => {
  assert.equal((await call('new_project', { name: 'io', board: 's3e-starter' })).isError, false);
  for (const [f, text] of [['s3e_starter/src/io.vhd', IO], ['s3e_starter/constraints/top.ucf', IO_UCF]]) assert.equal((await call('write_file', { project: 'io', path: f, text })).isError, false, f);
  assert.equal((await call('set_top', { project: 'io', top: 'io' })).isError, false);
  const d = 's3e_starter';
  // two detents clockwise, then one back (queued after them): three rising edges of ROT_A; the line "A" at 115200 baud
  // with its CR: as many falling edges of RX as its frames have (counted from their bits: 'A' 0x41 and CR 0x0D, 8N1)
  const falls = [0x41, 0x0d].reduce((n, byte) => { let lv = 1, f = 0; for (const bit of [0, ...Array.from({ length: 8 }, (_, k) => (byte >> k) & 1), 1]) { if (lv && !bit) f++; lv = bit; } return n + f; }, 0);
  const r = await ok({ project: 'io', device: d, time_ns: 12e6, controls: [{ node: d, control: 'rot', value: 2, at_ns: 1e5 }, { node: d, control: 'rot', value: -1, at_ns: 1e5 }, { node: d, control: 'rx', value: 'A', baud: 115200, at_ns: 1e6 }] });
  assert.deepEqual(counted(r.data.boards[d].leds), [3, falls]);
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
  // (its clock and what a run does not show, as the bench's Try it says it, #8496: core/fpga-note.js)
  assert.deepEqual(r.data.notes, [`${d}: Clock clk: 50 MHz on the board`]);   // (its RX its serial terminal's)
  // the power switch off: the board dark; off and on again: its design started again, a detent after it counted from 0
  const off = await ok({ project: 'io', device: d, time_ns: 12e6, controls: [{ node: d, control: 'rot', value: 1, at_ns: 1e5 }, { node: d, control: 'power', on: false, at_ns: 5e5 }] });
  assert.deepEqual([off.data.boards[d].off, off.data.boards[d].leds], [true, []]);
  assert.equal(boardLine(off.text, d), `${d}'s board: power off.`);
  const again = await ok({ project: 'io', device: d, time_ns: 12e6, controls: [{ node: d, control: 'rot', value: 1, at_ns: 1e5 }, { node: d, control: 'rot', value: 1, at_ns: 2e5 },
    { node: d, control: 'power', on: false, at_ns: 5e5 }, { node: d, control: 'power', on: true, at_ns: 6e5 }, { node: d, control: 'rot', value: 1, at_ns: 7e5 }] });
  assert.deepEqual(counted(again.data.boards[d].leds), [1, 0]);
  // refusals
  assert.equal(await err({ project: 'io', device: d, time_ns: 1e6, controls: [{ node: d, control: 'rot', value: 0 }] }), "try_it: controls[0]: rot's value: its detents, clockwise above 0, from -100 to 100, not 0");
  assert.equal(await err({ project: 'io', device: d, time_ns: 1e6, controls: [{ node: d, control: 'rx', value: 'A', baud: 1234 }] }), `try_it: controls[0]: rx's baud: ${(await import('../core/uart.js')).BAUDS.join(', ')}`);
  assert.equal(await err({ project: 'io', device: d, time_ns: 1e6, controls: [{ node: d, control: 'rx', value: 7 }] }), "try_it: controls[0]: rx's value: the line sent (a CR after it)");
});

// (#8051 phase 3c) the modules on a board's headers (core/emulate-headers.js, #5641) on try_it's board: stopwatch-fpga on the
// Arty S7, which has no display: its display a module on its Pmods, its BTN0 (start) and SW0 (reset) where its
// constraints put them; started, its display counts
test('#8051 phase 3c try_it: the modules on a board\'s headers (stopwatch-fpga on the Arty S7: its display on the Pmods)', async () => {
  assert.equal((await call('new_project_from_example', { name: 'sa', example: 'stopwatch-fpga', board: 'arty-s7' })).isError, false);
  const info = (await call('project_info', { project: 'sa' })).structuredContent;
  const d = info.deviceDetails.find((n) => n.board)?.id;
  const still = await ok({ project: 'sa', device: d, time_ns: 2e6 });
  const going = await ok({ project: 'sa', device: d, time_ns: 400e6, controls: [{ node: d, control: 'btn0', on: true, at_ns: 1e6 }, { node: d, control: 'btn0', on: false, at_ns: 60e6 }] });
  const shown = (r) => /; display (.*?)\.?$/.exec(boardLine(r.text, d))?.[1];
  assert.equal(shown(still), ' 000', 'its display on the Pmods, stopped at 0');
  assert.notEqual(shown(going), shown(still), 'started by BTN0 (a module\'s button): counting');
  assert.deepEqual([going.data.warnings, going.data.errors], [[], []]);
});

// (#8051 phase 3d) try_it's Watch (each FPGA's signals' values at the end, as its side panel's) and an XADC's input: a
// Basys 3 design reading VAUX6 (test/xadc-design.mjs: its code's top 8 bits on the LEDs, `code` its register), on the
// on either engine (#9252: the compiled one's model of the XADC, its default: no fallback); the refusals
test('#8051 phase 3d try_it: an FPGA\'s Watch and its XADC\'s input (xadc control); refusals', async () => {
  const { XADC_TOP } = await import('./xadc-design.mjs');
  assert.equal((await call('new_project', { name: 'xw', board: 'basys3' })).isError, false);
  const ucf = 'set_property PACKAGE_PIN W5 [get_ports clk]\n' + ['U16', 'E19', 'U19', 'V19', 'W18', 'U15', 'U14', 'V14'].map((p, k) => `set_property PACKAGE_PIN ${p} [get_ports {led[${k}]}]\n`).join('');
  for (const [f, text] of [['basys3/src/adcled.vhd', XADC_TOP], ['basys3/constraints/top.xdc', ucf]]) assert.equal((await call('write_file', { project: 'xw', path: f, text })).isError, false, f);
  assert.equal((await call('set_top', { project: 'xw', top: 'adcled' })).isError, false);
  const d = 'basys3';
  for (const [engine, value, code] of [['event', 1, '11111111 (FFh)'], ['compiled', 1, '11111111 (FFh)'], ['compiled', 0.5, '10000000 (80h)']]) {
    const r = await ok({ project: 'xw', device: d, time_ns: 2e5, engines: { [d]: engine }, watch: { [d]: ['code', 'eoc'] },
      controls: [{ node: d, control: 'xadc', input: 'vaux6', value, at_ns: 1000 }] });
    assert.deepEqual(r.data.watch, { [d]: { code, eoc: r.data.watch[d].eoc } }, engine);
    assert.match(r.data.watch[d].eoc, /^[01]$/);
    assert.equal(r.text.split('\n').find((l) => l.startsWith(`${d}'s Watch:`)), `${d}'s Watch: code = ${code}; eoc = ${r.data.watch[d].eoc}.`);
    assert.deepEqual([r.data.warnings, r.data.errors], [[], []], engine);
  }
  // refusals: a signal it has not, a node that is no FPGA, an XADC input it has not, a value out of range
  assert.match(await err({ project: 'xw', device: d, time_ns: 1e5, watch: { [d]: ['nope'] } }), /^try_it: watch: basys3's design has no signal 'nope' \(by its name from the top: /);
  assert.equal(await err({ project: 'xw', device: d, time_ns: 1e5, watch: { uno: ['code'] } }), "try_it: watch: 'uno' is not an FPGA of the run (basys3)");
  assert.equal(await err({ project: 'xw', device: d, time_ns: 1e5, controls: [{ node: d, control: 'xadc', input: 'vaux16', value: 0.5 }] }), 'try_it: controls[0]: xadc\'s input: temp, vp or vaux0 to vaux15');
  assert.equal(await err({ project: 'xw', device: d, time_ns: 1e5, controls: [{ node: d, control: 'xadc', input: 'vp', value: 2 }] }), 'try_it: controls[0]: xadc\'s vp: from 0 to 1 V');
  // (with no engine chosen: the compiled one, no fallback, no warning, #9252; its XADC set there too)
  const fb = await ok({ project: 'xw', device: d, time_ns: 1e5, controls: [{ node: d, control: 'xadc', input: 'temp', value: 30 }] });
  assert.deepEqual([fb.data.warnings, fb.data.errors], [[], []]);
});

test('#8051 phase 4 try_it: each FPGA that runs through its Check Syntax first, its errors the tool\'s (a single device\'s, a bench\'s)', async () => {
  // (before: "Cannot read properties of null (reading 'ports')")
  assert.equal((await call('new_project_from_example', { example: 'blinky-fpga', name: 'se' })).isError, false);
  const top = 'basys2/src/top.vhd';
  const text = (await call('read_file', { project: 'se', path: top })).content[0].text;
  assert.equal((await call('write_file', { project: 'se', path: top, text: text.replace(/\bbegin\b/i, '@@@ begin') })).isError, false);
  assert.match(await err({ project: 'se', device: 'basys2', time_ns: 1e5 }), /^try_it: Try it: basys2: top has \d+ error\(s\) \(check_syntax\): basys2\/src\/top\.vhd:\d+ unexpected '@'/);
  assert.match(await err({ project: 'se', bench: true, time_ns: 1e5 }), /^try_it: Try it: bench: top has \d+ error\(s\) \(check_syntax\): basys2\/src\/top\.vhd:\d+ unexpected '@'/);
  // (mended: it runs, no warnings)
  assert.equal((await call('write_file', { project: 'se', path: top, text })).isError, false);
  const r = await ok({ project: 'se', device: 'basys2', time_ns: 1e5 });
  assert.match(r.text, /^Try it: basys2: 0\.1 ms simulated\.$/m);
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
});

test('#10328 try_it: isqrt-fpga on the MachXO3LF Starter Kit, its DIP switch sw_n off until used, then a control', async () => {
  assert.equal((await call('new_project_from_example', { example: 'isqrt-fpga', name: 'mx3', board: 'machxo3-sk' })).isError, false);
  const run = async (controls) => { const r = await ok({ project: 'mx3', device: 'machxo3_sk', time_ns: 9e6, ...(controls ? { controls } : {}) }); return [boardLine(r.text, 'machxo3_sk'), r.data.warnings, r.data.errors]; };
  const shows = (d) => [`machxo3_sk's board: LEDs off; display ${d}.`, [], []];
  // (before: 0306, the root of 15 and its rest, its four positions read as on)
  assert.deepEqual(await run(), shows('0000'));
  const on = (...ks) => ks.map((k) => ({ node: 'machxo3_sk', control: `sw_n${k}`, on: true, at_ns: 1e5 }));
  assert.deepEqual(await run(on(0)), shows('0100'));
  assert.deepEqual(await run(on(0, 1, 2, 3)), shows('0306'));
});

// the bits of one vector clocked in processes of their own (#11148): each lights its LED while it is 0, LD1's alone is written
test('#11148 try_it: registers power up at 0, or at their initial value, on either engine, one bit of their vector written', async () => {
  const leds = (init) => `library ieee; use ieee.std_logic_1164.all;
entity up is port (clk : in std_logic; btn : in std_logic_vector(3 downto 0); led : out std_logic_vector(3 downto 0)); end up;
architecture rtl of up is
  signal q : std_logic_vector(3 downto 0)${init};
begin
  g : for i in 0 to 3 generate
    process (clk) begin if rising_edge(clk) then if btn(i) = '1' then q(i) <= '1'; end if; end if; end process;
  end generate;
  led <= not q;
end rtl;
`;
  const ucf = ['NET "clk" LOC = "B8";', ...['G12', 'C11', 'M4', 'A7'].map((l, i) => `NET "btn<${i}>" LOC = "${l}";`), ...['M5', 'M11', 'P7', 'P6'].map((l, i) => `NET "led<${i}>" LOC = "${l}";`)].join('\n');
  assert.equal((await call('new_project', { name: 'up', board: 'basys2' })).isError, false);
  assert.equal((await call('write_file', { project: 'up', path: 'basys2/constraints/top.ucf', text: ucf })).isError, false);
  for (const [init, before, after] of [['', [1, 1, 1, 1], [1, 0, 1, 1]], [' := "0100"', [1, 1, 0, 1], [1, 0, 0, 1]]]) {
    assert.equal((await call('write_file', { project: 'up', path: 'basys2/src/up.vhd', text: leds(init) })).isError, false);
    assert.equal((await call('set_top', { project: 'up', top: 'up' })).isError, false);
    for (const engine of ['compiled', 'event']) {
      const run = async (controls) => {
        const r = await ok({ project: 'up', device: 'basys2', time_ns: 2e5, engines: { basys2: engine }, controls });
        assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
        return r.data.boards.basys2.leds.slice(0, 4).map(Math.round);   // (the part of the time each is lit)
      };
      assert.deepEqual(await run([]), before, `${engine}${init}: nothing written`);
      assert.deepEqual(await run([{ node: 'basys2', control: 'btn1', on: true, at_ns: 0 }]), after, `${engine}${init}: q(1) written`);
    }
  }
});
