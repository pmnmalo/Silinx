// A netlist model's elaboration errors and the "Run anyway?" question (#8135, core/model-errors.js): the Board
// Emulator's, Simulate's and Try it's on a bench FPGA's model, the MCP's try_it's warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelErrors, elabErrorsText, runAnywayText } from '../core/model-errors.js';

const vhdl = (cell) => ({ path: 'top_synthesis.vhd', lang: 'vhdl', text: `library IEEE; use IEEE.STD_LOGIC_1164.ALL;
library UNISIM; use UNISIM.VCOMPONENTS.ALL;
entity top is port ( sw : in STD_LOGIC_VECTOR ( 1 downto 0 ); led : out STD_LOGIC_VECTOR ( 1 downto 0 ) ); end top;
architecture Structure of top is
begin
  a : OBUF port map ( I => sw(0), O => led(0) );
  b : ${cell} port map ( I => sw(1), O => led(1) );
end Structure;
` });
const verilog = (cell) => ({ path: 'top_synthesis.v', lang: 'verilog', text: `module top (input [1:0] sw, output [1:0] led);
  OBUF a (.I(sw[0]), .O(led[0]));
  ${cell} b (.I(sw[1]), .O(led[1]));
endmodule
` });

test('a netlist whose cells all have a model: no error, in VHDL and in Verilog', () => {
  assert.deepEqual(modelErrors(vhdl('OBUF'), 'top'), []);
  assert.deepEqual(modelErrors(verilog('OBUF'), 'top'), []);
});

test('a cell with no model: its error, once, in VHDL and in Verilog; in words; the question', () => {
  const e = modelErrors(vhdl('SILINX_NO_SUCH_CELL'), 'top');
  assert.deepEqual(e.map((d) => d.message), ['module/entity \'silinx_no_such_cell\' not found (instance \'b\')']);
  assert.equal(modelErrors(verilog('SILINX_NO_SUCH_CELL'), 'top').length, 1);
  assert.equal(elabErrorsText(e), '1 elaboration error(s), 1 of them instances of cells or entities that have no model (they would do nothing)');
  assert.equal(runAnywayText(e), 'The design has 1 elaboration error(s), 1 of them instances of cells or entities that have no model (they would do nothing):\n\n'
    + '• module/entity \'silinx_no_such_cell\' not found (instance \'b\')\n\nThe results will not match the hardware. Run anyway?');
});

test('errors that are no missing cell; more than five listed as five and …; a top that is not there', () => {
  const six = Array.from({ length: 6 }, (_, i) => ({ message: `e${i}` }));
  assert.equal(elabErrorsText(six), '6 elaboration error(s)');
  assert.match(runAnywayText(six), /• e4\n• …\n\nThe results/);
  assert.ok(modelErrors(vhdl('OBUF'), 'nope').length >= 1, 'no top: an error');
});
