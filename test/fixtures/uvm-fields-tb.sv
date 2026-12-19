`include "uvm_macros.svh"
package p;
  import uvm_pkg::*;
  class sub extends uvm_object;
    int k = 3;
    `uvm_object_utils_begin(sub) `uvm_field_int(k, UVM_ALL_ON | UVM_DEC) `uvm_object_utils_end
    function new(string name = "sub"); super.new(name); endfunction
  endclass
  class pkt extends uvm_sequence_item;
    int d[]; bit [3:0] s[2]; int aa[string]; real r = 1.5; sub o; bit [7:0] hid;
    `uvm_object_utils_begin(pkt)
      `uvm_field_array_int(d, UVM_ALL_ON)
      `uvm_field_sarray_int(s, UVM_ALL_ON)
      `uvm_field_aa_int_string(aa, UVM_ALL_ON)
      `uvm_field_real(r, UVM_ALL_ON)
      `uvm_field_object(o, UVM_ALL_ON)
      `uvm_field_int(hid, UVM_ALL_ON | UVM_NOCOMPARE | UVM_NOPRINT)
    `uvm_object_utils_end
    function new(string name = "pkt"); super.new(name); o = new("o"); endfunction
  endclass
  class mine extends uvm_object;
    int v;
    `uvm_object_utils(mine)
    function new(string name = "mine"); super.new(name); endfunction
    function string convert2string(); return $sformatf("v=%0d", v); endfunction
    function void do_print(uvm_printer printer); printer.print_field_int("v", v, 32, UVM_HEX); endfunction
    function bit do_compare(uvm_object rhs, uvm_comparer comparer); mine m; $cast(m, rhs); return v == m.v; endfunction
    function void do_copy(uvm_object rhs); mine m; $cast(m, rhs); v = m.v; endfunction
  endclass
  class mine2 extends mine; `uvm_object_utils(mine2) function new(string name = "mine2"); super.new(name); endfunction endclass
  class t extends uvm_test;
    `uvm_component_utils(t)
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      uvm_factory f = uvm_factory::get();
      f.set_type_override_by_name("mine", "mine2");
      uvm_config_db#(string)::set(null, "*", "mode", "fast");
    endfunction
    task run_phase(uvm_phase phase);
      pkt a, b; mine m, n; string mode;
      phase.raise_objection(this);
      a = pkt::type_id::create("a");
      a.d = '{4, 5}; a.s = '{4'h1, 4'h2}; a.aa["x"] = 7; a.o.k = 9; a.hid = 1;
      a.print();
      $cast(b, a.clone());
      b.hid = 2;
      $display("deep %0d same %0d cmp %0d", b.o != a.o, b.o.k == a.o.k, a.compare(b));
      b.o.k = 1; $display("cmp %0d", a.compare(b));
      m = mine::type_id::create("m"); m.v = 12;
      $display("%s %s", m.get_type_name(), m.convert2string());
      m.print();
      $cast(n, m.clone()); $display("%0d %0d", n.v, m.compare(n));
      void'(uvm_config_db#(string)::get(this, "", "mode", mode)); $display("mode %s", mode);
      uvm_factory::get().print();
      phase.drop_objection(this);
    endtask
  endclass
endpackage
module tb; import uvm_pkg::*; import p::*; initial run_test("t"); endmodule
