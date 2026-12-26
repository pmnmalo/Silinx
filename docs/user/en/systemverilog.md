# SystemVerilog

[User's guide](README.md)

SystemVerilog (IEEE 1800) is the fourth HDL of Silinx, beside VHDL-93, VHDL-2008 and Verilog. You can write a module
in it, make a project in it, and have your drawings generate it.

## Choosing it

- **For a project:** *Preferred Language* ▸ *SystemVerilog*, in New Project or Design Properties. The project's new
  sources are then `.sv` files: New Source's modules and test benches, and every wizard's module.
- **For one source:** its Source Properties (or its Properties) has five choices: *Project Preferred Language*,
  *VHDL-93*, *VHDL-2008*, *Verilog* and *SystemVerilog*. Choosing Verilog in a SystemVerilog project gives a `.v` file.
- **For a device:** Settings ▸ Device Languages, or the device's Properties on the bench.

A SystemVerilog source shows the badge **[SystemVerilog]** in the Design pane.

A file's extension says its language: a `.sv` file is read as SystemVerilog, a `.v` file as Verilog. If a `.v` file
uses SystemVerilog (`logic`, `always_ff`, `enum`, `typedef`, `'0`, `++`…), *Check Syntax* warns once for each construct
and asks you to rename the file to `.sv`.

## Drawings in SystemVerilog

Every kind of drawing generates SystemVerilog: schematics, state diagrams, ASM charts, Boolean algebra, Petri nets,
circuits and register maps. A drawing in a SystemVerilog project, or with SystemVerilog chosen as its own language,
writes its HDL to a `.sv` file from the moment it is created. Changing its language writes the HDL again as a `.v`,
`.sv` or `.vhd` file, and the old file is removed.

The generated SystemVerilog is the drawing's Verilog, written in SystemVerilog's style:

- `reg` becomes `logic`, and so does a `wire` with one driver;
- a clocked process becomes `always_ff`;
- a combinational process that sets every output on every path becomes `always_comb`;
- anything else stays an `always`, for example a latch or a circuit's timing model.

The design is the same either way. Silinx's tests check each example's drawings for this: in simulation, and with a
formal equivalence proof against the Verilog.

*Convert* (a module to a drawing, a drawing to another kind) and *Eject* (a drawing's HDL made a source of its own) keep
SystemVerilog: in a SystemVerilog project the new drawing generates SystemVerilog, and Eject gives a `.sv` file.

## The examples in SystemVerilog

There are no separate SystemVerilog examples: every FPGA example opens in SystemVerilog. Choose *SystemVerilog* as the
Preferred Language in New Project, then pick the example. Its drawings generate their HDL in SystemVerilog. The HDL
written by hand stays as the example has it, and the console says which files those are.

The tests build each example in SystemVerilog with the Silinx toolchain on every board it supports. Its bitstream is
byte for byte the one the same example gives in Verilog.

## Simulating and building

- **Simulation:** Silinx's simulator runs SystemVerilog sources, mixed with VHDL and Verilog in one project.
- **The Silinx toolchain** (Yosys, nextpnr) and **AMD Vivado** synthesize SystemVerilog.
- **Xilinx ISE** does not read SystemVerilog (neither XST nor ISim). It refuses a project with a `.sv` file and says
  which files those are. Use the Silinx toolchain for the Spartan-3E and Spartan-6 boards.

## A parameter's value

The value given to a parameter with a range or a type is computed as wide as the parameter, in Verilog too. With two
3-bit values `a` = 4 and `b` = 5, `#(.S(a + b))` gives 9 to a `parameter [3:0] S`. Other tools compute it as wide as the
expression, and give 1: Xilinx ISE, Yosys reading your source itself, and Verilator. For a parameter with only a range,
the standard does not say which is right.

Silinx warns at that line, with both values, when they are different. To have one value in every tool, write the
expression as wide as the parameter: `#(.S({1'b0, a} + b))`.

## 2-state types

A variable of a 2-state type (`bit`, `byte`, `shortint`, `int`, `longint`, or a packed struct whose members are all
2-state) starts at 0, as IEEE 1800 asks. So do an array's elements, a queue's new ones, a class's properties and a
block's variables. An x or a z written to it becomes 0. The 4-state types (`logic`, `reg`, `integer`) start at x. In
synthesis a 2-state register starts at 0 too, its flip-flops' initial value, as the simulation shows it.

In a struct with 2-state and 4-state members, an `int` is 2-state as well: it starts at 0, in a struct inside a struct
too, and an x written to it is 0. The `logic` beside it starts at x. A `packed` struct with a 4-state member is 4-state as
a whole: it starts at x, and its `int` reads as 0.

## Interfaces and modports

Interfaces and modports are simulated and synthesized. An interface instance `bus` is its signals, which the waveforms
show as `bus.data`, `bus.valid` and so on. A module's port `bus_if.master b` takes the modport's signals. Connect it by
name, `.b(bus)` or `.b(bus.slave)`, or by its position, `add1 dut(bus)`.

## Test benches

A test bench can use SystemVerilog's `string`: text of any length, compared with `==` and `<`, joined with `{a, b}`,
indexed with `s[i]`, written by `$sformatf` and printed with `%s`. Its methods are the standard's: `s.len()`,
`s.toupper()`, `s.substr(i, j)`, `s.compare(t)`, `s.atoi()`, `s.itoa(n)` and the others. A string belongs to a test
bench: synthesis refuses it.

`n++`, `n--`, `++n` and `--n` work as statements and inside an expression, `a = n++` or `q[i++] = v`. The variable
changes at once. The expression's value is the variable's before the change (`n++`) or after it (`++n`). Where the
standard leaves the order open, as in `n++ + n++`, Silinx evaluates from left to right, and each operator changes the
variable when it is evaluated. Synthesis refuses `++` and `--` inside an expression and names them; as statements of
their own they are synthesized.

Queues (`int q[$]`) and dynamic arrays (`int d[]`) hold a test bench's expected values and transactions: a queue grows
with `q.push_back(x)` and `q.push_front(x)`, gives its elements with `q.pop_front()`, and its last one is `q[$]`; a
dynamic array is sized with `d = new[n]`. Both have `size()` and run in `foreach`.

SSim shows them as text in the Objects panel, the waves and `show value`: a string as `"hi"`, a queue as `'{3, 4}`,
an associative array as `'{"add":3, "sub":1}`.

An associative array (`int count[string]`, `byte mem[int]`, `bit seen[node]` keyed by a class's handle, `bit
waiting[process]` by a process) holds values by key: `count["add"] += 1` adds the key if it
is new, `count.exists("sub")` asks for one, `count.num()` counts them, and `foreach (count[op])` runs over the keys in
order, as do `first`, `next`, `last` and `prev`.

An assignment pattern `'{…}` writes a whole value, of the type it is assigned to: a queue's or a dynamic array's
elements, `q = '{1, 2, 3}` (`'{}` empty), an associative array's entries, `n = '{1: 10, 5: 50}`, with the value of a
key it has not, `int count[string] = '{default: 0}`, a struct's fields, `r = '{1, 2}` or `r = '{hi: 5, default: 0}`, and
a fixed array's elements, `a = '{9, 8, 7}` or `a = '{1: 4, default: 0}`.

The array methods check and reorder them: `q.sum()`, `q.max()`, `q.find with (item > 3)` (a queue of the elements
found), `q.find_index with (item == 0)`, `q.unique()`, `q.sort()`, `q.rsort() with (item.len())`, `q.shuffle()`. In a
`with (…)` clause, `item` is the element and `item.index` its index.

```systemverilog
int got[$], late[$];
initial begin
  // … got filled by the monitor
  late = got.find_index with (item > 100);
  if (late.size()) $display("%0d results above 100, the first at %0d", late.size(), late[0]);
  $display("mean %0d", got.sum() / got.size());
end
```

```systemverilog
int expected[$];
initial begin
  expected.push_back(3); expected.push_back(5);
  foreach (expected[i]) $display("expected[%0d] = %0d", i, expected[i]);
  if (result != expected.pop_front()) $display("mismatch");
end
```

```systemverilog
string name = "counter", line;
initial begin
  line = $sformatf("%s: %0d errors", name, errors);
  if (errors == 0) line = {line, " (passed)"};
  $display("%s", line.toupper());
end
```

A test bench may also hold **classes** (#8804): a class's properties and methods, objects made by `new`, handles to
them. Two handles to one object share it, and a handle is `null` until it is given one. `$display` and the waves show a
handle as its class and its object's number (`Packet#1`), or `null`.

```systemverilog
class Packet;
  int addr;
  logic [7:0] data = 8'h5a;
  function new(int a); addr = a; endfunction
  function int sum(); return addr + data; endfunction
endclass

Packet p, q;
initial begin
  p = new(3);
  q = p;             // the same object
  q.addr = 10;
  $display("%0d %p", p.sum(), p);   // 100 Packet#1
end
```

A class may extend another (`extends`): a handle of the base class can hold an object of the derived one, and a
`virtual` method is the object's own when it is called. `$cast(d, b)` gives a base's handle to a derived one, checking
the object's class.

```systemverilog
virtual class Shape;
  pure virtual function int area();
endclass
class Rect extends Shape;
  int w, h;
  function new(int a, int b); w = a; h = b; endfunction
  virtual function int area(); return w * h; endfunction
endclass

Shape s;
Rect r;
initial begin
  r = new(2, 3);
  s = r;                        // a Rect is a Shape
  $display("%0d", s.area());    // 6: Rect's area()
end
```

A class's `static` properties and methods belong to the class, not to its objects (`C::count`); a static property's
initial value may be a call, `static bit done = register();`, made before time 0; `local` and
`protected` members are hidden from the rest of the test bench, a `const` property is set once, by its constructor;
an `extern` method's body is written after the class, as `function C::f(…)` (a constructor's as `function C::new(…)`),
automatic as the class's methods;
`typedef class C;` names a class written later (in a package, its functions may already call C's methods), and `new h`
copies h's object. A property's initial value may use the properties before it and call the class's methods, `int c =
twice(b);`, and a class may declare its own constants, `localparam string prefix = "+V=";`, `C::prefix` outside it.

An argument of a function, a task, a constructor or a method may have a default value, `function int f(int a, int b =
10);`: a call may leave it out, `f(1)`, or empty, `f(1, , 3)`.

An argument may be `ref`, the caller's variable, read and written (`function void add(ref int q[$], int v);`), or
`const ref`, only read. An end keyword may repeat the name it ends, `endfunction : add`, `endclass : C`, which must be
that name.

A class may declare types of its own, `typedef T tab_t[string];`, used outside it as `C::tab_t`.

A method may be called on a call's result, `get_object().print()`, and a parameterized class's static members named
through a specialization, `pool #(string)::get()`, or through a type parameter, `T::get()`.

`process::self()` gives the running thread as an object: `p.status()`, `p.kill()` and `p.await()` see it, end it and
wait for it to end.

A streaming concatenation packs values into a stream of bits and unpacks it: `{<< 8 {w}}` reverses `w`'s bytes,
`bytes = {>> {word}}` splits a word into a dynamic array of bytes, `{>> {a, b}} = word` shares it out, and
`{>> {strings}}` joins a queue of strings. A loop may test its condition at its end, `do … while (c);`, leave early,
`break;`, or go on with its next turn, `continue;`, and a call may give its arguments by name, `f(.size(4),
.name("x"))`, the others their defaults.

An enumeration's variable knows its names: `state.name()` is `"IDLE"`, `state.next()` the next value (round to the
first after the last), `state.first()`, `state.last()`, `state.num()`; `$cast(state, n)` gives it the number `n` when
`n` is one of its values (else 0, the variable as it was). `$bits(byte)` is 8, and `$typename(x)` is the name of
`x`'s type, `"int"`, `"logic [3:0]"`, or its class's.

A time is written with its unit, `#5ns` or `timeout = 2ms`. `real'(n)` makes a count a real, so `real'(hits) / total` divides as reals. An associative array may hold associative arrays or queues,
`int seen[string][string];`, written `seen[a][b] = 1` and asked `seen[a].exists(b)`.

`$sscanf("-7,abc", "%d,%s", n, w)` reads a string into variables (`%d`, `%b`, `%o`, `%h`, `%s`, `%c`) and returns how
many it set. A class may hold an `event`, `->h.done` and `@(h.done)`, and a thread may `wait (q.size() != 0)` on a
class's queue: it wakes when another thread pushes to it. A fork may declare its own variables, `fork automatic int
j = k; … join_none`: in a loop each fork gets its own `j`, set as the fork starts. An enumeration declared with no base
type (`enum {A, B}`) is an `int`'s, 0 before it is set.

A class may take parameters, values and types, and a class may be declared in a package and used where the package
is imported:

```systemverilog
package bins;
  class Bin #(type T = int, int N = 2);
    T items[$];
    function bit add(T v);
      if (items.size() >= N) return 0;
      items.push_back(v);
      return 1;
    endfunction
  endclass
endpackage

import bins::*;
Bin #(string, 4) names;    // a Bin of up to 4 strings
Bin small;                 // Bin #(int, 2)
```

A test bench's processes can wait for each other with named events. `e.triggered` stays true for the rest of the time
step of its trigger, so a process that starts waiting a moment later in the same step does not miss it:

```systemverilog
event done;
initial begin
  // … stimulus …
  -> done;
end
initial begin
  wait (done.triggered);      // the trigger is not missed, even in the same time step
  $display("finished at %0t", $time);
end
```

An `always @(done)` runs at each trigger of the event, and not at the start of the simulation; it belongs to a test bench:
synthesis refuses it.

A producer and a consumer can pass values through a mailbox; a bounded mailbox makes the producer wait while it is
full, and a semaphore lets one process at a time use a shared resource:

```systemverilog
mailbox #(int) mb = new(2);   // at most 2 messages
semaphore bus = new(1);       // one key
int v;
initial for (int i = 0; i < 8; i++) mb.put(i);        // waits while the mailbox is full
initial forever begin
  mb.get(v);                                          // waits while it is empty
  bus.get(); $display("%0t: %0d", $time, v); #1 bus.put();
end
```

A **program block** holds a test bench's stimulus and checks. Its `initial` blocks run after the design has settled
in each time step, so they read a flip-flop's new value with no race, and the simulation ends by itself when they
have all ended:

```systemverilog
program test (input logic clk, output logic rst, input logic [3:0] q);
  initial begin
    rst = 1; @(posedge clk); rst = 0;
    repeat (5) @(posedge clk);
    $display("q = %0d", q);   // the count after the fifth edge
  end                         // the last initial block of the programs ended: the simulation finishes
endprogram
```

Instantiate it in the test bench's module as a module (`test t (.clk(clk), .rst(rst), .q(q));`); it has no `always`
blocks and instantiates no module.

A class's **random properties** (`rand`, `randc`) take new values at each `randomize()`, within its **constraint
blocks**: relations and arithmetic, `inside`, `dist`, `->`, `if … else`, `solve … before`, and `foreach (used[i]) { … }`
over an array of the object's, `!(start inside {[used[i].lo:used[i].hi]})` for each of its elements. `randomize()` returns 1, or 0
when the constraints cannot all be met (the properties then keep their values, and a warning names the constraints that
conflict). `randomize() with { … }` adds constraints for one call; their names are the object's first, then the
caller's. The same run gives the same values; `srandom(seed)` starts an object's values again from a seed of its own:

```systemverilog
class Packet;
  rand bit [7:0] addr;
  rand bit [3:0] len;
  randc bit [1:0] kind;                               // each of its 4 values once before any repeats
  constraint c_addr { addr inside {[8'h40:8'h4F]}; addr[0] == 0; }
  constraint c_len  { len dist { [1:4] :/ 3, 15 := 1 }; kind == 3 -> len == 15; }
endclass

Packet p = new;
initial repeat (8) begin
  if (!p.randomize() with { len != 2; }) $display("no packet");
  $display("%h %0d %0d", p.addr, p.len, p.kind);
end
```

A derived class's constraint block replaces its base's of the same name. `void'(p.randomize());` drops the result.

A `soft` constraint is met when it can be: a later one wins over an earlier one, and a `with` block's over the class's.
`p.len.rand_mode(0)` keeps `len` as it is, `p.c_len.constraint_mode(0)` leaves the block out (`1` turns either back
on), and `p.len.rand_mode()` says which. A class's `pre_randomize()` and `post_randomize()` run around each
`randomize()`. `std::randomize(a, b) with { … }` gives a test bench's own variables new values:

```systemverilog
class Packet;
  rand bit [3:0] len;
  constraint c_len { soft len == 4; }                 // unless a with block says otherwise
  function void post_randomize(); $display("len %0d", len); endfunction
endclass

initial begin
  int gap;
  void'(p.randomize());                               // len 4
  void'(p.randomize() with { len > 8; });             // the soft one left out
  if (std::randomize(gap) with { gap inside {[2:6]}; }) #(gap) $display("after %0d", gap);
end
```

Not yet: `unique` and `disable soft` in a constraint, and `randomize(v)` of chosen properties.

### Functional coverage

A **covergroup** counts the values a test bench saw: each `coverpoint` sorts its expression's values into **bins**, and
the covergroup's coverage is the share of its bins hit. It samples at its event, or when `sample()` is called:

```systemverilog
covergroup cg @(posedge clk);
  c_op: coverpoint op;                       // automatic bins, one per value
  c_data: coverpoint data iff (en) {         // sampled only while en is 1
    bins zero = {0};
    bins low[2] = {[1:8]};                   // two bins: 1 to 4, 5 to 8
    bins high = {[200:$]};
    ignore_bins skip = {100};
    illegal_bins bad = {99};                 // an error in the console when sampled
  }
endgroup
cg c1 = new;
…
$display("%0.2f%%", c1.get_coverage());
```

`covergroup cg with function sample(bit [3:0] v);` samples the values given, `c1.sample(x)`. `option.at_least`,
`option.auto_bin_max` and `option.weight` set how bins count, and `option.detect_overlap = 1` warns of bins that share a
value. `get_inst_coverage()` is one instance's coverage, `get_coverage()` its type's (the mean of its instances; with
`type_option.merge_instances = 1`, of their bins merged), `$get_coverage()` every covergroup's; `stop()` and `start()` pause
its sampling. The **Coverage Report** lists each covergroup's coverpoints, their bins hit and never hit; opening it warns of
the bins never hit in the console.

A **cross** counts the combinations of its coverpoints' bins, one bin per pair (or triple…), and `binsof` selects
some of them to merge, ignore or forbid:

```systemverilog
c_op_data: cross c_op, c_data {
  bins big_ops = binsof(c_op) intersect {[4:7]} && binsof(c_data.high);   // one bin for all of them
  ignore_bins idle = binsof(c_data.zero);
  illegal_bins bad = binsof(c_op) intersect {7} && binsof(c_data.low);
}
```

A cross of a variable, `cross c_op, en;`, makes the variable's coverpoint. The Coverage report lists a cross as
`c_op_data (c_op × c_data)`, its bins named by their coverpoints' bins, `<auto[3],high>`.

**Transition bins** count sequences of values, sample after sample, and **wildcard bins** match a pattern:

```systemverilog
covergroup fsm_cg @(posedge clk);
  coverpoint state {
    bins start = (IDLE => RUN);
    bins long_run = (RUN [*4:8]);                 // RUN 4 to 8 samples in a row
    bins steps[] = (IDLE, RUN => DONE);           // one bin per transition: steps[0=>2], steps[1=>2]
    illegal_bins skip = (IDLE => DONE);           // an error in the console
  }
  coverpoint opcode { wildcard bins loads = {8'b0001_????}; }
endgroup
```

A covergroup takes arguments, given by `new`, and its bins can use them: each object has its own bins. A
covergroup declared in a class covers the class's properties; the class makes it in its constructor and samples it:

```systemverilog
covergroup range_cg (int lo, int hi) with function sample(logic [7:0] x);
  coverpoint x { bins in_range[] = {[lo:hi]}; bins above = {[hi+1:$]}; }
endgroup
range_cg small = new(0, 3), big = new(100, 103);

class Packet;
  rand bit [3:0] len;
  covergroup len_cg;
    coverpoint len { bins short = {[0:3]}; bins long = {[4:15]}; }
  endgroup
  function new; len_cg = new; endfunction
  function void sent; len_cg.sample(); endfunction
endclass
```

Not yet: a covergroup's `ref` arguments, and a class's covergroup sampled at an event (call its `sample()`).

The **isqrt-sim** example's `sim/tb_isqrt_cov.sv` is such a test bench ([the examples](examples.md#the-simulation-only-examples)):
a class for one call of a C function's hardware, its argument random within a `dist` constraint, its covergroup's bins
the argument's ranges and each root; the test bench calls it until `get_coverage()` is 100 and checks each answer, its
last line how many calls it took, `… calls, 0 wrong, coverage 100.00%` (how many: the simulation's random seed's).

### Virtual interfaces

A class cannot have an interface's instance, but it can hold a **virtual interface**, a handle to one: a driver writes
the design's inputs through it, and a monitor waits on its clock and reads its signals. The test bench gives each one
the instance (or a modport of it) when it makes it:

```systemverilog
class Driver;
  virtual bus_if vif;
  function new(virtual bus_if v); vif = v; endfunction
  task send(bit [7:0] d);
    @(posedge vif.clk);
    vif.data <= d; vif.valid <= 1;
    @(posedge vif.clk);
    vif.valid <= 0;
  endtask
endclass

class Monitor;
  virtual bus_if.mon vif;                  // a modport: its signals only
  function new(virtual bus_if.mon v); vif = v; endfunction
  task run;
    forever begin
      @(posedge vif.clk);
      if (vif.valid) $display("%0t got %0d", $time, vif.data);
    end
  endtask
endclass

module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  bus_if bus (clk);
  Driver drv = new(bus);
  Monitor mon = new(bus.mon);
  initial begin
    fork mon.run; join_none
    drv.send(42);
  end
endmodule
```

A virtual interface is `null` until it is given one: using a null one's signal is an error when the simulation runs.

### Clocking blocks

A **clocking block** names a module's signals at a clock edge, so that a test bench reads the design's outputs as they
were just before the edge and drives its inputs a little after it, never racing the design:

```systemverilog
default clocking cb @(posedge clk);
  default output #1;          // inputs driven 1 ns after the edge
  input q, ready;             // sampled just before each edge
  output d, valid;
endclocking

initial begin
  @(cb);                      // wait for an edge
  cb.d <= 8'd10; cb.valid <= 1;
  ##1 cb.valid <= 0;          // one clock later
  ##2 $display("q=%0d", cb.q);
end
```

`##n` waits n edges of the default clocking block. Only `#1step` is taken for inputs (the value just before the edge);
outputs take any delay.

An interface can hold its clocking blocks: a modport lists one (`modport tb (clocking cb);`), a module of that modport
uses it through its port (`p.cb.data <= 1`), and a virtual interface reaches the one of its instance:

```systemverilog
interface bus_if (input logic clk);
  logic [7:0] data;
  logic valid;
  clocking mon @(posedge clk);
    input data, valid;
  endclocking
endinterface

class monitor;
  virtual bus_if v;
  task run();
    forever begin @(v.mon); if (v.mon.valid) $display("data=%0d", v.mon.data); end
  endtask
endclass
```

### The DPI: C functions

A test bench can call a C function of the project: `import "DPI-C"` declares it, and the simulation runs it from the
project's `.c` files on Silinx's own C interpreter, in the browser (no compiler needed):

```systemverilog
module tb;
  import "DPI-C" function int model(int a);   // in sim/model.c: int model(int a) { return a * a; }
  initial $display("model(3)=%0d", model(3));
endmodule
```

Its arguments and result can be integers up to 64 bits, `real` (C's `double`) and `string` (C's `const char *`). The C
file's global variables keep their values from call to call, and its `printf` writes in the console.

An `output` or `inout` argument is a pointer in C, and a task can be imported too. The C can also call a function of
the test bench that `export "DPI-C"` names:

```systemverilog
module tb;
  import "DPI-C" task check(input int a, output int got);
  import "DPI-C" function int expect_of(int a);
  export "DPI-C" function ref_of;
  function int ref_of(int a); return a + 1; endfunction
  int got;
  initial begin check(4, got); $display("got=%0d expect=%0d", got, expect_of(4)); end   // got=5 expect=50
endmodule
```

```c
int ref_of(int a);                                       /* the test bench's, exported */
int check(int a, int *got) { *got = a + 1; return 0; }  /* a task's C function returns an int */
int expect_of(int a) { return ref_of(a) * 10; }
```

Vectors wider than 64 bits go to C as arrays of 32-bit words (`svBitVecVal *` of `#include "svdpi.h"`, which Silinx
provides; `svLogicVecVal *` keeps their x and z bits), fixed-size arrays (`int a[4]`) as C arrays, and an `output string`
as a `const char **`. An open array (`int a[]`) takes a dynamic array or a queue, and the C reads it through its handle:

```systemverilog
import "DPI-C" function int total(input int a[]);
int q[$];
initial begin q.push_back(5); q.push_back(7); $display("%0d", total(q)); end   // 12
```

```c
#include "svdpi.h"
int total(const svOpenArrayHandle h) {
  int s = 0;
  for (int i = svLow(h, 1); i <= svHigh(h, 1); i++) s += *(int *)svGetArrElemPtr1(h, i);
  return s;
}
```

A C file that includes `svdpi.h` is the simulation's, not a Silinx HLS source. One that calls a SystemVerilog function
without it cannot be made into HDL by Silinx HLS, so a simulation warns that it is left out of the design; the DPI still
runs it.

## UVM

A test bench may use the Universal Verification Methodology, Accellera's UVM library (IEEE 1800.2-2020, uvm-core
2020.3.1): include its macros and import its package, as with any simulator, and Silinx adds the library when it checks
or simulates the design.

```systemverilog
`include "uvm_macros.svh"
module tb;
  import uvm_pkg::*;
  class my_test extends uvm_test;
    `uvm_component_utils(my_test)
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    task run_phase(uvm_phase phase);
      phase.raise_objection(this);
      `uvm_info("TEST", "hello from run_phase", UVM_LOW)
      #10;
      phase.drop_objection(this);
    endtask
  endclass
  initial run_test("my_test");
endmodule
```

Simulate runs the test: SSim's console shows UVM's lines, `UVM_INFO tb.sv(9) @ 0: uvm_test_top [TEST] hello from
run_phase`, then its report's summary when the last objection is dropped. The local server downloads the library the
first time a design uses it and keeps it. A project may hold a UVM test bench beside others: only a test bench that
uses UVM, itself or through a module or package it uses, is simulated with the library; the others run without it. To
run another test than `run_test`'s, give `+UVM_TESTNAME=other_test` in the test bench's *Simulation Properties…* ▸
*Plusargs*; UVM's other options go there too, as on any simulator's command line: `+UVM_VERBOSITY=UVM_HIGH`,
`+UVM_TIMEOUT=1000,NO`, `+UVM_MAX_QUIT_COUNT=5,NO`, `+uvm_set_verbosity=…`, `+uvm_set_config_int=…`, and the rest.

A whole UVM test bench runs: sequence items with field macros, sequences and sequencers, drivers, monitors,
scoreboards, agents and environments, made by the factory, with a virtual interface given through `uvm_config_db`. The
factory's type and instance overrides replace a class by another (`set_type_override_by_type(item::get_type(),
item2::get_type())`); `uvm_config_db` settings may name their components with wildcards (`"env.*"`); an object's
`print()`, `sprint()`, `clone()`, `compare()` and `copy()` work on the fields its macros declare, or through its own
`do_print`, `do_compare` and `do_copy`.

### A UVM test bench of a C function

A UVM test bench checks a design through its interface, as a verification engineer writes one: an **agent** drives the
design and watches it, a **scoreboard** checks what it saw. Here is one for the isqrt-fpga example's C function, its
hardware made by Silinx HLS (its ports Vitis HLS's: `ap_start`, `ap_done`, `n`, `remainder`, `ap_return`). The design's
signals are gathered in an interface:

```systemverilog
interface isqrt_if (input logic clk);
  logic rst, start, done, idle, ready, rem_vld;
  logic [7:0] n;
  logic [3:0] root;
  logic [4:0] rem;
endinterface
```

In a package, each part is a class:

- a **sequence item**, one call: `rand bit [7:0] n;` and the answers, `root` and `rem`, declared with `` `uvm_field_int ``
  so UVM can print, copy and compare it;
- a **sequence**, the calls to make: the corners 0 and 255, then 30 items it randomizes (`it.randomize()`);
- a **driver**, which takes each item from its sequencer (`seq_item_port.get_next_item(req)`) and plays the block
  protocol on the interface: `n` set, `ap_start` raised, `ap_done` waited for, `ap_start` lowered;
- a **monitor**, which reads `n` and the answers at each clock's falling edge when `ap_done` is high and writes them to
  its analysis port (`ap.write(it)`);
- an **agent** holding the driver, the monitor and a sequencer, the driver connected to the sequencer;
- a **scoreboard**, whose analysis imp receives each item: right when root² ≤ n < (root + 1)² and n = root² +
  remainder, else a `` `uvm_error ``; in its report phase, how many were right and wrong;
- an **environment** holding the agent and the scoreboard, the monitor connected to the scoreboard;
- a **test**, which builds the environment and, in its run phase, starts the sequence on the agent's sequencer between
  `raise_objection` and `drop_objection`.

The top module makes the clock, the interface and the design, gives the interface to the driver and the monitor through
`uvm_config_db`, and starts the test:

```systemverilog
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
```

The **isqrt-sim** example holds it, `sim/tb_isqrt_uvm.sv`, with the C function and no device ([the examples](examples.md#the-simulation-only-examples)):
simulate it and the console ends with the scoreboard's `[SB] 32 right, 0 wrong` and UVM's summary, `UVM_ERROR :    0`.
Break the C (in `isqrt.c`, `root = root + 2;`) and the scoreboard says each wrong answer, `isqrt(92) gave 2 remainder
11`. **Run Regression** runs it with the example's other test bench; a `UVM_ERROR` fails it ([Verifying](verifying.md)).
Added to a project made from isqrt-fpga as a simulation source, it runs there too, with that example's test benches.

Things to know:

- UVM's command-line options are the test bench's *Plusargs*.
- The library's C part is Silinx's own, for its command line and its regular expressions; its access to the design's
  signals by their names (`uvm_hdl_*`) is left out.
- Xilinx ISE reads no SystemVerilog: such a test bench runs in Silinx, not in ISim.

## Not supported yet

The DPI's exported tasks (a task may wait, a C function cannot), and open arrays of more than one dimension, of
strings or of vectors over 64 bits, are not supported yet: Check Syntax reports each one at its line. A `chandle`
passed to the project's C or returned by it is not supported yet either: the simulation stops at the call, saying so. A `logic`
vector of 64 bits or fewer goes to C as a 2-state value (its x and z bits 0).

See also: [Designing](designing.md), [Boards and toolchains](boards.md).
