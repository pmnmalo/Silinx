// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only (NOTICE)
// The registers Yosys's xilinx_dsp may pack into a DSP48E1 / DSP48A1 (#9416). A DSP's registers start at 0 and are reset to
// 0, and xilinx_dsp (Yosys 0.71) checks neither on the whole register:
//   - a register is matched on the bits the DSP takes (one of a wide product's slices, a field of a wider register), their
//     initial value checked, and then all of its bits are asserted to start at 0: with a 1 on another of them Yosys stops
//     ("Assert `it->second[i] == State::S0 || …' failed in …/xilinx_dsp.cc"), whichever of the DSP's registers it is;
//   - an output register's synchronous reset value (M, P) is not checked: one reset to 5 was packed, and reset to 0 (#9551).
// So synth_xilinx's map_dsp step runs with xilinx_dsp off (its own scratchpad variable), and xilinx_dsp after it, as
// synth_xilinx runs it, but:
//   - an output register reset to a value other than 0 is split first in two, its bits reset to 1 and the others
//     (DSP_RESET_MAP): a DSP's slice of it with none of the former is still packed. Not one with a bit that starts at 1, kept whole;
//   - on every cell but the registers with a bit that starts at 1 or, after the split, is reset to 1: they stay flip-flops. Of
//     the first Yosys could pack none (rejected or asserted), nor an input register of the second (it checks those: in_dffe), so
//     only what stopped or was wrong changes. They are found on a copy of the design (DSP_LEFT_MAP marks them, techmap being
//     what reads an initial value), the design itself untouched.
// xilinx_dsp clears the initial value of a whole register when a DSP takes some of its bits (#9553): the others, left in
// flip-flops, would start at any value (one whose next state is always 1 became a constant 1). The registers with a bit that
// starts at 0 (marked on the copy too) are given it back after it.

