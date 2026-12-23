module watch #(parameter HZ = 50000000) (clk, rst, run, clear, bcd);
  input clk, rst, run, clear;
  output [15:0] bcd;
  reg [15:0] now, next;
  reg [25:0] ticks;
  assign bcd = now;

  // the next time, from the last digit that is not at its end
  always @* begin
    casez (now)
      16'h5959: next = 16'h0000;
      16'h?959: next = {now[15:12] + 4'h1, 12'h000};
      16'h??59: next = {now[15:12], now[11:8] + 4'h1, 8'h00};
      16'h???9: next = {now[15:8], now[7:4] + 4'h1, 4'h0};
      default: next = now + 16'h1;
    endcase
  end

  always @(posedge clk) begin
    if (rst | clear) begin
      now <= 16'h0;
      ticks <= HZ;
    end
    else begin
      case ({run, ticks == 1})
        2'b10: ticks <= ticks - 1'b1;
        2'b11: begin ticks <= HZ; now <= next; end
        default: ;
      endcase
    end
  end
endmodule
