// The MCP's try_it says every peripheral of an FPGA's board (#8051, phase 2: docs/SYSTEMS.md, Emulation), as Try it shows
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
});
