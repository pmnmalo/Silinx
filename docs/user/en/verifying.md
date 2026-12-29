# Verifying: proofs, coverage, the logic analyzer, timing and power

[User's guide](README.md)

A test bench checks the cases it tries. Silinx can also prove a design right for every input, measure how fast it
can run and what it draws, and watch it run on the board.

## Proofs

Three checks prove a design with Yosys's solvers, in the browser as on a local server. Each one ends in one of three
ways: **proved** (for every input sequence), **bounded** (no failure in the clock cycles checked, the depth, 20 by
default) or a **counterexample**: the inputs of each clock cycle up to the first failure. The counterexample is
written into the project as a test bench (`sim/verify_<module>`) and replayed in the simulator at once, the waveforms
showing where it fails. A time limit (60 seconds by default) stops a long check and says how many cycles it reached.

![Verify Equivalence: a counter differs from its reference at clock cycle 11](../../images/verify.webp)

- **Verify Equivalence…**: a module against a reference module, the same inputs to both and their outputs compared,
  cycle by cycle. The reference proposed is the one named after the module (`cnt_ref`, `ref_cnt`, `cnt_golden`…).
  For a student's design and the teacher's, or a module before and after it was rewritten: the two may be in
  different languages, or one a drawing's HDL.
- **Verify Assertions…**: the module's own assertions proved. VHDL's `assert` (of severity warning, error or
  failure) and Verilog's, immediate (`assert (…)`) and concurrent (`assert property (@(posedge clk) …)`); `assume`
  says what the inputs may do. A failure names the assertion, at its clock cycle, with its own message.
  The proof is by induction. When induction is not enough (a true property whose unreachable states run longer than
  the depth), ABC's PDR looks for an inductive invariant. It either proves the property for every input sequence, or it
  finds a failure past the depth and says which depth shows its counterexample.
  A liveness property says that something comes eventually: in Verilog, `assert property (@(posedge clk) req |->
  s_eventually ack)`; in VHDL, PSL's `assert always (req -> eventually! ack) @rising_edge(clk);`, or the same in a
  `-- psl` comment. The simulation cannot check it, since a run ends, but Verify Assertions proves it. It fails when the
  design can loop through its states forever without the `ack`, and it shows that loop: the clock cycles that repeat
  forever, and the ones before them.
  **Part by part**, a check box of its dialog, proves first each module the module instantiates that has assertions,
  then the module with each such instance replaced by its assertions. A proof that only needs what the instances
  promise is then simpler. When their assertions are not enough, the module is proved whole, with a warning.
- **Verify Property…**: a state diagram's or an ASM chart's property, from the drawing's ⋮ menu: a state that is
  **never reached**, a state that **is reached** (its way there shown), 1-bit outputs **never 1 together**, or a state the
  machine **always returns to**, whatever the inputs do. That one fails on a loop of clock cycles that keeps the machine
  away, and Verify shows the loop.

The proofs are of the design that is built: the lines between `synthesis translate_off` and `synthesis translate_on`, which
synthesis skips, are not part of it. Your assertions may be there all the same, or the instance of a checker module that has them: Verify Assertions proves
them. When other
lines there change the design (a constant shortened for the simulation), a warning says from which line: move the
assertions out of them to prove the design that is built.

Verify Equivalence and Verify Assertions are in a module's right-click menu in the Design pane. The model is a course's design: one clock, every register taking its next
value once per cycle, a register with no initial value starting at 0, as the FPGA's do. The same proof grades
exercises: see [Automatic grading](grading.md).


## Checking a design for a chip

A design that works on an FPGA may not work as a chip. An FPGA starts every register at its initial value; a chip starts
them at any value, so only a reset can set them. **Check for a Chip**, in a module's right-click menu, finds the
registers your reset leaves out, an output that looks right in the simulation only because a comparison or a `case` hides such a register, a reset made by counting at power-up, a memory that needs its first contents, and the FPGA's own
parts (`BUFG`, block RAMs, clock managers). It also warns of latches, three-state signals, clocks made by logic and written
memories, which become flip-flops: 1 KB takes about 0.31 mm² on SKY130, an open process.

Each message has its file and line. The check says which input it took as the reset: make sure it is the one you mean.
When it takes several resets to set every register, a warning says what each one sets: hold them all when the chip powers up.
A processor's design takes a few seconds; **Stop** ends the check.
It tries a few power-ups, not all of them, so a design it accepts can still have a fault: simulate it with its reset too.

### A project for a chip

[LibreLane](https://github.com/librelane/librelane) is a free program that turns Verilog into the layout of a chip. *File ▸ Export
Project (.zip)…* with **LibreLane (chip)** gives it one module of your design, whatever you drew or wrote it in: choose the **Top module**, the
**Clock period** and the **Process**. Check for a Chip runs first, and a design with an error makes no file.

Unzip it, and in its folder run the command its `README.md` gives: `librelane --pdk sky130A config.json`. You install LibreLane yourself, on
Linux or macOS; Silinx does not run it. A small design takes one to two minutes. At the end LibreLane says whether the layout
keeps the process's rules and matches the design.

- **The timing is not met:** give a longer clock period, in `config.json` or in a new export.
- **`PDN-0185`, insufficient width:** the design is only a few gates, too small for the power grid. The README has the two settings to add.

### A Tiny Tapeout project

[Tiny Tapeout](https://tinytapeout.com) makes chips that hold many small designs, one of them yours. **Tiny Tapeout (chip)**, in the same window, writes the
project it takes. Check for a Chip runs first; then you give the title, your name, a description, the size in tiles, the licence and the pin of each port.
Silinx submits nothing: unzip the project, put it in a GitHub repository of yours, and submit it yourself.

- **It becomes public:** Tiny Tapeout publishes the designs it receives, and the licence you give it cannot be withdrawn.
- **You write the datasheet**, `info.md` in its folder `docs`: Silinx leaves its three parts empty.
- **Too many ports:** there are 8 input pins, 8 output pins and 8 that can be either. A display of four digits may not fit.
- **The reset** of your design is on the pin `rst_n`, whatever its level.

## Coverage

A test bench passing says the cases it tried are right; **coverage** says how much of the design those cases exercised.
After Simulate Behavioral Model, the Simulation tab's **Coverage Report** (under SSim Simulator) opens the report of the
test bench's simulation, made again after each run in SSim. For each instance of the hierarchy it counts:

- the **statements** run and the **branches** taken: each `if`, `elsif` and `else` (the implicit one too: no condition
  true) and each `when` of a `case`;
- the **toggles** of its ports: each bit going 0 to 1 and 1 to 0;
- its **state machines'** states reached and transitions taken (a state staying in itself is not a transition): any
  `case` on a state signal of named states, and the state diagrams' and ASM charts' generated HDL;
- the **cover points** you declare: a comment `-- @cover <name>` (Verilog: `// @cover <name>`) at the end of a
  statement's line, covered each time that statement runs, as `if count = 9 then null; -- @cover wrap`;
- a SystemVerilog test bench's **covergroups**' bins ([SystemVerilog](systemverilog.md#functional-coverage)), listed
  under the instances with each coverpoint's bins never hit.

The test bench's own row is muted and left out of the totals (its cover points count). A click on an instance lists what
it left uncovered, each line a link to its source. While the report is open, the lines never run are marked in their
HDL editors, and the states never reached and the transitions never taken on their state diagrams and ASM charts. Its
summary and its warnings (a cover point never reached, states never reached) are in the console. traffic-fpga's test
bench has three cover points: its first 1000 ns reach none of them; Run All reaches every state and every point.

Coverage is kept with the simulation, not saved in the project: each Simulate counts it again.

## Constrained-random stimulus

Directed vectors test what you thought of; random ones find what you did not. The Test Bench Wizard can draw its
vectors at random under **constraints**, written as SystemVerilog writes them:

```
op dist {0 := 2, [1:3] :/ 2};   // op is 0 half the time, 1, 2 or 3 the other half
a inside {[0:15], 255};         // a small value, or the largest
b != 0;                         // never divide by zero
```

and in **sequences**: phases one after another (four vectors with `b < 4`, then twelve with any `b`). The **seed**
makes them repeatable: the same seed gives the same vectors, so a failure replays, and another seed tests other
values. The vectors are written into the test bench, so it runs as it is in any simulator, ISE's and Vivado's too.

The test bench compares each vector's outputs with the expected ones and reports the **first mismatch** with its clock
cycle and the seed:

```
first mismatch: vector 7 (cycle 9, seed 42): op=10 a=00001001 b=11111101 -> expected 00001000, got 00001001
TEST FAILED: 2 of 16 vector(s) wrong (seed 42)
```

Each range of the constraints is a **cover point** of the test bench (`a_0_to_15`, `a_255`, and each sequence): the
Coverage report counts them and warns of a range the seed never reached. Run more seeds until every range is covered.

The expected values can come from a **reference model**: a function in C or Python that computes, for each vector,
what the outputs should be, as you would write it in software:

```python
def model(t):
    return {'y': [t['a'] + t['b'], t['a'] - t['b'], t['a'] & t['b'], t['a'] | t['b']][t['op']]}
```

or `void model(uint8_t op, uint8_t a, uint8_t b, uint8_t *y)` in C. It is called once per vector and keeps its state
between the calls; give a **latency** when the design's outputs come some cycles after its inputs. When a seed finds a
bug, keep its vectors as a **directed test** of their own (`tb_<module>_seed<S>`), so the bug stays tested once fixed.

In the Test Bench Wizard choose *Constrained random* on the Input Vectors page: write the constraints and the sequences
(one per line, `small 4: b < 4;` then `any 12`), the number of vectors and the seed (*New Seed* draws another). On the
next page, *Fill Expected from Reference Model* runs the model chosen (a `.c` or `.py` file of the project) on the vectors.
*Keep as a directed test* writes the vectors alone, without the seed. The MCP's `test_bench_wizard` does the same
(`stimulus: "constrained"`, `expected: "model"`, `directed`).

A module made from a C function by Silinx HLS takes as many clock cycles as its loops need, behind its handshake
(`ap_start`, `ap_done`). For it the wizard ticks **Handshake** on the Clock and Reset page: each vector becomes a
transaction, its inputs set and `ap_start` raised, then `ap_done` waited for (at most the **timeout**'s cycles), and the
outputs read then. The vectors' columns are the data alone, so the C function itself is the reference model: choose its
`.c` file and its name as the function.

## The verification plan and the regression

A **verification plan** says, for each module, what is checked, how (a directed test bench, a random one with its seeds,
or a proof) and what counts as done: the bench passes; it passes with every seed and reaches every cover point; it is
proved. It is a file of the project, `verification.json`:

```json
{
  "version": 1,
  "items": [
    { "id": "count", "module": "cnt", "what": "it counts from reset", "method": "directed", "check": { "bench": "tb_cnt" } },
    { "id": "parity", "module": "cnt", "what": "both values come up", "method": "random", "check": { "bench": "tb_rand", "seeds": [1, 2, 3, 4] } },
    { "id": "same", "module": "cnt", "what": "it is its reference", "method": "formal", "check": { "proof": "equivalence", "reference": "cnt_ref" } }
  ]
}
```

With several devices that each have a module or a test bench of the same name, an item says whose it is: `"node": "aa"`
(**Device** in the dialog). A regression runs the test bench of every device, and its report names it: `passed: tb (aa)`.

The isqrt-fpga example has a plan: its display's test bench and the C function's random one.

A **regression** runs every check of the plan and every other test bench of the project (a UVM one too, with
Accellera's library: [SystemVerilog](systemverilog.md#a-uvm-test-bench-of-a-c-function)), and reports what passed,
failed, did not finish or did not run, with each check's coverage, and whether each item of the plan is done. A bench
ends with `$finish`, with nothing left to happen, or when it reports "Simulation finished OK" or "TEST PASSED". The
regression keeps its result in `build/regression.json`.

A bug found late, on the board or by a teacher, is an **escape**: the plan records what was seen, who found it and
when, its cause, and the test bench that now checks its case. Every regression runs that test: the escape is *kept*
while it passes, and reported *back* when it fails.

In the Simulation tab, right-click a test bench (or the empty space): **Verification Plan…** shows the plan against the
last regression and adds, edits or removes its items and its escapes; **Save and Run Regression** saves it and runs it. **Run Regression**
runs it alone; its report is in the console. Stop ends it after the check it is on; the project stays open while it runs.

## Mutation checks

A test bench that passes is only as good as the bugs it would catch. A **mutation check** makes small changes to a
module, one at a time (an operator swapped, a `not` dropped, a constant changed, a condition inverted, a state's transition
dropped), and runs the bench on each one. A change the bench fails on is *killed*. One it still passes on *survived*:
the bench does not check what it changes, unless the change does nothing (`c and c` becomes `c or c`). The report lists
each survivor with its line, and gives the bench's score. A bench that kills nothing is reported as weak. Right-click a
test bench in the Simulation tab and choose **Mutation Check…**; through an AI assistant it is the MCP's `mutation`.

A plan item can ask for a *least mutation score*: the regression then checks the bench's score on the item's module, and
the item is done only when the bench catches enough of the mutants.

An AI assistant can verify a module from its specification: the MCP's `module_spec` gives it the module's header
comments, its ports and generics with their comments, and the project's own texts (a lab's statement in a `.md` or
`.txt` file); it writes a self-checking bench from them, and Silinx checks that bench by its run and its mutation score.

## Design checks

Check Syntax and the HDL editor, as you type, also look for what usually goes wrong: a latch inferred, an incomplete
sensitivity list, a combinational loop, an output never assigned, some bits of a signal or an output never assigned, a
signal never used, a clock used as data, a `case` without `others`. Each common message has an **Explanation** and a **How to fix**, in English or Portuguese, for
beginners. *Edit ▸ Design Checks* turns the warnings off; a comment `-- silinx: ignore latch` silences one line.

In VHDL they also check the **types**: `if v then` of a vector, `v + 1` of a `std_logic_vector`, `a and b or c` with no
brackets, a port given a value of another type. These are errors, as in the other tools, and nothing is simulated or built
until they are corrected; the message says how (`convert it, as in std_logic_vector(unsigned(v) + 1)`). A project of an
earlier Silinx that simulated with such code is refused now. What VHDL-2008 accepts, such as `if a then` of a
`std_logic`, is an error only in a VHDL-93 file.

Two more errors are of a **choice's value**: a `case` choice that is a signal, a variable or a loop's parameter
(`when k =>`: a choice is a constant; compare with an `if`), and an index outside the target in an aggregate with `others`
(`y(7 downto 4) <= (0 => e, others => '0')`: the indexes there are 7 to 4).
Two choices that Silinx takes are **warnings**, as ISE builds them wrong: in a `with … select`, one computed from a generic, a
function or an array; in a `case`, one with a package's constant whose value is in the package's body. Write a literal, or a constant with a literal.

A **vector connected to a port of another length** is an error too, in a VHDL port map: `p => v` with 8 bits for a port of 4.
The message gives the two lengths, each instance's own when a generic sets them. For an instance of a component, the length is
the component's; when the component is not as its entity is, the message says so.

## Timing

After *Implement Design*, the **Static Timing Report** (the Silinx toolchain's or AMD Vivado's) gives
the slowest paths against the clock's PERIOD constraint. Its **Paths** panel draws each path's stages as bars (the
clock-to-out, the nets, the logic, the setup), or the worst path between two registers chosen (From, To); of a
design with more than 5000 pairs of registers, each register's slowest paths are kept, and the panel says so. **Show
Path** marks the source lines the path's logic comes from, in their editors; the elements of the drawings those lines
are generated from; and its sites and nets in the FPGA view when it is open. A slow path leads back to the line, or
the state, that makes it slow.

On the Spartan-3E and the Spartan-6 with the Silinx toolchain, the report ends with **the least period** each clock could have
(#10235, #10258), by the same delays:

- *with this placement*: every connection on its fastest route, as if no other net were there. The rest is the routing's.
- *with this logic as packed*: every connection the shortest of its kind on the device, wherever the slices are. The rest is
  the placement's and the routing's.

A constraint under the first needs another placement; one under the second needs other logic: a register in the middle of a
long path, or a simpler path. Neither says that the least can be reached, and a period over it is no fault: the
implementation aims at the constraint, not at the shortest period. Both are least by Silinx's delays, not by ISE's: on the
Spartan-6 the period itself is typically within about 3 % of the one ISE's trce gives. A clock that reaches its flip-flops through general routing or
through a LUT has none given.

## Power

*Generate Text Power Report* writes an estimate of the design's power (`build/<top>.pwr`, laid out as XPower's): the
device's static power and the dynamic power of the routed design's clocks, logic, signals and I/Os, at the switching
rates XPower assumes with no simulation. It is an estimate, and says so: fitted to XPower 14.7 on the examples, its
total is within 10 % of XPower's in 22 of 28 builds, and 32 % over at worst. In detail: [Toolchains](toolchains.md).

## The logic analyzer

![Logic Analyzer Settings: blinky's signals, the clock, the samples and the trigger](../../images/logic-analyzer.webp)

A simulation shows the model; the logic analyzer shows the real chip, as ChipScope does. Under *Configure Target
Device* (the Silinx toolchain):

1. **Logic Analyzer Settings**: the signals of the design to watch (any signal below the top), the clock, the number
   of samples (16 to 16384), how many of them come before the trigger, and the trigger: conditions on the signals
   watched (equals, differs, rises, falls, changes), all of them or any. The dialog says how many block RAMs it takes,
   of the device's (none for a small capture, whose samples synthesis keeps in distributed RAM: 16 samples of up to 25
   bits on the Spartan-3E, 64 samples of any width on the Spartan-6 and the 7-series), and each problem beside its field.
2. *Implement Design* inserts the capture core into the design; then program the board.
3. **Analyze Design Using the Logic Analyzer** arms the capture over the board's JTAG cable, waits for the trigger and
   reads the samples back. They open in the waveform viewer, a wave for each signal watched, the cursor on the
   trigger. **View the Last Capture** opens it again (`build/capture.json`).
   A trigger that does not come in 10 s leaves the capture armed on the board: run it again, and it asks whether to wait for
   that one again or to arm a new one.

On a bench of several devices each FPGA has its own logic analyzer, in its own processes: its settings, its board (told by
its USB serial number when two are of one kind: *Identify…*) and its last capture (`build/nodes/<device>/capture.json`).

Implement inserts the core on the Spartan-3E, the Spartan-6 and the 7-series; reading a capture on the board works on
the Spartan-3E's boards only for now, the **Basys2** and the **Nexys2** (their Digilent Adept USB: over WebUSB in the
browser, through adepttool on a local server).

## For an AI assistant

The MCP server's tools (the `verify` and `board` sets): `verify` (an equivalence, the assertions or a property, the
counterexample as a test bench), `verification_plan` and `regression` (the plan read or written, every check run), `mutation` (a test bench judged by
the mutants of a module it kills),
`simulate` with `coverage: "summary"` or `"full"` (the coverage report), `run_process` (`timing`, `power`), `timing_paths`, `capture_settings` and `capture`.
See [Silinx for an AI assistant](ai-mcp.md).

Next: [Boards and toolchains](boards.md). In detail: [the features](features.md).
