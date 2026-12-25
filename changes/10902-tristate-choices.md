In short:

- **A tri-state written with more than one choice** (`s ? a : u ? b : 1'bz`, a `case` whose default is Z, VHDL's `when … else … else 'Z'`) has its enable in the
  device: its pin was **always driven**, with no message, with the Silinx toolchain. Build such a design again before you use it on a board.
- **A tri-state net that goes to two pins** has the enable on both: the second pin was always driven.
- **A tri-state net read by logic, or with several drivers**, is made as ISE makes it: the logic reads 1 when every driver is off. Such a net that
  also goes to a pin builds (it stopped). **This changes designs that build today**: their logic read the driver's data whatever its enable.

In detail:

- **The tri-states before the synthesis (#10902, #10895):** the front end gives each driver of such a net a value and an enable of its own, so that any
  form is read: `if` and `case`, loops, functions, variables, registers, a record's field, an array's word, a task or a procedure, an inout of a module. The net is the OR of the
  drivers that are on, 1 when none is (as XST: Xst:2039, Xst:2041); each pin gets a tri-state buffer; what reads an `inout` port of the design reads the pin.
- Two new warnings, "a tri-state net that logic reads is made of logic: it reads 1 when nothing drives it" and "its tri-state drivers are made one, in logic: the OR of
  those that are on, 1 when none is", in place of Yosys's "multiple conflicting drivers" for these nets; and one for a Z
  that is not followed (given by a function that calls itself a number of times that is not known, or that assigns a signal and is called in one choice alone). A design whose tri-states were right gives the same netlist.
