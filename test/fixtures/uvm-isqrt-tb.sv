// A UVM test bench of the C function's hardware, isqrt (examples/isqrt-fpga, Silinx HLS), with Accellera's UVM library (#9113).
// An agent drives its block protocol (n set, ap_start raised, ap_done waited for) and watches its
// answers; a scoreboard checks each one, root * root <= n < (root + 1) * (root + 1) and n = root *
// root + remainder; a sequence gives 0 and 255, then 30 random numbers.
`include "uvm_macros.svh"

interface isqrt_if (input logic clk);
  logic rst, start, done, idle, ready, rem_vld;
  logic [7:0] n;
  logic [3:0] root;
  logic [4:0] rem;
endinterface

package isqrt_pkg;
  import uvm_pkg::*;
  `include "uvm_macros.svh"

  // one call: its argument, and the answers the hardware gave
  class isqrt_item extends uvm_sequence_item;
    rand bit [7:0] n;
    bit [3:0] root;
    bit [4:0] rem;
    `uvm_object_utils_begin(isqrt_item)
      `uvm_field_int(n, UVM_ALL_ON | UVM_DEC)
      `uvm_field_int(root, UVM_ALL_ON | UVM_DEC)
      `uvm_field_int(rem, UVM_ALL_ON | UVM_DEC)
    `uvm_object_utils_end
    function new(string name = "isqrt_item"); super.new(name); endfunction
  endclass

  // the corners, then random numbers
  class isqrt_seq extends uvm_sequence #(isqrt_item);
    `uvm_object_utils(isqrt_seq)
    int unsigned count = 30;
    function new(string name = "isqrt_seq"); super.new(name); endfunction
    task body();
      isqrt_item it;
      foreach (corners[k]) begin
        it = isqrt_item::type_id::create("it");
        start_item(it); it.n = corners[k]; finish_item(it);
      end
      repeat (count) begin
        it = isqrt_item::type_id::create("it");
        start_item(it);
        if (!it.randomize()) `uvm_error("SEQ", "randomize failed")
        finish_item(it);
      end
    endtask
    bit [7:0] corners[] = '{0, 255};
  endclass

  // the block protocol: n set, ap_start raised, ap_done waited for, ap_start lowered
  class isqrt_driver extends uvm_driver #(isqrt_item);
    `uvm_component_utils(isqrt_driver)
    virtual isqrt_if vif;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      if (!uvm_config_db#(virtual isqrt_if)::get(this, "", "vif", vif)) `uvm_fatal("NOVIF", "no isqrt_if given")
    endfunction
    task run_phase(uvm_phase phase);
      vif.start <= 0;
      vif.rst <= 1;
      repeat (2) @(posedge vif.clk);
      vif.rst <= 0;
      forever begin
        seq_item_port.get_next_item(req);
        vif.n <= req.n;
        vif.start <= 1;
        @(posedge vif.clk);
        while (!vif.done) @(posedge vif.clk);
        vif.start <= 0;
        @(posedge vif.clk);
        seq_item_port.item_done();
      end
    endtask
  endclass

  // each call's argument and answers, read when ap_done is high
  class isqrt_monitor extends uvm_monitor;
    `uvm_component_utils(isqrt_monitor)
    virtual isqrt_if vif;
    uvm_analysis_port #(isqrt_item) ap;
    function new(string name, uvm_component parent); super.new(name, parent); ap = new("ap", this); endfunction
    function void build_phase(uvm_phase phase);
      if (!uvm_config_db#(virtual isqrt_if)::get(this, "", "vif", vif)) `uvm_fatal("NOVIF", "no isqrt_if given")
    endfunction
    task run_phase(uvm_phase phase);
      forever begin
        @(negedge vif.clk);
        if (vif.done) begin
          isqrt_item it = isqrt_item::type_id::create("seen");
          it.n = vif.n; it.root = vif.root; it.rem = vif.rem;
          ap.write(it);
        end
      end
    endtask
  endclass

  class isqrt_agent extends uvm_agent;
    `uvm_component_utils(isqrt_agent)
    isqrt_driver drv;
    isqrt_monitor mon;
    uvm_sequencer #(isqrt_item) sqr;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      drv = isqrt_driver::type_id::create("drv", this);
      mon = isqrt_monitor::type_id::create("mon", this);
      sqr = uvm_sequencer#(isqrt_item)::type_id::create("sqr", this);
    endfunction
    function void connect_phase(uvm_phase phase);
      drv.seq_item_port.connect(sqr.seq_item_export);
    endfunction
  endclass

  // each answer against the definition of the integer square root
  class isqrt_scoreboard extends uvm_scoreboard;
    `uvm_component_utils(isqrt_scoreboard)
    uvm_analysis_imp #(isqrt_item, isqrt_scoreboard) imp;
    int right, wrong;
    function new(string name, uvm_component parent); super.new(name, parent); imp = new("imp", this); endfunction
    function void write(isqrt_item it);
      int r = it.root, n = it.n;
      if (r * r <= n && n < (r + 1) * (r + 1) && n == r * r + it.rem) right++;
      else begin
        wrong++;
        `uvm_error("SB", $sformatf("isqrt(%0d) gave %0d remainder %0d", n, it.root, it.rem))
      end
    endfunction
    function void report_phase(uvm_phase phase);
      `uvm_info("SB", $sformatf("%0d right, %0d wrong", right, wrong), UVM_NONE)
    endfunction
  endclass

  class isqrt_env extends uvm_env;
    `uvm_component_utils(isqrt_env)
    isqrt_agent agt;
    isqrt_scoreboard sb;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      agt = isqrt_agent::type_id::create("agt", this);
      sb = isqrt_scoreboard::type_id::create("sb", this);
    endfunction
    function void connect_phase(uvm_phase phase);
      agt.mon.ap.connect(sb.imp);
    endfunction
  endclass

  class isqrt_test extends uvm_test;
    `uvm_component_utils(isqrt_test)
    isqrt_env env;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      env = isqrt_env::type_id::create("env", this);
    endfunction
    task run_phase(uvm_phase phase);
      isqrt_seq seq = isqrt_seq::type_id::create("seq");
      phase.raise_objection(this);
      seq.start(env.agt.sqr);
      phase.drop_objection(this);
    endtask
  endclass
endpackage

module tb_isqrt_uvm;
  import uvm_pkg::*;
  import isqrt_pkg::*;
  logic clk = 0;
  always #10 clk = ~clk;   // 50 MHz
  isqrt_if bus (clk);
  isqrt dut (.ap_clk(clk), .ap_rst(bus.rst), .ap_start(bus.start), .ap_done(bus.done), .ap_idle(bus.idle),
             .ap_ready(bus.ready), .n(bus.n), .remainder(bus.rem), .remainder_ap_vld(bus.rem_vld), .ap_return(bus.root));
  initial begin
    uvm_config_db#(virtual isqrt_if)::set(null, "uvm_test_top.env.agt.*", "vif", bus);
    run_test("isqrt_test");
  end
endmodule
