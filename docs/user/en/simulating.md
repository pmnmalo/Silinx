# Simulating

[User's guide](README.md)

Silinx has its own simulator, **SSim**, for VHDL and Verilog, in the browser. Nothing else to install.

![The waveforms of the traffic-fpga example's test bench](../../images/simulation.webp)

## Three ways to see a design work

- **Try it**, in a drawing's editor (a schematic, a state diagram, an ASM chart, a circuit): click the inputs, step
  the clock, watch the drawing change. The quickest check, with no test bench.
- **A test bench**: *Simulate* (the side panel's Simulation tab) runs it and shows the waveforms: zoom, cursors and markers, values in binary, hexadecimal or decimal, the
  internal signals of any instance added to the window.
- **Try it on the board**: the design on a picture of the board, from its device's row, see [Try it on the
  board](emulator.md).

A Try it that runs on its own (Run, a clock), a board's and the bench's Try it pause while you do not see
them (another browser tab, a minimised window, another document tab) and go on where they were when you come back.
A board's Try it's toolbar menu, **When hidden ▸ Keep running**, keeps them all running instead.

## Breakpoints and steps

A click left of a line's number in a VHDL or Verilog file sets a breakpoint (a red dot; a click again clears it). The
test bench's simulation stops when a process, an always block, a task or a procedure runs that line's statement: SSim's
console says where, at what time and delta (a double click opens the line), the status line says where, the process's
instance is shown in *Instances and Processes* with its signals and the process's variables in *Objects*, the waves go
up to that instant, and the line is marked in its editor. While it is stopped, **Step Into** goes to the next statement
run (into a task or a procedure), **Step Over** to its process's next statement, **Step Out** until the task or the
procedure returns, and **Run to Cursor** to the line of the editor's cursor; **Run** and **Run All** go on from the stop.
While a run goes on, **Pause** stops it at the next statement. A line with no statement stops at the next line that has
one; a function's lines are not stops (a function runs inside its expression). The AI assistant's `simulate` does the
same (its breakpoints, `pause` and `debug`'s steps).

## A design that never settles

A loop with no delay (`assign a = en & ~b; assign b = a;`) changes for ever at one instant. The simulation stops with
*delta cycle limit (…) exceeded at 5 ns: combinational loop?*: look for signals that depend on each other with no
flip-flop between them.

## Pull-ups in VHDL: 'H' is not '1'

A line that only a pull-up holds is `'H'` in the simulation, a weak 1, and `'L'` with a pull-down. To VHDL's `=` they are values
of their own: `sda = '1'` is false when `sda` is `'H'`, though on the board the pin reads a 1. Read such a line with `to_X01`,
which gives its level:

```vhdl
if to_X01(sda) = '1' then …      -- true for '1' and for 'H'
```

Without it the simulation says, at the comparison's line, that the weak value is not `'1'`. `rising_edge`, and the comparisons of
`numeric_std`'s `unsigned` and `signed`, read the level already.

## Two VHDL processes that fill one vector

Two processes may each drive their own half of a vector, but not with a `for` loop each: the loop's index is a variable to VHDL, so
each process drives every bit of the vector, and the simulation shows `X`, as GHDL's does:

```vhdl
process (d) begin for i in 0 to 1 loop r(i) <= d(i); end loop; end process;
process (d) begin for i in 2 to 3 loop r(i) <= d(i); end loop; end process;   -- r is "XXXX"
```

Assign a slice in each process (`r(1 downto 0) <= d(1 downto 0);`), or use a `for … generate`, whose index is a constant.

## A VHDL `bit` with a preset: write its start value

A signal of type `bit` with no value written starts at `'0'` in the simulation. On a board, a register that has a preset
or a set (`if p = '1' then b <= '1'; elsif rising_edge(clk) …`) can start at 1 when no value is written: on the Spartan-6, the Artix-7
and the Zynq-7000 it does. On the Spartan-3E boards (Basys2, Nexys2) only an output port of type `bit` does. Write the start value, and
both are the same everywhere:

```vhdl
signal b : bit := '0';
```

## Making a test bench

- **The Test Bench Wizard** (*New Test Bench…*, or a module's right-click menu) writes a self-checking test bench:
  the input vectors, and the expected outputs, given or taken from the design.
- **Stimuli drawn on the waveforms** (*Edit Stimuli*), as ISE's old HDL Bencher did: draw the inputs, and Silinx
  writes the test bench.
- Or write it by hand, in VHDL or Verilog.

## A random seed

`$random` and `$urandom` give the same values run after run. To try others, right-click a test bench in the Simulation
tab ▸ *Simulation Properties…* and give a **Random seed** (*New Seed* draws one): the same seed gives the same run, so a failure
found with it replays. Empty is the simulator's own.

The same dialog takes the run's **Plusargs**, as a simulator's command line gives them: `+UVM_TESTNAME=my_test +DEBUG`.
A test bench reads them with `$test$plusargs("DEBUG")` (1 when given) and `$value$plusargs("N=%d", n)` (1 when given,
`n` read from it). Empty is none. A UVM test bench takes UVM's options there (`+UVM_VERBOSITY=UVM_HIGH`,
[SystemVerilog](systemverilog.md)).

## SystemVerilog's checks

A `.sv` source's `unique`, `unique0` and `priority` `if` and `case` are checked as the simulation runs (IEEE
1800-2017): a `unique` or `unique0` one with more than one branch that matches, and a `unique` or `priority` one with
none and no `else` or `default`, give a warning in the console, such as *unique case violation: no case item matches*.
The warning is given at the end of the time step, so a value seen for a moment while the inputs settle gives none.
In synthesis, a `unique` case is a full and parallel one, a `unique0` case a parallel one and a `priority` case a full
one: the values it never takes, or the items' order, are left to the synthesis.

## SystemVerilog's interfaces

A `.sv` source's interfaces and modports are simulated and synthesized: an interface instance `bus` is its signals, seen
in the waveforms as `bus.data`, `bus.valid`…; a module's port `bus_if.master b` takes the modport's signals, connected by
name, `.b(bus)` or `.b(bus.slave)`. A test bench's strings, queues, dynamic and associative arrays and classes are
simulated, with events, mailboxes, semaphores, program blocks, randomization and covergroups ([SystemVerilog](systemverilog.md#test-benches)),
the covergroups' bins in the Coverage report, virtual interfaces, clocking blocks (an interface's too) and the DPI's
imported C functions and tasks, run on the project's C files, which may call the test bench's exported functions ([SystemVerilog](systemverilog.md#the-dpi-c-functions)).

## After the synthesis

The same test bench can run on what the tools built: the post-synthesis, post-translate, post-map and
post-place & route models, the last one with its timing.

Next: [Try it on the board](emulator.md). In detail: [the features](features.md).
