`include "uvm_macros.svh"
package p;
  import uvm_pkg::*;
  `include "uvm_macros.svh"
  typedef enum {RD, WR} op_e;
  class item extends uvm_sequence_item;
    rand bit [7:0] addr; rand op_e op; string tag = "t"; int q[$];
    `uvm_object_utils_begin(item)
      `uvm_field_int(addr, UVM_ALL_ON)
      `uvm_field_enum(op_e, op, UVM_ALL_ON)
      `uvm_field_string(tag, UVM_ALL_ON)
      `uvm_field_queue_int(q, UVM_ALL_ON)
    `uvm_object_utils_end
    function new(string name = "item"); super.new(name); endfunction
  endclass
  class item2 extends item;
    `uvm_object_utils(item2)
    function new(string name = "item2"); super.new(name); endfunction
  endclass
  class comp extends uvm_component;
    `uvm_component_utils(comp)
    int depth = 1;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      void'(uvm_config_db#(int)::get(this, "", "depth", depth));
    endfunction
  endclass
  class comp2 extends comp;
    `uvm_component_utils(comp2)
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
  endclass
  class env extends uvm_env;
    `uvm_component_utils(env)
    comp a, b;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      a = comp::type_id::create("a", this);
      b = comp::type_id::create("b", this);
    endfunction
  endclass
  class t extends uvm_test;
    `uvm_component_utils(t)
    env e;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      set_type_override_by_type(item::get_type(), item2::get_type());
      set_inst_override_by_type("e.b", comp::get_type(), comp2::get_type());
      uvm_config_db#(int)::set(this, "e.*", "depth", 4);
      uvm_config_db#(int)::set(this, "e.b", "depth", 7);
      e = env::type_id::create("e", this);
    endfunction
    task run_phase(uvm_phase phase);
      item x, y;
      phase.raise_objection(this);
      x = item::type_id::create("x");
      x.addr = 8'h5a; x.op = WR; x.tag = "hello"; x.q = '{1, 2, 3};
      $display("type %s", x.get_type_name());
      x.print();
      $display("%s", x.sprint(uvm_default_line_printer));
      $cast(y, x.clone());
      $display("cmp %0d", x.compare(y));
      y.addr = 1;
      $display("cmp %0d", x.compare(y));
      y.copy(x);
      $display("copy %0d %s %0d", y.addr, y.tag, y.q.size());
      $display("%s %s %0d %0d", e.a.get_type_name(), e.b.get_type_name(), e.a.depth, e.b.depth);
      phase.drop_objection(this);
    endtask
  endclass
endpackage
module tb; import uvm_pkg::*; import p::*; initial run_test("t"); endmodule
