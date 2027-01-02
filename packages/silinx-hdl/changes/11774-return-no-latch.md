In detail:

- **What leaves early (#11774, #11817):** `toVerilog` starts at no value (`x`) what a combinational process with a return, an exit or a next
  is shown to assign on every path: the flags it writes them with hide from Yosys that every case is covered. A `case` counts when
  its choices are all the values, and nothing is taken as shown where a loop's variable or an argument is changed. Test: return-no-latch.
