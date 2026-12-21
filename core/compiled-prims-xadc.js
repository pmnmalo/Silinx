// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The compiled simulator's model of the 7-series XADC (#9252, part of #5385): the event-driven engine's VHDL model
// (packages/silinx-hdl/src/unisim-xc7.js, UG480) written again in Verilog, as the compiled simulator's other primitives
// (core/compiled-prims.js), cycle for cycle the same: its DRP (a read or a write on DCLK's rising edge with DEN, DRDY and DO
// one DCLK later; the status registers 00h-03h, 06h, 10h-1Fh, the configuration registers 40h-42h and 48h-49h), its codes
// (the temperature (T + 273.15) × 4096 / 503.975, a supply V × 4096 / 3, a unipolar input V × 4096), a conversion every 26
// ADCCLK cycles (ADCCLK DCLK / CLKDIV, 2 at least), BUSY, EOC and CHANNEL, the sequencer's modes (0000 the temperature
// and the supplies, 0001 one pass, 0010 continuous, 0011 a single channel) and EOS.
//
// Its analog values are registers that hold themselves, kept by Yosys (`keep`), each a net of the netlist with the VHDL
// model's signal's name (temp_mc, vccint_mv, vccaux_mv, vccbram_mv, vp_mv, vaux0_mv..vaux15_mv: thousandths of °C, mV), set
// while it runs by CompiledSim.poke (core/emulate-xadc.js xadcNets, setXadcInput: the Board Emulator's analog inputs,
// try_it's xadc control).
const N = Array.from({ length: 16 }, (_, k) => k);
const INITS = Array.from({ length: 32 }, (_, k) => `parameter [15:0] INIT_${(0x40 + k).toString(16).toUpperCase()} = 16'h0000`).join(', ');
const VALUES = [['temp_mc', 25000], ['vccint_mv', 1000], ['vccaux_mv', 1800], ['vccbram_mv', 1000], ['vp_mv', 0], ...N.map((k) => [`vaux${k}_mv`, 0])];

