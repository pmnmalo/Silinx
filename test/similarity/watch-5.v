module watch #(parameter HZ = 50000000) (input clk, input rst, input run, input clear, output [15:0] bcd);
  reg [25:0] cnt;
  reg [3:0] su, st, mu, mt;
  wire tick;
  wire su_end, st_end, mu_end, mt_end;

  assign tick = (cnt == HZ - 1);
  assign su_end = (su == 4'd9);
  assign st_end = (st == 4'd5);
  assign mu_end = (mu == 4'd9);
  assign mt_end = (mt == 4'd5);
  assign bcd = {mt, mu, st, su};

  always @(posedge clk) begin
    if (rst || clear) cnt <= 26'd0;
    else if (run) begin
      if (tick) cnt <= 26'd0;
      else cnt <= cnt + 26'd1;
    end
  end
  // a block for each digit
  always @(posedge clk) begin
    if (rst || clear) su <= 4'd0;
    else if (run && tick) su <= su_end ? 4'd0 : su + 4'd1;
  end
  always @(posedge clk) begin
    if (rst || clear) st <= 4'd0;
    else if (run && tick && su_end) st <= st_end ? 4'd0 : st + 4'd1;
  end
  always @(posedge clk) begin
    if (rst || clear) mu <= 4'd0;
    else if (run && tick && su_end && st_end) mu <= mu_end ? 4'd0 : mu + 4'd1;
  end
  always @(posedge clk) begin
    if (rst || clear) mt <= 4'd0;
    else if (run && tick && su_end && st_end && mu_end) mt <= mt_end ? 4'd0 : mt + 4'd1;
  end
endmodule
