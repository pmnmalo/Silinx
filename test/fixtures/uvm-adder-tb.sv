`include "uvm_macros.svh"
interface add_if(input logic clk);
  logic [7:0] a, b; logic [8:0] s; logic valid;
endinterface

module adder(add_if vif);
  always @(posedge vif.clk) vif.s <= vif.a + vif.b;
endmodule

package add_pkg;
  import uvm_pkg::*;
  `include "uvm_macros.svh"

  class add_item extends uvm_sequence_item;
    rand bit [7:0] a, b;
    bit [8:0] s;
    `uvm_object_utils_begin(add_item)
      `uvm_field_int(a, UVM_ALL_ON)
      `uvm_field_int(b, UVM_ALL_ON)
      `uvm_field_int(s, UVM_ALL_ON)
    `uvm_object_utils_end
    function new(string name = "add_item"); super.new(name); endfunction
  endclass

  class add_seq extends uvm_sequence #(add_item);
    `uvm_object_utils(add_seq)
    int n = 4;
    function new(string name = "add_seq"); super.new(name); endfunction
    task body();
      repeat (n) begin
        req = add_item::type_id::create("req");
        start_item(req);
        if (!req.randomize()) `uvm_error("SEQ", "randomize failed")
        finish_item(req);
      end
    endtask
  endclass

  typedef uvm_sequencer #(add_item) add_sqr;

  class add_drv extends uvm_driver #(add_item);
    `uvm_component_utils(add_drv)
    virtual add_if vif;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      if (!uvm_config_db#(virtual add_if)::get(this, "", "vif", vif)) `uvm_fatal("DRV", "no vif")
    endfunction
    task run_phase(uvm_phase phase);
      forever begin
        seq_item_port.get_next_item(req);
        @(negedge vif.clk); vif.a <= req.a; vif.b <= req.b; vif.valid <= 1;
        @(negedge vif.clk); vif.valid <= 0;
        seq_item_port.item_done();
      end
    endtask
  endclass

  class add_mon extends uvm_monitor;
    `uvm_component_utils(add_mon)
    virtual add_if vif;
    uvm_analysis_port #(add_item) ap;
    function new(string name, uvm_component parent); super.new(name, parent); ap = new("ap", this); endfunction
    function void build_phase(uvm_phase phase);
      void'(uvm_config_db#(virtual add_if)::get(this, "", "vif", vif));
    endfunction
    task run_phase(uvm_phase phase);
      forever begin
        @(posedge vif.clk);
        if (vif.valid) begin
          add_item t = add_item::type_id::create("t");
          t.a = vif.a; t.b = vif.b;
          @(negedge vif.clk); t.s = vif.s;
          ap.write(t);
        end
      end
    endtask
  endclass

  class add_sb extends uvm_scoreboard;
    `uvm_component_utils(add_sb)
    uvm_analysis_imp #(add_item, add_sb) imp;
    int ok, bad;
    function new(string name, uvm_component parent); super.new(name, parent); imp = new("imp", this); endfunction
    function void write(add_item t);
      if (t.s == t.a + t.b) ok++; else begin bad++; `uvm_error("SB", $sformatf("%0d + %0d gave %0d", t.a, t.b, t.s)) end
    endfunction
    function void report_phase(uvm_phase phase);
      `uvm_info("SB", $sformatf("%0d right, %0d wrong", ok, bad), UVM_NONE)
    endfunction
  endclass

  class add_agent extends uvm_agent;
    `uvm_component_utils(add_agent)
    add_sqr sqr; add_drv drv; add_mon mon;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      sqr = add_sqr::type_id::create("sqr", this);
      drv = add_drv::type_id::create("drv", this);
      mon = add_mon::type_id::create("mon", this);
    endfunction
    function void connect_phase(uvm_phase phase);
      drv.seq_item_port.connect(sqr.seq_item_export);
    endfunction
  endclass

  class add_env extends uvm_env;
    `uvm_component_utils(add_env)
    add_agent agt; add_sb sb;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      agt = add_agent::type_id::create("agt", this);
      sb = add_sb::type_id::create("sb", this);
    endfunction
    function void connect_phase(uvm_phase phase);
      agt.mon.ap.connect(sb.imp);
    endfunction
  endclass

  class add_test extends uvm_test;
    `uvm_component_utils(add_test)
    add_env env;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      env = add_env::type_id::create("env", this);
    endfunction
    task run_phase(uvm_phase phase);
      add_seq seq = add_seq::type_id::create("seq");
      phase.raise_objection(this);
      seq.start(env.agt.sqr);
      #20;
      phase.drop_objection(this);
    endtask
  endclass
endpackage

module tb;
  import uvm_pkg::*;
  import add_pkg::*;
  logic clk = 0;
  always #5 clk = ~clk;
  add_if vif(clk);
  adder dut(vif);
  initial begin
    uvm_config_db#(virtual add_if)::set(null, "uvm_test_top.*", "vif", vif);
    run_test("add_test");
  end
endmodule
