// Silinx - open synthesis: the techmap files given to Yosys (#9581: out of synth-open.js): the wide multiplexers onto the
// F-multiplexers, the 6-input LUTs as two LUT4s and a MUXF5, the shift registers as SRL16E.

// Wide multiplexers (#511): onto LUT4s alone a 128:1 multiplexer (iwls05-spi's data[bit_pos]) is 6 or 7
// LUTs deep; XST builds it, as a 32:1 one, from LUTs into MUXF5 … MUXF8 (one LUT, then the F-multiplexers
// of the CLB, no general routing between them). The mapping with the wider functions does not either (ABC
// sees a 4:1 multiplexer as one 6-input LUT: 4 LUT4s, 2 MUXF5 and a MUXF6 each). Yosys's muxcover finds
// the trees of 8 and 16 inputs among the 2:1 multiplexers before the LUT mapping; MUXF_MAP makes each one
// 2:1 multiplexers on its first select, left to ABC (a LUT each, with the logic before it), into MUXF5,
// MUXF6 (and MUXF7). Not for every design: a tree whose first select comes late is slower (the T80, 15 %
// by the estimate) than ABC's own mapping, which puts the late select last; and its slices are full
// (their BX / BY select the F-multiplexers: no flip-flop of another net). So the usual run counts the
// trees (MUX_COUNT_FILE) and, with some, the design is mapped again with them (muxfRemapCommands), that
// netlist kept when better by DEPTH_RULE (iwls05-spi: 12.7 ns estimated instead of 14.8, 745 LUTs instead
// of 886). (4:1 trees too, -mux4: serv 29 % slower by the estimate, none faster.) Full trees only (-nopartial,
// #554): muxcover's partial trees (some leaves missing) made a wrong netlist of secworks-sha256's core with -mux16,
// with these F-multiplexers or 2:1 multiplexers in their place alike; -mux8 alone, or -nopartial, kept it right.
export const MUXCOVER = 'muxcover -mux8 -mux16 -nodecode -nopartial';
export const MUXF_MAP_FILE = 'silinx_muxf_map.v';
export const MUXF_MAP = `// Silinx: muxcover's trees of 2:1 multiplexers onto MUXF5 / MUXF6 / MUXF7 (#511)
module \\$_MUX4_ (input A, B, C, D, S, T, output Y);
  wire a, b;
  \\$_MUX_ l0 (.A(A), .B(B), .S(S), .Y(a));
  \\$_MUX_ l1 (.A(C), .B(D), .S(S), .Y(b));
  MUXF5 f5 (.I0(a), .I1(b), .S(T), .O(Y));
endmodule
module \\$_MUX8_ (input A, B, C, D, E, F, G, H, S, T, U, output Y);
  wire a, b;
  \\$_MUX4_ m0 (.A(A), .B(B), .C(C), .D(D), .S(S), .T(T), .Y(a));
  \\$_MUX4_ m1 (.A(E), .B(F), .C(G), .D(H), .S(S), .T(T), .Y(b));
  MUXF6 f6 (.I0(a), .I1(b), .S(U), .O(Y));
endmodule
module \\$_MUX16_ (input A, B, C, D, E, F, G, H, I, J, K, L, M, N, O, P, S, T, U, V, output Y);
  wire a, b;
  \\$_MUX8_ m0 (.A(A), .B(B), .C(C), .D(D), .E(E), .F(F), .G(G), .H(H), .S(S), .T(T), .U(U), .Y(a));
  \\$_MUX8_ m1 (.A(I), .B(J), .C(K), .D(L), .E(M), .F(N), .G(O), .H(P), .S(S), .T(T), .U(U), .Y(b));
  MUXF7 f7 (.I0(a), .I1(b), .S(V), .O(Y));
endmodule
`;
// A 6-input function of ABC's mapping with the wider functions (LUT4_COSTS) is split by Yosys's lut_map.v on its
// last two inputs, whatever the function: four LUT4s, two MUXF5 and a MUXF6. A 4:1 multiplexer is one (its two
// selects and four data inputs), and on its first select it is two 2:1 multiplexers into a MUXF5: two LUT4s, as
// XST builds it. LUT6_MAP, before lut_map.v, splits a 6-input function on the input whose two cofactors each
// depend on 4 of the other inputs at most, when there is one: two LUT4s into a MUXF5 (one slice, faster than
// through the MUXF6); the others fail it and go on to lut_map.v. The EPFL barrel shifter (128-bit, gates), whose
// wider mapping is 384 such functions: 896 LUTs instead of 1664 (and 1156 onto LUT4s alone; XST 939).
// (Yosys's constant functions, per distinct table, on the 6-input $luts alone: about 1 s more per remap of the T80;
// research/synth-quality/README.md, "4:1 multiplexers in the wider mapping".)
export const LUT6_MAP_FILE = 'silinx_lut6_map.v';
export const LUT6_MAP = `// Silinx: a 6-input $lut as two LUT4s and a MUXF5 when one of its inputs leaves two cofactors of 4 inputs at most (#54)
module \\$lut (A, Y);
  parameter WIDTH = 0;
  parameter LUT = 0;
  (* force_downto *)
  input [WIDTH-1:0] A;
  output Y;
  // the entries of a 64-bit table with input v = 1
  function [63:0] ones(input integer v);
    case (v)
      0: ones = 64'hAAAAAAAAAAAAAAAA;
      1: ones = 64'hCCCCCCCCCCCCCCCC;
      2: ones = 64'hF0F0F0F0F0F0F0F0;
      3: ones = 64'hFF00FF00FF00FF00;
      4: ones = 64'hFFFF0000FFFF0000;
      default: ones = 64'hFFFFFFFF00000000;
    endcase
  endfunction
  // which inputs each cofactor depends on: bit 12 * v + 6 * b + k set when the table t with input v = b
  // depends on input k (on 64-bit words: the entries where t changes with input k, then those of them with v = b)
  function [71:0] deps(input [63:0] t);
    reg [63:0] x;
    integer k, v;
    begin
      deps = 0;
      for (k = 0; k < 6; k = k + 1) begin
        x = (t ^ (t >> (1 << k))) & ~ones(k);
        for (v = 0; v < 6; v = v + 1) if (v != k) begin
          deps[12 * v + k] = |(x & ~ones(v));
          deps[12 * v + 6 + k] = |(x & ones(v));
        end
      end
    end
  endfunction
  // the inputs of the cofactor v = b, but v
  function integer count(input [71:0] d, input integer v, input integer b);
    integer k;
    begin
      count = 0;
      for (k = 0; k < 6; k = k + 1) count = count + d[12 * v + 6 * b + k];
    end
  endfunction
  // the input to split on: both cofactors of 4 inputs at most (6: none); the highest such
  function integer split(input [71:0] d);
    integer v;
    begin
      split = 6;
      for (v = 0; v < 6; v = v + 1) if (count(d, v, 0) <= 4 && count(d, v, 1) <= 4) split = v;
    end
  endfunction
  // the input other than v the cofactor v = b does not depend on (the highest)
  function integer drop(input [71:0] d, input integer v, input integer b);
    integer k;
    begin
      drop = 6;
      for (k = 0; k < 6; k = k + 1) if (k != v && !d[12 * v + 6 * b + k]) drop = k;
    end
  endfunction
  // the 16-bit table of the cofactor v = b on the four inputs other than v and d, in their order
  function [15:0] tt4(input [63:0] t, input integer v, input integer b, input integer d);
    integer i, j, k, n;
    begin
      for (i = 0; i < 16; i = i + 1) begin
        j = b << v;
        n = 0;
        for (k = 0; k < 6; k = k + 1) if (k != v && k != d) begin j = j | (((i >> n) & 1) << k); n = n + 1; end
        tt4[i] = t[j];
      end
    end
  endfunction
  generate
    if (WIDTH == 6) begin
      localparam [71:0] DEP = deps(LUT);
      localparam integer V = split(DEP);
      if (V < 6) begin
        localparam integer D0 = drop(DEP, V, 0), D1 = drop(DEP, V, 1);
        // each LUT4's inputs: the six but V and D0 (D1), in their order
        wire [3:0] B0, B1;
        genvar k;
        for (k = 0; k < 6; k = k + 1) begin : pick
          localparam integer N0 = k - (k > V) - (k > D0), N1 = k - (k > V) - (k > D1);
          if (k != V && k != D0) assign B0[N0] = A[k];
          if (k != V && k != D1) assign B1[N1] = A[k];
        end
        wire f0, f1;
        LUT4 #(.INIT(tt4(LUT, V, 0, D0))) lut0 (.O(f0), .I0(B0[0]), .I1(B0[1]), .I2(B0[2]), .I3(B0[3]));
        LUT4 #(.INIT(tt4(LUT, V, 1, D1))) lut1 (.O(f1), .I0(B1[0]), .I1(B1[1]), .I2(B1[2]), .I3(B1[3]));
        MUXF5 mux5 (.I0(f0), .I1(f1), .S(A[V]), .O(Y));
      end else begin
        wire _TECHMAP_FAIL_ = 1;
      end
    end else begin
      wire _TECHMAP_FAIL_ = 1;
    end
  endgenerate
endmodule
`;

