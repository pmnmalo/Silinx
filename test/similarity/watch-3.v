module watch #(parameter HZ = 50000000) (input clk, input rst, input run, input clear, output [15:0] bcd);
  // the time in seconds, in binary; the digits by division
  reg [11:0] total;
  reg [31:0] prescaler;
  wire [5:0] mins, secs;

  function [7:0] to_bcd(input [5:0] n);
    begin
      to_bcd[7:4] = n / 10;
      to_bcd[3:0] = n % 10;
    end
  endfunction

  assign mins = total / 60;
  assign secs = total % 60;
  assign bcd = {to_bcd(mins), to_bcd(secs)};

  always @(posedge clk) begin
    if (run) prescaler <= prescaler + 1;
    if (prescaler == HZ - 1) begin
      prescaler <= 0;
      total <= (total == 12'd3599) ? 12'd0 : total + 12'd1;
    end
    if (rst || clear) {total, prescaler} <= 0;
  end
endmodule
