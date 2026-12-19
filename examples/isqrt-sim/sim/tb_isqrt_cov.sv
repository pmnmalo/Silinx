// A class-based test bench of isqrt.c's hardware (Silinx HLS): each call an object of a class, its argument random
// within a constraint, a covergroup counting the arguments and the roots seen; calls are made until every bin is hit.
// Each answer is checked against the definition of the integer square root: root * root <= n < (root + 1) * (root + 1)
// and n = root * root + remainder.

// one call: its argument, random, and the answers the hardware gave
class isqrt_call;
  rand bit [7:0] n;
  bit [3:0] root;
  bit [4:0] rem;
  constraint c_n { n dist { 0 := 1, [1:254] :/ 8, 255 := 1 }; }

  // the arguments by range, the roots one bin each
  covergroup cg;
    c_n: coverpoint n { bins zero = {0}; bins low = {[1:63]}; bins mid = {[64:191]}; bins high = {[192:254]}; bins max = {255}; }
    c_root: coverpoint root { bins r[] = {[0:15]}; }
  endgroup

  function new;
    cg = new;
  endfunction

  function bit right;
    int r = root, v = n;
    return r * r <= v && v < (r + 1) * (r + 1) && v == r * r + rem;
  endfunction
endclass

module tb_isqrt_cov;
  logic clk = 0, rst = 1, start = 0;
  logic done, idle, ready, rem_vld;
  logic [7:0] n = 0;
  logic [3:0] root;
  logic [4:0] rem;
  always #10 clk = ~clk;   // 50 MHz

  isqrt dut (.ap_clk(clk), .ap_rst(rst), .ap_start(start), .ap_done(done), .ap_idle(idle), .ap_ready(ready),
             .n(n), .remainder(rem), .remainder_ap_vld(rem_vld), .ap_return(root));

  // the block protocol: n set, ap_start raised, ap_done waited for, its answers read, ap_start lowered
  task automatic call(isqrt_call c);
    n <= c.n;
    start <= 1;
    @(posedge clk);
    while (!done) @(posedge clk);
    c.root = root;
    c.rem = rem;
    start <= 0;
    @(posedge clk);
  endtask

  initial begin
    isqrt_call c;
    int calls = 0, wrong = 0;
    c = new;
    repeat (2) @(posedge clk);
    rst <= 0;
    // until every bin is hit, at most 200 calls
    while (c.cg.get_coverage() < 100 && calls < 200) begin
      if (!c.randomize()) $error("randomize failed");
      call(c);
      c.cg.sample();
      calls++;
      if (!c.right()) begin
        wrong++;
        $error("isqrt(%0d) gave %0d remainder %0d", c.n, c.root, c.rem);
      end
    end
    $display("%0d calls, %0d wrong, coverage %0.2f%%", calls, wrong, c.cg.get_coverage());
    $finish;
  end
endmodule