export const XADC = `module XADC #(${INITS}, parameter IS_CONVSTCLK_INVERTED = 1'b0, parameter IS_DCLK_INVERTED = 1'b0,
  parameter SIM_DEVICE = "7SERIES", parameter SIM_MONITOR_FILE = "design.txt") (
  output [7:0] ALM, output BUSY, output [4:0] CHANNEL, output [15:0] DO, output DRDY, EOC, EOS, JTAGBUSY, JTAGLOCKED,
  JTAGMODIFIED, OT, output [4:0] MUXADDR,
  input CONVST, CONVSTCLK, DCLK, DEN, DWE, RESET, VN, VP, input [6:0] DADDR, input [15:0] DI, input [15:0] VAUXN, VAUXP);
${VALUES.map(([n, v]) => `  (* keep *) reg signed [31:0] ${n} = ${v};`).join('\n')}
  reg [15:0] w40 = 0, w41 = 0, w42 = 0, w48 = 0, w49 = 0;
  reg wr40 = 0, wr41 = 0, wr42 = 0, wr48 = 0, wr49 = 0;
  reg [15:0] do_r = 0, s_temp = 0, s_vccint = 0, s_vccaux = 0, s_vpvn = 0, s_vccbram = 0;
${N.map((k) => `  reg [15:0] s_vaux${k} = 0;`).join('\n')}
  reg drdy_r = 0, eoc_r = 0, eos_r = 0, busy_r = 0;
  reg [4:0] chan_r = 0;
  integer cnt = 0, cur = -1, passes = 0, dv, n, seq, ch, a;
  wire [15:0] cfg40 = wr40 ? w40 : INIT_40, cfg41 = wr41 ? w41 : INIT_41, cfg42 = wr42 ? w42 : INIT_42,
    cfg48 = wr48 ? w48 : INIT_48, cfg49 = wr49 ? w49 : INIT_49;
  assign ALM = 0; assign OT = 0; assign JTAGBUSY = 0; assign JTAGLOCKED = 0; assign JTAGMODIFIED = 0; assign MUXADDR = 0;
  assign DO = do_r; assign DRDY = drdy_r; assign EOC = eoc_r; assign EOS = eos_r; assign BUSY = busy_r; assign CHANNEL = chan_r;
  // a code of 12 bits, MSB-justified
  function [15:0] code(input integer v);
    begin code = v < 0 ? 16'h0000 : v > 4095 ? 16'hFFF0 : {v[11:0], 4'b0000}; end
  endfunction
  // the channel of a sequence (INIT_48, INIT_49) after k, or 32 none
  function integer next_channel(input integer k, input [15:0] s48, input [15:0] s49);
    integer i, c;
    begin
      next_channel = 32;
      for (i = 32; i >= 1; i = i - 1) begin
        c = (k + i) & 31;
        if ((c == 0 && s48[8]) || (c == 1 && s48[9]) || (c == 2 && s48[10]) || (c == 3 && s48[11]) || (c == 6 && s48[14])
            || (c >= 16 && s49[c & 15])) next_channel = c;
      end
    end
  endfunction
  always @(posedge DCLK) begin
${VALUES.map(([nm]) => `    ${nm} <= ${nm};`).join('\n')}
    // its DRP
    drdy_r <= 1'b0;
    if (DEN) begin
      a = DADDR;
      if (DWE) begin
        case (a)
          'h40: begin w40 <= DI; wr40 <= 1'b1; end
          'h41: begin w41 <= DI; wr41 <= 1'b1; cur = -2; cnt = 0; passes = 0; end
          'h42: begin w42 <= DI; wr42 <= 1'b1; end
          'h48: begin w48 <= DI; wr48 <= 1'b1; end
          'h49: begin w49 <= DI; wr49 <= 1'b1; end
          default: ;
        endcase
        do_r <= DI;
      end else begin
        case (a)
          'h00: do_r <= s_temp;
          'h01: do_r <= s_vccint;
          'h02: do_r <= s_vccaux;
          'h03: do_r <= s_vpvn;
          'h06: do_r <= s_vccbram;
${N.map((k) => `          'h${(0x10 + k).toString(16)}: do_r <= s_vaux${k};`).join('\n')}
          'h40: do_r <= cfg40;
          'h41: do_r <= cfg41;
          'h42: do_r <= cfg42;
          'h48: do_r <= cfg48;
          'h49: do_r <= cfg49;
          default: do_r <= 16'h0000;
        endcase
      end
      drdy_r <= 1'b1;
    end
    // its conversions: 26 ADCCLK cycles each
    eoc_r <= 1'b0; eos_r <= 1'b0;
    dv = cfg42[15:8];
    if (dv < 2) dv = 2;
    n = 26 * dv;
    seq = cfg41[15:12];
    if (RESET || cur == -2) begin
      cnt = 0; cur = -1; passes = 0; busy_r <= 1'b0;
    end else if (seq == 1 && passes > 0) begin
      busy_r <= 1'b0;
    end else begin
      if (cur < 0) begin
        if (seq == 3) cur = cfg40[4:0];
        else if (seq == 0) cur = 0;
        else cur = next_channel(31, cfg48, cfg49);
        cnt = 0;
      end
      if (cur < 32) begin
        busy_r <= 1'b1;
        cnt = cnt + 1;
        if (cnt >= n) begin
          cnt = 0;
          case (cur)
            0: s_temp <= code(((temp_mc + 273150) * 4096) / 503975);
            1: s_vccint <= code((vccint_mv * 4096) / 3000);
            2: s_vccaux <= code((vccaux_mv * 4096) / 3000);
            3: s_vpvn <= code((vp_mv * 4096) / 1000);
            6: s_vccbram <= code((vccbram_mv * 4096) / 3000);
${N.map((k) => `            ${16 + k}: s_vaux${k} <= code((vaux${k}_mv * 4096) / 1000);`).join('\n')}
            default: ;
          endcase
          eoc_r <= 1'b1;
          chan_r <= cur[4:0];
          if (seq == 3) ;
          else if (seq == 0) begin
            if (cur == 2) begin eos_r <= 1'b1; cur = 0; end else cur = cur + 1;
          end else begin
            ch = next_channel(cur, cfg48, cfg49);
            if (ch <= cur) begin eos_r <= 1'b1; passes = passes + 1; end
            cur = ch;
          end
        end
      end
    end
  end
endmodule`;
