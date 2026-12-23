// A stopwatch, minutes and seconds in BCD: four digits, each one's carry the next one's enable
module digit #(parameter MAX = 9) (input clk, input rst, input en, output reg [3:0] q, output carry);
  assign carry = en && q == MAX;
  always @(posedge clk)
    if (rst) q <= 0;
    else if (en) q <= carry ? 4'd0 : q + 4'd1;
endmodule

module watch #(parameter HZ = 50000000) (input clk, input rst, input run, input clear, output [15:0] bcd);
  reg [25:0] div;
  wire second = run && div == HZ - 1;
  wire c0, c1, c2, c3;
  wire zero = rst | clear;
  always @(posedge clk)
    if (zero) div <= 0;
    else if (run) div <= second ? 26'd0 : div + 26'd1;
  digit #(9) d0(.clk(clk), .rst(zero), .en(second), .q(bcd[3:0]), .carry(c0));
  digit #(5) d1(.clk(clk), .rst(zero), .en(c0), .q(bcd[7:4]), .carry(c1));
  digit #(9) d2(.clk(clk), .rst(zero), .en(c1), .q(bcd[11:8]), .carry(c2));
  digit #(5) d3(.clk(clk), .rst(zero), .en(c2), .q(bcd[15:12]), .carry(c3));
endmodule
