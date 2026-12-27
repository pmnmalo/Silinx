In short:

- **With several devices on the bench, the search box's commands act on the selected row's device**: Set as Top Module changed the
  last device's top, and I/O Pin Planning wrote a file no device reads.

In detail:

- **Set and Unset as Top Module, I/O Pin Planning and Design Summary of the menus and the search box (Ctrl+K)** are the device's whose
  row, or whose module's row, is selected in the Design pane, as that row's own menu; with no device selected, or one that is not an
  FPGA, the last two are refused with the reason (#11302). Earlier versions had the fault. I/O Pin Planning of a constraints file's
  own menu is its device's.
- **Set as Top Module of a module of the bench** that a device has too no longer takes the device's (#11302).
