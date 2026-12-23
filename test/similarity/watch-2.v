module watch #(parameter HZ = 50000000) (input clk, input rst, input run, input clear, output [15:0] bcd);
  integer count;
  reg [3:0] s1, s10, m1, m10;
  assign bcd = {m10, m1, s10, s1};
  // everything in one block, the digits one inside another
  always @(posedge clk or posedge rst) begin
    if (rst) begin
      count <= 0;
      s1 <= 0; s10 <= 0; m1 <= 0; m10 <= 0;
    end else if (clear) begin
      count <= 0;
      s1 <= 0; s10 <= 0; m1 <= 0; m10 <= 0;
    end else if (run) begin
      if (count < HZ - 1) count <= count + 1;
      else begin
        count <= 0;
        if (s1 < 9) s1 <= s1 + 1;
        else begin
          s1 <= 0;
          if (s10 < 5) s10 <= s10 + 1;
          else begin
            s10 <= 0;
            if (m1 < 9) m1 <= m1 + 1;
            else begin
              m1 <= 0;
              if (m10 < 5) m10 <= m10 + 1;
              else m10 <= 0;
            end
          end
        end
      end
    end
  end
endmodule
