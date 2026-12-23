// A dual-port block RAM (DPB) of the Gowin on the Tang Nano 9K at 100 MHz, for the timing of its port B address (#6847): `slow`, that
// address through a long chain of adders; else straight from flip-flops (test/gowin-dual-port-timing.test.js, test/ui/flow-worker-gowin.test.js).
export const design = slow => `module dual(input clk, input d, input we, output reg q);
  reg [13:0] s = 14'h1, t = 14'h2;
  always @(posedge clk) begin s <= {s[12:0], s[13] ^ s[4] ^ s[2] ^ s[0] ^ d}; t <= s; end
  ${slow ? `wire [13:0] y0 = t + {t[6:0], t[13:7]}, y1 = y0 + {y0[4:0], y0[13:5]}, y2 = y1 + {y1[8:0], y1[13:9]}, y3 = y2 + {y2[2:0], y2[13:3]},
    y4 = y3 + {y3[6:0], y3[13:7]}, y5 = y4 + {y4[4:0], y4[13:5]};
  wire [13:0] adb = y5;` : 'wire [13:0] adb = t;'}
  wire [15:0] doa, dob;
  DPB #(.BIT_WIDTH_0(1), .BIT_WIDTH_1(1), .READ_MODE0(1'b0), .READ_MODE1(1'b0), .WRITE_MODE0(2'b00), .WRITE_MODE1(2'b00),
    .BLK_SEL_0(3'b000), .BLK_SEL_1(3'b000), .RESET_MODE("SYNC")) ram (.CLKA(clk), .CLKB(clk), .CEA(1'b1), .CEB(1'b1), .OCEA(1'b1), .OCEB(1'b1),
    .RESETA(1'b0), .RESETB(1'b0), .WREA(we), .WREB(1'b0), .BLKSELA(3'b000), .BLKSELB(3'b000), .ADA(s), .ADB(adb), .DIA({15'b0, d}), .DIB(16'b0), .DOA(doa), .DOB(dob));
  always @(posedge clk) q <= doa[0] ^ dob[0];
endmodule
`;
export const CST = 'IO_LOC "clk" 52;\nIO_LOC "d" 25;\nIO_LOC "we" 26;\nIO_LOC "q" 27;\n// create_clock -name clk -period 10.000 [get_ports {clk}]\n';
