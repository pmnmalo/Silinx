// The MCP server on the Pano Logic G2 (#12105, #2674): list_devices has it with its two revisions; new_project makes a project on
// either; a design on its clock, button and LEDs is checked and simulated, in VHDL and in Verilog, its chip alone on the bench (no
// drawing of the board yet); an example's missing parts said; Implement refused, the Silinx toolchain having neither part.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-panologic-g2-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const call = async (name, args = {}) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
const ok = async (name, args = {}) => {
  const r = await call(name, args);
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
};
const said = (text) => text.split('\n').filter((l) => /WARNING|ERROR/.test(l));
const chips = (name) => JSON.parse(fs.readFileSync(path.join(P.projectDir(name), 'bench.circ.json'), 'utf8')).parts.map((p) => [p.type, p.speed]);

// the light goes on a step at each fourth clock, its button (active low) clearing it
const DESIGN = {
  vhdl: { file: 'blink.vhd', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity blink is
  generic (TOP : positive := 24);
  port (clk, btn : in std_logic; led : out std_logic_vector(2 downto 0));
end blink;
architecture rtl of blink is
  signal n : unsigned(TOP + 2 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if btn = '0' then n <= (others => '0'); else n <= n + 1; end if;
    end if;
  end process;
  led <= std_logic_vector(n(TOP + 2 downto TOP));
end rtl;
`, tb: 'tb_blink.vhd', bench: `library ieee; use ieee.std_logic_1164.all;
entity tb_blink is end tb_blink;
architecture sim of tb_blink is
  signal clk, btn : std_logic := '0';
  signal led : std_logic_vector(2 downto 0);
begin
  uut: entity work.blink generic map (TOP => 2) port map (clk => clk, btn => btn, led => led);
  process
    procedure ticks (n : integer) is begin
      for i in 1 to n loop clk <= '1'; wait for 20 ns; clk <= '0'; wait for 20 ns; end loop;
    end procedure;
  begin
    ticks(2); assert led = "000" report "pressed: not cleared" severity failure;
    btn <= '1'; ticks(4); assert led = "001" report "one step" severity failure;
    ticks(20); assert led = "110" report "six steps" severity failure;
    btn <= '0'; ticks(1); assert led = "000" report "pressed again" severity failure;
    report "blink done";
    wait;
  end process;
end sim;
` },
  verilog: { file: 'blink.v', text: `module blink #(parameter TOP = 24) (input wire clk, input wire btn, output wire [2:0] led);
  reg [TOP + 2:0] n = 0;
  always @(posedge clk) if (!btn) n <= 0; else n <= n + 1'b1;
  assign led = n[TOP + 2:TOP];
endmodule
`, tb: 'tb_blink.v', bench: `\`timescale 1ns / 1ps
module tb_blink;
  reg clk = 0, btn = 0;
  wire [2:0] led;
  blink #(.TOP(2)) uut (.clk(clk), .btn(btn), .led(led));
  task ticks(input integer n); integer i; for (i = 0; i < n; i = i + 1) begin clk = 1; #20; clk = 0; #20; end endtask
  task is(input [2:0] v); if (led !== v) begin $display("ERROR: led %b, not %b", led, v); $fatal; end endtask
  initial begin
    ticks(2); is(3'b000);
    btn = 1; ticks(4); is(3'b001);
    ticks(20); is(3'b110);
    btn = 0; ticks(1); is(3'b000);
    $display("blink done");
    $finish;
  end
endmodule
` },
};

test('#12105 list_devices: the Pano Logic G2, its two revisions, and both parts', async () => {
  const t = (await ok('list_devices')).text;
  assert.match(t, /^ {2}panologic-g2: Pano Logic G2 \(150 .*100 .*\)/m);
  const d = await ok('list_devices', { family: 'spartan6' });
  for (const part of ['xc6slx100', 'xc6slx150']) assert.ok(JSON.stringify(d.data).includes(part), part);
});

test('#12105 new_project on each revision: its device, its chip alone on the bench, no warning', async () => {
  for (const [variant, part] of [['150', 'xc6slx150'], ['100', 'xc6slx100']]) {
    const r = await ok('new_project', { name: `g2-${variant}`, board: 'panologic-g2', variant });
    assert.match(r.text, new RegExp(`^Empty project 'g2-${variant}' made: panologic-g2 \\(${part}fgg484-2\\)\\. `));
    assert.deepEqual(said(r.text), []);
    assert.deepEqual((await P.readProject(`g2-${variant}`)).device, { family: 'spartan6', part, package: 'fgg484', speed: '-2' });
    assert.deepEqual(chips(`g2-${variant}`), [[`chip:${part}-fgg484`, '-2']]);
  }
});

for (const [lang, d] of Object.entries(DESIGN)) test(`#12105 a design on its clock, button and LEDs in ${lang}: checked and simulated, no warnings; Implement refused`, async () => {
  const project = `blink-${lang}`;
  await ok('new_project', { name: project, board: 'panologic-g2', language: lang });
  const root = (await ok('project_info', { project })).text;
  assert.deepEqual(said(root), []);
  await ok('write_file', { project, path: `xc6slx150/src/${d.file}`, text: d.text });
  await ok('write_file', { project, path: `xc6slx150/sim/${d.tb}`, text: d.bench });
  await ok('set_top', { project, top: 'blink' });
  const c = await ok('check_syntax', { project });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  const s = await ok('simulate', { project, top: 'tb_blink', time_ns: 5000 });
  assert.match(s.text, /blink done/);
  assert.deepEqual(said(s.text), []);
  const r = await call('run_process', { project, process: 'implement' });
  assert.match(r.content[0].text, /not the xc6slx150/);
});

test('#12105 an example on it: the parts it lacks said, compiled with no warnings', async () => {
  const r = await ok('new_project_from_example', { name: 'blinky', example: 'blinky-fpga', board: 'panologic-g2' });
  assert.deepEqual(said(r.text), ['WARNING: xc6slx150/constraints/top.ucf: the Pano Logic G2 has no part for sw<0..3>, btn<1>, led<3..7>, seg<0..6>, dp, an<0..3>: '
    + 'left unconnected (I/O Pin Planning puts them on a connector\'s pins)']);
  const c = await ok('check_syntax', { project: 'blinky' });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
});