const DSP_MAP_FILE = 'silinx_dsp_left.v';
const DSP_RESET_FILE = 'silinx_dsp_reset.v';
const DSP_REGS_FILE = 'silinx_dsp_regs.txt';
const DSP_ZERO_FILE = 'silinx_dsp_zero.txt';
const PARAMS = `  parameter WIDTH = 1;
  parameter CLK_POLARITY = 1'b1;
  parameter EN_POLARITY = 1'b1;
  parameter SRST_POLARITY = 1'b1;
  parameter [WIDTH-1:0] SRST_VALUE = 0;
  input CLK, EN, SRST;
  input [WIDTH-1:0] D;
  output [WIDTH-1:0] Q;
  parameter [WIDTH-1:0] _TECHMAP_WIREINIT_Q_ = {WIDTH{1'bx}};
${['0', '1'].map(b => `  function has_${b}(input [WIDTH-1:0] v);
    integer i;
    begin
      has_${b} = 0;
      for (i = 0; i < WIDTH; i = i + 1) if (v[i] === 1'b${b}) has_${b} = 1;
    end
  endfunction`).join('\n')}`;
const DSP_LEFT_MAP = `// Silinx: marks a register with a bit that starts at 1 or is reset to 1 (#9416, #9551)
(* techmap_celltype = "$dff $dffe $sdff $sdffe" *)
module _silinx_dsp_left (CLK, EN, SRST, D, Q);
${PARAMS}
  wire _TECHMAP_FAIL_ = !has_1(_TECHMAP_WIREINIT_Q_) && !has_1(SRST_VALUE);
  silinx_dsp_left _TECHMAP_REPLACE_ (.D(D), .Q(Q));
endmodule
// and one of the others with a bit that starts at 0 (#9553)
(* techmap_celltype = "$dff $dffe $sdff $sdffe" *)
module _silinx_dsp_zero (CLK, EN, SRST, D, Q);
${PARAMS}
  wire _TECHMAP_FAIL_ = has_1(_TECHMAP_WIREINIT_Q_) || has_1(SRST_VALUE) || !has_0(_TECHMAP_WIREINIT_Q_);
  silinx_dsp_zero _TECHMAP_REPLACE_ (.D(D), .Q(Q));
endmodule
`;
// (the bits put side by side, those reset to 1 first: one register each part)
const splitModule = (type, ports) => `(* techmap_celltype = "${type}" *)
module _silinx${type.replace('$', '_')}_reset (CLK, EN, SRST, D, Q);
${PARAMS}
  function integer ones(input integer n);
    integer i;
    begin
      ones = 0;
      for (i = 0; i < n; i = i + 1) if (SRST_VALUE[i] === 1'b1) ones = ones + 1;
    end
  endfunction
  localparam N = ones(WIDTH);
  wire _TECHMAP_FAIL_ = N == 0 || N == WIDTH || has_1(_TECHMAP_WIREINIT_Q_);
  wire [WIDTH-1:0] d, q;
  genvar g;
  generate
    for (g = 0; g < WIDTH; g = g + 1) begin : bits
      localparam AT = SRST_VALUE[g] === 1'b1 ? ones(g) : N + g - ones(g);
      assign d[AT] = D[g];
      assign Q[g] = q[AT];
    end
    if (N > 0 && N < WIDTH) begin : parts
      \\${type} #(.WIDTH(N), ${ports.params}, .SRST_VALUE({N{1'b1}})) one (.CLK(CLK), ${ports.pins}, .D(d[N-1:0]), .Q(q[N-1:0]));
      \\${type} #(.WIDTH(WIDTH - N), ${ports.params}, .SRST_VALUE({(WIDTH - N){1'b0}})) zero (.CLK(CLK), ${ports.pins}, .D(d[WIDTH-1:N]), .Q(q[WIDTH-1:N]));
    end
  endgenerate
endmodule
`;
const DSP_RESET_MAP = `// Silinx: a register reset to a value other than 0 as two, its bits reset to 1 and the others (#9416)
${splitModule('$sdff', { params: '.CLK_POLARITY(CLK_POLARITY), .SRST_POLARITY(SRST_POLARITY)', pins: '.SRST(SRST)' })}${
  splitModule('$sdffe', { params: '.CLK_POLARITY(CLK_POLARITY), .EN_POLARITY(EN_POLARITY), .SRST_POLARITY(SRST_POLARITY)', pins: '.EN(EN), .SRST(SRST)' })}`;
/** The files dspSteps' commands read. */
export const DSP_FILES = { [DSP_MAP_FILE]: DSP_LEFT_MAP, [DSP_RESET_FILE]: DSP_RESET_MAP };

// the selections of the registers left out and of those that start at 0, named as cells of the library: a new name, which Yosys keeps for the rest of the
// run, changes the order in which it settles ties after it (the uart and pong examples' LUTs, as many, of other functions)
const LEFT_OUT = 'DSP48A1';
const ZERO = 'DSP48E1';
const DSPS = 't:DSP48E1 t:DSP48A1 %u';

/** synth_xilinx (`synth`, its command, without -run) from its start to its step `to` (none: its end), past its map_dsp step:
 *  xilinx_dsp, for its family (`family`), without the registers it cannot take. */
export const dspSteps = (synth, family, to = '') => `scratchpad -set xilinx_dsp.multonly 1; ${synth} -run :coarse; scratchpad -unset xilinx_dsp.multonly; `
  // (the output registers: at most the post-adder and a multiplexer away from the DSP)
  + `techmap -map ${DSP_RESET_FILE} ${DSPS} %co8 t:$sdff t:$sdffe %u %i; `
  // (the registers of a module with a DSP)
  + `design -save silinx_dsp; techmap -map ${DSP_MAP_FILE} ${DSPS} %m; select -write ${DSP_REGS_FILE} t:silinx_dsp_left; select -write ${DSP_ZERO_FILE} t:silinx_dsp_zero; design -load silinx_dsp; `
  + `select -set ${LEFT_OUT} -read ${DSP_REGS_FILE}; select -set ${ZERO} -read ${DSP_ZERO_FILE}; xilinx_dsp -family ${family} * @${LEFT_OUT} %d; `
  + `setundef -init -zero @${ZERO}; ${synth} -run coarse:${to}`;