// Shift registers of the 4-input-LUT families as SRL16E (synth_xilinx does not infer them there:
// "Shift register inference not yet supported"). xilinx_srl -fixed turns chains of 3 or more
// flip-flops without a reset (same clock, same enable) into $__XILINX_SHREG_ cells; it must run on
// the bit-level flip-flops before map_ffs (after it they are $_SDFFE_ cells with a reset, which
// xilinx_srl skips). This map file replaces Yosys's own one (cells_map.v), which writes SRLC32E (not
// in these families) for chains of 17 to 32: a chain is SRL16E of 16 stages (address 15) followed
// by the rest; a falling clock is SRL16E_1 (declared in SRL_CELLS: Yosys's cell library does not
// have it, and its IS_CLK_INVERTED would become an inverter on the clock: extractinv of -ise).
// (research/synth-quality/README.md)
export const SRL_MAP_FILE = 'silinx_srl_map.v';
export const SRL_CELLS_FILE = 'silinx_srl_cells.v';
export const SRL_CELLS = `// Silinx: the falling-edge shift register, a black box for Yosys
(* blackbox *)
module SRL16E_1 (output Q, input A0, input A1, input A2, input A3, input CE, (* clkbuf_sink *) input CLK, input D);   // (clkbuf_sink: its clock gets a BUFG, #219)
  parameter [15:0] INIT = 16'h0000;
endmodule
`;
export const SRL_MAP = `// Silinx: $__XILINX_SHREG_ (xilinx_srl) as SRL16E for the 4-input-LUT families
module \\$__XILINX_SHREG_ (input C, input D, input [31:0] L, input E, output Q, output SO);
  parameter DEPTH = 0;
  parameter [DEPTH-1:0] INIT = 0;
  parameter CLKPOL = 1;
  parameter ENPOL = 2;
  // (OUTFF: the last stage of a fixed-length chain in a flip-flop, #502; 0 for the chain before it)
  parameter OUTFF = 1;
  // xilinx_srl's INIT shifts out its least significant bit first; SRL16E's INIT[a] is stage a
  function [DEPTH-1:0] brev;
    input [DEPTH-1:0] din;
    integer i;
    begin
      for (i = 0; i < DEPTH; i = i + 1) brev[i] = din[DEPTH-1-i];
    end
  endfunction
  localparam [DEPTH-1:0] INIT_R = brev(INIT);
  // a constant L: a fixed length (xilinx_srl -fixed); otherwise the tap is read at L (-variable, #5)
  parameter _TECHMAP_CONSTMSK_L_ = 0;
  localparam FIXED = &_TECHMAP_CONSTMSK_L_;
  localparam N = (DEPTH + 15) / 16;
  localparam [16*N-1:0] INIT_P = INIT_R;
  wire CE;
  generate
    if (ENPOL == 0) assign CE = ~E;
    else if (ENPOL == 1) assign CE = E;
    else assign CE = 1'b1;
    if (FIXED && OUTFF && DEPTH > 1) begin
      // a fixed length: its last stage a flip-flop, the stages before it SRL16Es (#502): an SRL16E's output
      // is slow (Treg 3.76 ns against a flip-flop's Tcko 0.59 on the -4), the chain's output then a
      // flip-flop's, as XST does; INIT[0] is the last stage's
      wire T;
      \\$__XILINX_SHREG_ #(.DEPTH(DEPTH-1), .INIT(INIT[DEPTH-1:1]), .CLKPOL(CLKPOL), .ENPOL(ENPOL), .OUTFF(0)) fpga_srl_chain (.C(C), .D(D), .L(DEPTH-2), .E(E), .Q(T));
      if (CLKPOL) FDRE #(.INIT(INIT[0])) fpga_srl_out (.D(T), .Q(Q), .C(C), .CE(CE), .R(1'b0));
      else FDRE_1 #(.INIT(INIT[0])) fpga_srl_out (.D(T), .Q(Q), .C(C), .CE(CE), .R(1'b0));
    end else if (!FIXED && DEPTH > 16) begin
      // a variable tap past 16 stages: per 16 stages, an SRL16E read at the tap and one at stage 15
      // that feeds the next 16 (no SRLC16E: the open flow does not place its cascade, #24); the tap's
      // high bits choose among them
      wire [N:0] ch;
      wire [N-1:0] qs;
      assign ch[0] = D;
      genvar i;
      for (i = 0; i < N; i = i + 1) begin : seg
        if (CLKPOL) SRL16E #(.INIT(INIT_P[16*i +: 16])) tap (.A0(L[0]), .A1(L[1]), .A2(L[2]), .A3(L[3]), .CE(CE), .CLK(C), .D(ch[i]), .Q(qs[i]));
        else SRL16E_1 #(.INIT(INIT_P[16*i +: 16])) tap (.A0(L[0]), .A1(L[1]), .A2(L[2]), .A3(L[3]), .CE(CE), .CLK(C), .D(ch[i]), .Q(qs[i]));
        if (i < N - 1) begin : casc
          if (CLKPOL) SRL16E #(.INIT(INIT_P[16*i +: 16])) last (.A0(1'b1), .A1(1'b1), .A2(1'b1), .A3(1'b1), .CE(CE), .CLK(C), .D(ch[i]), .Q(ch[i+1]));
          else SRL16E_1 #(.INIT(INIT_P[16*i +: 16])) last (.A0(1'b1), .A1(1'b1), .A2(1'b1), .A3(1'b1), .CE(CE), .CLK(C), .D(ch[i]), .Q(ch[i+1]));
        end
      end
      assign Q = qs[L[31:4]];
    end else if (DEPTH == 1) begin
      if (CLKPOL) FDRE #(.INIT(INIT_R)) _TECHMAP_REPLACE_ (.D(D), .Q(Q), .C(C), .CE(CE), .R(1'b0));
      else FDRE_1 #(.INIT(INIT_R)) _TECHMAP_REPLACE_ (.D(D), .Q(Q), .C(C), .CE(CE), .R(1'b0));
    end else if (DEPTH <= 16) begin
      if (CLKPOL) SRL16E #(.INIT(INIT_R)) _TECHMAP_REPLACE_ (.A0(L[0]), .A1(L[1]), .A2(L[2]), .A3(L[3]), .CE(CE), .CLK(C), .D(D), .Q(Q));
      else SRL16E_1 #(.INIT(INIT_R)) _TECHMAP_REPLACE_ (.A0(L[0]), .A1(L[1]), .A2(L[2]), .A3(L[3]), .CE(CE), .CLK(C), .D(D), .Q(Q));
    end else begin
      wire T;
      if (CLKPOL) SRL16E #(.INIT(INIT_R[15:0])) fpga_srl (.A0(1'b1), .A1(1'b1), .A2(1'b1), .A3(1'b1), .CE(CE), .CLK(C), .D(D), .Q(T));
      else SRL16E_1 #(.INIT(INIT_R[15:0])) fpga_srl (.A0(1'b1), .A1(1'b1), .A2(1'b1), .A3(1'b1), .CE(CE), .CLK(C), .D(D), .Q(T));
      \\$__XILINX_SHREG_ #(.DEPTH(DEPTH-16), .INIT(INIT[DEPTH-17:0]), .CLKPOL(CLKPOL), .ENPOL(ENPOL), .OUTFF(0)) fpga_srl_rest (.C(C), .D(T), .L(DEPTH-17), .E(E), .Q(Q));
    end
  endgenerate
endmodule
`;
